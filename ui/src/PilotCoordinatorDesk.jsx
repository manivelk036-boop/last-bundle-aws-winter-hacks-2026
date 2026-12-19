import React, { useCallback, useEffect, useRef, useState } from 'react';
import BlanketBoxArtwork from './BlanketBoxArtwork.jsx';
import CategoryArtwork from './CategoryArtwork.jsx';
import { createHandoffReceipt } from './receipt.js';

const COORD_TOKEN_KEY = 'lastbundle-pilot-coord-token';

const PILOT_STATUS_LABELS = {
  OPEN: 'Ready to offer',
  AWAITING_ACCEPTANCE: 'Awaiting volunteer acceptance',
  CLAIMED: 'Accepted — awaiting check-in',
  CHECKED_IN: 'Checked in — ready for handoff',
  NO_SHOW: 'Needs attention',
  COMPLETED: 'Pickup complete',
};

const SHIFT_STATUS_LABELS = {
  OPEN: 'Open',
  CLAIMED: 'Claimed',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Finished',
};

async function pilotFetch(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (token) headers['X-Pilot-Token'] = token;
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(path, { ...options, headers, cache: 'no-store' });
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { rawText: text }; }
  return { http: resp.status, ok: resp.ok, data };
}

function formatUtcShort(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getTone(status) {
  if (status === 'NO_SHOW') return 'noshow';
  if (status === 'AWAITING_ACCEPTANCE') return 'awaiting';
  if (status === 'COMPLETED') return 'completed';
  if (status === 'CLAIMED' || status === 'CHECKED_IN') return 'active';
  return 'ready';
}

export default function PilotCoordinatorDesk({
  onBackToLanding,
  onOpenVolunteerPhone,
  onOpenDemoMode,
  Icon,
}) {
  const [token, setToken] = useState(() => sessionStorage.getItem(COORD_TOKEN_KEY) || '');
  const [statusInfo, setStatusInfo] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [activeTab, setActiveTab] = useState('pickups');
  const [selectedPickupId, setSelectedPickupId] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [queueFilter, setQueueFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [isOffline, setIsOffline] = useState(false);

  // Setup / Login form
  const [workspaceInput, setWorkspaceInput] = useState('Northside Mutual Aid');
  const [passcodeInput, setPasscodeInput] = useState('');

  // Add Volunteer form
  const [showVolForm, setShowVolForm] = useState(false);
  const [volName, setVolName] = useState('');
  const [volArea, setVolArea] = useState('');
  const [volTravel, setVolTravel] = useState('8');
  const [latestInvite, setLatestInvite] = useState(null);

  // Add Pickup form
  const [showPickupForm, setShowPickupForm] = useState(false);
  const [pCat, setPCat] = useState('Winter Essentials');
  const [pItem, setPItem] = useState('');
  const [pQty, setPQty] = useState('12');
  const [pUnit, setPUnit] = useState('blankets');
  const [pNeededBy, setPNeededBy] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pAreaHint, setPAreaHint] = useState('');
  const [pInstructions, setPInstructions] = useState('');
  const [pOfferMin, setPOfferMin] = useState('15');
  const [pCheckInMin, setPCheckInMin] = useState('15');
  const [pCutoffMin, setPCutoffMin] = useState('60');
  const [showPrivacyControls, setShowPrivacyControls] = useState(false);
  const [deletePasscode, setDeletePasscode] = useState('');

  // Verify Handoff
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyOutcome, setVerifyOutcome] = useState(null);

  // Add Shift form
  const [shiftCat, setShiftCat] = useState('Tutoring');
  const [shiftTitle, setShiftTitle] = useState('');
  const [shiftTime, setShiftTime] = useState('');
  const [shiftLocation, setShiftLocation] = useState('');
  const [shiftVolId, setShiftVolId] = useState('');

  const [csvNote, setCsvNote] = useState(null);
  const pollRef = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await pilotFetch('/api/pilot/status');
      // Static hosting returns 404 HTML: that is "no backend", not live.
      setIsOffline(!res.ok);
      if (res.ok) setStatusInfo(res.data);
    } catch {
      setIsOffline(true);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!token || pollRef.current) return;
    pollRef.current = true;
    try {
      const res = await pilotFetch('/api/pilot/dashboard', {}, token);
      setIsOffline(false);
      if (res.http === 401 || res.http === 403) {
        sessionStorage.removeItem(COORD_TOKEN_KEY);
        setToken('');
        setDashboard(null);
        return;
      }
      if (res.ok) {
        setDashboard(res.data);
      }
    } catch {
      setIsOffline(true);
    } finally {
      pollRef.current = false;
    }
  }, [token]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    let tid = null;
    async function loop() {
      await loadDashboard();
      if (!cancelled) tid = setTimeout(loop, 1200);
    }
    loop();
    return () => {
      cancelled = true;
      if (tid) clearTimeout(tid);
    };
  }, [token, loadDashboard]);

  async function handleSetupOrLogin(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const initialized = Boolean(statusInfo?.initialized);
      const endpoint = initialized ? '/api/pilot/auth/coordinator' : '/api/pilot/setup';
      const payload = initialized
        ? { passcode: passcodeInput }
        : { workspaceName: workspaceInput, passcode: passcodeInput };
      const res = await pilotFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (res.ok && res.data?.token) {
        sessionStorage.setItem(COORD_TOKEN_KEY, res.data.token);
        setToken(res.data.token);
        setPasscodeInput('');
        await loadStatus();
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome || 'Authentication failed' });
      }
    } catch {
      setIsOffline(true);
      setNotice({ ok: false, text: 'Pilot API unreachable.' });
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(COORD_TOKEN_KEY);
    setToken('');
    setDashboard(null);
    setNotice(null);
  }

  async function handleCreateVolunteer(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        '/api/pilot/volunteers',
        {
          method: 'POST',
          body: JSON.stringify({
            name: volName,
            area: volArea,
            travelMinutes: Number.parseInt(volTravel, 10),
          }),
        },
        token
      );
      if (res.ok) {
        setLatestInvite({
          volunteerId: res.data.volunteerId,
          pin: res.data.volunteerPin,
          name: res.data.volunteer?.name,
        });
        setVolName('');
        setVolArea('');
        setShowVolForm(false);
        await loadDashboard();
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleVolAvailability(vol) {
    setBusy(true);
    try {
      await pilotFetch(
        `/api/pilot/volunteers/${encodeURIComponent(vol.id)}/availability`,
        { method: 'POST', body: JSON.stringify({ available: !vol.available }) },
        token
      );
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePickup(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        '/api/pilot/pickups',
        {
          method: 'POST',
          body: JSON.stringify({
            category: pCat,
            itemName: pItem,
            quantity: Number.parseInt(pQty, 10),
            unit: pUnit,
            neededBy: pNeededBy,
            pickupAddress: pAddress,
            areaHint: pAreaHint,
            handoffInstructions: pInstructions,
            offerMinutes: Number.parseInt(pOfferMin, 10),
            checkInMinutes: Number.parseInt(pCheckInMin, 10),
            cutoffMinutes: Number.parseInt(pCutoffMin, 10),
          }),
        },
        token
      );
      if (res.ok && res.data?.pickup) {
        setSelectedPickupId(res.data.pickup.id);
        setPItem('');
        setPNeededBy('');
        setPAddress('');
        setPAreaHint('');
        setPInstructions('');
        setShowPickupForm(false);
        setNotice({ ok: true, text: `Created ${res.data.pickup.id}.` });
        await loadDashboard();
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendOffer(pickupId, volunteerId) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        `/api/pilot/pickups/${encodeURIComponent(pickupId)}/offer`,
        { method: 'POST', body: JSON.stringify({ volunteerId }) },
        token
      );
      if (res.ok) {
        setNotice({ ok: true, text: `Offer sent to ${volunteerId}. Waiting for volunteer phone response.` });
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function extendWindow(pickupId) {
    setBusy(true);
    try {
      const res = await pilotFetch(
        `/api/pilot/pickups/${encodeURIComponent(pickupId)}/extend-window`,
        { method: 'POST', body: JSON.stringify({ minutes: 15 }) },
        token
      );
      if (res.ok) setNotice({ ok: true, text: `Extended ${pickupId} cutoff by +15 min.` });
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function verifyHandoff(e, pickupId) {
    e.preventDefault();
    setBusy(true);
    setVerifyOutcome(null);
    try {
      const res = await pilotFetch(
        `/api/pilot/pickups/${encodeURIComponent(pickupId)}/verify-handoff`,
        { method: 'POST', body: JSON.stringify({ code: verifyCodeInput }) },
        token
      );
      setVerifyOutcome({
        http: res.http,
        outcome: res.data?.outcome,
        message: res.data?.message || (res.ok ? 'Verified 1 / 1 completion.' : 'Rejected'),
      });
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateShift(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        '/api/pilot/shifts',
        {
          method: 'POST',
          body: JSON.stringify({
            category: shiftCat,
            title: shiftTitle,
            scheduledTime: shiftTime,
            location: shiftLocation,
            volunteerId: shiftVolId || null,
          }),
        },
        token
      );
      if (res.ok) {
        setShiftTitle('');
        setShiftTime('');
        setShiftLocation('');
        setShiftVolId('');
        setNotice({ ok: true, text: `Created shift ${res.data.shift.shiftId}.` });
        await loadDashboard();
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
    } finally {
      setBusy(false);
    }
  }

  async function downloadPilotCsv() {
    setCsvNote(null);
    const res = await fetch('/api/pilot/history.csv?date=all', {
      headers: { 'X-Pilot-Token': token },
      cache: 'no-store',
    });
    if (!res.ok) {
      setCsvNote('CSV download failed.');
      return;
    }
    const text = await res.text();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'last-bundle-pilot-history.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCsvNote('Downloaded last-bundle-pilot-history.csv');
  }

  async function removeVolunteer(vol) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        `/api/pilot/volunteers/${encodeURIComponent(vol.id)}/remove`,
        { method: 'POST', body: '{}' },
        token
      );
      if (res.ok) {
        setNotice({ ok: true, text: `Removed ${vol.name} (${vol.id}).` });
        await loadDashboard();
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
    } finally {
      setBusy(false);
    }
  }

  async function downloadWorkspaceExport() {
    setCsvNote(null);
    const res = await pilotFetch('/api/pilot/export', {}, token);
    if (!res.ok) {
      setCsvNote('Workspace JSON export failed.');
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'last-bundle-pilot-export.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCsvNote('Downloaded secret-free workspace JSON export.');
  }

  async function handleDeleteWorkspace(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await pilotFetch(
        '/api/pilot/workspace/delete',
        { method: 'POST', body: JSON.stringify({ confirmPasscode: deletePasscode }) },
        token
      );
      if (res.ok) {
        sessionStorage.removeItem(COORD_TOKEN_KEY);
        setToken('');
        setDashboard(null);
        setDeletePasscode('');
        setShowPrivacyControls(false);
        await loadStatus();
        setNotice({ ok: true, text: 'Workspace records deleted from DynamoDB.' });
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
    } finally {
      setBusy(false);
    }
  }

  function downloadPilotReceipt(pickup) {
    const receipt = createHandoffReceipt({
      status: pickup.status,
      completionCount: pickup.completionCount,
      bundle: pickup.id,
      category: pickup.category,
      itemName: pickup.itemName,
      quantity: pickup.quantity,
      unit: pickup.unit,
      pickup: pickup.pickupAddress,
      neededBy: pickup.neededBy,
      defaultCutoffMinutes: pickup.cutoffRemainingMinutes,
      volunteer: pickup.assignedVolunteerId,
      volunteerLabel: pickup.assignedVolunteerLabel,
      events: (pickup.events || []).map((ev) => ({
        type: ev.type,
        volunteer: pickup.assignedVolunteerId,
        volunteerLabel: ev.actorLabel,
        at: ev.at,
      })),
    });
    if (!receipt) return;
    const url = URL.createObjectURL(new Blob([receipt.text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = receipt.filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const pickups = dashboard?.pickups || [];
  const volunteers = dashboard?.volunteers || [];
  const shifts = dashboard?.shifts || [];
  const categories = dashboard?.categories || statusInfo?.categories || [];

  const filteredPickups = pickups.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (queueFilter === 'attention') return p.status === 'NO_SHOW';
    if (queueFilter === 'progress') return ['OPEN', 'AWAITING_ACCEPTANCE', 'CLAIMED', 'CHECKED_IN'].includes(p.status);
    if (queueFilter === 'completed') return p.status === 'COMPLETED';
    return true;
  });

  const activePickup = pickups.find((p) => p.id === selectedPickupId) || filteredPickups[0] || pickups[0] || null;
  const attentionCount = pickups.filter((p) => p.status === 'NO_SHOW').length;
  const progressCount = pickups.filter((p) => ['OPEN', 'AWAITING_ACCEPTANCE', 'CLAIMED', 'CHECKED_IN'].includes(p.status)).length;
  const completedCount = pickups.filter((p) => p.status === 'COMPLETED').length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <Icon kind="box" size={16} />
          </span>
          <span className="brand-title">Last Bundle</span>
          <span className="brand-divider" aria-hidden="true">/</span>
          <span className="mode-pill is-pilot">Pilot mode</span>
        </div>

        <div className="topbar-right">
          <button type="button" className="btn-back-landing" onClick={onBackToLanding}>
            Overview
          </button>
          <button type="button" id="open-volunteer-phone-btn" className="btn-back-landing" onClick={onOpenVolunteerPhone}>
            Volunteer phone
          </button>
          <button type="button" className="btn-back-landing" onClick={onOpenDemoMode}>
            Demo mode
          </button>
          <span className={`conn-badge is-${isOffline ? 'offline' : 'live'}`}>
            <Icon kind={isOffline ? 'offline' : 'checkCircle'} size={13} />
            <span>{isOffline ? 'API offline' : 'Pilot API'}</span>
          </span>
          {token && (
            <button type="button" id="coord-signout-btn" className="btn-reset-top" onClick={signOut}>
              <span>Sign out</span>
            </button>
          )}
        </div>
      </header>

      <main id="pilot-main">
        {!token ? (
          <section className="pilot-auth-card" aria-labelledby="pilot-auth-heading">
            <div className="pilot-auth-grid">
              <div className="pilot-auth-copy">
                <span className="mode-pill is-pilot">Coordinator workspace · Pilot mode</span>
                <h1 id="pilot-auth-heading">
                  {statusInfo?.initialized
                    ? `Sign in to ${statusInfo.workspaceName}`
                    : 'Set up your NGO Pilot Workspace'}
                </h1>
                <p>
                  {statusInfo?.initialized
                    ? 'Enter your coordinator passcode to manage aid pickups, volunteers, and shifts.'
                    : 'Starts completely empty: zero seeded volunteers, zero simulated ETAs, and no Reset button.'}
                </p>

                <form onSubmit={handleSetupOrLogin} className="pilot-auth-form" id="pilot-coord-auth-form">
                  {statusInfo === null && !isOffline && (
                    <p className="pilot-msg" role="status">Checking workspace status with Pilot API...</p>
                  )}
                  {isOffline && (
                    <p className="pilot-msg is-err" role="alert">
                      Pilot API unreachable. Confirm SAM Local / backend server is running.
                    </p>
                  )}
                  {!statusInfo?.initialized && (
                    <label>
                      Organization / Hub name
                      <input
                        id="pilot-workspace-input"
                        type="text"
                        required
                        value={workspaceInput}
                        onChange={(e) => setWorkspaceInput(e.target.value)}
                      />
                    </label>
                  )}
                  <label>
                    Coordinator passcode
                    <input
                      id="pilot-passcode-input"
                      type="password"
                      required
                      minLength={4}
                      placeholder="4+ characters"
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                    />
                  </label>
                  {notice && (
                    <p className={notice.ok ? 'pilot-msg is-ok' : 'pilot-msg is-err'} role="alert">
                      {notice.text}
                    </p>
                  )}
                  <button type="submit" id="pilot-auth-submit-btn" className="btn btn-hero is-cyan" disabled={busy}>
                    <span>{statusInfo?.initialized ? 'Sign in as coordinator' : 'Create coordinator workspace'}</span>
                    <Icon kind="arrow" size={18} />
                  </button>
                </form>
              </div>
              <div className="pilot-auth-art">
                <BlanketBoxArtwork className="desk-art-frame" showDivider={false} />
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="desk-hero-banner" aria-label="Pilot coordinator overview">
              <div className="desk-hero-left">
                <div className="desk-hero-title-row">
                  <h1>{dashboard?.workspaceName || 'Pilot Coordinator Desk'}</h1>
                  <div className="desk-mode-tabs" role="tablist" aria-label="Pilot workspace section">
                    <button
                      type="button"
                      id="pilot-tab-pickups"
                      role="tab"
                      aria-selected={activeTab === 'pickups'}
                      className={`desk-mode-tab ${activeTab === 'pickups' ? 'is-active' : ''}`}
                      onClick={() => setActiveTab('pickups')}
                    >
                      Aid Pickups ({pickups.length})
                    </button>
                    <button
                      type="button"
                      id="pilot-tab-shifts"
                      role="tab"
                      aria-selected={activeTab === 'shifts'}
                      className={`desk-mode-tab ${activeTab === 'shifts' ? 'is-active' : ''}`}
                      onClick={() => setActiveTab('shifts')}
                    >
                      Volunteer Shifts ({shifts.length})
                    </button>
                  </div>
                </div>
                <div className="desk-count-row">
                  <span className="desk-count-pill">Volunteers <strong>{volunteers.length}</strong></span>
                  <span className={`desk-count-pill ${attentionCount > 0 ? 'is-amber' : ''}`}>
                    Needs attention <strong>{attentionCount}</strong>
                  </span>
                  <span className="desk-count-pill is-progress">
                    In progress <strong>{progressCount}</strong>
                  </span>
                  <span className={`desk-count-pill ${completedCount > 0 ? 'is-green' : ''}`}>
                    Completed <strong>{completedCount}</strong>
                  </span>
                </div>
              </div>
              <div className="desk-hero-art">
                <BlanketBoxArtwork className="desk-art-frame" showDivider={false} />
              </div>
            </section>

            {notice && (
              <div className={`pilot-banner ${notice.ok ? 'is-ok' : 'is-err'}`} role="status">
                <span>{notice.text}</span>
              </div>
            )}

            {latestInvite && (
              <div className="pilot-invite-banner" id="volunteer-invite-banner" role="status">
                <div>
                  <strong>Volunteer onboarded: {latestInvite.name}</strong>
                  <p>
                    Share ID <code>{latestInvite.volunteerId}</code> and temporary PIN <code>{latestInvite.pin}</code> so they can sign in on Volunteer Phone.
                  </p>
                </div>
                <button type="button" className="btn-back-landing" onClick={() => setLatestInvite(null)}>
                  Dismiss
                </button>
              </div>
            )}

            {dashboard === null ? (
              <section className="status-panel" aria-live="polite">
                <h2 className="bundle-title">Loading Pilot workspace...</h2>
                <p className="shift-summary-text">
                  Fetching registered volunteers, pickups, and shifts from DynamoDB.
                </p>
              </section>
            ) : activeTab === 'shifts' ? (
              <div className="desk-two-col">
                <div className="queue-column">
                  <section className="queue-panel" aria-label="Pilot shifts schedule">
                    <div className="queue-panel-head">
                      <h2 className="panel-heading">Schedule shift</h2>
                    </div>
                    <form onSubmit={handleCreateShift} className="create-pickup-form" id="pilot-create-shift-form">
                      <label>
                        Category
                        <select id="pilot-shift-cat" value={shiftCat} onChange={(e) => setShiftCat(e.target.value)}>
                          {(dashboard?.shiftCategories || ['Tutoring', 'Elderly Visits', 'Community Clean-up']).map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Shift title
                        <input id="pilot-shift-title" type="text" required placeholder="e.g. Reading Support Table" value={shiftTitle} onChange={(e) => setShiftTitle(e.target.value)} />
                      </label>
                      <label>
                        Scheduled time
                        <input id="pilot-shift-time" type="text" required placeholder="e.g. Sat 10:00-12:00" value={shiftTime} onChange={(e) => setShiftTime(e.target.value)} />
                      </label>
                      <label>
                        Location
                        <input id="pilot-shift-loc" type="text" required placeholder="e.g. Maple Library Room 2" value={shiftLocation} onChange={(e) => setShiftLocation(e.target.value)} />
                      </label>
                      <label>
                        Assign volunteer (optional)
                        <select id="pilot-shift-vol" value={shiftVolId} onChange={(e) => setShiftVolId(e.target.value)}>
                          <option value="">Open to any registered volunteer</option>
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>{v.name} ({v.id})</option>
                          ))}
                        </select>
                      </label>
                      <button type="submit" id="pilot-submit-shift-btn" className="btn-cpf-submit" disabled={busy}>
                        Create volunteer shift
                      </button>
                    </form>
                  </section>
                </div>

                <div className="detail-column">
                  <section className="status-panel">
                    <div className="queue-panel-head">
                      <h2 className="panel-heading">Scheduled shifts ({shifts.length})</h2>
                      <span className="queue-summary">Excluded from pickup CSV · No pickup codes</span>
                    </div>
                    {shifts.length === 0 ? (
                      <p className="queue-empty">No volunteer shifts scheduled yet. Create one on the left.</p>
                    ) : (
                      <div className="queue-grid">
                        {shifts.map((sh) => (
                          <div key={sh.shiftId} className={`queue-card tone-${sh.status === 'COMPLETED' ? 'completed' : 'ready'}`}>
                            <div className="qc-top">
                              <div className="qc-title-group">
                                <strong>{sh.title}</strong>
                                <span className="qc-id">{sh.shiftId} · {sh.category}</span>
                              </div>
                              <span className={`qc-pill tone-${sh.status === 'COMPLETED' ? 'completed' : 'active'}`}>
                                {SHIFT_STATUS_LABELS[sh.status] || sh.status}
                              </span>
                            </div>
                            <div className="qc-meta">
                              <span>{sh.scheduledTime}</span>
                              <span>·</span>
                              <span>{sh.location}</span>
                              <span>·</span>
                              <span>{sh.volunteerLabel}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            ) : (
              <div className="desk-two-col">
                <div className="queue-column">
                  <section className="queue-panel" aria-label="Volunteer roster">
                    <div className="queue-panel-head">
                      <h2 className="panel-heading">Registered volunteers ({volunteers.length})</h2>
                      <button
                        type="button"
                        id="pilot-toggle-vol-btn"
                        className="btn-add-pickup"
                        onClick={() => setShowVolForm((p) => !p)}
                      >
                        {showVolForm ? 'Close' : '+ Add volunteer'}
                      </button>
                    </div>

                    {showVolForm && (
                      <form onSubmit={handleCreateVolunteer} className="create-pickup-form" id="pilot-create-vol-form">
                        <label>
                          Display name (fictional / pilot alias)
                          <input id="pilot-vol-name" type="text" required placeholder="e.g. Samira K." value={volName} onChange={(e) => setVolName(e.target.value)} />
                        </label>
                        <div className="cpf-row">
                          <label>
                            Zone / Hub
                            <input id="pilot-vol-area" type="text" placeholder="e.g. North" value={volArea} onChange={(e) => setVolArea(e.target.value)} />
                          </label>
                          <label>
                            Travel est. (min)
                            <input id="pilot-vol-travel" type="number" min="1" max="180" required value={volTravel} onChange={(e) => setVolTravel(e.target.value)} />
                          </label>
                        </div>
                        <button type="submit" id="pilot-submit-vol-btn" className="btn-cpf-submit" disabled={busy}>
                          Register volunteer &amp; issue PIN
                        </button>
                      </form>
                    )}

                    {volunteers.length === 0 ? (
                      <p className="queue-empty">No volunteers registered yet. Add volunteers to offer pickups.</p>
                    ) : (
                      <div className="pilot-vol-list">
                        {volunteers.map((v) => (
                          <div key={v.id} className="pilot-vol-row">
                            <div>
                              <strong>{v.name}</strong>{' '}
                              <span className="qc-id">{v.id} · {v.travelMinutes}m travel</span>
                              {v.area && <div className="qc-meta"><span>Zone: {v.area}</span></div>}
                            </div>
                            <div className="vol-btn-group">
                              <button
                                type="button"
                                className="btn-manual"
                                disabled={busy}
                                onClick={() => toggleVolAvailability(v)}
                              >
                                {v.available ? 'Available' : 'Unavailable'}
                              </button>
                              <button
                                type="button"
                                id={`pilot-vol-remove-${v.id}`}
                                className="btn-manual"
                                disabled={busy}
                                onClick={() => removeVolunteer(v)}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="queue-panel" aria-label="Pilot aid pickup queue">
                    <div className="queue-panel-head">
                      <h2 className="panel-heading">Aid pickups</h2>
                      <button
                        type="button"
                        id="pilot-toggle-pickup-btn"
                        className="btn-add-pickup"
                        onClick={() => setShowPickupForm((p) => !p)}
                      >
                        {showPickupForm ? 'Close' : '+ New pickup'}
                      </button>
                    </div>

                    {showPickupForm && (
                      <form onSubmit={handleCreatePickup} className="create-pickup-form" id="pilot-create-pickup-form">
                        <div className="cpf-row">
                          <label>
                            Category
                            <select id="pilot-p-cat" value={pCat} onChange={(e) => setPCat(e.target.value)}>
                              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </label>
                          <label>
                            Item name
                            <input id="pilot-p-item" type="text" required placeholder="e.g. Thermal Blanket Bundle" value={pItem} onChange={(e) => setPItem(e.target.value)} />
                          </label>
                        </div>
                        <div className="cpf-row">
                          <label>
                            Quantity
                            <input id="pilot-p-qty" type="number" min="1" max="10000" required value={pQty} onChange={(e) => setPQty(e.target.value)} />
                          </label>
                          <label>
                            Unit
                            <input id="pilot-p-unit" type="text" required placeholder="blankets / winter kits" value={pUnit} onChange={(e) => setPUnit(e.target.value)} />
                          </label>
                        </div>
                        <div className="cpf-row">
                          <label>
                            Needed by (optional)
                            <input id="pilot-p-needed" type="text" placeholder="e.g. Northside Night Shelter" value={pNeededBy} onChange={(e) => setPNeededBy(e.target.value)} />
                          </label>
                          <label>
                            Area hint (pre-accept)
                            <input id="pilot-p-area" type="text" placeholder="e.g. North District" value={pAreaHint} onChange={(e) => setPAreaHint(e.target.value)} />
                          </label>
                        </div>
                        <label>
                          Exact pickup address (coordinator + accepted volunteer only)
                          <input id="pilot-p-addr" type="text" required placeholder="e.g. 742 Oak Desk B" value={pAddress} onChange={(e) => setPAddress(e.target.value)} />
                        </label>
                        <label>
                          Handoff instructions
                          <input id="pilot-p-inst" type="text" required placeholder="e.g. Ring bell at side loading door" value={pInstructions} onChange={(e) => setPInstructions(e.target.value)} />
                        </label>
                        <div className="cpf-row-3">
                          <label>
                            Offer window (m)
                            <input id="pilot-p-offer-m" type="number" min="1" max="240" required value={pOfferMin} onChange={(e) => setPOfferMin(e.target.value)} />
                          </label>
                          <label>
                            Check-in due (m)
                            <input id="pilot-p-checkin-m" type="number" min="1" max="240" required value={pCheckInMin} onChange={(e) => setPCheckInMin(e.target.value)} />
                          </label>
                          <label>
                            Cutoff (m)
                            <input id="pilot-p-cutoff-m" type="number" min="1" max="720" required value={pCutoffMin} onChange={(e) => setPCutoffMin(e.target.value)} />
                          </label>
                        </div>
                        <button type="submit" id="pilot-submit-pickup-btn" className="btn-cpf-submit" disabled={busy}>
                          Save aid pickup
                        </button>
                      </form>
                    )}

                    <div className="category-filter-row">
                      <label className="cat-filter-label" htmlFor="pilot-category-filter">Category</label>
                      <select
                        id="pilot-category-filter"
                        className="category-select"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                      >
                        <option value="all">All categories ({pickups.length})</option>
                        {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>

                    <div className="queue-tabs" role="tablist">
                      <button type="button" className={`tab-btn ${queueFilter === 'all' ? 'is-active' : ''}`} onClick={() => setQueueFilter('all')}>All ({pickups.length})</button>
                      <button type="button" className={`tab-btn ${attentionCount > 0 ? 'has-amber' : ''} ${queueFilter === 'attention' ? 'is-active' : ''}`} onClick={() => setQueueFilter('attention')}>Needs attention ({attentionCount})</button>
                      <button type="button" className={`tab-btn ${queueFilter === 'progress' ? 'is-active' : ''}`} onClick={() => setQueueFilter('progress')}>In progress ({progressCount})</button>
                      <button type="button" className={`tab-btn ${completedCount > 0 ? 'has-green' : ''} ${queueFilter === 'completed' ? 'is-active' : ''}`} onClick={() => setQueueFilter('completed')}>Completed ({completedCount})</button>
                    </div>

                    {filteredPickups.length === 0 ? (
                      <p className="queue-empty">No pickups match this view yet.</p>
                    ) : (
                      <div className="queue-grid" role="list">
                        {filteredPickups.map((p) => {
                          const selected = activePickup?.id === p.id;
                          const tone = getTone(p.status);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              role="listitem"
                              className={`queue-card tone-${tone} ${selected ? 'is-selected' : ''}`}
                              onClick={() => setSelectedPickupId(p.id)}
                            >
                              <div className="qc-top">
                                <div className="qc-title-with-art">
                                  <CategoryArtwork category={p.category} size={34} />
                                  <div className="qc-title-group">
                                    <strong>{p.itemName}</strong>
                                    <span className="qc-id">{p.id}</span>
                                  </div>
                                </div>
                                <span className={`qc-pill tone-${tone}`}>{PILOT_STATUS_LABELS[p.status] || p.status}</span>
                              </div>
                              <div className="qc-cat-row">
                                <span className="qc-category">{p.category}</span>
                                <span className={`risk-pill risk-${(p.riskLevel || 'LOW').toLowerCase()}`}>{p.riskLabel}</span>
                              </div>
                              <div className="qc-meta">
                                <span>{p.quantity} {p.unit}</span>
                                <span>·</span>
                                <span>Needed by: {p.neededBy || 'Not specified'}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="csv-controls">
                      <button type="button" id="pilot-csv-btn" className="btn-csv" onClick={downloadPilotCsv}>
                        <Icon kind="download" size={14} />
                        <span>Download pickup history CSV</span>
                      </button>
                      <button type="button" id="pilot-export-btn" className="btn-csv" onClick={downloadWorkspaceExport}>
                        <Icon kind="download" size={14} />
                        <span>Export JSON</span>
                      </button>
                      <button type="button" id="pilot-privacy-toggle-btn" className="btn-manual" onClick={() => setShowPrivacyControls((p) => !p)}>
                        Data &amp; privacy
                      </button>
                      {csvNote && <span className="csv-note">{csvNote}</span>}
                    </div>
                    {showPrivacyControls && (
                      <form onSubmit={handleDeleteWorkspace} className="create-pickup-form" id="pilot-delete-workspace-form">
                        <p className="shift-summary-text">
                          Exact donor addresses stay hidden until volunteer acceptance, and address reveals are audited. Confirm with your coordinator passcode to permanently delete this workspace from DynamoDB:
                        </p>
                        <div className="pilot-verify-row">
                          <input
                            id="pilot-delete-passcode"
                            type="password"
                            required
                            placeholder="Confirm coordinator passcode"
                            value={deletePasscode}
                            onChange={(e) => setDeletePasscode(e.target.value)}
                          />
                          <button type="submit" id="pilot-delete-workspace-btn" className="btn btn-decline-offer" disabled={busy}>
                            Delete workspace
                          </button>
                        </div>
                      </form>
                    )}
                  </section>
                </div>

                <div className="detail-column">
                  {!activePickup ? (
                    <section className="status-panel">
                      <h2 className="bundle-title">Ready to start your NGO Pilot</h2>
                      <p className="shift-summary-text">
                        Pilot mode starts empty. Add your volunteers on the left and create an aid pickup with pickup address, handoff instructions, and real minute windows.
                      </p>
                    </section>
                  ) : (
                    <>
                      <section className={`status-panel tone-${getTone(activePickup.status)}`}>
                        <div className="panel-top-row">
                          <div className="panel-title-with-art">
                            <CategoryArtwork category={activePickup.category} size={46} />
                            <div>
                              <span className="eyebrow-tag">{activePickup.category} · {activePickup.pickupAddress}</span>
                              <h2 className="bundle-title">
                                {activePickup.itemName} <span className="bundle-id-tag">({activePickup.id})</span>{' '}
                                <span className="bundle-count">· {activePickup.quantity} {activePickup.unit}</span>
                              </h2>
                            </div>
                          </div>
                          <span className={`status-badge tone-${getTone(activePickup.status)}`}>
                            <span>{PILOT_STATUS_LABELS[activePickup.status] || activePickup.status}</span>
                          </span>
                        </div>

                        <div className={`pickup-risk-card risk-${(activePickup.riskLevel || 'LOW').toLowerCase()}`} data-testid="pilot-pickup-risk">
                          <div className="risk-card-head">
                            <span className="risk-badge-label">
                              <strong>Pickup risk: {activePickup.riskLabel}</strong>
                            </span>
                            <span className="risk-scope-tag">Applies to pickup</span>
                          </div>
                          <p className="risk-reason">{activePickup.riskReason}</p>
                          <span className="risk-next-action">Next action: {activePickup.riskNextAction}</span>
                        </div>

                        <div className="metrics-row">
                          <div className="metric-box">
                            <span className="metric-label">Assigned / Offered</span>
                            <strong className="metric-value">
                              {activePickup.status === 'AWAITING_ACCEPTANCE'
                                ? `Offer: ${activePickup.offerVolunteerLabel}`
                                : activePickup.assignedVolunteerLabel}
                            </strong>
                          </div>
                          <div className="metric-box">
                            <span className="metric-label">Needed by</span>
                            <strong className="metric-value">{activePickup.neededBy || 'Not specified'}</strong>
                          </div>
                          <div className="metric-box">
                            <span className="metric-label">Cutoff remaining</span>
                            <strong className="metric-value">{activePickup.cutoffRemainingMinutes} min left</strong>
                          </div>
                          <div className="metric-box">
                            <span className="metric-label">Completion</span>
                            <strong className="metric-value">{activePickup.completionCount} / 1</strong>
                          </div>
                        </div>

                        <div className="pilot-instructions-box">
                          <strong>Handoff instructions</strong>
                          <p>{activePickup.handoffInstructions}</p>
                        </div>

                        {activePickup.offerOutcomeReason && activePickup.status === 'NO_SHOW' && (
                          <div className="alert-panel is-danger" role="status">
                            <Icon kind="alert" size={18} />
                            <div>
                              <strong>Needs attention — {activePickup.offerOutcome}</strong>
                              <p>{activePickup.offerOutcomeReason}. Offer to an eligible volunteer below or extend cutoff.</p>
                            </div>
                          </div>
                        )}

                        {(activePickup.status === 'OPEN' || activePickup.status === 'NO_SHOW') && (
                          <div className="backup-selector-panel">
                            <strong>Registered volunteers vs cutoff</strong>
                            {!(activePickup.backupOptions || []).length ? (
                              <p className="queue-empty">Register at least one volunteer first.</p>
                            ) : (
                              <div className="backup-options">
                                {activePickup.backupOptions.map((opt) => (
                                  <div
                                    key={opt.id}
                                    className={`backup-option ${opt.recommended ? 'is-selected' : ''} ${!opt.eligible ? 'is-excluded' : ''}`}
                                  >
                                    <div className="bo-head">
                                      <strong>{opt.name} ({opt.id})</strong>
                                      {opt.recommended && <span className="bo-badge is-rec">Recommended</span>}
                                      {!opt.eligible && <span className="bo-badge is-excl">Excluded</span>}
                                    </div>
                                    <span className="bo-eta">{opt.etaLabel}</span>
                                    {opt.exclusionReason && <span className="bo-reason">{opt.exclusionReason}</span>}
                                    {opt.eligible && (
                                      <button
                                        type="button"
                                        id={`pilot-offer-btn-${opt.id}`}
                                        className="btn-cpf-submit"
                                        disabled={busy}
                                        onClick={() => sendOffer(activePickup.id, opt.id)}
                                      >
                                        Offer pickup to {opt.name}
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                            {!activePickup.hasEligibleBackup && (
                              <button
                                type="button"
                                id="pilot-extend-window-btn"
                                className="btn btn-hero is-amber"
                                disabled={busy}
                                onClick={() => extendWindow(activePickup.id)}
                              >
                                Extend pickup cutoff (+15 min)
                              </button>
                            )}
                          </div>
                        )}

                        {activePickup.status === 'AWAITING_ACCEPTANCE' && (
                          <div className="alert-panel is-amber" role="status">
                            <Icon kind="clock" size={18} />
                            <div>
                              <strong>Awaiting volunteer phone response ({activePickup.offerVolunteerLabel})</strong>
                              <p>
                                Offer expires at {formatUtcShort(activePickup.offerExpiresAt)}. Pickup code &amp; exact address remain withheld until the volunteer accepts on their phone.
                              </p>
                            </div>
                          </div>
                        )}

                        {activePickup.status === 'CLAIMED' && (
                          <div className="alert-panel" role="status">
                            <Icon kind="clock" size={18} />
                            <div>
                              <strong>Accepted by {activePickup.assignedVolunteerLabel}</strong>
                              <p>
                                Waiting for volunteer check-in by {formatUtcShort(activePickup.deadline)}. Only the volunteer holds their single-use pickup code.
                              </p>
                            </div>
                          </div>
                        )}

                        {activePickup.status === 'CHECKED_IN' && (
                          <form onSubmit={(e) => verifyHandoff(e, activePickup.id)} className="pilot-verify-form" id="pilot-verify-form">
                            <strong>Verify final handoff (Coordinator desk)</strong>
                            <p>Ask {activePickup.assignedVolunteerLabel} for their single-use pickup code.</p>
                            <div className="pilot-verify-row">
                              <input
                                id="pilot-verify-code"
                                type="text"
                                required
                                placeholder="e.g. P-A1B2C3D4"
                                value={verifyCodeInput}
                                onChange={(e) => setVerifyCodeInput(e.target.value)}
                              />
                              <button type="submit" id="pilot-verify-btn" className="btn btn-mint" disabled={busy}>
                                Verify &amp; complete (1 / 1)
                              </button>
                            </div>
                            {verifyOutcome && (
                              <div className={`api-toast ${verifyOutcome.http === 200 ? 'is-ok' : 'is-err'}`} role="status">
                                <strong>{verifyOutcome.http} · {verifyOutcome.outcome}</strong>
                                <span>{verifyOutcome.message}</span>
                              </div>
                            )}
                          </form>
                        )}

                        {activePickup.status === 'COMPLETED' && (
                          <div className="proof-strip" id="pilot-completed-strip">
                            <div className="receipt-panel">
                              <div className="receipt-meta">
                                <span className="receipt-badge">1 / 1 Handoff Verified</span>
                                <strong>{activePickup.itemName} ({activePickup.id})</strong>
                                <p>Completed at {formatUtcShort(activePickup.completedAt)} · Zero pickup codes in receipt or logs.</p>
                              </div>
                              <button
                                type="button"
                                id="pilot-download-receipt-btn"
                                className="btn btn-mint"
                                onClick={() => downloadPilotReceipt(activePickup)}
                              >
                                Download receipt
                              </button>
                            </div>
                          </div>
                        )}
                      </section>

                      <section className="side-panel" aria-label="Pilot pickup history">
                        <div className="side-head">
                          <h2>Pickup history</h2>
                          <span className="side-sub">{activePickup.id} · DynamoDB</span>
                        </div>
                        <ol className="audit-list">
                          {(activePickup.events || []).map((ev, i) => (
                            <li key={`${ev.type}-${ev.at}-${i}`} className={ev.type === 'COMPLETED' ? 'is-completed' : ''}>
                              <span className="audit-dot" aria-hidden="true" />
                              <div className="audit-text">
                                <strong>{ev.type.replaceAll('_', ' ')}</strong>
                                <span>{ev.actorLabel}{ev.detail ? ` — ${ev.detail}` : ''}</span>
                              </div>
                              <time>{formatUtcShort(ev.at)}</time>
                            </li>
                          ))}
                        </ol>
                      </section>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
