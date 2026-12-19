import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import './workspace.css';
import './auth.css';
import { ROLES, can, workspaceCodeFromName } from './auth.js';
import { EmptyGuide, TourCards } from './Guide.jsx';
import {
  AID_CATEGORIES,
  PICKUP_STATUS,
  WORKSPACE_STORAGE_KEY,
  addVolunteer,
  createPickup,
  emptyWorkspaceState,
  generatePickupCode,
  offerPickup,
  parseStoredState,
  respondToOffer,
  verifyHandoff,
  volunteerOfferView,
} from './workspace.js';
import { HistoryList } from './RecordsPanel.jsx';
import { ProofCapture } from './CitizenReport.jsx';
import {
  buildProof, completeReportWithProof, loadCitizenReports, saveCitizenReports,
} from './citizen.js';
import {
  buildDatabase, queueRecordsForSync, recordsForDonor, recordsForVolunteer,
  recordsFromState, saveDatabase,
} from './records.js';

const VolunteerPickupMap = lazy(
  () => import('./PickupMap.jsx').then((m) => ({ default: m.VolunteerPickupMap })),
);
const MapFallback = () => <p className="rw-map-note">Loading map…</p>;

function loadState() {
  try {
    return parseStoredState(window.localStorage.getItem(WORKSPACE_STORAGE_KEY));
  } catch {
    return emptyWorkspaceState();
  }
}

