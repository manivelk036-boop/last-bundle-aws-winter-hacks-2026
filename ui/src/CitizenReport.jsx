import React, { Suspense, lazy, useMemo, useState } from 'react';
import './workspace.css';
import './citizen.css';
import {
  NEED_CATEGORIES, addCitizenReport, createCitizenReport, findReportByTrackingId,
  loadCitizenReports, publicReportView, transparencyStats,
} from './citizen.js';
import { WORKSPACE_STORAGE_KEY, parseStoredState } from './workspace.js';

const PinPicker = lazy(() => import('./PickupMap.jsx').then((m) => ({ default: m.PinPicker })));

// Downscale a photo to a small thumbnail data URL stored on this device.
export function photoToThumb(file) {
  return new Promise((resolve) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onerror = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: null });
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: null });
      img.onload = () => {
        const scale = Math.min(1, 360 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          name: file.name, type: 'image/jpeg', size: file.size,
          dataUrl: canvas.toDataURL('image/jpeg', 0.72),
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function ProofCapture({ value, onChange, showBeneficiaryCode = false }) {
  const [message, setMessage] = useState('');
  async function captureGeo() {
    if (!navigator.geolocation) { setMessage('Location is not available in this browser. Photo / code proof still works.'); return; }
    setMessage('Getting geo-tag…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          ...value,
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        });
        setMessage(`Geo-tag captured (±${Math.round(pos.coords.accuracy)}m).`);
      },
      () => setMessage('Location permission was not granted. Photo / beneficiary code proof still works.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }
  return (
    <fieldset className="cz-proof">
      <legend>Proof of Delivery</legend>
      <p className="rw-muted">
        Capture a geo-tag and a photo, or enter the beneficiary code.
        Geo-tag + photo/code = <strong>proof verified</strong>.
      </p>
      <div className="rw-actions">
        <button type="button" className="rw-btn rw-btn-small" onClick={captureGeo}>
          📍 Capture geo-tag
        </button>
        {value.latitude && <span className="rw-muted">Geo-tag ready (±{Math.round(value.accuracyM || 0)}m)</span>}
      </div>
      <label>
        Delivery photo (optional, stored on this device)
        <input
          type="file" accept="image/*" capture="environment"
          onChange={async (e) => onChange({ ...value, photo: await photoToThumb(e.target.files?.[0]) })}
        />
      </label>
      {value.photo?.dataUrl && (
        <img className="cz-thumb" src={value.photo.dataUrl} alt="Delivery proof preview" />
      )}
      {showBeneficiaryCode && (
        <label>
          Beneficiary code (4 digits, from coordinator)
          <input
            inputMode="numeric" maxLength="4" placeholder="e.g. 4821"
            value={value.beneficiaryCode || ''}
            onChange={(e) => onChange({ ...value, beneficiaryCode: e.target.value.replace(/\D/g, '') })}
          />
        </label>
      )}
      {message && <p className="rw-muted" role="status">{message}</p>}
    </fieldset>
  );
}

function loadPickups() {
  try {
    return parseStoredState(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).pickups;
  } catch { return []; }
}

export function TransparencyStats({ reports }) {
  const stats = useMemo(() => transparencyStats(reports, loadPickups()), [reports]);
  const cards = [
    [stats.reported, 'Citizen reports'],
    [stats.dispatched, 'Dispatched'],
    [stats.delivered, 'Delivered'],
    [stats.proofVerified, 'Proof verified'],
  ];
  return (
    <section className="rw-card" aria-label="Transparency dashboard">
      <h2>Transparency dashboard</h2>
      <p className="rw-muted">
        Public counts only — no exact address, pin, photo, or contact is shown here.
        Counts are from this device until the AWS backend is deployed.
      </p>
      <div className="cz-stats">
        {cards.map(([num, label]) => (
          <div key={label}><strong>{num}</strong><span>{label}</span></div>
        ))}
      </div>
      <p className="rw-muted">
        Flow: Citizen report → Coordinator dispatch → Volunteer delivery → Proof of Delivery
        (geo-tag + photo / beneficiary code).
      </p>
    </section>
  );
}

export default function CitizenReportPage({ onBackToLanding, initialTab = 'report' }) {
  const [reports, setReports] = useState(loadCitizenReports);
  const [form, setForm] = useState({
    needCategory: 'blanket', description: '', areaHint: '', landmark: '',
    peopleCount: 1, reporterName: '', reporterContact: '', latitude: '', longitude: '', photo: null,
  });
  const [notice, setNotice] = useState(null);
  const [created, setCreated] = useState(null);
  const [trackId, setTrackId] = useState('');
  const [tracked, setTracked] = useState(null);
  const [tab, setTab] = useState(initialTab);

  function submit(e) {
    e.preventDefault();
    const result = createCitizenReport(form);
    if (!result.ok) { setNotice({ tone: 'err', text: result.error }); return; }
    setReports(addCitizenReport(result.report));
    setCreated(result.report);
    setTrackId(result.report.id);
    setNotice({ tone: 'ok', text: `Report saved. Your tracking ID is ${result.report.id} — save it to track help.` });
    setForm({ ...form, description: '', landmark: '', photo: null });
  }

  function track(e) {
    e.preventDefault();
    const found = findReportByTrackingId(loadCitizenReports(), trackId);
    setTracked(found ? publicReportView(found) : null);
    setNotice(found
      ? { tone: 'ok', text: `Status: ${publicReportView(found).statusLabel}` }
      : { tone: 'err', text: 'Tracking ID not found on this device. Check the ID (example: LB-ABC123).' });
  }

  return (
    <div className="rw-shell">
      <header className="rw-topbar">
        <div className="rw-brand-static"><strong>Last Bundle</strong><span>Citizen Report</span></div>
        <div className="rw-topbar-actions">
          <span className="rw-mode-pill">No login needed</span>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onBackToLanding}>Home</button>
        </div>
      </header>
      <main className="rw-main cz-main">
        <section className="rw-hero">
          <div className="rw-hero-copy">
            <p className="rw-hero-eyebrow">Citizen Report → Dispatch → Delivery → Proof</p>
            <h1>See someone who needs help?</h1>
            <p>
              Report a person sleeping outside or needing a blanket, food, shelter, or medical help.
              The coordinator dispatches a volunteer, and delivery is proved with a geo-tag,
              photo, or beneficiary code — so help reaching the person is visible, not assumed.
            </p>
            <p className="rw-muted">Emergency? Call <strong>1913</strong> (Chennai shelter helpline) or local emergency services first.</p>
          </div>
        </section>

        {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
        {created && (
          <section className="rw-card cz-created" aria-label="Report created">
            <h2>✅ Report received · Tracking ID: {created.id}</h2>
            <p>Save this ID. Track below anytime: Reported → Dispatched → Delivered → Proof verified.</p>
          </section>
        )}

        <div className="rw-tabs" role="tablist" aria-label="Citizen view">
          {[['report', 'Report help needed'], ['track', 'Track my report'], ['transparency', 'Transparency']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id}
              className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === 'report' && (
          <section className="rw-card">
            <h2>Report a person who needs help</h2>
            <form className="rw-form" onSubmit={submit}>
              <label>
                What help is needed?
                <select value={form.needCategory} onChange={(e) => setForm({ ...form, needCategory: e.target.value })}>
                  {NEED_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <label>
                Area (shown publicly)
                <input value={form.areaHint} required placeholder="e.g. Egmore, near bus stand"
                  onChange={(e) => setForm({ ...form, areaHint: e.target.value })} />
              </label>
              <label>
                Exact landmark (private — only coordinator &amp; accepted volunteer)
                <input value={form.landmark} placeholder="e.g. Opposite gate 2, under the flyover pillar"
                  onChange={(e) => setForm({ ...form, landmark: e.target.value })} />
              </label>
              <Suspense fallback={<p className="rw-map-note">Loading map…</p>}>
                <PinPicker
                  latitude={form.latitude} longitude={form.longitude}
                  onChange={({ latitude, longitude }) => setForm((f) => ({ ...f, latitude, longitude }))}
                />
              </Suspense>
              <label>
                Description
                <textarea value={form.description} required rows="3"
                  placeholder="e.g. Elderly man sleeping on pavement, no blanket, near the tea stall."
                  onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
              <div className="rw-form-row">
                <label>
                  Number of people
                  <input type="number" min="1" max="1000" value={form.peopleCount}
                    onChange={(e) => setForm({ ...form, peopleCount: e.target.value })} />
                </label>
                <label>
                  Your name (optional)
                  <input value={form.reporterName} placeholder="Optional"
                    onChange={(e) => setForm({ ...form, reporterName: e.target.value })} />
                </label>
              </div>
              <label>
                Your phone / email (optional, private)
                <input value={form.reporterContact} placeholder="Optional — for follow-up only"
                  onChange={(e) => setForm({ ...form, reporterContact: e.target.value })} />
              </label>
              <label>
                Photo (optional, stored on this device)
                <input type="file" accept="image/*" capture="environment"
                  onChange={async (e) => setForm((f) => ({ ...f }))}
                  onInput={async (e) => {
                    const photo = await photoToThumb(e.target.files?.[0]);
                    setForm((f) => ({ ...f, photo }));
                  }} />
              </label>
              {form.photo?.dataUrl && <img className="cz-thumb" src={form.photo.dataUrl} alt="Report photo preview" />}
              <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Send report</button>
              <p className="rw-muted">Exact landmark, pin, photo, and your contact stay private. Public tracking shows area + status only.</p>
            </form>
          </section>
        )}

        {tab === 'track' && (
          <section className="rw-card">
            <h2>Track help</h2>
            <form className="rw-form" onSubmit={track}>
              <label>
                Tracking ID
                <input value={trackId} required placeholder="LB-ABC123"
                  onChange={(e) => setTrackId(e.target.value.toUpperCase())} />
              </label>
              <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Check status</button>
            </form>
            {tracked && (
              <article className="rw-pickup">
                <div className="rw-pickup-head"><strong>{tracked.id}</strong><span className="rw-status is-accepted">{tracked.statusLabel}</span></div>
                <p>{tracked.needLabel} · {tracked.peopleCount} person(s) · Area: {tracked.areaHint}</p>
                <ol className="cz-steps">
                  {['Reported', 'Dispatched', 'Delivered', 'Proof verified'].map((label, i) => {
                    const order = ['REPORTED', 'DISPATCHED', 'DELIVERED', 'PROOF_VERIFIED'];
                    const done = order.indexOf(tracked.status) >= i;
                    return <li key={label} className={done ? 'is-done' : ''}>{done ? '✅' : '○'} {label}</li>;
                  })}
                </ol>
                {tracked.proofVerified && <p>Proof verified ({tracked.proofMethod}). Help reached the person — with evidence.</p>}
              </article>
            )}
          </section>
        )}

        {tab === 'transparency' && <TransparencyStats reports={reports} />}
      </main>
    </div>
  );
}
