import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import './workspace.css';
import {
  AID_CATEGORIES,
  PICKUP_STATUS,
  WORKSPACE_STORAGE_KEY,
  addVolunteer,
  atRiskPickups,
  createPickup,
  createWorkspace,
  emptyWorkspaceState,
  generatePickupCode,
  inviteMessage,
  markMissedCheckIn,
  offerPickup,
  parseStoredState,
  pickupShareMessage,
  pickupUrgency,
  pickupsToCsv,
  proofPackSummary,
  receiptText,
  removeVolunteer,
  respondToOffer,
  verifyHandoff,
  volunteerOfferView,
  workspaceStats,
  SHIFT_STATUS,
  assignShiftVolunteer,
  checkInDuePickups,
  clearWorkspaceLock,
  createShift,
  exportWorkspaceBackup,
  filterPickups,
  hashPasscode,
  removeShift,
  setShiftStatus,
  setWorkspaceLock,
  unassignShiftVolunteer,
  validatePasscode,
  validateWorkspaceBackup,
  verifyPasscode,
} from './workspace.js';
// Leaflet is heavy; load the map components (and Leaflet) on demand so the
// landing page bundle stays light.
const DeskMap = lazy(() => import('./PickupMap.jsx').then((m) => ({ default: m.DeskMap })));
const PinPicker = lazy(() => import('./PickupMap.jsx').then((m) => ({ default: m.PinPicker })));
const VolunteerPickupMap = lazy(() => import('./PickupMap.jsx').then((m) => ({ default: m.VolunteerPickupMap })));
const MapFallback = () => <p className="rw-map-note">Loading map…</p>;
import {
  approximateDistanceKm,
  formatDistance,
  haversineKm,
  pickupCoordinates,
} from './geo.js';
import {
  API_STATUS,
  checkApiHealth,
  describeApiStatus,
  loadApiConfig,
  saveApiConfig,
  syncPickupsToApi,
  syncRecordsToApi,
} from './api.js';
import { RecordsPanel } from './RecordsPanel.jsx';
import {
  buildDatabase, clearSyncQueue, queueRecordsForSync, recordsFromState, saveDatabase,
} from './records.js';
import { workspaceCodeFromName } from './auth.js';
import { TourCards } from './Guide.jsx';
import { SessionBar } from './RoleHome.jsx';
import {
  REPORT_STATUS, REPORT_STATUS_LABELS, dispatchReport, loadCitizenReports,
  reportToPickupInput, saveCitizenReports, transparencyStats,
} from './citizen.js';

