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
const MapFallback = () => <p className="rw-map-note">Map load aagudhu…</p>;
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
} from './api.js';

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
      <text x="167" y="36" textAnchor="middle" fontSize="15" fontWeight="700" fill="#14442D" transform="rotate(10 167 36)">12</text>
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

export default function RealWorkspace({ onOpenDemo, onBackToLanding }) {
  const [state, setState] = useState(loadState);
  const [tab, setTab] = useState('coordinator');
  const [notice, setNotice] = useState(null);
  const [onboard, setOnboard] = useState({ organisation: '', coordinator: '', city: '' });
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

  async function copyPickupShare(pickup) {
    const text = pickupShareMessage(
      state.workspace, pickup, `${window.location.origin}${window.location.pathname}#app`,
    );
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ tone: 'ok', text: 'WhatsApp share text copy aayiduchu — exact address adhulaye illa, safe.' });
    } catch {
      window.prompt('Share text copy pannunga:', text);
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
      setNotice({ tone: 'err', text: 'Backup-ku free volunteer illa. Roster-la oruthar add pannunga — unlimited volunteers, per-seat charge illa.' });
      return;
    }
    apply(
      offerPickup(state, pickup.id, candidate.id),
      `Backup offer ${candidate.name}-ku anupiyaachu. Accept pannina dhaan exact address theriyum.`,
    );
  }

  function handleCreatePickup(e) {
    e.preventDefault();
    const result = createPickup(state, pickupForm, newId('pickup'));
    if (apply(result, `Pickup create aayiduchu: ${pickupForm.itemName.trim()}. Exact address private-ah irukum, accept pannina volunteer-ku mattum theriyum.`)) {
      setPickupForm((form) => ({
        ...form, itemName: '', areaHint: '', pickupAddress: '', instructions: '', neededBy: '',
        latitude: '', longitude: '',
      }));
    }
  }

  function focusPickupForm() {
    pickupFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => itemInputRef.current?.focus(), 350);
  }

  function requestMyLocation() {
    if (!navigator.geolocation) {
      setLocationMessage('Indha browser-la location illa — distance kaata mudiyaadhu, map area paarunga.');
      return;
    }
    setLocationMessage('Location edukkuren…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setMyLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationMessage('Location ready — distance approximate area-ku dhaan (privacy).');
      },
      () => {
        setMyLocation(null);
        setLocationMessage('Location permission kedakala — distance hide panniten. Map-la area paarunga.');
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


  async function handleUnlock(e) {
    e.preventDefault();
    if (await verifyPasscode(lockEntry, state.workspaceLock)) {
      setUnlocked(true); setLockEntry(''); setNotice(null);
    } else {
      setNotice({ tone: 'err', text: 'Passcode wrong. Thirumba try pannunga.' });
    }
  }

  async function handleSetPasscode(e) {
    e.preventDefault();
    const check = validatePasscode(passcodeForm);
    if (!check.ok) { setNotice({ tone: 'err', text: check.error }); return; }
    const record = await hashPasscode(passcodeForm);
    if (apply(setWorkspaceLock(state, record),
      record.algo === 'SHA-256'
        ? 'Passcode lock set aayiduchu (SHA-256 hashed, device lock mattum).'
        : 'Passcode lock set aayiduchu. Note: indha browser-la secure hash illa, weaker fallback use aayiruku.')) {
      setPasscodeForm(''); setUnlocked(true);
    }
  }

  function handleExportBackup() {
    if (!window.confirm('Backup file-la exact pickup addresses iruku. Private file maadhiri vechukungo, share pannadhinga. Download pannava?')) return;
    downloadText('last-bundle-backup.json', JSON.stringify(exportWorkspaceBackup(state), null, 2), 'application/json');
    setNotice({ tone: 'ok', text: 'Backup download aayiduchu. Safe idathula vechukungo — address iruku.' });
  }

  async function handleImportBackup(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = validateWorkspaceBackup(await file.text());
    if (!result.ok) { setNotice({ tone: 'err', text: result.error }); return; }
    const { summary } = result;
    if (!window.confirm(`"${summary.organisation}" backup restore pannava? ${summary.pickups} pickups, ${summary.volunteers} volunteers, ${summary.shifts} shifts. Ippo iruka workspace data overwrite aagum.`)) return;
    setState(result.state);
    setUnlocked(!result.state.workspaceLock);
    setNotice({ tone: 'ok', text: 'Backup restore aayiduchu.' });
  }

  function handleCreateShift(e) {
    e.preventDefault();
    const result = createShift(state, shiftForm, newId('shift'));
    if (apply(result, `Shift create aayiduchu: ${shiftForm.title.trim()}.`)) {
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
      ? 'API URL save aayiduchu. Test connection panni confirm pannunga.'
      : 'API URL clear aayiduchu — local mode. Data indha device-laye irukum.');
  }

  async function handleTestApi() {
    const saved = persistApiForm();
    if (!saved) return;
    if (!saved.baseUrl) {
      setApiStatus(API_STATUS.LOCAL);
      setApiMessage('API URL podunga first — illana local mode dhaan.');
      return;
    }
    setApiBusy(true);
    setApiStatus(API_STATUS.CHECKING);
    const result = await checkApiHealth(saved.baseUrl);
    setApiBusy(false);
    setApiStatus(result.status);
    setApiMessage(result.ok
      ? `Backend connected${result.service ? ` (${result.service})` : ''}. Sync panna ready.`
      : result.error);
  }

  async function handleSyncPickups() {
    const saved = persistApiForm();
    if (!saved) return;
    if (!saved.baseUrl) {
      setApiStatus(API_STATUS.LOCAL);
      setApiMessage('API URL podunga first — illana local mode dhaan.');
      return;
    }
    if (!window.confirm(
      `${state.pickups.length} pickups unga backend-ku (${saved.baseUrl}) sync aagum. `
      + 'Exact address + exact map pin-um pogum — idhu unga sondha backend dhaan-nu confirm pannunga.',
    )) return;
    setApiBusy(true);
    setApiStatus(API_STATUS.CHECKING);
    const result = await syncPickupsToApi(saved.baseUrl, state.pickups, { token: saved.token });
    setApiBusy(false);
    setApiStatus(result.status);
    if (result.ok) {
      setLastSyncAt(result.syncedAt);
      setApiMessage(`${result.syncedCount} pickups sync aayiduchu. Server redacted view dhaan thirumba anupum (exact address illa).`);
    } else {
      setApiMessage(result.error);
    }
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
            <p className="rw-eyebrow">Real workspace · Unga NGO-ku · 1-minute start</p>
            <h1>One handoff.<br />Missed pickup, recovered.</h1>
            <p>
              Create your NGO workspace in one minute — no setup project, no
              configuration. Add unlimited volunteers, create real pickups,
              keep donor addresses hidden until a volunteer accepts, recover
              missed check-ins with a backup, and prove every handoff exactly once.
            </p>
            <BundleArt />
            <ul className="rw-onboard-points">
              <li><ShieldIcon /> Exact address accept pannina volunteer-ku mattum — chat-la leak aagadhu</li>
              <li><BoltIcon /> Missed check-in-na one-tap backup, old code automatic-ah revoke</li>
              <li><CheckIcon /> Proof pack: receipt + CSV + audit, code illama</li>
              <li><BoltIcon /> Unlimited volunteers — per-seat charge illa, ellaarayum add pannalam</li>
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


  if (state.workspaceLock && !unlocked) {
    return (
      <div className="rw-shell">
        <header className="rw-topbar">
          <div className="rw-brand-static"><strong>Last Bundle</strong><span>{state.workspace.organisation}</span></div>
        </header>
        <main className="rw-lock">
          <form className="rw-card" onSubmit={handleUnlock}>
            <p className="rw-eyebrow">Workspace locked · பூட்டப்பட்டுள்ளது</p>
            <h1>Passcode podunga</h1>
            <p className="rw-muted">Indha device lock mattum dhaan — account login illa. Coordinator passcode enter pannunga.</p>
            <label>Passcode
              <input type="password" inputMode="numeric" autoComplete="current-password"
                value={lockEntry} onChange={(e) => setLockEntry(e.target.value.replace(/\D/g, '').slice(0, 8))} required />
            </label>
            {notice && <p className={`rw-notice is-${notice.tone}`} role="status">{notice.text}</p>}
            <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Unlock pannunga</button>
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
            <h1>Vanakkam, {state.workspace.coordinator}.</h1>
            <p>
              {atRisk.length > 0
                ? `${atRisk.length} pickup${atRisk.length > 1 ? 's' : ''} attention thevai — keezha at-risk list-la one-tap backup ready.`
                : 'Ellame control-la iruku. Pudhu pickup vandha create pannunga, backup eppovum ready.'}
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

        {atRisk.length > 0 && tab === 'coordinator' && (
          <section className="rw-atrisk" aria-label="At-risk pickups">
            <div className="rw-atrisk-head">
              <h2><BoltIcon /> At-risk · Mudhal-la idha paarunga</h2>
              <span>Deadline order-la sorted</span>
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
            <div className="rw-atrisk-head"><h2><ClockIcon /> Check-in time mudinjiduchu</h2><span>Volunteer vandhaangala?</span></div>
            <ul>
              {checkInDue.map((pickup) => (
                <li key={pickup.id}>
                  <div className="rw-atrisk-info"><strong>{pickup.itemName}</strong>
                    <span>{volunteerName(pickup.assignedVolunteerId)} · {pickup.countdownLabel}</span></div>
                  <div className="rw-actions">
                    <button type="button" className="rw-btn rw-btn-primary rw-btn-small"
                      onClick={() => apply(markMissedCheckIn(state, pickup.id), 'Missed check-in mark aayiduchu. Old code revoke — backup offer anupunga.')}>
                      Volunteer varala — backup ready pannu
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
            {actingVolunteer && (
              <div className="rw-actions">
                <button type="button" className="rw-btn rw-btn-small" onClick={requestMyLocation}>
                  <PinIcon /> En location-la irundhu distance paaka
                </button>
                {locationMessage && <span className="rw-muted">{locationMessage}</span>}
              </div>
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
                  <p className="rw-meta"><PinIcon /> Area: {view.areaHint} <span className="rw-muted">(exact address accept pannina dhaan)</span></p>
                  <div className="rw-chip-row"><PrivacyShield pickup={pickup} /><CountdownChip pickup={pickup} now={now} /></div>
                  {view.neededBy && <p>Needed by: {view.neededBy}</p>}
                  <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(view.deadlineAt)}</p>
                  {myLocation && approximateDistanceKm(myLocation, pickup) !== null && (
                    <p><span className="rw-distance"><PinIcon /> Unga idathula irundhu {formatDistance(approximateDistanceKm(myLocation, pickup), { approximate: true })} (approx area)</span></p>
                  )}
                  <Suspense fallback={<MapFallback />}><VolunteerPickupMap pickup={pickup} accepted={false} /></Suspense>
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
                <p className="rw-meta"><PinIcon /> Exact address: <strong>{pickup.pickupAddress}</strong></p>
                <div className="rw-chip-row"><PrivacyShield pickup={pickup} /><CountdownChip pickup={pickup} now={now} /></div>
                {pickup.instructions && <p>Instructions: {pickup.instructions}</p>}
                <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(pickup.deadlineAt)}</p>
                {myLocation && pickupCoordinates(pickup) && (
                  <p><span className="rw-distance"><PinIcon /> Unga idathula irundhu {formatDistance(haversineKm(myLocation, pickupCoordinates(pickup)), { approximate: true })}</span></p>
                )}
                <Suspense fallback={<MapFallback />}><VolunteerPickupMap pickup={pickup} accepted /></Suspense>
                <p className="rw-code">Pickup code: <strong>{pickup.activeCode}</strong></p>
                <p className="rw-muted">Handoff apo coordinator kitta indha code sollunga. Vera yaarkittayum share pannadhinga.</p>
              </article>
            ))}
          </section>
        ) : (
          <>
          <section className="rw-card" aria-label="Pickup map desk">
            <div className="rw-section-head">
              <h2><PinIcon /> Pickup map</h2>
              <button type="button" className="rw-btn rw-btn-small" onClick={() => setShowDeskMap(!showDeskMap)}>
                {showDeskMap ? 'Map hide pannu' : 'Map kaatu'}
              </button>
            </div>
            <p className="rw-muted">
              Ella pickups-um status colour-la. At-risk pin-ku red ring. Pin click panna
              andha pickup card open aagum. Exact pin coordinator-ku mattum — volunteer-ku
              accept pannina dhaan.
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
                    Exact pickup address — privacy shield (accept pannina dhaan theriyum)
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
                <p className="rw-unlimited">Unlimited volunteers — per-seat charge illa. Backup-ku ellaarayum add pannalam.</p>
              </section>


              <section className="rw-card">
                <h2>Volunteer Shifts · ஷிஃப்ட்கள்</h2>
                <p className="rw-muted">Packing, delivery, shelter desk — shift create panni volunteer assign pannunga.</p>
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
                      <option value="">— Apram assign pannalam —</option>
                      {state.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </label>
                  <button type="submit" className="rw-btn rw-btn-primary rw-btn-block">Shift create pannunga</button>
                </form>
                {(state.shifts || []).length === 0
                  ? <p className="rw-empty">Innum shift edhuvum illa. First shift create pannunga.</p>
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
                            assignShiftVolunteer(state, shift.id, shiftAssign[shift.id] || ''), 'Volunteer shift-la assign aayitaanga.')}>
                            Assign
                          </button>
                        </div>
                      )}
                      <div className="rw-actions">
                        {shift.volunteerIds.map((id) => (
                          <button key={id} type="button" className="rw-btn rw-btn-small rw-btn-ghost"
                            onClick={() => apply(unassignShiftVolunteer(state, shift.id, id), `${volunteerName(id)} shift-la irundhu remove aayitaanga.`)}>
                            {volunteerName(id)} ✕
                          </button>
                        ))}
                        {shift.status === SHIFT_STATUS.SCHEDULED && (
                          <>
                            <button type="button" className="rw-btn rw-btn-small" onClick={() => apply(
                              setShiftStatus(state, shift.id, SHIFT_STATUS.COMPLETED), 'Shift complete aayiduchu.')}>Complete</button>
                            <button type="button" className="rw-btn rw-btn-small rw-btn-ghost" onClick={() => apply(
                              setShiftStatus(state, shift.id, SHIFT_STATUS.CANCELLED), 'Shift cancel aayiduchu.')}>Cancel</button>
                          </>
                        )}
                        {shift.status !== SHIFT_STATUS.SCHEDULED && (
                          <button type="button" className="rw-btn rw-btn-small" onClick={() => apply(
                            setShiftStatus(state, shift.id, SHIFT_STATUS.SCHEDULED), 'Shift reopen aayiduchu.')}>Reopen</button>
                        )}
                        {shift.status !== SHIFT_STATUS.COMPLETED && (
                          <button type="button" className="rw-btn rw-btn-small rw-btn-danger-ghost" onClick={() => apply(
                            removeShift(state, shift.id), 'Shift delete aayiduchu.')}>Delete</button>
                        )}
                      </div>
                    </article>
                  ))}
              </section>

              <section className="rw-card">
                <h2>Backup + Passcode lock</h2>
                <p className="rw-warn">Backup file-la exact pickup addresses iruku — private file, share pannadhinga. Browser clear panna data pogama iruka backup vechukungo.</p>
                <div className="rw-actions">
                  <button type="button" className="rw-btn rw-btn-primary" onClick={handleExportBackup}>Backup download</button>
                  <button type="button" className="rw-btn" onClick={() => backupInputRef.current?.click()}>Backup restore</button>
                  <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={handleImportBackup} />
                </div>
                {state.workspaceLock ? (
                  <>
                    <p className="rw-muted">Passcode lock ON ({state.workspaceLock.algo}). Device lock mattum dhaan, account login illa.</p>
                    <div className="rw-actions">
                      <button type="button" className="rw-btn rw-btn-ghost" onClick={() => { setUnlocked(false); setNotice(null); }}>Ippo lock pannu</button>
                      <button type="button" className="rw-btn rw-btn-danger-ghost" onClick={() => apply(clearWorkspaceLock(state), 'Passcode lock remove aayiduchu.')}>Lock remove pannu</button>
                    </div>
                  </>
                ) : (
                  <form className="rw-form" onSubmit={handleSetPasscode}>
                    <label>Passcode set pannunga (4–8 digits)
                      <input type="password" inputMode="numeric" autoComplete="new-password" value={passcodeForm}
                        onChange={(e) => setPasscodeForm(e.target.value.replace(/\D/g, '').slice(0, 8))} required />
                    </label>
                    <button type="submit" className="rw-btn rw-btn-block">Lock set pannunga</button>
                    <p className="rw-muted">Hashed-ah dhaan save aagum, passcode direct-ah save aagadhu. Device lock mattum.</p>
                  </form>
                )}
              </section>

              <section className="rw-card">
                <h2>Backend sync (optional)</h2>
                <p className="rw-muted">
                  Default local mode — data indha device-laye. Unga backend ready-na API URL
                  podunga, pickups sync pannalam. Status: {' '}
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
                    Sync token (backend-la set pannirundha mattum)
                    <input
                      type="password" value={apiForm.token}
                      onChange={(e) => setApiForm({ ...apiForm, token: e.target.value })}
                      placeholder="X-Workspace-Token" autoComplete="off"
                    />
                  </label>
                </div>
                <div className="rw-actions">
                  <button type="button" className="rw-btn" disabled={apiBusy} onClick={handleSaveApiConfig}>
                    Save pannu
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
                  Sync panna exact address + pin unga backend-ku pogum; server thirumba
                  anupuradhu redacted view dhaan. Backend illanaalum ellaame local-la work aagum.
                </p>
              </section>

              <section className="rw-card rw-proof">
                <h2><CheckIcon /> Proof pack</h2>
                <p className="rw-muted">
                  Donor / shelter / auditor-ku kaata ready: receipt, CSV, audit —
                  ellaame code-free, exact-address-free.
                </p>
                <div className="rw-proof-grid">
                  <div><strong>{proof.receiptsReady}</strong><span>Receipts ready</span></div>
                  <div><strong>{proof.auditEvents}</strong><span>Audit events</span></div>
                  <div><strong>{proof.addressReveals}</strong><span>Address reveals logged</span></div>
                </div>
                <button
                  type="button" className="rw-btn rw-btn-primary rw-btn-block"
                  disabled={state.pickups.length === 0}
                  onClick={() => downloadText('last-bundle-pickups.csv', pickupsToCsv(state), 'text/csv')}
                >
                  Proof CSV download pannunga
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
              {state.pickups.length > 0 && (
                <div className="rw-filters">
                  <input aria-label="Pickup search" placeholder="Search: item, area, category, needed by…"
                    value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
                  <div className="rw-filter-row">
                    <select aria-label="Status filter" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                      <option value="ALL">Ella status-um</option>
                      {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <select aria-label="Category filter" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                      <option value="ALL">Ella category-um</option>
                      {AID_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select aria-label="Sort" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
                      <option value="deadline">Deadline order</option>
                      <option value="newest">Newest first</option>
                    </select>
                  </div>
                  <span className="rw-muted">{visiblePickups.length} / {state.pickups.length} pickups theriyudhu</span>
                </div>
              )}
              {state.pickups.length === 0 ? (
                <div className="rw-empty-state">
                  <BundleArt />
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
                visiblePickups.length === 0
                  ? <p className="rw-empty">Indha search/filter-ku pickup edhuvum illa. Filter clear pannunga.</p>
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
                        <span className="rw-distance"><PinIcon /> Map pin set · volunteer-ku approx area dhaan</span>
                      )}
                    </div>
                    {pickup.neededBy && <p>Needed by: {pickup.neededBy}</p>}
                    <p className="rw-meta"><ClockIcon /> Deadline: {formatDeadline(pickup.deadlineAt)}</p>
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
            Data indha device-laye save aagudhu; backend sync configure pannina pickups
            unga API-kum pogum. Multi-device login (Cognito) next phase. Demo mode synthetic
            data mattum — unga real pickups touch aagadhu.
          </p>
          <button type="button" className="rw-btn rw-btn-danger-ghost" onClick={resetWorkspace}>
            Workspace reset / delete
          </button>
        </footer>
      </main>
    </div>
  );
}