function saveState(state, session = null) {
  try {
    if (state.workspace) {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
      // Keep the structured records database + sync queue current.
      saveDatabase(buildDatabase(state, { session }));
      queueRecordsForSync(recordsFromState(state));
    }
  } catch { /* storage blocked: this visit still works */ }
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

// Header session controls, shared by every signed-in home: who you are,
// switch role, and log out.
export function SessionBar({ session, onSwitchRole, onLogout }) {
  if (!session) return null;
  const meta = ROLES[session.role];
  return (
    <span className="lb-session-bar">
      <span className={`lb-session-chip is-${meta.tone}`}>
        {meta.icon} {session.name} · {meta.label}
        {session.demo && <small>Demo</small>}
      </span>
      <button type="button" className="rw-btn rw-btn-ghost rw-btn-small" onClick={onSwitchRole}>
        Switch role
      </button>
      <button type="button" className="rw-btn rw-btn-ghost rw-btn-small" onClick={onLogout}>
        Log out
      </button>
    </span>
  );
}

function RoleShell({ session, title, subtitle, onSwitchRole, onLogout, onBackToLanding, children }) {
  const meta = ROLES[session.role];
  return (
    <div className="rw-shell">
      <header className="rw-topbar">
        <button type="button" className="rw-brand" onClick={onBackToLanding}>← Last Bundle</button>
        <SessionBar session={session} onSwitchRole={onSwitchRole} onLogout={onLogout} />
      </header>
      <main className="rw-main">
        <section className="rw-hero">
          <div className="rw-hero-copy lb-role-home-hero">
            <p className="rw-hero-eyebrow">{meta.icon} {meta.label} home{session.demo ? ' · Demo account' : ''}</p>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
        </section>
        <TourCards />
        {children}
      </main>
    </div>
  );
}

function WorkspaceCodeNote({ session, state }) {
  if (!state.workspace) return null;
  const deviceCode = workspaceCodeFromName(state.workspace.organisation);
  if (deviceCode === session.workspaceCode) return null;
  return (
    <p className="rw-notice is-err" role="status">
      You joined with workspace code {session.workspaceCode}, but this device holds
      {' '}{state.workspace.organisation} (code {deviceCode}). In production your
      coordinator confirms the code; in this demo you are viewing this device's workspace.
    </p>
  );
}

function NoWorkspaceGuide({ session, onSwitchRole }) {
  return (
    <section className="rw-card">
      <h2>One step first</h2>
      <EmptyGuide
        icon="🧭"
        title="No workspace on this device yet"
        text={`Your coordinator creates the workspace first, then shares the workspace code (${session.workspaceCode}). Log in once as the Coordinator on this device, or use a Demo login to see sample pickups right away.`}
        actionLabel="Switch role / Demo login →"
        onAction={onSwitchRole}
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Volunteer home: my offers (accept / decline), my accepted pickups (exact
// address + code + complete), and open pickups I can take.
// ---------------------------------------------------------------------------
export function VolunteerHome({ session, onSwitchRole, onLogout, onBackToLanding }) {
  const [state, setState] = useState(loadState);
  const [notice, setNotice] = useState(null);
  const [openMaps, setOpenMaps] = useState({});
  const [proofDraft, setProofDraft] = useState({});

  // Make sure the signed-in volunteer is on the roster so offers can be
  // addressed to them. Demo Priya is seeded; a new volunteer is added once.
  useEffect(() => {
    if (!state.workspace) return;
    const exists = state.volunteers.some(
      (v) => v.name.toLowerCase() === session.name.toLowerCase(),
    );
    if (exists) return;
    const phone = /^[+\d]/.test(session.contact) ? session.contact : '';
    const result = addVolunteer(state, { name: session.name, phone }, newId('vol'));
    if (result.ok) {
      setState(result.state);
      saveState(result.state, session);
    }
    // Runs when the workspace first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(state.workspace)]);

  const me = state.volunteers.find(
    (v) => v.name.toLowerCase() === session.name.toLowerCase(),
  ) || null;

  function apply(result, successMessage) {
    if (!result.ok) {
      setNotice({ tone: 'err', text: result.error });
      return false;
    }
    setState(result.state);
    saveState(result.state, session);
    setNotice({ tone: 'ok', text: successMessage });
    return true;
  }

  const myOffers = me
    ? state.pickups.filter(
      (p) => p.offeredVolunteerId === me.id && p.status === PICKUP_STATUS.AWAITING_ACCEPTANCE,
    )
    : [];
  const myAccepted = me
    ? state.pickups.filter(
      (p) => p.assignedVolunteerId === me.id && p.status === PICKUP_STATUS.ACCEPTED,
    )
    : [];
  const myDone = me
    ? state.pickups.filter(
      (p) => p.assignedVolunteerId === me.id && p.status === PICKUP_STATUS.COMPLETED,
    )
    : [];
  const openPickups = state.pickups.filter(
    (p) => p.status === PICKUP_STATUS.READY || p.status === PICKUP_STATUS.NEEDS_ATTENTION,
  );

  function acceptOffer(pickup) {
    apply(
      respondToOffer(state, pickup.id, me.id, true, generatePickupCode()),
      'Accepted! The exact address and your pickup code are now shown below.',
    );
  }

  function declineOffer(pickup) {
    apply(
      respondToOffer(state, pickup.id, me.id, false),
      'Offer declined. The coordinator can send it to a backup volunteer.',
    );
  }

  function takeOpenPickup(pickup) {
    const offered = offerPickup(state, pickup.id, me.id);
    if (!offered.ok) {
      setNotice({ tone: 'err', text: offered.error });
      return;
    }
    apply(
      respondToOffer(offered.state, pickup.id, me.id, true, generatePickupCode()),
      'Pickup accepted! The exact address and your pickup code are now shown below.',
    );
  }

  function completeHandoff(pickup) {
    const draft = proofDraft[pickup.id] || {};
    const reports = loadCitizenReports();
    const report = pickup.reportId ? reports.find((r) => r.id === pickup.reportId) : null;
    const proof = buildProof(draft, { expectedBeneficiaryCode: report?.beneficiaryCode || null });
    if (proof.beneficiaryCodeMismatch) {
      setNotice({ tone: 'err', text: 'Beneficiary code does not match. Check the code and try again.' });
      return;
    }
    if (!window.confirm('Complete this delivery exactly once (1 / 1) with the proof captured above?')) return;
    const result = verifyHandoff(state, pickup.id, pickup.activeCode, Date.now(), proof);
    if (!apply(result, proof.verified
      ? 'Delivery complete — Proof of Delivery verified (1 / 1). Thank you!'
      : 'Handoff complete — proof recorded (1 / 1). Thank you!')) return;
    if (report) {
      const done = completeReportWithProof(reports, report.id, proof, { volunteerName: session.name });
      if (done.ok) saveCitizenReports(done.reports);
    }
  }

  const mapToggle = (pickup, accepted, defaultOpen = false) => {
    const open = openMaps[pickup.id] ?? defaultOpen;
    return (
      <>
        <div className="rw-actions lb-map-toggle-row">
          <button
            type="button" className="rw-btn rw-btn-small"
            onClick={() => setOpenMaps({ ...openMaps, [pickup.id]: !open })}
          >
            {open ? 'Hide map' : accepted ? 'Show exact map pin' : 'Show approximate area map'}
          </button>
        </div>
        {open && (
          <Suspense fallback={<MapFallback />}>
            <VolunteerPickupMap pickup={pickup} accepted={accepted} />
          </Suspense>
        )}
      </>
    );
  };

  return (
    <RoleShell
      session={session}
      title={`Hello, ${session.name}.`}
      subtitle="Offers show only the area. Accept one, and the exact address and pickup code appear here — only for you."
      onSwitchRole={onSwitchRole} onLogout={onLogout} onBackToLanding={onBackToLanding}
    >
      {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
      <WorkspaceCodeNote session={session} state={state} />
      {!state.workspace ? (
        <NoWorkspaceGuide session={session} onSwitchRole={onSwitchRole} />
      ) : (
        <>
          <section className="rw-card" aria-label="My offers">
            <h2>🤝 Offers for you ({myOffers.length})</h2>
            <p className="rw-muted">
              The coordinator sent these to you. The exact address is hidden
              until you accept — that keeps the donor safe.
            </p>
            {myOffers.length === 0 && (
              <EmptyGuide
                icon="📭"
                title="No offers for you right now"
                text="When the coordinator sends you an offer, it appears here. You can also take an open pickup below."
              />
            )}
            {myOffers.map((pickup) => {
              const view = volunteerOfferView(pickup);
              return (
                <article key={pickup.id} className="rw-pickup">
                  <div className="rw-pickup-head">
                    <strong>{view.itemName}</strong>
                    <span className="rw-status is-awaiting">Offer received</span>
                  </div>
                  <p>{view.quantity} {view.unit} · {view.category}</p>
                  <p className="rw-meta">📍 Area: {view.areaHint} <span className="rw-muted">(exact address after acceptance)</span></p>
                  <p className="rw-meta">⏰ Deadline: {formatDeadline(view.deadlineAt)}</p>
                  {mapToggle(pickup, false, true)}
                  <div className="rw-actions">
                    <button type="button" className="rw-btn rw-btn-primary" onClick={() => acceptOffer(pickup)}>
                      Accept — show exact address
                    </button>
                    <button type="button" className="rw-btn rw-btn-ghost" onClick={() => declineOffer(pickup)}>
                      Decline
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="rw-card" aria-label="My accepted pickups" style={{ marginTop: 18 }}>
            <h2>✅ My pickups ({myAccepted.length})</h2>
            <p className="rw-muted">
              Go to the exact address, collect the items, and give your code
              to the coordinator at handoff.
            </p>
            {myAccepted.length === 0 && (
              <EmptyGuide
                icon="🧺"
                title="No accepted pickups yet"
                text="Accept an offer above, or take an open pickup below. Your exact address and code will appear here."
              />
            )}
            {myAccepted.map((pickup) => (
              <article key={pickup.id} className="rw-pickup is-accepted">
                <div className="rw-pickup-head">
                  <strong>{pickup.itemName}</strong>
                  <span className="rw-status is-accepted">Accepted</span>
                </div>
                <p>{pickup.quantity} {pickup.unit} · {pickup.category}</p>
                <p className="rw-meta">📍 Exact address: <strong>{pickup.pickupAddress}</strong></p>
                {pickup.instructions && <p>Instructions: {pickup.instructions}</p>}
                <p className="rw-meta">⏰ Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                {mapToggle(pickup, true, true)}
                <p className="rw-code">Pickup code: <strong>{pickup.activeCode}</strong></p>
                <p className="rw-muted">Give this code to the coordinator at handoff. Do not share it with anyone else.</p>
                {pickup.reportId && <p className="rw-meta">📍 Citizen report: {pickup.reportId} — deliver to the person, then capture proof.</p>}
                <ProofCapture
                  value={proofDraft[pickup.id] || {}}
                  onChange={(next) => setProofDraft({ ...proofDraft, [pickup.id]: next })}
                  showBeneficiaryCode={Boolean(pickup.reportId)}
                />
                <div className="rw-actions">
                  <button type="button" className="rw-btn rw-btn-primary" onClick={() => completeHandoff(pickup)}>
                    Complete delivery with proof
                  </button>
                </div>
              </article>
            ))}
            {myDone.length > 0 && (
              <p className="rw-muted" style={{ marginTop: 12 }}>
                Completed by you: {myDone.map((p) => p.itemName).join(', ')} — proof saved (1 / 1 each). 🎉
              </p>
            )}
          </section>

          <HistoryList title="My order history" records={recordsForVolunteer(state, session.name)} />
          <section className="rw-card" aria-label="Open pickups" style={{ marginTop: 18 }}>
            <h2>🌱 Open pickups you can take ({openPickups.length})</h2>
            <p className="rw-muted">
              Nobody has taken these yet. The map shows the approximate area
              only — accept to see the exact address.
            </p>
            {openPickups.length === 0 && (
              <EmptyGuide
                icon="🌤️"
                title="No open pickups"
                text="Every pickup is covered right now. New pickups from the coordinator or donors will appear here."
              />
            )}
            {openPickups.map((pickup) => {
              const view = volunteerOfferView(pickup);
              return (
                <article key={pickup.id} className="rw-pickup">
                  <div className="rw-pickup-head">
                    <strong>{view.itemName}</strong>
                    <span className="rw-status is-ready">Volunteer needed</span>
                  </div>
                  <p>{view.quantity} {view.unit} · {view.category}</p>
                  <p className="rw-meta">📍 Area: {view.areaHint}</p>
                  <p className="rw-meta">⏰ Deadline: {formatDeadline(view.deadlineAt)}</p>
                  {mapToggle(pickup, false)}
                  <div className="rw-actions">
                    <button
                      type="button" className="rw-btn rw-btn-primary"
                      disabled={!me || !can(session.role, 'acceptOffer')}
                      onClick={() => takeOpenPickup(pickup)}
                    >
                      I can take this pickup
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
    </RoleShell>
  );
}

// ---------------------------------------------------------------------------
// Donor home: request a donation pickup and track it to handoff.
// ---------------------------------------------------------------------------
const DONOR_STATUS = {
  READY: { label: 'Waiting for a volunteer', step: 1 },
  NEEDS_ATTENTION: { label: 'Finding a backup volunteer', step: 1 },
  AWAITING_ACCEPTANCE: { label: 'Offer sent to a volunteer', step: 2 },
  ACCEPTED: { label: 'Volunteer accepted — on the way', step: 3 },
  COMPLETED: { label: 'Handoff complete — proof saved', step: 4 },
};
const DONOR_STEPS = ['Request sent', 'Volunteer offered', 'Volunteer accepted', 'Handoff complete'];

export function DonorHome({ session, onSwitchRole, onLogout, onBackToLanding }) {
  const [state, setState] = useState(loadState);
  const [notice, setNotice] = useState(null);
  const defaultDeadline = useMemo(() => {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }, []);
  const [form, setForm] = useState({
    category: 'Winter Essentials', itemName: '', quantity: 5, unit: 'items',
    areaHint: '', pickupAddress: '', instructions: '', deadlineAt: defaultDeadline,
  });

  const myDonations = state.pickups.filter(
    (p) => (p.donorContact && p.donorContact.toLowerCase() === session.contact.toLowerCase())
      || (p.donorName && p.donorName.toLowerCase() === session.name.toLowerCase()),
  );

  function handleRequest(event) {
    event.preventDefault();
    if (!can(session.role, 'createDonationRequest')) return;
    const result = createPickup(state, {
      ...form,
      donorName: session.name,
      donorContact: session.contact,
      source: 'donor-request',
    }, newId('pickup'));
    if (!result.ok) {
      setNotice({ tone: 'err', text: result.error });
      return;
    }
    setState(result.state);
    saveState(result.state, session);
    setNotice({
      tone: 'ok',
      text: 'Request sent! The coordinator will offer it to a volunteer. Your exact address stays hidden until a volunteer accepts.',
    });
    setForm({ ...form, itemName: '', areaHint: '', pickupAddress: '', instructions: '' });
  }

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <RoleShell
      session={session}
      title={`Thank you, ${session.name}.`}
      subtitle="Tell us what you are giving and where to collect it. A volunteer accepts first — only then do they see your exact address."
      onSwitchRole={onSwitchRole} onLogout={onLogout} onBackToLanding={onBackToLanding}
    >
      {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
      <WorkspaceCodeNote session={session} state={state} />
      {!state.workspace ? (
        <NoWorkspaceGuide session={session} onSwitchRole={onSwitchRole} />
      ) : (
        <div className="rw-grid">
          <div className="rw-col">
            <section className="rw-card" aria-label="Request a donation pickup">
              <h2>🎁 Request a pickup</h2>
              <p className="rw-muted">
                Workspace: {state.workspace.organisation} · code {session.workspaceCode}.
                Your exact address is shown only to the volunteer who accepts.
              </p>
              <form className="rw-form" onSubmit={handleRequest}>
                <label>
                  Category
                  <select value={form.category} onChange={set('category')}>
                    {AID_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>
                  What are you giving?
                  <input value={form.itemName} onChange={set('itemName')} placeholder="e.g. Blanket Bundle" required />
                </label>
                <div className="rw-form-row">
                  <label>
                    Quantity
                    <input type="number" min="1" max="10000" value={form.quantity} onChange={set('quantity')} required />
                  </label>
                  <label>
                    Unit
                    <input value={form.unit} onChange={set('unit')} placeholder="blankets / kits / boxes" />
                  </label>
                </div>
                <label>
                  Area (shown to volunteers first)
                  <input value={form.areaHint} onChange={set('areaHint')} placeholder="e.g. Near Anna Nagar" required />
                </label>
                <label>
                  Exact pickup address — private until acceptance
                  <input value={form.pickupAddress} onChange={set('pickupAddress')} placeholder="Door no, street, landmark" required />
                </label>
                <label>
                  Instructions (optional)
                  <input value={form.instructions} onChange={set('instructions')} placeholder="e.g. Call at the gate" />
                </label>
                <label>
                  Collect by
                  <input type="datetime-local" value={form.deadlineAt} onChange={set('deadlineAt')} required />
                </label>
                <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">
                  Send pickup request →
                </button>
              </form>
            </section>
          </div>
          <div className="rw-col">
            <section className="rw-card" aria-label="My donations">
              <h2>🧾 My donations ({myDonations.length})</h2>
              <p className="rw-muted">Track each donation from request to handoff proof.</p>
              {myDonations.length === 0 && (
                <EmptyGuide
                  icon="🎁"
                  title="No donations yet"
                  text="Fill the form and send your first pickup request. It will appear here so you can track it."
                />
              )}
              {myDonations.map((pickup) => {
                const status = DONOR_STATUS[pickup.status] || DONOR_STATUS.READY;
                const volunteer = state.volunteers.find((v) => v.id === pickup.assignedVolunteerId);
                return (
                  <article key={pickup.id} className="rw-pickup">
                    <div className="rw-pickup-head">
                      <strong>{pickup.itemName}</strong>
                      <span className="rw-status">{status.label}</span>
                    </div>
                    <p>{pickup.quantity} {pickup.unit} · {pickup.category} · {pickup.areaHint}</p>
                    <p className="rw-meta">⏰ Collect by: {formatDeadline(pickup.deadlineAt)}</p>
                    {volunteer && pickup.status !== PICKUP_STATUS.COMPLETED && (
                      <p className="rw-meta">🤝 Volunteer: {volunteer.name}</p>
                    )}
                    <ol className="lb-status-steps" aria-label={`Progress: ${status.label}`}>
                      {DONOR_STEPS.map((label, index) => (
                        <li
                          key={label}
                          className={index + 1 < status.step ? 'is-done' : index + 1 === status.step ? 'is-now' : ''}
                        >
                          {index + 1 < status.step ? '✓ ' : ''}{label}
                        </li>
                      ))}
                    </ol>
                    {pickup.status === PICKUP_STATUS.COMPLETED && (
                      <p className="rw-muted">Completed exactly once (1 / 1). The coordinator holds the receipt and audit proof. Thank you! 🎉</p>
                    )}
                  </article>
                );
              })}
            </section>
            <HistoryList title="My donation history" records={recordsForDonor(state, session.name)} />
          </div>
        </div>
      )}
    </RoleShell>
  );
}