const STATUS_LABELS = {
  READY: 'Ready · Volunteer needed',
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

const Icon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ShieldIcon = () => <Icon d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />;
const EyeIcon = () => <Icon d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />;
const ClockIcon = () => <Icon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2" />;
const PinIcon = () => <Icon d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />;
const BoltIcon = () => <Icon d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />;
const CheckIcon = () => <Icon d="M4 12.5l5 5L20 6.5" />;
const ShareIcon = () => <Icon d="M12 3v12 M7 8l5-5 5 5 M5 15v6h14v-6" />;

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function BundleArt() {
  return (
    <svg className="rw-bundle-art" viewBox="0 0 220 130" aria-hidden="true">
      <rect x="30" y="78" width="160" height="34" rx="12" fill="#B45309" />
      <rect x="42" y="50" width="136" height="34" rx="12" fill="#1D5C3E" />
      <rect x="54" y="24" width="112" height="32" rx="12" fill="#E9DFC8" />
      <path d="M54 40h112M42 67h136M30 95h160" stroke="rgba(20,68,45,.25)" strokeWidth="3" />
      <rect x="150" y="14" width="34" height="44" rx="5" fill="#FFFDF8" stroke="#CBBFA2" transform="rotate(10 167 36)" />
      <text x="167" y="36" textAnchor="middle" fontSize="15" fontWeight="600" fill="#14442D" transform="rotate(10 167 36)">12</text>
      <text x="167" y="49" textAnchor="middle" fontSize="7" letterSpacing="1" fill="#4E5E55" transform="rotate(10 167 36)">BLANKETS</text>
      <circle cx="34" cy="26" r="3" fill="#F5C97B" />
      <circle cx="196" cy="84" r="3" fill="#F5C97B" />
      <path d="M186 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#F5C97B" />
    </svg>
  );
}

function PrivacyShield({ pickup }) {
  const revealed = pickup.status === PICKUP_STATUS.ACCEPTED
    || pickup.status === PICKUP_STATUS.COMPLETED;
  return (
    <span className={`rw-shield ${revealed ? 'is-revealed' : 'is-hidden'}`}>
      {revealed ? <EyeIcon /> : <ShieldIcon />}
      {revealed ? 'Address revealed · audit record' : 'Privacy shield · address hidden'}
    </span>
  );
}

function CountdownChip({ pickup, now }) {
  const urgency = pickupUrgency(pickup, now);
  return (
    <span className={`rw-countdown is-${urgency.level}`}>
      <ClockIcon /> {urgency.label}
    </span>
  );
}

export default function RealWorkspace({ onOpenDemo, onBackToLanding, session, onSwitchRole, onLogout }) {
  const [state, setState] = useState(loadState);
  const [tab, setTab] = useState('coordinator');
  const [notice, setNotice] = useState(null);
  const [onboard, setOnboard] = useState(() => (session?.role === 'coordinator'
    ? { organisation: session.workspaceName || '', coordinator: session.name || '', city: session.city || '' }
    : { organisation: '', coordinator: '', city: '' }));
  const [volunteerForm, setVolunteerForm] = useState({ name: '', phone: '' });
  const [actingVolunteerId, setActingVolunteerId] = useState('');
  const [offerChoice, setOfferChoice] = useState({});
  const [codeEntry, setCodeEntry] = useState({});
  const [now, setNow] = useState(Date.now());
  const [unlocked, setUnlocked] = useState(false);
  const [lockEntry, setLockEntry] = useState('');
  const [passcodeForm, setPasscodeForm] = useState('');
  const [filters, setFilters] = useState({ query: '', status: 'ALL', category: 'ALL', sort: 'deadline' });
  const [shiftForm, setShiftForm] = useState({ title: '', role: 'Packing', date: '', start: '10:00', end: '13:00', locationArea: '', slots: 2, volunteerId: '' });
  const [shiftAssign, setShiftAssign] = useState({});
  const [showDeskMap, setShowDeskMap] = useState(true);
  const [selectedPickupId, setSelectedPickupId] = useState('');
  const [myLocation, setMyLocation] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [apiForm, setApiForm] = useState(() => loadApiConfig());
  const [apiStatus, setApiStatus] = useState(
    () => (loadApiConfig().baseUrl ? API_STATUS.CONFIGURED : API_STATUS.LOCAL),
  );
  const [apiBusy, setApiBusy] = useState(false);
  const [apiMessage, setApiMessage] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [citizenReports, setCitizenReports] = useState(loadCitizenReports);
  const [reportVolunteer, setReportVolunteer] = useState({});
  const backupInputRef = useRef(null);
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
    latitude: '',
    longitude: '',
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      if (state.workspace) {
        window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Storage full/blocked: desk still works for this session.
    }
  }, [state]);

  // Structured local database: every state change rewrites the versioned
  // collections snapshot (IndexedDB + localStorage fallback) and queues
  // records for backend sync.
  useEffect(() => {
    if (!state.workspace) return;
    saveDatabase(buildDatabase(state, { session }));
    queueRecordsForSync(recordsFromState(state));
  }, [state, session]);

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
    setNotice({ tone: 'ok', text: `Workspace ready, ${result.state.workspace.coordinator}! Add your first volunteer, then create a pickup.` });
  }

  function resetWorkspace() {
    const org = state.workspace?.organisation || 'workspace';
    if (!window.confirm(`The "${org}" workspace, its pickups, and its volunteers will all be deleted from this device. Continue?`)) return;
    try {
      window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch { /* ignore */ }
    setState(emptyWorkspaceState());
    setTab('coordinator');
    setNotice({ tone: 'ok', text: 'Workspace reset. You can create a new workspace.' });
  }

  function handleAddVolunteer(e) {
    e.preventDefault();
    const result = addVolunteer(state, volunteerForm, newId('vol'));
    if (apply(result, `${volunteerForm.name.trim()} has been added to the roster.`)) {
      setVolunteerForm({ name: '', phone: '' });
    }
  }

  async function copyInvite(volunteer) {
    const text = inviteMessage(state.workspace, volunteer?.name, `${window.location.origin}${window.location.pathname}#app`);
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ tone: 'ok', text: 'Invite message copied — paste it into WhatsApp.' });
    } catch {
      window.prompt('Copy the invite message:', text);
    }
  }

  async function copyPickupShare(pickup) {
    const text = pickupShareMessage(
      state.workspace, pickup, `${window.location.origin}${window.location.pathname}#app`,
    );
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ tone: 'ok', text: 'WhatsApp share text copied — it contains no exact address, so it is safe to share.' });
    } catch {
      window.prompt('Copy the share text:', text);
    }
  }

  function oneTapBackup(pickup) {
    const busyIds = new Set(state.pickups
      .filter((p) => p.id !== pickup.id && p.status === PICKUP_STATUS.ACCEPTED)
      .map((p) => p.assignedVolunteerId));
    const candidate = state.volunteers.find(
      (v) => v.id !== pickup.assignedVolunteerId
        && v.id !== pickup.offeredVolunteerId
        && !busyIds.has(v.id),
    );
    if (!candidate) {
      setNotice({ tone: 'err', text: 'No volunteer is free for backup. Add someone to the roster — volunteers are unlimited, with no per-seat charge.' });
      return;
    }
    apply(
      offerPickup(state, pickup.id, candidate.id),
      `Backup offer sent to ${candidate.name}. The exact address is shown only if they accept.`,
    );
  }

  function handleCreatePickup(e) {
    e.preventDefault();
    const result = createPickup(state, pickupForm, newId('pickup'));
    if (apply(result, `Pickup created: ${pickupForm.itemName.trim()}. The exact address stays private and is shown only to the volunteer who accepts.`)) {
      setPickupForm((form) => ({
        ...form, itemName: '', areaHint: '', pickupAddress: '', instructions: '', neededBy: '',
        latitude: '', longitude: '',
      }));
    }
  }

  function dispatchCitizenReport(report) {
    const volunteerId = reportVolunteer[report.id] || state.volunteers[0]?.id || '';
    const created = createPickup(state, reportToPickupInput(report), newId('pickup'));
    if (!created.ok) { setNotice({ tone: 'err', text: created.error }); return; }
    let nextState = created.state;
    let offerNote = 'Pickup created — send an offer to a volunteer below.';
    if (volunteerId) {
      const offered = offerPickup(nextState, created.pickup.id, volunteerId);
      if (offered.ok) {
        nextState = offered.state;
        offerNote = `Offer sent to ${volunteerName(volunteerId)} — exact location shows only after acceptance.`;
      }
    }
    const dispatched = dispatchReport(citizenReports, report.id, {
      pickupId: created.pickup.id,
      volunteerId: volunteerId || null,
      volunteerName: volunteerId ? volunteerName(volunteerId) : '',
    });
    if (!dispatched.ok) { setNotice({ tone: 'err', text: dispatched.error }); return; }
    setState(nextState);
    setCitizenReports(dispatched.reports);
    saveCitizenReports(dispatched.reports);
    setNotice({
      tone: 'ok',
      text: `Report ${report.id} dispatched. ${offerNote} Beneficiary code: ${dispatched.report.beneficiaryCode} — share it with the volunteer for proof of delivery.`,
    });
  }

  function focusPickupForm() {
    pickupFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => itemInputRef.current?.focus(), 350);
  }

  function requestMyLocation() {
    if (!navigator.geolocation) {
      setLocationMessage('Location is not available in this browser, so distance cannot be shown. Use the map area instead.');
      return;
    }
    setLocationMessage('Getting your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setMyLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationMessage('Location ready — distance is measured to the approximate area only (privacy).');
      },
      () => {
        setMyLocation(null);
        setLocationMessage('Location permission was not granted, so distance is hidden. Use the map area instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function selectPickupFromMap(pickupId) {
    setSelectedPickupId(pickupId);
    window.setTimeout(() => {
      document.getElementById(`pickup-${pickupId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function handleOffer(pickup) {
    const volunteerId = offerChoice[pickup.id] || '';
    const result = offerPickup(state, pickup.id, volunteerId);
    apply(result, `Offer sent to ${volunteerName(volunteerId)}. The exact address is shown only if they accept.`);
  }

  function handleRespond(pickup, accept) {
    const code = accept ? generatePickupCode() : null;
    const result = respondToOffer(state, pickup.id, actingVolunteerId, accept, code);
    apply(
      result,
      accept
        ? `Accepted. The exact address is shown below; your pickup code is ${code}. Give this code to the coordinator at handoff.`
        : 'Offer declined. The coordinator can offer it to another backup.',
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
    setNotice({ tone: 'ok', text: `Handoff complete — 1 / 1. The ${pickup.itemName} receipt is ready to download.` });
  }


  async function handleUnlock(e) {
    e.preventDefault();
    if (await verifyPasscode(lockEntry, state.workspaceLock)) {
      setUnlocked(true); setLockEntry(''); setNotice(null);
    } else {
      setNotice({ tone: 'err', text: 'Incorrect passcode. Please try again.' });
    }
  }

  async function handleSetPasscode(e) {
    e.preventDefault();
    const check = validatePasscode(passcodeForm);
    if (!check.ok) { setNotice({ tone: 'err', text: check.error }); return; }
    const record = await hashPasscode(passcodeForm);
    if (apply(setWorkspaceLock(state, record),
      record.algo === 'SHA-256'
        ? 'Passcode lock set (SHA-256 hashed; device lock only).'
        : 'Passcode lock set. Note: this browser has no secure hash available, so a weaker fallback was used.')) {
      setPasscodeForm(''); setUnlocked(true);
    }
  }

  function handleExportBackup() {
    if (!window.confirm('The backup file contains exact pickup addresses. Treat it as a private file and do not share it. Download it now?')) return;
    downloadText('last-bundle-backup.json', JSON.stringify(exportWorkspaceBackup(state), null, 2), 'application/json');
    setNotice({ tone: 'ok', text: 'Backup downloaded. Keep it somewhere safe — it contains addresses.' });
  }

  async function handleImportBackup(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = validateWorkspaceBackup(await file.text());
    if (!result.ok) { setNotice({ tone: 'err', text: result.error }); return; }
    const { summary } = result;
    if (!window.confirm(`Restore the "${summary.organisation}" backup? ${summary.pickups} pickups, ${summary.volunteers} volunteers, ${summary.shifts} shifts. The current workspace data will be overwritten.`)) return;
    setState(result.state);
    setUnlocked(!result.state.workspaceLock);
    setNotice({ tone: 'ok', text: 'Backup restored.' });
  }

  function handleCreateShift(e) {
    e.preventDefault();
    const result = createShift(state, shiftForm, newId('shift'));
    if (apply(result, `Shift created: ${shiftForm.title.trim()}.`)) {
      setShiftForm({ ...shiftForm, title: '', locationArea: '', volunteerId: '' });
    }
  }

  function persistApiForm() {
    const saved = saveApiConfig(apiForm);
    if (!saved.ok) {
      setApiMessage(saved.error);
      return null;
    }
    setApiForm({ baseUrl: saved.baseUrl, token: saved.token });
    return saved;
  }

  function handleSaveApiConfig() {
    const saved = persistApiForm();
    if (!saved) return;
    setApiStatus(saved.baseUrl ? API_STATUS.CONFIGURED : API_STATUS.LOCAL);
    setApiMessage(saved.baseUrl
      ? 'API URL saved. Test the connection to confirm it.'
      : 'API URL cleared — local mode. Data stays on this device.');
  }

  async function handleTestApi() {
    const saved = persistApiForm();
    if (!saved) return;
    if (!saved.baseUrl) {
      setApiStatus(API_STATUS.LOCAL);
      setApiMessage('Enter an API URL first — otherwise the workspace stays in local mode.');
      return;
    }
    setApiBusy(true);
    setApiStatus(API_STATUS.CHECKING);
    const result = await checkApiHealth(saved.baseUrl);
    setApiBusy(false);
    setApiStatus(result.status);
    setApiMessage(result.ok
      ? `Backend connected${result.service ? ` (${result.service})` : ''}. Ready to sync.`
      : result.error);
  }

  async function handleSyncPickups() {
    const saved = persistApiForm();
    if (!saved) return;
    if (!saved.baseUrl) {
      setApiStatus(API_STATUS.LOCAL);
      setApiMessage('Enter an API URL first — otherwise the workspace stays in local mode.');
      return;
    }
    if (!window.confirm(
      `${state.pickups.length} pickups will sync to your backend (${saved.baseUrl}). `
      + 'Exact addresses and exact map pins will be sent too — please confirm this is your own backend.',
    )) return;
    setApiBusy(true);
    setApiStatus(API_STATUS.CHECKING);
    const result = await syncPickupsToApi(saved.baseUrl, state.pickups, { token: saved.token });
    setApiBusy(false);
    setApiStatus(result.status);
    if (result.ok) {
      setLastSyncAt(result.syncedAt);
      setApiMessage(`${result.syncedCount} pickups synced. The server returns only the redacted view (no exact addresses).`);
    } else {
      setApiMessage(result.error);
    }
  }

  async function handleSyncRecords() {
    const saved = persistApiForm();
    if (!saved) return;
    if (!saved.baseUrl) {
      setApiMessage('Records are stored in the local database. Enter an API URL to sync them to the backend.');
      return;
    }
    setApiBusy(true);
    const result = await syncRecordsToApi(
      saved.baseUrl, recordsFromState(state), { token: saved.token },
    );
    setApiBusy(false);
    setApiStatus(result.status);
    if (result.ok) {
      clearSyncQueue();
      setLastSyncAt(result.syncedAt);
      setApiMessage(`${result.syncedCount} records synced to the backend database.`);
    } else {
      setApiMessage(result.error);
    }
  }

  if (!state.workspace) {
    return (
      <div className="rw-shell">
        <header className="rw-topbar">
          <button type="button" className="rw-brand" onClick={onBackToLanding}>← Last Bundle</button>
          <div className="rw-topbar-actions">
            <SessionBar session={session} onSwitchRole={onSwitchRole} onLogout={onLogout} />
            <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>See demo mode</button>
          </div>
        </header>
        <main className="rw-onboard">
          <section className="rw-onboard-copy">
            <p className="rw-eyebrow">Real workspace · For your NGO · 1-minute start</p>
            <h1>One handoff.<br />Missed pickup, recovered.</h1>
            <p>
              Create your NGO workspace in one minute — no setup project, no
              configuration. Add unlimited volunteers, create real pickups,
              keep donor addresses hidden until a volunteer accepts, recover
              missed check-ins with a backup, and prove every handoff exactly once.
            </p>
            <BundleArt />
            <ul className="rw-onboard-points">
              <li><ShieldIcon /> Exact address only for the volunteer who accepts — never leaked in chat</li>
              <li><BoltIcon /> One-tap backup for a missed check-in; the old code is revoked automatically</li>
              <li><CheckIcon /> Proof pack: receipt + CSV + audit, with no codes</li>
              <li><BoltIcon /> Unlimited volunteers — no per-seat charge, so add everyone</li>
            </ul>
            <TourCards />
            <p className="rw-honest">
              In this phase, data is saved on this device (localStorage). Multi-device
              login (AWS + Cognito) is the next phase — demo data and your real data stay separate.
            </p>
          </section>
          <form className="rw-card rw-onboard-form" onSubmit={handleOnboard}>
            <h2>Create your workspace</h2>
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
              Coordinator name (your name)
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

        {tab === 'coordinator' && (
          <section className="rw-card" aria-label="Citizen reports inbox" style={{ marginBottom: 18 }}>
            <h2>📍 Citizen reports inbox ({citizenReports.filter((r) => r.status === REPORT_STATUS.REPORTED).length} waiting)</h2>
            <p className="rw-muted">
              Citizen report → dispatch → volunteer delivery → Proof of Delivery.
              Exact landmark/pin stays behind the privacy shield until a volunteer accepts.
              Transparency: {transparencyStats(citizenReports, state.pickups).reported} reported ·{' '}
              {transparencyStats(citizenReports, state.pickups).dispatched} dispatched ·{' '}
              {transparencyStats(citizenReports, state.pickups).delivered} delivered ·{' '}
              {transparencyStats(citizenReports, state.pickups).proofVerified} proof verified.
            </p>
            {citizenReports.length === 0 && (
              <p className="rw-empty">No citizen reports yet. Share the report link (#report) — anyone can report a person who needs help, no login needed.</p>
            )}
            {citizenReports.slice(0, 10).map((report) => (
              <article key={report.id} className="rw-pickup">
                <div className="rw-pickup-head">
                  <strong>{report.id} · {report.areaHint}</strong>
                  <span className="rw-status is-awaiting">{REPORT_STATUS_LABELS[report.status]}</span>
                </div>
                <p>{report.description}</p>
                <p className="rw-meta">{report.peopleCount} person(s){report.landmark ? ` · Landmark (private): ${report.landmark}` : ''}{report.latitude ? ' · 📍 pin saved' : ''}</p>
                {report.photo?.dataUrl && <img className="cz-report-photo" src={report.photo.dataUrl} alt="Citizen report" />}
                {report.proof && (
                  <p className="rw-meta">
                    Proof: {report.proof.verified ? '✅ verified' : 'recorded'} ({report.proof.method})
                    {report.proof.geo ? ` · geo ${report.proof.geo.latitude.toFixed(5)}, ${report.proof.geo.longitude.toFixed(5)}` : ''}
                    {report.deliveredAt ? ` · ${new Date(report.deliveredAt).toLocaleString('en-IN')}` : ''}
                  </p>
                )}
                {report.proof?.photo?.dataUrl && <img className="cz-report-photo" src={report.proof.photo.dataUrl} alt="Proof of delivery" />}
                {report.status === REPORT_STATUS.REPORTED && (
                  <div className="rw-actions">
                    <select
                      aria-label={`Volunteer for report ${report.id}`}
                      value={reportVolunteer[report.id] || ''}
                      onChange={(e) => setReportVolunteer({ ...reportVolunteer, [report.id]: e.target.value })}
                    >
                      <option value="">— Volunteer (optional) —</option>
                      {state.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                    <button type="button" className="rw-btn rw-btn-primary rw-btn-small" onClick={() => dispatchCitizenReport(report)}>
                      Dispatch — create pickup &amp; assign
                    </button>
                  </div>
                )}
                {report.beneficiaryCode && report.status === REPORT_STATUS.DISPATCHED && (
                  <p className="rw-meta">Beneficiary code: <strong>{report.beneficiaryCode}</strong> (share with volunteer for proof)</p>
                )}
              </article>
            ))}
          </section>
        )}

        {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
            <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">
              Start workspace →
            </button>
            <button type="button" className="rw-btn rw-btn-ghost rw-btn-block" onClick={onOpenDemo}>
              See the demo first (synthetic data)
            </button>
          </form>
        </main>
      </div>
    );
  }


  if (state.workspaceLock && !unlocked) {
    return (
      <div className="rw-shell">
        <header className="rw-topbar">
          <div className="rw-brand-static"><strong>Last Bundle</strong><span>{state.workspace.organisation}</span></div>
          <SessionBar session={session} onSwitchRole={onSwitchRole} onLogout={onLogout} />
        </header>
        <main className="rw-lock">
          <form className="rw-card" onSubmit={handleUnlock}>
            <p className="rw-eyebrow">Workspace locked</p>
            <h1>Enter passcode</h1>
            <p className="rw-muted">This is a device lock only, not an account login. Enter the coordinator passcode.</p>
            <label>Passcode
              <input type="password" inputMode="numeric" autoComplete="current-password"
                value={lockEntry} onChange={(e) => setLockEntry(e.target.value.replace(/\D/g, '').slice(0, 8))} required />
            </label>
            {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
            <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Unlock</button>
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
  const atRisk = atRiskPickups(state, now);
  const checkInDue = checkInDuePickups(state, now);
  const visiblePickups = filterPickups(state, filters);
  const proof = proofPackSummary(state);

  return (
    <div className="rw-shell">
      <header className="rw-topbar">
        <div className="rw-brand-static">
          <strong>Last Bundle</strong>
          <span>{state.workspace.organisation} · {state.workspace.city}</span>
        </div>
        <div className="rw-topbar-actions">
          <span className="rw-mode-pill">Real workspace</span>
          <span className="rw-api-chip" title="Share this code so volunteers and donors can join your workspace">
            Workspace code: {workspaceCodeFromName(state.workspace.organisation)}
          </span>
          <SessionBar session={session} onSwitchRole={onSwitchRole} onLogout={onLogout} />
          <span className={`rw-api-chip is-${apiStatus}`} title={describeApiStatus(apiStatus, apiForm.baseUrl).detail}>
            {describeApiStatus(apiStatus, apiForm.baseUrl).label}
          </span>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>Demo mode</button>
          <button type="button" className="rw-btn rw-btn-ghost" onClick={onBackToLanding}>Home</button>
        </div>
      </header>

      <main className="rw-main">
        <section className="rw-hero">
          <div className="rw-hero-copy">
            <p className="rw-hero-eyebrow">{state.workspace.organisation} · {state.workspace.city} · Winter desk</p>
            <h1>Hello, {state.workspace.coordinator}.</h1>
            <p>
              {atRisk.length > 0
                ? `${atRisk.length} pickup${atRisk.length > 1 ? 's' : ''} need${atRisk.length > 1 ? '' : 's'} attention — one-tap backup is ready in the at-risk list below.`
                : 'Everything is under control. Create a pickup when a new one arrives; a backup is always ready.'}
            </p>
            <div className="rw-hero-badges">
              <span><ShieldIcon /> Privacy shield on</span>
              <span><BoltIcon /> Unlimited volunteers</span>
              <span><CheckIcon /> Proof pack ready</span>
            </div>
          </div>
          <div className="rw-stats" aria-label="Workspace summary">
            <div><strong>{stats.total}</strong><span>Pickups</span></div>
            <div className={stats.needsAttention ? 'is-alert' : ''}><strong>{stats.needsAttention}</strong><span>Attention</span></div>
            <div><strong>{stats.inProgress}</strong><span>In progress</span></div>
            <div><strong>{stats.completed}</strong><span>Completed</span></div>
            <div><strong>{stats.volunteers}</strong><span>Volunteers</span></div>
          </div>
        </section>

        <TourCards />

        {atRisk.length > 0 && tab === 'coordinator' && (
          <section className="rw-atrisk" aria-label="At-risk pickups">
            <div className="rw-atrisk-head">
              <h2><BoltIcon /> At-risk · Look at these first</h2>
              <span>Sorted by deadline</span>
            </div>
            <ul>
              {atRisk.slice(0, 4).map((pickup) => (
                <li key={pickup.id}>
                  <div className="rw-atrisk-info">
                    <strong>{pickup.itemName}</strong>
                    <span>{pickup.quantity} {pickup.unit} · {pickup.areaHint}</span>
                  </div>
                  <CountdownChip pickup={pickup} now={now} />
                  <PrivacyShield pickup={pickup} />
                  <div className="rw-actions">
                    {(pickup.status === PICKUP_STATUS.READY
                      || pickup.status === PICKUP_STATUS.NEEDS_ATTENTION
                      || pickup.status === PICKUP_STATUS.AWAITING_ACCEPTANCE) && (
                      <button type="button" className="rw-btn rw-btn-primary rw-btn-small" onClick={() => oneTapBackup(pickup)}>
                        One-tap backup
                      </button>
                    )}
                    <button type="button" className="rw-btn rw-btn-small" onClick={() => copyPickupShare(pickup)}>
                      <ShareIcon /> WhatsApp share
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {checkInDue.length > 0 && tab === 'coordinator' && (
          <section className="rw-atrisk" aria-label="Check-in due">
            <div className="rw-atrisk-head"><h2><ClockIcon /> Check-in time has passed</h2><span>Did the volunteer arrive?</span></div>
            <ul>
              {checkInDue.map((pickup) => (
                <li key={pickup.id}>
                  <div className="rw-atrisk-info"><strong>{pickup.itemName}</strong>
                    <span>{volunteerName(pickup.assignedVolunteerId)} · {pickup.countdownLabel}</span></div>
                  <div className="rw-actions">
                    <button type="button" className="rw-btn rw-btn-primary rw-btn-small"
                      onClick={() => apply(markMissedCheckIn(state, pickup.id), 'Missed check-in marked. The old code is revoked — send a backup offer.')}>
                      Volunteer didn't arrive — ready a backup
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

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
            Volunteer view
          </button>
        </div>

        {tab === 'volunteer' ? (
          <section className="rw-card">
            <h2>Volunteer view</h2>
            <p className="rw-muted">
              Select who you are. An offer shows only the area; the exact
              address and pickup code appear only after you accept.
            </p>
            <label className="rw-field">
              I am
              <select value={actingVolunteerId} onChange={(e) => setActingVolunteerId(e.target.value)}>
                <option value="">— Select a volunteer —</option>
                {state.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            {state.volunteers.length === 0 && (
              <p className="rw-empty">The roster is empty. Switch to the Coordinator desk tab, add the first volunteer, then send them an offer — it will appear here.</p>
            )}
            {actingVolunteer && (
              <div className="rw-actions">
                <button type="button" className="rw-btn rw-btn-small" onClick={requestMyLocation}>
                  <PinIcon /> Show distance from my location
                </button>
                {locationMessage && <span className="rw-muted">{locationMessage}</span>}
              </div>
            )}
            {actingVolunteer && myOffers.length === 0 && myAccepted.length === 0 && (
              <p className="rw-empty">There are no offers for {actingVolunteer.name} right now. Next step: on the Coordinator desk, create a pickup and tap “Send offer” — it will appear here with only the area shown.</p>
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
                  <p className="rw-meta"><PinIcon /> Area: {view.areaHint} <span className="rw-muted">(exact address shown only after acceptance)</span></p>
                  <div className="rw-chip-row"><PrivacyShield pickup={pickup} /><CountdownChip pickup={pickup} now={now} /></div>
                  {view.neededBy && <p>Needed by: {view.neededBy}</p>}
                  <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(view.deadlineAt)}</p>
                  {myLocation && approximateDistanceKm(myLocation, pickup) !== null && (
                    <p><span className="rw-distance"><PinIcon /> From your location: {formatDistance(approximateDistanceKm(myLocation, pickup), { approximate: true })} (approximate area)</span></p>
                  )}
                  <Suspense fallback={<MapFallback />}><VolunteerPickupMap pickup={pickup} accepted={false} /></Suspense>
                  <div className="rw-actions">
                    <button type="button" className="rw-btn rw-btn-primary" onClick={() => handleRespond(pickup, true)}>
                      Accept
                    </button>
                    <button type="button" className="rw-btn rw-btn-ghost" onClick={() => handleRespond(pickup, false)}>
                      Decline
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
                <p className="rw-meta"><PinIcon /> Exact address: <strong>{pickup.pickupAddress}</strong></p>
                <div className="rw-chip-row"><PrivacyShield pickup={pickup} /><CountdownChip pickup={pickup} now={now} /></div>
                {pickup.instructions && <p>Instructions: {pickup.instructions}</p>}
                <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                {myLocation && pickupCoordinates(pickup) && (
                  <p><span className="rw-distance"><PinIcon /> From your location: {formatDistance(haversineKm(myLocation, pickupCoordinates(pickup)), { approximate: true })}</span></p>
                )}
                <Suspense fallback={<MapFallback />}><VolunteerPickupMap pickup={pickup} accepted /></Suspense>
                <p className="rw-code">Pickup code: <strong>{pickup.activeCode}</strong></p>
                <p className="rw-muted">Give this code to the coordinator at handoff. Do not share it with anyone else.</p>
              </article>
            ))}
          </section>
        ) : (
          <>
          <section className="rw-card" aria-label="Pickup map desk">
            <div className="rw-section-head">
              <h2><PinIcon /> Pickup map</h2>
              <button type="button" className="rw-btn rw-btn-small" onClick={() => setShowDeskMap(!showDeskMap)}>
                {showDeskMap ? 'Hide map' : 'Show map'}
              </button>
            </div>
            <p className="rw-muted">
              All pickups are colour-coded by status, and at-risk pins have a red ring.
              Click a pin to open that pickup card. Exact pins are for the coordinator
              only — a volunteer sees one only after accepting.
            </p>
            {showDeskMap && (
              <Suspense fallback={<MapFallback />}>
              <DeskMap
                pickups={state.pickups}
                atRiskIds={atRisk.map((pickup) => pickup.id)}
                selectedId={selectedPickupId}
                onSelect={selectPickupFromMap}
                statusLabels={STATUS_LABELS}
              />
              </Suspense>
            )}
          </section>
          <div className="rw-grid">
            <div className="rw-col">
              <section className="rw-card" ref={pickupFormRef}>
                <h2>Create a pickup</h2>
                <p className="rw-muted">The exact address stays private. An offer shows only the area hint.</p>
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
                    Items (what should be collected?)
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
                    Area hint (shown to volunteers first)
                    <input
                      value={pickupForm.areaHint}
                      onChange={(e) => setPickupForm({ ...pickupForm, areaHint: e.target.value })}
                      placeholder="e.g. North zone, near bus stand"
                      required
                    />
                  </label>
                  <label>
                    Exact pickup address — privacy shield (shown only after acceptance)
                    <input
                      value={pickupForm.pickupAddress}
                      onChange={(e) => setPickupForm({ ...pickupForm, pickupAddress: e.target.value })}
                      placeholder="Door no, street, landmark"
                      required
                    />
                  </label>
                  <Suspense fallback={<MapFallback />}>
                    <PinPicker
                      latitude={pickupForm.latitude}
                      longitude={pickupForm.longitude}
                      onChange={({ latitude, longitude }) => setPickupForm((form) => ({ ...form, latitude, longitude }))}
                    />
                  </Suspense>
                  <label>
                    Instructions (optional)
                    <input
                      value={pickupForm.instructions}
                      onChange={(e) => setPickupForm({ ...pickupForm, instructions: e.target.value })}
                      placeholder="e.g. Call at the gate"
                    />
                  </label>
                  <div className="rw-form-row">
                    <label>
                      Needed by (who is it for?)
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
                    Add pickup
                  </button>
                </form>
              </section>

              <section className="rw-card">
                <h2>Volunteers</h2>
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
                  <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Add volunteer</button>
                </form>
                {state.volunteers.length === 0 ? (
                  <p className="rw-empty">No volunteers yet. Add the first volunteer above (name is enough), then you can send pickup offers. Volunteers join with your workspace code shown at the top.</p>
                ) : (
                  <ul className="rw-roster">
                    {state.volunteers.map((v) => (
                      <li key={v.id}>
                        <div className="rw-person">
                          <span className="rw-avatar" aria-hidden="true">{initials(v.name)}</span>
                          <div>
                            <strong>{v.name}</strong>
                            {v.phone && <span>{v.phone}</span>}
                          </div>
                        </div>
                        <div className="rw-actions">
                          <button type="button" className="rw-btn rw-btn-small" onClick={() => copyInvite(v)}>
                            Invite copy
                          </button>
                          <button
                            type="button" className="rw-btn rw-btn-small rw-btn-danger-ghost"
                            onClick={() => apply(removeVolunteer(state, v.id), `${v.name} has been removed from the roster.`)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="rw-btn rw-btn-ghost rw-btn-block" onClick={() => copyInvite(null)}>
                  Copy WhatsApp invite message
                </button>
                <p className="rw-unlimited">Unlimited volunteers — no per-seat charge. Add everyone as a backup.</p>
              </section>


              <section className="rw-card">
                <h2>Volunteer Shifts</h2>
                <p className="rw-muted">Packing, delivery, shelter desk — create a shift and assign volunteers.</p>
                <form className="rw-form" onSubmit={handleCreateShift}>
                  <label>Shift title
                    <input value={shiftForm.title} onChange={(e) => setShiftForm({ ...shiftForm, title: e.target.value })}
                      placeholder="e.g. Blanket packing" required />
                  </label>
                  <div className="rw-form-row">
                    <label>Role
                      <input value={shiftForm.role} onChange={(e) => setShiftForm({ ...shiftForm, role: e.target.value })} required />
                    </label>
                    <label>Slots
                      <input type="number" min="1" max="100" value={shiftForm.slots}
                        onChange={(e) => setShiftForm({ ...shiftForm, slots: e.target.value })} required />
                    </label>
                  </div>
                  <div className="rw-form-row">
                    <label>Date
                      <input type="date" value={shiftForm.date} onChange={(e) => setShiftForm({ ...shiftForm, date: e.target.value })} required />
                    </label>
                    <label>Start
                      <input type="time" value={shiftForm.start} onChange={(e) => setShiftForm({ ...shiftForm, start: e.target.value })} required />
                    </label>
                    <label>End
                      <input type="time" value={shiftForm.end} onChange={(e) => setShiftForm({ ...shiftForm, end: e.target.value })} required />
                    </label>
                  </div>
                  <label>Location / area
                    <input value={shiftForm.locationArea} onChange={(e) => setShiftForm({ ...shiftForm, locationArea: e.target.value })}
                      placeholder="e.g. Community hall, North zone" required />
                  </label>
                  <label>Assign volunteer (optional)
                    <select value={shiftForm.volunteerId} onChange={(e) => setShiftForm({ ...shiftForm, volunteerId: e.target.value })}>
                      <option value="">— Assign later —</option>
                      {state.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </label>
                  <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Create shift</button>
                </form>
                {(state.shifts || []).length === 0
                  ? <p className="rw-empty">No shifts yet. Create the first shift above — give it a title, date and slots, then assign volunteers.</p>
                  : (state.shifts || []).map((shift) => (
                    <article key={shift.id} className={`rw-shift is-${shift.status.toLowerCase()}`}>
                      <div className="rw-pickup-head"><strong>{shift.title}</strong>
                        <span className="rw-status">{shift.status}</span></div>
                      <p>{shift.role} · {shift.locationArea}</p>
                      <p className="rw-meta"><ClockIcon /> {formatDeadline(shift.startsAt)} → {formatDeadline(shift.endsAt)}</p>
                      <p>Volunteers: {shift.volunteerIds.length} / {shift.slots}
                        {shift.volunteerIds.length > 0 && ` — ${shift.volunteerIds.map(volunteerName).join(', ')}`}</p>
                      {shift.status === SHIFT_STATUS.SCHEDULED && (
                        <div className="rw-offer-row">
                          <select aria-label="Shift volunteer" value={shiftAssign[shift.id] || ''}
                            onChange={(e) => setShiftAssign({ ...shiftAssign, [shift.id]: e.target.value })}>
                            <option value="">— Volunteer select —</option>
                            {state.volunteers.filter((v) => !shift.volunteerIds.includes(v.id))
                              .map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                          </select>
                          <button type="button" className="rw-btn" onClick={() => apply(
                            assignShiftVolunteer(state, shift.id, shiftAssign[shift.id] || ''), 'Volunteer assigned to the shift.')}>
                            Assign
                          </button>
                        </div>
                      )}
                      <div className="rw-actions">
                        {shift.volunteerIds.map((id) => (
                          <button key={id} type="button" className="rw-btn rw-btn-small rw-btn-ghost"
                            onClick={() => apply(unassignShiftVolunteer(state, shift.id, id), `${volunteerName(id)} has been removed from the shift.`)}>
                            {volunteerName(id)} ✕
                          </button>
                        ))}
                        {shift.status === SHIFT_STATUS.SCHEDULED && (
                          <>
                            <button type="button" className="rw-btn rw-btn-small" onClick={() => apply(
                              setShiftStatus(state, shift.id, SHIFT_STATUS.COMPLETED), 'Shift completed.')}>Complete</button>
                            <button type="button" className="rw-btn rw-btn-small rw-btn-ghost" onClick={() => apply(
                              setShiftStatus(state, shift.id, SHIFT_STATUS.CANCELLED), 'Shift cancelled.')}>Cancel</button>
                          </>
                        )}
                        {shift.status !== SHIFT_STATUS.SCHEDULED && (
                          <button type="button" className="rw-btn rw-btn-small" onClick={() => apply(
                            setShiftStatus(state, shift.id, SHIFT_STATUS.SCHEDULED), 'Shift reopened.')}>Reopen</button>
                        )}
                        {shift.status !== SHIFT_STATUS.COMPLETED && (
                          <button type="button" className="rw-btn rw-btn-small rw-btn-danger-ghost" onClick={() => apply(
                            removeShift(state, shift.id), 'Shift deleted.')}>Delete</button>
                        )}
                      </div>
                    </article>
                  ))}
              </section>

              <section className="rw-card">
                <h2>Backup + Passcode lock</h2>
                <p className="rw-warn">The backup file contains exact pickup addresses — keep it private and do not share it. Keep a backup so clearing the browser does not lose your data.</p>
                <div className="rw-actions">
                  <button type="button" className="rw-btn rw-btn-primary" onClick={handleExportBackup}>Backup download</button>
                  <button type="button" className="rw-btn" onClick={() => backupInputRef.current?.click()}>Backup restore</button>
                  <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={handleImportBackup} />
                </div>
                {state.workspaceLock ? (
                  <>
                    <p className="rw-muted">Passcode lock is on ({state.workspaceLock.algo}). This is a device lock only, not an account login.</p>
                    <div className="rw-actions">
                      <button type="button" className="rw-btn rw-btn-ghost" onClick={() => { setUnlocked(false); setNotice(null); }}>Lock now</button>
                      <button type="button" className="rw-btn rw-btn-danger-ghost" onClick={() => apply(clearWorkspaceLock(state), 'Passcode lock removed.')}>Remove lock</button>
                    </div>
                  </>
                ) : (
                  <form className="rw-form" onSubmit={handleSetPasscode}>
                    <label>Set a passcode (4–8 digits)
                      <input type="password" inputMode="numeric" autoComplete="new-password" value={passcodeForm}
                        onChange={(e) => setPasscodeForm(e.target.value.replace(/\D/g, '').slice(0, 8))} required />
                    </label>
                    <button type="submit" className="rw-btn rw-btn-block">Set lock</button>
                    <p className="rw-muted">Only a hash is saved; the passcode itself is never stored. Device lock only.</p>
                  </form>
                )}
              </section>

              <section className="rw-card">
                <h2>Backend sync (optional)</h2>
                <p className="rw-muted">
                  Local mode is the default — data stays on this device. When your backend
                  is ready, enter its API URL to sync pickups. Status: {' '}
                  <span className={`rw-api-chip is-${apiStatus}`}>
                    {describeApiStatus(apiStatus, apiForm.baseUrl).label}
                  </span>
                </p>
                <p className="rw-muted">{describeApiStatus(apiStatus, apiForm.baseUrl).detail}</p>
                <div className="rw-form">
                  <label>
                    API base URL
                    <input
                      value={apiForm.baseUrl}
                      onChange={(e) => setApiForm({ ...apiForm, baseUrl: e.target.value })}
                      placeholder="https://your-api.example.com"
                      inputMode="url" autoComplete="off"
                    />
                  </label>
                  <label>
                    Sync token (only if set on the backend)
                    <input
                      type="password" value={apiForm.token}
                      onChange={(e) => setApiForm({ ...apiForm, token: e.target.value })}
                      placeholder="X-Workspace-Token" autoComplete="off"
                    />
                  </label>
                </div>
                <div className="rw-actions">
                  <button type="button" className="rw-btn" disabled={apiBusy} onClick={handleSaveApiConfig}>
                    Save
                  </button>
                  <button type="button" className="rw-btn" disabled={apiBusy} onClick={handleTestApi}>
                    Test connection
                  </button>
                  <button
                    type="button" className="rw-btn rw-btn-primary"
                    disabled={apiBusy || !apiForm.baseUrl.trim()}
                    onClick={handleSyncPickups}
                  >
                    Sync now ({state.pickups.length} pickups)
                  </button>
                </div>
                {apiMessage && <p className="rw-map-note" role="status">{apiMessage}</p>}
                {lastSyncAt && (
                  <p className="rw-map-note">Last sync: {formatDeadline(lastSyncAt)}</p>
                )}
                <p className="rw-map-note">
                  Syncing sends exact addresses and pins to your backend; the server returns
                  only the redacted view. Everything also works locally with no backend.
                </p>
              </section>

              <section className="rw-card rw-proof">
                <h2><CheckIcon /> Proof pack</h2>
                <p className="rw-muted">
                  Ready to show a donor, shelter, or auditor: receipt, CSV, and audit —
                  all code-free and free of exact addresses.
                </p>
                <div className="rw-proof-grid">
                  <div><strong>{proof.receiptsReady}</strong><span>Receipts ready</span></div>
                  <div><strong>{proof.auditEvents}</strong><span>Audit events</span></div>
                  <div><strong>{proof.addressReveals}</strong><span>Address reveals logged</span></div>
                  <div><strong>{proof.proofVerified || 0}</strong><span>Proof of Delivery verified</span></div>
                </div>
                <button
                  type="button" className="rw-btn rw-btn-primary rw-btn-block"
                  disabled={state.pickups.length === 0}
                  onClick={() => downloadText('last-bundle-pickups.csv', pickupsToCsv(state), 'text/csv')}
                >
                  Download proof CSV
                </button>
              </section>
              <RecordsPanel
                state={state} session={session}
                onSyncRecords={handleSyncRecords}
                syncBusy={apiBusy} syncMessage={apiMessage}
              />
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
              {state.pickups.length > 0 && (
                <div className="rw-filters">
                  <input aria-label="Pickup search" placeholder="Search: item, area, category, needed by…"
                    value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
                  <div className="rw-filter-row">
                    <select aria-label="Status filter" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                      <option value="ALL">All statuses</option>
                      {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <select aria-label="Category filter" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                      <option value="ALL">All categories</option>
                      {AID_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select aria-label="Sort" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
                      <option value="deadline">Deadline order</option>
                      <option value="newest">Newest first</option>
                    </select>
                  </div>
                  <span className="rw-muted">Showing {visiblePickups.length} / {state.pickups.length} pickups</span>
                </div>
              )}
              {state.pickups.length === 0 ? (
                <div className="rw-empty-state">
                  <BundleArt />
                  <p><strong>No pickups yet.</strong></p>
                  <p>Create your first real pickup — blankets, jackets, food kits, or anything else. Then send the offer to a volunteer; the exact address is shown only after they accept.</p>
                  <button type="button" className="rw-btn rw-btn-primary" onClick={focusPickupForm}>
                    Create the first pickup →
                  </button>
                  <button type="button" className="rw-btn rw-btn-ghost" onClick={onOpenDemo}>
                    Or see demo mode
                  </button>
                </div>
              ) : (
                visiblePickups.length === 0
                  ? <p className="rw-empty">No pickups match this search or filter. Clear the search box and set Status and Category back to All.</p>
                  : visiblePickups.map((pickup) => (
                  <article
                    key={pickup.id}
                    id={`pickup-${pickup.id}`}
                    className={`rw-pickup is-urgency-${pickupUrgency(pickup, now).level} ${pickup.status === PICKUP_STATUS.NEEDS_ATTENTION ? 'is-attention' : ''} ${selectedPickupId === pickup.id ? 'is-selected' : ''}`}
                  >
                    <div className="rw-pickup-head">
                      <strong>{pickup.itemName}</strong>
                      <span className={`rw-status is-${pickup.status.toLowerCase()}`}>
                        {STATUS_LABELS[pickup.status]}
                      </span>
                    </div>
                    <p>{pickup.quantity} {pickup.unit} · {pickup.category}</p>
                    <p className="rw-meta"><PinIcon /> Area: {pickup.areaHint}</p>
                    <div className="rw-chip-row">
                      <PrivacyShield pickup={pickup} /><CountdownChip pickup={pickup} now={now} />
                      {pickupCoordinates(pickup) && (
                        <span className="rw-distance"><PinIcon /> Map pin set · volunteers see the approximate area only</span>
                      )}
                    </div>
                    {pickup.neededBy && <p>Needed by: {pickup.neededBy}</p>}
                    <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                    {pickup.status === PICKUP_STATUS.AWAITING_ACCEPTANCE && (
                      <p>Offer sent to <strong>{volunteerName(pickup.offeredVolunteerId)}</strong> — the address is still hidden.</p>
                    )}
                    {pickup.status === PICKUP_STATUS.ACCEPTED && (
                      <p>Accepted by <strong>{volunteerName(pickup.assignedVolunteerId)}</strong> — address revealed (recorded in the audit trail).</p>
                    )}
                    {pickup.status === PICKUP_STATUS.COMPLETED && (
                      <p>Collected by <strong>{volunteerName(pickup.assignedVolunteerId)}</strong> · Completions: 1 / 1</p>
                    )}
                    {pickup.reportId && <p className="rw-meta">📍 Citizen report: {pickup.reportId}</p>}
                    {pickup.proof && (
                      <div>
                        <p className="rw-meta">
                          Proof of Delivery: {pickup.proof.verified ? '✅ verified' : 'recorded'} ({pickup.proof.method})
                          {pickup.proof.geo ? ` · geo ${pickup.proof.geo.latitude.toFixed(5)}, ${pickup.proof.geo.longitude.toFixed(5)}${pickup.proof.geo.accuracyM ? ` (±${pickup.proof.geo.accuracyM}m)` : ''}` : ''}
                          {pickup.proof.capturedAt ? ` · ${new Date(pickup.proof.capturedAt).toLocaleString('en-IN')}` : ''}
                        </p>
                        {pickup.proof.photo?.dataUrl && <img className="cz-report-photo" src={pickup.proof.photo.dataUrl} alt="Proof of delivery" />}
                      </div>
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
                          Send offer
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
                            'Missed check-in marked. The old code has been revoked — offer it to a backup.',
                          )}
                        >
                          Volunteer didn't arrive (missed check-in)
                        </button>
                      </>
                    )}

                    {pickup.status === PICKUP_STATUS.NEEDS_ATTENTION && pickup.revokedCodes.length > 0 && (
                      <div className="rw-offer-row">
                        <input
                          aria-label="Old pickup code test"
                          value={codeEntry[pickup.id] || ''}
                          onChange={(e) => setCodeEntry({ ...codeEntry, [pickup.id]: e.target.value })}
                          placeholder="Try the old code (it will be rejected)"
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
                          Try a duplicate (it will be blocked)
                        </button>
                      </div>
                    )}

                    {pickup.status !== PICKUP_STATUS.COMPLETED && (
                      <div className="rw-actions">
                        <button type="button" className="rw-btn rw-btn-small" onClick={() => copyPickupShare(pickup)}>
                          <ShareIcon /> WhatsApp share (address-free)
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
          </>
        )}

        <footer className="rw-footer">
          <p>
            Data is saved on this device; if backend sync is configured, pickups also go
            to your API. Multi-device login (Cognito) is the next phase. Demo mode uses
            synthetic data only and never touches your real pickups.
          </p>
          <button type="button" className="rw-btn rw-btn-danger-ghost" onClick={resetWorkspace}>
            Workspace reset / delete
          </button>
        </footer>
      </main>
    </div>
  );
}
