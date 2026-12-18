import React, { useEffect, useMemo, useRef, useState } from 'react';
import './workspace.css';
import {
  AID_CATEGORIES,
  PICKUP_STATUS,
  WORKSPACE_STORAGE_KEY,
  addVolunteer,
  createPickup,
  createWorkspace,
  emptyWorkspaceState,
  generatePickupCode,
  inviteMessage,
  markMissedCheckIn,
  offerPickup,
  parseStoredState,
  pickupsToCsv,
  receiptText,
  removeVolunteer,
  respondToOffer,
  verifyHandoff,
  volunteerOfferView,
  workspaceStats,
} from './workspace.js';

const STATUS_LABELS = {
  READY: 'Ready · Volunteer thevai',
  AWAITING_ACCEPTANCE: 'Awaiting acceptance',
  ACCEPTED: 'Accepted · Address revealed',
  NEEDS_ATTENTION: 'Needs attention',
  COMPLETED: 'Completed · 1 / 1',
};

function loadState() {
  try {
    return parseStoredState(window.localStorage.getItem(WORKSPACE_STORAGE_KEY));
  } catch {
    return emptyWorkspaceState();
  }
}

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatDeadline(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
}

function downloadText(filename, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function RealWorkspace({ onOpenDemo, onBackToLanding }) {
  const [state, setState] = useState(loadState);
  const [tab, setTab] = useState('coordinator');
  const [notice, setNotice] = useState(null);
  const [onboard, setOnboard] = useState({ organisation: '', coordinator: '', city: '' });
  const [volunteerForm, setVolunteerForm] = useState({ name: '', phone: '' });
  const [actingVolunteerId, setActingVolunteerId] = useState('');
  const [offerChoice, setOfferChoice] = useState({});
  const [codeEntry, setCodeEntry] = useState({});
  const pickupFormRef = useRef(null);
  const itemInputRef = useRef(null);

  const defaultDeadline = useMemo(() => {
    const date = new Date(Date.now() + 3 * 60 * 60 * 1000);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }, []);
  const [pickupForm, setPickupForm] = useState({
    category: 'Winter Essentials',
    itemName: '',
    quantity: 12,
    unit: 'blankets',
    areaHint: '',
    pickupAddress: '',
    instructions: '',
    neededBy: '',
    deadlineAt: defaultDeadline,
  });

  useEffect(() => {
    try {
      if (state.workspace) {
        window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Storage full/blocked: desk still works for this session.
    }
  }, [state]);

  const stats = workspaceStats(state);
  const volunteerName = (id) => state.volunteers.find((v) => v.id === id)?.name || '—';
  const actingVolunteer = state.volunteers.find((v) => v.id === actingVolunteerId) || null;

  function apply(result, successMessage) {
    if (!result.ok) {
      setNotice({ tone: 'err', text: result.error });
      return false;
    }
    setState(result.state);
    setNotice({ tone: 'ok', text: successMessage });
    return true;
  }

  function handleOnboard(e) {
    e.preventDefault();
    const result = createWorkspace(onboard);
    if (!result.ok) {
      setNotice({ tone: 'err', text: result.error });
      return;
    }
    setState(result.state);
    setNotice({ tone: 'ok', text: `Workspace ready, ${result.state.workspace.coordinator}! First volunteer add pannunga, apram pickup create pannunga.` });
  }

  function resetWorkspace() {
    const org = state.workspace?.organisation || 'workspace';
    if (!window.confirm(`"${org}" workspace, pickups, volunteers ellame indha device-la irundhu delete aagum. Confirm pannava?`)) return;
    try {
      window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch { /* ignore */ }
    setState(emptyWorkspaceState());
    setTab('coordinator');
    setNotice({ tone: 'ok', text: 'Workspace reset aayiduchu. Pudhu workspace create pannalam.' });
  }

  function handleAddVolunteer(e) {
    e.preventDefault();
    const result = addVolunteer(state, volunteerForm, newId('vol'));
    if (apply(result, `${volunteerForm.name.trim()} roster-la add aayitaanga.`)) {
      setVolunteerForm({ name: '', phone: '' });
    }
  }

  async function copyInvite(volunteer) {
    const text = inviteMessage(state.workspace, volunteer?.name, `${window.location.origin}${window.location.pathname}#app`);
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ tone: 'ok', text: 'Invite message copy aayiduchu — WhatsApp-la paste pannunga.' });
    } catch {
      window.prompt('Invite message copy pannunga:', text);
    }
  }

  function handleCreatePickup(e) {
    e.preventDefault();
    const result = createPickup(state, pickupForm, newId('pickup'));
    if (apply(result, `Pickup create aayiduchu: ${pickupForm.itemName.trim()}. Exact address private-ah irukum, accept pannina volunteer-ku mattum theriyum.`)) {
      setPickupForm((form) => ({
        ...form, itemName: '', areaHint: '', pickupAddress: '', instructions: '', neededBy: '',
      }));
    }
  }

  function focusPickupForm() {
    pickupFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => itemInputRef.current?.focus(), 350);
  }

  function handleOffer(pickup) {
    const volunteerId = offerChoice[pickup.id] || '';
    const result = offerPickup(state, pickup.id, volunteerId);
    apply(result, `Offer ${volunteerName(volunteerId)}-ku anupiyaachu. Avanga accept pannina dhaan exact address theriyum.`);
  }

  function handleRespond(pickup, accept) {
    const code = accept ? generatePickupCode() : null;
    const result = respondToOffer(state, pickup.id, actingVolunteerId, accept, code);
    apply(
      result,
      accept
        ? `Accept panniyaachu. Exact address keezha theriyum; pickup code: ${code}. Coordinator kitta handoff apo indha code sollunga.`
        : 'Offer decline panniyaachu. Coordinator vera backup-ku offer pannuvaanga.',
    );
  }

  function handleVerify(pickup) {
    const result = verifyHandoff(state, pickup.id, codeEntry[pickup.id] || '');
    if (!result.ok) {
      setNotice({ tone: 'err', text: result.error });
      return;
    }
    setState(result.state);
    setCodeEntry((entry) => ({ ...entry, [pickup.id]: '' }));
    setNotice({ tone: 'ok', text: `Handoff complete — 1 / 1. ${pickup.itemName} receipt download panna mudiyum.` });
  }

  if (!state.workspace) {
    return (
      <div className="rw-shell">
        <header className="rw-topbar">
          <button type="button" className="rw-brand" onClick={onBackToLanding}>← Last Bundle</button>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>Demo mode paakalam</button>
        </header>
        <main className="rw-onboard">
          <section className="rw-onboard-copy">
            <p className="rw-eyebrow">Real workspace · Unga NGO-ku</p>
            <h1>Unga winter aid pickups, orey desk-la.</h1>
            <p>
              Create your NGO workspace in one minute. Add volunteers, create real pickups,
              keep donor addresses hidden until a volunteer accepts, recover missed check-ins
              with a backup, and prove every handoff exactly once.
            </p>
            <ul className="rw-onboard-points">
              <li>Exact address accept pannina volunteer-ku mattum</li>
              <li>Missed check-in-na backup offer, old code automatic-ah revoke</li>
              <li>Receipt + CSV, code illama</li>
            </ul>
            <p className="rw-honest">
              Indha phase-la data indha device-laye save aagum (localStorage). Multi-device
              login (AWS + Cognito) next phase — demo data vera, unga real data vera.
            </p>
          </section>
          <form className="rw-card rw-onboard-form" onSubmit={handleOnboard}>
            <h2>Workspace create pannunga</h2>
            <label>
              Organisation / NGO name
              <input
                value={onboard.organisation}
                onChange={(e) => setOnboard({ ...onboard, organisation: e.target.value })}
                placeholder="e.g. Warm Hands Trust"
                autoComplete="organization"
                required
              />
            </label>
            <label>
              Coordinator name (unga peru)
              <input
                value={onboard.coordinator}
                onChange={(e) => setOnboard({ ...onboard, coordinator: e.target.value })}
                placeholder="e.g. Leo"
                autoComplete="name"
                required
              />
            </label>
            <label>
              City / area
              <input
                value={onboard.city}
                onChange={(e) => setOnboard({ ...onboard, city: e.target.value })}
                placeholder="e.g. Chennai"
                autoComplete="address-level2"
                required
              />
            </label>
            {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
            <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">
              Workspace start pannunga →
            </button>
            <button type="button" className="rw-btn rw-btn-ghost rw-btn-block" onClick={onOpenDemo}>
              First demo paakanum (synthetic data)
            </button>
          </form>
        </main>
      </div>
    );
  }

  const myOffers = actingVolunteer
    ? state.pickups.filter(
      (p) => p.offeredVolunteerId === actingVolunteer.id && p.status === PICKUP_STATUS.AWAITING_ACCEPTANCE,
    )
    : [];
  const myAccepted = actingVolunteer
    ? state.pickups.filter(
      (p) => p.assignedVolunteerId === actingVolunteer.id && p.status === PICKUP_STATUS.ACCEPTED,
    )
    : [];

  return (
    <div className="rw-shell">
      <header className="rw-topbar">
        <div className="rw-brand-static">
          <strong>Last Bundle</strong>
          <span>{state.workspace.organisation} · {state.workspace.city}</span>
        </div>
        <div className="rw-topbar-actions">
          <span className="rw-mode-pill">Real workspace</span>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>Demo mode</button>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onBackToLanding}>Home</button>
        </div>
      </header>

      <main className="rw-main">
        <section className="rw-hero">
          <div>
            <h1>Vanakkam, {state.workspace.coordinator} 👋</h1>
            <p>{state.workspace.organisation} coordinator desk — pickups, volunteers, handoff proof ellame inga.</p>
          </div>
          <div className="rw-stats" aria-label="Workspace summary">
            <div><strong>{stats.total}</strong><span>Pickups</span></div>
            <div><strong>{stats.needsAttention}</strong><span>Needs attention</span></div>
            <div><strong>{stats.inProgress}</strong><span>In progress</span></div>
            <div><strong>{stats.completed}</strong><span>Completed</span></div>
            <div><strong>{stats.volunteers}</strong><span>Volunteers</span></div>
          </div>
        </section>

        {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}

        <div className="rw-tabs" role="tablist" aria-label="Desk view">
          <button
            type="button" role="tab" aria-selected={tab === 'coordinator'}
            className={tab === 'coordinator' ? 'is-active' : ''}
            onClick={() => setTab('coordinator')}
          >
            Coordinator desk
          </button>
          <button
            type="button" role="tab" aria-selected={tab === 'volunteer'}
            className={tab === 'volunteer' ? 'is-active' : ''}
            onClick={() => setTab('volunteer')}
          >
            Volunteer view 📱
          </button>
        </div>

        {tab === 'volunteer' ? (
          <section className="rw-card">
            <h2>Volunteer view</h2>
            <p className="rw-muted">
              Neenga yaaru-nu select pannunga. Offer-la area mattum dhaan theriyum;
              accept pannina apram dhaan exact address + pickup code theriyum.
            </p>
            <label className="rw-field">
              Naan dhaan (I am)
              <select value={actingVolunteerId} onChange={(e) => setActingVolunteerId(e.target.value)}>
                <option value="">— Volunteer select pannunga —</option>
                {state.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            {state.volunteers.length === 0 && (
              <p className="rw-empty">Roster empty. Coordinator desk-la first volunteer add pannunga.</p>
            )}
            {actingVolunteer && myOffers.length === 0 && myAccepted.length === 0 && (
              <p className="rw-empty">{actingVolunteer.name}-ku ippo offer edhuvum illa. Coordinator offer anupina inga theriyum.</p>
            )}
            {myOffers.map((pickup) => {
              const view = volunteerOfferView(pickup);
              return (
                <article key={pickup.id} className="rw-pickup">
                  <div className="rw-pickup-head">
                    <strong>{view.itemName}</strong>
                    <span className="rw-status is-awaiting">Offer vandhiruku</span>
                  </div>
                  <p>{view.quantity} {view.unit} · {view.category}</p>
                  <p>📍 Area: {view.areaHint} <span className="rw-muted">(exact address accept pannina dhaan)</span></p>
                  {view.neededBy && <p>Needed by: {view.neededBy}</p>}
                  <p>⏰ Deadline: {formatDeadline(view.deadlineAt)}</p>
                  <div className="rw-actions">
                    <button type="button" className="rw-btn rw-btn-primary" onClick={() => handleRespond(pickup, true)}>
                      Accept pannuren
                    </button>
                    <button type="button" className="rw-btn rw-btn-ghost" onClick={() => handleRespond(pickup, false)}>
                      Mudiyaadhu (Decline)
                    </button>
                  </div>
                </article>
              );
            })}
            {myAccepted.map((pickup) => (
              <article key={pickup.id} className="rw-pickup is-accepted">
                <div className="rw-pickup-head">
                  <strong>{pickup.itemName}</strong>
                  <span className="rw-status is-accepted">Accepted</span>
                </div>
                <p>{pickup.quantity} {pickup.unit} · {pickup.category}</p>
                <p>📍 Exact address: <strong>{pickup.pickupAddress}</strong></p>
                {pickup.instructions && <p>Instructions: {pickup.instructions}</p>}
                <p>⏰ Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                <p className="rw-code">Pickup code: <strong>{pickup.activeCode}</strong></p>
                <p className="rw-muted">Handoff apo coordinator kitta indha code sollunga. Vera yaarkittayum share pannadhinga.</p>
              </article>
            ))}
          </section>
        ) : (
          <div className="rw-grid">
            <div className="rw-col">
              <section className="rw-card" ref={pickupFormRef}>
                <h2>Pickup create pannunga</h2>
                <p className="rw-muted">Exact address private. Area hint mattum dhaan offer-la theriyum.</p>
                <form className="rw-form" onSubmit={handleCreatePickup}>
                  <label>
                    Category
                    <select
                      value={pickupForm.category}
                      onChange={(e) => setPickupForm({ ...pickupForm, category: e.target.value })}
                    >
                      {AID_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label>
                    Items (enna collect pannanum?)
                    <input
                      ref={itemInputRef}
                      value={pickupForm.itemName}
                      onChange={(e) => setPickupForm({ ...pickupForm, itemName: e.target.value })}
                      placeholder="e.g. Blanket Bundle"
                      required
                    />
                  </label>
                  <div className="rw-form-row">
                    <label>
                      Quantity
                      <input
                        type="number" min="1" max="10000"
                        value={pickupForm.quantity}
                        onChange={(e) => setPickupForm({ ...pickupForm, quantity: e.target.value })}
                        required
                      />
                    </label>
                    <label>
                      Unit
                      <input
                        value={pickupForm.unit}
                        onChange={(e) => setPickupForm({ ...pickupForm, unit: e.target.value })}
                        placeholder="blankets / kits / boxes"
                      />
                    </label>
                  </div>
                  <label>
                    Area hint (volunteer-ku first theriyum)
                    <input
                      value={pickupForm.areaHint}
                      onChange={(e) => setPickupForm({ ...pickupForm, areaHint: e.target.value })}
                      placeholder="e.g. North zone, near bus stand"
                      required
                    />
                  </label>
                  <label>
                    Exact pickup address 🔒 (accept pannina dhaan theriyum)
                    <input
                      value={pickupForm.pickupAddress}
                      onChange={(e) => setPickupForm({ ...pickupForm, pickupAddress: e.target.value })}
                      placeholder="Door no, street, landmark"
                      required
                    />
                  </label>
                  <label>
                    Instructions (optional)
                    <input
                      value={pickupForm.instructions}
                      onChange={(e) => setPickupForm({ ...pickupForm, instructions: e.target.value })}
                      placeholder="e.g. Gate-la call pannunga"
                    />
                  </label>
                  <div className="rw-form-row">
                    <label>
                      Needed by (yaarukku?)
                      <input
                        value={pickupForm.neededBy}
                        onChange={(e) => setPickupForm({ ...pickupForm, neededBy: e.target.value })}
                        placeholder="e.g. Night shelter"
                      />
                    </label>
                    <label>
                      Deadline / closing time
                      <input
                        type="datetime-local"
                        value={pickupForm.deadlineAt}
                        onChange={(e) => setPickupForm({ ...pickupForm, deadlineAt: e.target.value })}
                        required
                      />
                    </label>
                  </div>
                  <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">
                    Pickup add pannunga
                  </button>
                </form>
              </section>

              <section className="rw-card">
                <h2>Volunteers · தன்னார்வலர்கள்</h2>
                <form className="rw-form" onSubmit={handleAddVolunteer}>
                  <div className="rw-form-row">
                    <label>
                      Name
                      <input
                        value={volunteerForm.name}
                        onChange={(e) => setVolunteerForm({ ...volunteerForm, name: e.target.value })}
                        placeholder="e.g. Maya"
                        required
                      />
                    </label>
                    <label>
                      Phone (optional)
                      <input
                        value={volunteerForm.phone}
                        onChange={(e) => setVolunteerForm({ ...volunteerForm, phone: e.target.value })}
                        placeholder="+91 ..."
                        inputMode="tel"
                      />
                    </label>
                  </div>
                  <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Volunteer add pannunga</button>
                </form>
                {state.volunteers.length === 0 ? (
                  <p className="rw-empty">Innum volunteer yaarum illa. First volunteer add pannunga, apram pickup offer anupalam.</p>
                ) : (
                  <ul className="rw-roster">
                    {state.volunteers.map((v) => (
                      <li key={v.id}>
                        <div>
                          <strong>{v.name}</strong>
                          {v.phone && <span>{v.phone}</span>}
                        </div>
                        <div className="rw-actions">
                          <button type="button" className="rw-btn rw-btn-small" onClick={() => copyInvite(v)}>
                            Invite copy
                          </button>
                          <button
                            type="button" className="rw-btn rw-btn-small rw-btn-danger-ghost"
                            onClick={() => apply(removeVolunteer(state, v.id), `${v.name} roster-la irundhu remove aayitaanga.`)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="rw-btn rw-btn-ghost rw-btn-block" onClick={() => copyInvite(null)}>
                  WhatsApp invite message copy pannunga
                </button>
              </section>
            </div>

            <section className="rw-card rw-col">
              <div className="rw-section-head">
                <h2>Pickups</h2>
                <button
                  type="button" className="rw-btn rw-btn-small"
                  disabled={state.pickups.length === 0}
                  onClick={() => downloadText('last-bundle-pickups.csv', pickupsToCsv(state), 'text/csv')}
                >
                  CSV download
                </button>
              </div>
              {state.pickups.length === 0 ? (
                <div className="rw-empty-state">
                  <p><strong>Innum pickup edhuvum illa.</strong></p>
                  <p>First real pickup create pannunga — blankets, jackets, food kits, edhuva irundhalum.</p>
                  <button type="button" className="rw-btn rw-btn-primary" onClick={focusPickupForm}>
                    First pickup create pannunga →
                  </button>
                  <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>
                    Illa, demo mode paakalam
                  </button>
                </div>
              ) : (
                state.pickups.map((pickup) => (
                  <article key={pickup.id} className="rw-pickup">
                    <div className="rw-pickup-head">
                      <strong>{pickup.itemName}</strong>
                      <span className={`rw-status is-${pickup.status.toLowerCase()}`}>
                        {STATUS_LABELS[pickup.status]}
                      </span>
                    </div>
                    <p>{pickup.quantity} {pickup.unit} · {pickup.category}</p>
                    <p>📍 Area: {pickup.areaHint}</p>
                    {pickup.neededBy && <p>Needed by: {pickup.neededBy}</p>}
                    <p>⏰ Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                    {pickup.status === PICKUP_STATUS.AWAITING_ACCEPTANCE && (
                      <p>Offer sent to <strong>{volunteerName(pickup.offeredVolunteerId)}</strong> — address innum hidden.</p>
                    )}
                    {pickup.status === PICKUP_STATUS.ACCEPTED && (
                      <p>Accepted by <strong>{volunteerName(pickup.assignedVolunteerId)}</strong> — address revealed (audit-la record aayiduchu).</p>
                    )}
                    {pickup.status === PICKUP_STATUS.COMPLETED && (
                      <p>Collected by <strong>{volunteerName(pickup.assignedVolunteerId)}</strong> · Completions: 1 / 1</p>
                    )}

                    {(pickup.status === PICKUP_STATUS.READY
                      || pickup.status === PICKUP_STATUS.NEEDS_ATTENTION
                      || pickup.status === PICKUP_STATUS.AWAITING_ACCEPTANCE) && (
                      <div className="rw-offer-row">
                        <select
                          aria-label="Offer volunteer select"
                          value={offerChoice[pickup.id] || ''}
                          onChange={(e) => setOfferChoice({ ...offerChoice, [pickup.id]: e.target.value })}
                        >
                          <option value="">— Backup / volunteer select —</option>
                          {state.volunteers
                            .filter((v) => v.id !== pickup.assignedVolunteerId)
                            .map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                        <button type="button" className="rw-btn rw-btn-primary" onClick={() => handleOffer(pickup)}>
                          Offer anupunga
                        </button>
                      </div>
                    )}

                    {pickup.status === PICKUP_STATUS.ACCEPTED && (
                      <>
                        <div className="rw-offer-row">
                          <input
                            aria-label="Pickup code"
                            value={codeEntry[pickup.id] || ''}
                            onChange={(e) => setCodeEntry({ ...codeEntry, [pickup.id]: e.target.value })}
                            placeholder="Volunteer code (P-...)"
                          />
                          <button type="button" className="rw-btn rw-btn-primary" onClick={() => handleVerify(pickup)}>
                            Handoff verify
                          </button>
                        </div>
                        <button
                          type="button" className="rw-btn rw-btn-ghost"
                          onClick={() => apply(
                            markMissedCheckIn(state, pickup.id),
                            'Missed check-in mark aayiduchu. Old code revoke aayiduchu — backup-ku offer anupunga.',
                          )}
                        >
                          Volunteer varala (Missed check-in)
                        </button>
                      </>
                    )}

                    {pickup.status === PICKUP_STATUS.NEEDS_ATTENTION && pickup.revokedCodes.length > 0 && (
                      <div className="rw-offer-row">
                        <input
                          aria-label="Old pickup code test"
                          value={codeEntry[pickup.id] || ''}
                          onChange={(e) => setCodeEntry({ ...codeEntry, [pickup.id]: e.target.value })}
                          placeholder="Old code try pannunga (reject aagum)"
                        />
                        <button type="button" className="rw-btn" onClick={() => handleVerify(pickup)}>
                          Verify
                        </button>
                      </div>
                    )}

                    {pickup.status === PICKUP_STATUS.COMPLETED && (
                      <div className="rw-actions">
                        <button
                          type="button" className="rw-btn"
                          onClick={() => {
                            const text = receiptText(state, pickup);
                            if (text) downloadText(`last-bundle-${pickup.id}-receipt.txt`, text);
                          }}
                        >
                          Receipt download
                        </button>
                        <button type="button" className="rw-btn rw-btn-ghost" onClick={() => handleVerify(pickup)}>
                          Duplicate try pannunga (block aagum)
                        </button>
                      </div>
                    )}

                    <details className="rw-audit">
                      <summary>Audit trail ({pickup.audit?.length || 0})</summary>
                      <ul>
                        {(pickup.audit || []).map((event, index) => (
                          <li key={`${event.type}-${event.at}-${index}`}>
                            {event.type} · {event.by} · {formatDeadline(event.at)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </article>
                ))
              )}
            </section>
          </div>
        )}

        <footer className="rw-footer">
          <p>
            Data indha device-laye save aagudhu. Vera phone-la use panna AWS deploy + login
            (next phase) thevai. Demo mode synthetic data mattum — unga real pickups touch aagadhu.
          </p>
          <button type="button" className="rw-btn rw-btn-danger-ghost" onClick={resetWorkspace}>
            Workspace reset / delete
          </button>
        </footer>
      </main>
    </div>
  );
}
