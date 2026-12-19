import React, { useCallback, useEffect, useRef, useState } from 'react';
import CategoryArtwork from './CategoryArtwork.jsx';

const VOL_TOKEN_KEY = 'lastbundle-pilot-vol-token';
const VOL_CODES_KEY = 'lastbundle-pilot-vol-codes';

function readVolCodes() {
  try { return JSON.parse(sessionStorage.getItem(VOL_CODES_KEY) || '{}'); } catch { return {}; }
}

async function volFetch(path, options = {}, token = null) {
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

export default function VolunteerPhoneDesk({
  onBackToLanding,
  onOpenCoordinator,
  Icon,
}) {
  const [token, setToken] = useState(() => sessionStorage.getItem(VOL_TOKEN_KEY) || '');
  const [volIdInput, setVolIdInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [meData, setMeData] = useState(null);
  const [tab, setTab] = useState('pickups');
  const [codesByPickup, setCodesByPickup] = useState(readVolCodes);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const pollRef = useRef(false);

  useEffect(() => {
    sessionStorage.setItem(VOL_CODES_KEY, JSON.stringify(codesByPickup));
  }, [codesByPickup]);

  const loadMe = useCallback(async () => {
    if (!token || pollRef.current) return;
    pollRef.current = true;
    try {
      const res = await volFetch('/api/pilot/volunteer/me', {}, token);
      setIsOffline(false);
      if (res.http === 401 || res.http === 403) {
        sessionStorage.removeItem(VOL_TOKEN_KEY);
        setToken('');
        setMeData(null);
        return;
      }
      if (res.ok) {
        setMeData(res.data);
      }
    } catch {
      setIsOffline(true);
    } finally {
      pollRef.current = false;
    }
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    let tid = null;
    async function loop() {
      await loadMe();
      if (!cancelled) tid = setTimeout(loop, 1100);
    }
    loop();
    return () => {
      cancelled = true;
      if (tid) clearTimeout(tid);
    };
  }, [token, loadMe]);

  async function handleLogin(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await volFetch('/api/pilot/auth/volunteer', {
        method: 'POST',
        body: JSON.stringify({ volunteerId: volIdInput, pin: pinInput }),
      });
      if (res.ok && res.data?.token) {
        sessionStorage.setItem(VOL_TOKEN_KEY, res.data.token);
        setToken(res.data.token);
        setPinInput('');
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome || (res.http === 404 ? 'Pilot backend is not deployed on this link yet — use Log in (Volunteer) on the home page.' : 'Sign in failed') });
      }
    } catch {
      setIsOffline(true);
      setNotice({ ok: false, text: 'Pilot API unreachable.' });
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(VOL_TOKEN_KEY);
    sessionStorage.removeItem(VOL_CODES_KEY);
    setCodesByPickup({});
    setToken('');
    setMeData(null);
    setNotice(null);
  }

  async function respondOffer(pickupId, accept) {
    setBusy(true);
    setNotice(null);
    try {
      const endpoint = `/api/pilot/volunteer/pickups/${encodeURIComponent(pickupId)}/${accept ? 'accept' : 'decline'}`;
      const res = await volFetch(endpoint, { method: 'POST', body: '{}' }, token);
      if (res.ok) {
        if (accept && res.data?.pickupCode) {
          setCodesByPickup((prev) => ({ ...prev, [pickupId]: res.data.pickupCode }));
        }
        setNotice({ ok: true, text: accept ? `Accepted ${pickupId}. Exact address & pickup code unlocked.` : `Declined offer for ${pickupId}.` });
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
      await loadMe();
    } finally {
      setBusy(false);
    }
  }

  async function checkInPickup(pickupId) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await volFetch(`/api/pilot/volunteer/pickups/${encodeURIComponent(pickupId)}/check-in`, { method: 'POST', body: '{}' }, token);
      if (res.ok) {
        setNotice({ ok: true, text: `Checked in for ${pickupId}. Show your pickup code at handoff.` });
      } else {
        setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      }
      await loadMe();
    } finally {
      setBusy(false);
    }
  }

  async function toggleMyAvailability() {
    if (!meData?.volunteer) return;
    setBusy(true);
    try {
      await volFetch(
        '/api/pilot/volunteer/availability',
        { method: 'POST', body: JSON.stringify({ available: !meData.volunteer.available }) },
        token
      );
      await loadMe();
    } finally {
      setBusy(false);
    }
  }

  async function actShift(shiftId, action) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await volFetch(`/api/pilot/volunteer/shifts/${encodeURIComponent(shiftId)}/${action}`, { method: 'POST', body: '{}' }, token);
      if (res.ok) setNotice({ ok: true, text: `Shift ${shiftId}: ${res.data.outcome}` });
      else setNotice({ ok: false, text: res.data?.message || res.data?.outcome });
      await loadMe();
    } finally {
      setBusy(false);
    }
  }

  const vol = meData?.volunteer;
  const pickups = meData?.pickups || [];
  const shifts = meData?.shifts || [];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <Icon kind="box" size={16} />
          </span>
          <span className="brand-title">Last Bundle</span>
          <span className="brand-divider" aria-hidden="true">/</span>
          <span className="mode-pill is-pilot">Volunteer phone</span>
        </div>

        <div className="topbar-right">
          <button type="button" className="btn-back-landing" onClick={onBackToLanding}>Overview</button>
          <button type="button" className="btn-back-landing" onClick={onOpenCoordinator}>Coordinator</button>
          {token && (
            <button type="button" id="vol-signout-btn" className="btn-reset-top" onClick={signOut}>
              <span>Sign out</span>
            </button>
          )}
        </div>
      </header>

      <main className="volunteer-phone-main">
        {!token ? (
          <section className="pilot-auth-card" aria-labelledby="vol-login-heading">
            <span className="mode-pill is-pilot">Volunteer sign in</span>
            <h1 id="vol-login-heading">Open your volunteer assignments</h1>
            <p>Sign in with the Volunteer ID and PIN given by your NGO coordinator.</p>
            <form onSubmit={handleLogin} className="pilot-auth-form" id="vol-login-form">
              <label>
                Volunteer ID
                <input
                  id="vol-id-input"
                  type="text"
                  required
                  placeholder="e.g. VOL-001"
                  value={volIdInput}
                  onChange={(e) => setVolIdInput(e.target.value)}
                />
              </label>
              <label>
                PIN
                <input
                  id="vol-pin-input"
                  type="password"
                  required
                  placeholder="6-character PIN"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                />
              </label>
              {notice && <p className="pilot-msg is-err" role="alert">{notice.text}</p>}
              <button type="submit" id="vol-login-submit-btn" className="btn btn-hero is-cyan" disabled={busy}>
                <span>Sign in</span>
                <Icon kind="arrow" size={18} />
              </button>
            </form>
          </section>
        ) : (
          <div className="volunteer-phone-stack">
            <section className="status-panel">
              <div className="panel-top-row">
                <div>
                  <span className="eyebrow-tag">{vol?.id} · {vol?.area || 'Local route'}</span>
                  <h1 className="bundle-title">{vol?.name || 'Volunteer'}</h1>
                </div>
                <button
                  type="button"
                  id="vol-avail-toggle-btn"
                  className={`tab-btn ${vol?.available ? 'has-green is-active' : 'has-amber'}`}
                  disabled={busy}
                  onClick={toggleMyAvailability}
                >
                  {vol?.available ? 'Available for offers' : 'Paused'}
                </button>
              </div>
              <div className="desk-mode-tabs">
                <button type="button" id="vol-tab-pickups" className={`desk-mode-tab ${tab === 'pickups' ? 'is-active' : ''}`} onClick={() => setTab('pickups')}>
                  My Pickups ({pickups.length})
                </button>
                <button type="button" id="vol-tab-shifts" className={`desk-mode-tab ${tab === 'shifts' ? 'is-active' : ''}`} onClick={() => setTab('shifts')}>
                  My Shifts ({shifts.length})
                </button>
              </div>
              {isOffline && <p className="pilot-msg is-err">Local Pilot API unreachable.</p>}
              {meData === null && !isOffline && (
                <p className="pilot-msg" role="status">Loading your volunteer assignments...</p>
              )}
              {notice && <p className={`pilot-msg ${notice.ok ? 'is-ok' : 'is-err'}`} role="status">{notice.text}</p>}
            </section>

            {tab === 'pickups' ? (
              pickups.length === 0 ? (
                <section className="status-panel">
                  <p className="queue-empty">No pickups offered or assigned to you right now.</p>
                </section>
              ) : (
                pickups.map((p) => {
                  const myCode = codesByPickup[p.id];
                  const activeHolder = p.status === 'CLAIMED' || p.status === 'CHECKED_IN';
                  return (
                    <section key={p.id} className="status-panel" data-testid={`vol-pickup-${p.id}`}>
                      <div className="panel-top-row">
                        <div className="panel-title-with-art">
                          <CategoryArtwork category={p.category} size={40} />
                          <div>
                            <span className="eyebrow-tag">{p.category} · {p.id}</span>
                            <h2 className="bundle-title">{p.itemName} · {p.quantity} {p.unit}</h2>
                          </div>
                        </div>
                        <span className="status-badge tone-active">{p.status}</span>
                      </div>

                      <div className="metrics-row">
                        <div className="metric-box">
                          <span className="metric-label">Area</span>
                          <strong className="metric-value">{p.areaHint}</strong>
                        </div>
                        <div className="metric-box">
                          <span className="metric-label">Needed by</span>
                          <strong className="metric-value">{p.neededBy || 'Not specified'}</strong>
                        </div>
                        <div className="metric-box">
                          <span className="metric-label">Cutoff remaining</span>
                          <strong className="metric-value">{p.cutoffRemainingMinutes} min left</strong>
                        </div>
                      </div>

                      {!p.addressVisible ? (
                        <div className="pilot-redacted-box" data-testid={`vol-redacted-${p.id}`}>
                          Exact pickup address and handoff instructions remain hidden until you accept an active assignment.
                        </div>
                      ) : (
                        <div className="pilot-unlocked-box" data-testid={`vol-unlocked-${p.id}`}>
                          <div><strong>Pickup address:</strong> {p.pickupAddress}</div>
                          <div><strong>Handoff instructions:</strong> {p.handoffInstructions}</div>
                          <div className="vol-code-display">
                            <span>Your single-use handoff code:</span>
                            <strong id={`vol-code-${p.id}`}>{myCode || 'Stored on accepting device'}</strong>
                          </div>
                        </div>
                      )}

                      {p.status === 'AWAITING_ACCEPTANCE' && (
                        <div className="vol-action-row">
                          <span className="queue-summary">Respond before {formatUtcShort(p.offerExpiresAt)}</span>
                          <div className="vol-btn-group">
                            <button
                              type="button"
                              id={`vol-decline-${p.id}`}
                              className="btn btn-decline-offer"
                              disabled={busy}
                              onClick={() => respondOffer(p.id, false)}
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              id={`vol-accept-${p.id}`}
                              className="btn btn-mint"
                              disabled={busy}
                              onClick={() => respondOffer(p.id, true)}
                            >
                              Accept pickup
                            </button>
                          </div>
                        </div>
                      )}

                      {p.status === 'CLAIMED' && activeHolder && (
                        <button
                          type="button"
                          id={`vol-checkin-${p.id}`}
                          className="btn btn-hero is-cyan"
                          disabled={busy}
                          onClick={() => checkInPickup(p.id)}
                        >
                          Check in at pickup (due {formatUtcShort(p.deadline)})
                        </button>
                      )}
                    </section>
                  );
                })
              )
            ) : shifts.length === 0 ? (
              <section className="status-panel">
                <p className="queue-empty">No open or assigned shifts for you right now.</p>
              </section>
            ) : (
              shifts.map((sh) => (
                <section key={sh.shiftId} className="status-panel" data-testid={`vol-shift-${sh.shiftId}`}>
                  <div className="panel-top-row">
                    <div>
                      <span className="eyebrow-tag">{sh.category} · {sh.shiftId}</span>
                      <h2 className="bundle-title">{sh.title}</h2>
                    </div>
                    <span className="status-badge tone-active">{sh.status}</span>
                  </div>
                  <div className="qc-meta">
                    <span>{sh.scheduledTime}</span>
                    <span>·</span>
                    <span>{sh.location}</span>
                  </div>
                  {sh.status === 'OPEN' && (
                    <button type="button" id={`vol-shift-claim-${sh.shiftId}`} className="btn btn-mint" disabled={busy} onClick={() => actShift(sh.shiftId, 'claim')}>
                      Claim shift
                    </button>
                  )}
                  {sh.status === 'CLAIMED' && (
                    <button type="button" id={`vol-shift-checkin-${sh.shiftId}`} className="btn btn-mint" disabled={busy} onClick={() => actShift(sh.shiftId, 'check-in')}>
                      Check in to shift
                    </button>
                  )}
                  {sh.status === 'CHECKED_IN' && (
                    <button type="button" id={`vol-shift-finish-${sh.shiftId}`} className="btn btn-mint" disabled={busy} onClick={() => actShift(sh.shiftId, 'finish')}>
                      Finish shift
                    </button>
                  )}
                </section>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
