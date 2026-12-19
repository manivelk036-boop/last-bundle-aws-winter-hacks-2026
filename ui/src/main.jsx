import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { createHandoffReceipt } from './receipt.js';
import { nextDeskAction } from './desk-action.js';
import LandingPage from './LandingPage.jsx';
import PilotCoordinatorDesk from './PilotCoordinatorDesk.jsx';
import VolunteerPhoneDesk from './VolunteerPhoneDesk.jsx';
import RealWorkspace from './RealWorkspace.jsx';
import { WORKSPACE_STORAGE_KEY, parseStoredState } from './workspace.js';
import BlanketBoxArtwork from './BlanketBoxArtwork.jsx';
import CategoryArtwork from './CategoryArtwork.jsx';
import ShiftsPanel, { nextShiftAction, SHIFT_STATUS_LABELS } from './ShiftsPanel.jsx';
import LoginPage from './LoginPage.jsx';
import { DonorHome, VolunteerHome } from './RoleHome.jsx';
import {
  clearSession, loadSession, roleHomeHash, seedDemoWorkspace,
} from './auth.js';
import { createWorkspace } from './workspace.js';
import { demoEngine } from './demoApi.js';
import CitizenReportPage from './CitizenReport.jsx';

const STATUS_LABELS = {
  OPEN: 'Ready to claim',
  CLAIMED: 'Waiting for check-in',
  AWAITING_ACCEPTANCE: 'Awaiting acceptance',
  NO_SHOW: 'Missed check-in',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Pickup complete',
};

const OUTCOME_MESSAGES = {
  STATE: 'Ready',
  RESET: 'Bundle reset. Other pickups untouched.',
  CLAIMED: 'Volunteer A code issued.',
  OFFER_CREATED: 'Offer sent to backup. A’s old code revoked; no replacement code yet.',
  OFFER_ACCEPTED: 'Backup accepted offer. Single replacement code issued.',
  OFFER_DECLINED: 'Backup declined offer. Pickup returned to Needs attention.',
  OFFER_EXPIRED: 'Offer expired before response. Pickup returned to Needs attention.',
  OFFER_VOLUNTEER_MISMATCH: 'Only the offered backup volunteer can accept or decline.',
  OFFER_ALREADY_ACCEPTED: 'Offer already accepted. Duplicate code prevented.',
  OFFER_ALREADY_PENDING: 'An offer is already awaiting response on this pickup.',
  PICKUP_CUTOFF_PASSED: 'Pickup cutoff has passed. Offer cannot be accepted.',
  REASSIGNED: 'Backup volunteer assigned. A’s old code revoked.',
  CHECKED_IN: 'Backup volunteer checked in.',
  COMPLETED: 'Pickup recorded.',
  STALE_CODE: 'Old code rejected (409 STALE_CODE).',
  ALREADY_COMPLETED: 'Duplicate blocked (409 ALREADY_COMPLETED).',
  WRONG_CODE: 'Code does not match this bundle’s active volunteer.',
  INVALID_CODE_FORMAT: 'Invalid pickup code format.',
  CHECK_IN_DEADLINE_PASSED: 'Check-in window passed.',
  NO_REASSIGNABLE_NO_SHOW: 'Wait for Volunteer A’s timer to expire.',
  CHECK_IN_NOT_AVAILABLE: 'Volunteer can no longer check in.',
  ALREADY_ASSIGNED: 'Bundle already has an active volunteer.',
  INVALID_BACKUP_VOLUNTEER: 'Select an available backup volunteer.',
  BACKUP_UNAVAILABLE: 'Selected backup volunteer is unavailable.',
  BACKUP_CONFLICT: 'Backup volunteer is assigned to another active pickup.',
  BACKUP_CANNOT_MAKE_CUTOFF: 'Backup volunteer cannot arrive before the pickup cutoff.',
  ROSTER_UPDATED: 'Synthetic backup availability updated.',
  WINDOW_EXTENDED: 'Pickup cutoff extended by 15 minutes.',
  CUTOFF_UPDATED: 'Demo pickup cutoff updated.',
  CREATED: 'Aid pickup added to queue.',
  INVALID_CATEGORY: 'Select one of the 8 aid categories.',
  INVALID_ITEM_NAME: 'Enter an item name.',
  INVALID_QUANTITY: 'Quantity must be between 1 and 10,000.',
  INVALID_UNIT: 'Enter a unit (such as blankets, sealed boxes, or kits).',
  INVALID_PICKUP_LOCATION: 'Enter a pickup location.',
  INVALID_NEEDED_BY: 'Recipient group must be 80 characters or fewer.',
  INVALID_CUTOFF_MINUTES: 'Cutoff must be between 0 and 120 minutes.',
  LOCAL_STORAGE_UNAVAILABLE: 'DynamoDB Local is not responding.',
  BUSY_RETRY: 'Concurrent update won. Refresh and retry.',
};

const AID_CATEGORIES = [
  'Winter Essentials',
  'Food Kits',
  'Hygiene Kits',
  'School Supplies',
  'Clothing Kits',
  'Household Essentials',
  'Baby Essentials',
  'Disaster Relief Kits',
];

const DEFAULT_BACKUPS = [
  { id: 'B', label: 'Backup B · Maya (North)', available: true },
  { id: 'C', label: 'Backup C · Omar (South)', available: true },
];

function Icon({ kind, size = 18 }) {
  const paths = {
    box: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
    clock: 'M12 6v6l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
    alert: 'M12 9v4 M12 17h.01 M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
    check: 'M20 6L9 17l-5-5',
    checkCircle: 'M22 11.08V12a10 10 0 1 1-5.93-9.14 M22 4L12 14.01l-3-3',
    lock: 'M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z M12 15v3',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
    arrow: 'M5 12h14 M13 6l6 6-6 6',
    offline: 'M1 1l22 22 M16.72 11.06A10.94 10.94 0 0 1 19 12.55 M5 12.55a10.94 10.94 0 0 1 5.17-2.39 M8.53 16.11a6 6 0 0 1 6.95 0 M12 20h.01',
    loader: 'M12 2v4 M12 18v4 M4.93 4.93l2.83 2.83 M16.24 16.24l2.83 2.83 M2 12h4 M18 12h4 M4.93 19.07l2.83-2.83 M16.24 7.76l2.83-2.83',
    refresh: 'M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0 1 14.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
    users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[kind]} />
    </svg>
  );
}

function readStoredCodes() {
  try {
    return JSON.parse(sessionStorage.getItem('lastbundle-multi-codes') || '{}');
  } catch {
    return {};
  }
}

// Demo mode normally uses the Java/SAM API. On static hosting (the live
// GitHub Pages link) there is no API, so we fall back to the in-browser
// demo engine (synthetic data, labelled in the UI) instead of leaving
// every demo button disabled on "API offline".
let demoFallback = false;
export function isDemoFallback() { return demoFallback; }

async function apiCall(path, options, localFn) {
  if (!demoFallback) {
    try {
      const response = await fetch(path, options);
      const payload = await response.json().catch(() => null);
      if (payload && response.status !== 404 && response.status !== 405) {
        return { http: response.status, ...payload };
      }
    } catch { /* network down: fall through to demo engine */ }
    demoFallback = true;
  }
  return localFn();
}

async function fetchBundles() {
  return apiCall('/api/bundles', { cache: 'no-store' }, () => demoEngine.listBundles());
}

async function createPickupApi(body) {
  return apiCall('/api/bundles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, () => demoEngine.createBundle(body));
}

async function callBundleApi(bundleId, action, body) {
  return apiCall(
    `/api/bundles/${encodeURIComponent(bundleId)}/${action}`,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
    () => demoEngine.bundleAction(bundleId, action, body || {}),
  );
}

async function fetchShifts() {
  return apiCall('/api/shifts', { cache: 'no-store' }, () => demoEngine.listShifts());
}

async function callShiftApi(shiftId, action, body) {
  return apiCall(`/api/shifts/${encodeURIComponent(shiftId)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }, () => demoEngine.shiftAction(shiftId, action, body || {}));
}

async function setBackupAvailabilityApi(backupId, available) {
  return apiCall(`/api/backups/${encodeURIComponent(backupId)}/availability`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ available }),
  }, () => demoEngine.setBackupAvailability(backupId, available));
}

function getTone({ isLoading, isOffline, status }) {
  if (isOffline) return 'offline';
  if (isLoading) return 'loading';
  if (status === 'NO_SHOW') return 'noshow';
  if (status === 'AWAITING_ACCEPTANCE') return 'awaiting';
  if (status === 'COMPLETED') return 'completed';
  if (status === 'CLAIMED' || status === 'CHECKED_IN') return 'active';
  return 'ready';
}

function getStatusIcon(tone) {
  if (tone === 'offline') return 'offline';
  if (tone === 'loading') return 'loader';
  if (tone === 'noshow') return 'alert';
  if (tone === 'completed') return 'checkCircle';
  if (tone === 'active' || tone === 'awaiting') return 'clock';
  return 'box';
}

function getRiskIcon(riskLevel) {
  if (riskLevel === 'HIGH') return 'alert';
  if (riskLevel === 'MEDIUM') return 'clock';
  return 'checkCircle';
}

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function todayUtcDate() {
  return new Date().toISOString().slice(0, 10);
}

function queueGroupFor(status) {
  if (status === 'NO_SHOW') return 'attention';
  if (status === 'COMPLETED') return 'completed';
  return 'progress';
}

function buildTimelineSteps(state, secondsLeft, selectedBackupLabel, offerSecondsLeft = 0) {
  const status = state?.status;
  const volunteer = state?.volunteer;
  const volunteerLabel =
    state?.volunteerLabel || (volunteer && volunteer !== '-' ? `Volunteer ${volunteer}` : 'Backup');
  const events = state?.events || [];

  const claimA = events.find((e) => e.type === 'CLAIMED' && e.volunteer === 'A');
  const offerEv = [...events].reverse().find((e) => e.type === 'OFFER_CREATED');
  const offerAcceptEv = events.find((e) => e.type === 'OFFER_ACCEPTED' || e.type === 'REASSIGNED');
  const offerIssueEv = [...events]
    .reverse()
    .find((e) => e.type === 'OFFER_DECLINED' || e.type === 'OFFER_EXPIRED' || e.type === 'OFFER_REJECTED');
  const checkInEv = events.find((e) => e.type === 'CHECKED_IN');
  const completed = events.find((e) => e.type === 'COMPLETED');

  if (!status || status === 'OPEN') {
    return [
      {
        key: 'ready',
        title: 'Ready to claim',
        detail: status ? 'Pickup is open for Volunteer A' : 'Waiting for local SAM API',
        state: status ? 'current' : 'pending',
        time: null,
      },
      {
        key: 'window-a',
        title: '12s check-in window',
        detail: 'Expires if Volunteer A does not show',
        state: 'pending',
        time: null,
      },
      {
        key: 'offer',
        title: 'Offer & backup acceptance',
        detail: 'Revokes A’s code; replacement code issued on acceptance',
        state: 'pending',
        time: null,
      },
      {
        key: 'checkin',
        title: 'Confirm backup check-in',
        detail: 'Holds pickup open for verification',
        state: 'pending',
        time: null,
      },
      {
        key: 'complete',
        title: 'Single-use completion (1 / 1)',
        detail: 'Recorded once in DynamoDB Local',
        state: 'pending',
        time: null,
      },
    ];
  }

  const isBackupHolder = Boolean(volunteer && volunteer !== 'A' && volunteer !== '-');
  const isNoShow = status === 'NO_SHOW';
  const isAClaimed = status === 'CLAIMED' && volunteer === 'A';
  const isAwaiting = status === 'AWAITING_ACCEPTANCE';
  const isBackupClaimed = status === 'CLAIMED' && isBackupHolder;
  const isBackupCheckedIn = status === 'CHECKED_IN' && isBackupHolder;
  const isDone = status === 'COMPLETED';
  const assignedLabel = offerAcceptEv?.volunteerLabel || volunteerLabel;
  const offerLabel = state?.offerVolunteerLabel || offerEv?.volunteerLabel || selectedBackupLabel;

  return [
    {
      key: 'claim-a',
      title: 'Volunteer A claimed',
      detail: 'Initial pickup code issued',
      state: claimA ? 'done' : 'pending',
      time: claimA ? formatTime(claimA.at) : null,
    },
    {
      key: 'missed-a',
      title: isNoShow || offerEv || offerAcceptEv ? 'Missed check-in (Volunteer A)' : 'A check-in window',
      detail: isNoShow && !state?.offerOutcome
        ? '12s timer expired — offer pickup to eligible backup'
        : offerEv || offerAcceptEv
          ? 'A missed check-in; old code revoked'
          : isAClaimed
            ? `Timer running (${secondsLeft}s remaining)`
            : 'Pending',
      state: isNoShow && !state?.offerOutcome
        ? 'exception'
        : offerEv || offerAcceptEv
          ? 'done'
          : isAClaimed
            ? 'current'
            : 'pending',
      time: null,
    },
    {
      key: 'offer',
      title: offerAcceptEv
        ? `Accepted by ${assignedLabel}`
        : isAwaiting
          ? `Awaiting ${offerLabel}`
          : state?.offerOutcome
            ? `Offer ${state.offerOutcome.toLowerCase()} — re-offer needed`
            : `Offer to backup (${selectedBackupLabel})`,
      detail: offerAcceptEv
        ? 'Old code revoked; single replacement code active'
        : isAwaiting
          ? `A’s code revoked; ${offerSecondsLeft}s left to accept or decline`
          : state?.offerOutcomeReason
            ? state.offerOutcomeReason
            : 'Select eligible backup and send offer',
      state: offerAcceptEv ? 'done' : isAwaiting ? 'current' : state?.offerOutcome ? 'exception' : 'pending',
      time: offerAcceptEv
        ? formatTime(offerAcceptEv.at)
        : offerIssueEv
          ? formatTime(offerIssueEv.at)
          : offerEv
            ? formatTime(offerEv.at)
            : null,
    },
    {
      key: 'checkin',
      title: checkInEv ? `${checkInEv.volunteerLabel || volunteerLabel} checked in` : 'Confirm check-in',
      detail: checkInEv
        ? 'Check-in confirmed; ready to verify'
        : isBackupClaimed
          ? `${secondsLeft}s window active — confirm now`
          : 'Confirm arrival after acceptance',
      state: checkInEv || isDone ? 'done' : isBackupClaimed ? 'current' : 'pending',
      time: checkInEv ? formatTime(checkInEv.at) : null,
    },
    {
      key: 'complete',
      title: isDone ? '1 / 1 completion recorded' : 'Single-use completion',
      detail: isDone
        ? `Collected by ${volunteerLabel}`
        : isBackupCheckedIn
          ? 'Ready to test stale code & concurrent race'
          : 'Blocks duplicate redemptions',
      state: isDone ? 'done' : isBackupCheckedIn ? 'current' : 'pending',
      time: completed ? formatTime(completed.at) : null,
    },
  ];
}

function ProofAndReceiptStrip({ race, state, count }) {
  const receipt = createHandoffReceipt(state);
  if (!race && !receipt) return null;

  const indexed = (race || []).map((entry, idx) => ({ ...entry, reqNum: idx + 1 }));
  const accepted = indexed.find((r) => r.http === 200 && r.outcome === 'COMPLETED');
  const blocked = indexed.find((r) => r.http === 409 && r.outcome === 'ALREADY_COMPLETED');

  function downloadReceipt() {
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

  return (
    <section className="proof-strip" aria-label="Single-use proof and handoff receipt" aria-live="polite">
      {accepted && blocked ? (
        <div className="proof-cards">
          <div className="proof-card is-accepted">
            <div className="proof-card-head">
              <span className="proof-tag tag-mint">
                <Icon kind="checkCircle" size={15} /> {accepted.http} accepted
              </span>
              <span className="proof-req">Req #{accepted.reqNum}</span>
            </div>
            <strong>{accepted.outcome}</strong>
            <p>Committed once to DynamoDB Local.</p>
          </div>

          <div className="proof-card is-pivot">
            <Icon kind="shield" size={20} />
            <strong>
              <span data-testid="completion-proof">{count} / 1</span> completion
            </strong>
            <span>Verified for {state?.bundle}</span>
          </div>

          <div className="proof-card is-blocked">
            <div className="proof-card-head">
              <span className="proof-tag tag-danger">
                <Icon kind="lock" size={15} /> {blocked.http} duplicate blocked
              </span>
              <span className="proof-req">Req #{blocked.reqNum}</span>
            </div>
            <strong>{blocked.outcome}</strong>
            <p>Competing redemption rejected cleanly.</p>
          </div>
        </div>
      ) : (
        race && (
          <div className="proof-fallback">
            {indexed.map((entry) => (
              <div key={entry.reqNum} className={`proof-card ${entry.http === 200 ? 'is-accepted' : 'is-blocked'}`}>
                <strong>
                  Req #{entry.reqNum} · {entry.http} · {entry.outcome}
                </strong>
                <p>{OUTCOME_MESSAGES[entry.outcome] || ''}</p>
              </div>
            ))}
          </div>
        )
      )}

      {receipt && (
        <div className="receipt-panel" id="handoff-receipt">
          <div className="receipt-meta">
            <span className="receipt-badge">
              <Icon kind="checkCircle" size={14} /> Code-free receipt
            </span>
            <strong>{receipt.filename}</strong>
            <p>Volunteer, timestamp, and audit trail with zero pickup codes or hashes.</p>
          </div>
          <button
            type="button"
            id="download-receipt-btn"
            className="btn btn-mint"
            onClick={downloadReceipt}
          >
            <span>Download handoff receipt</span>
            <Icon kind="download" size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

function DispatchDesk({ onBackToLanding, onOpenPilot, onOpenVolunteer }) {
  const [activeTab, setActiveTab] = useState('pickups');
  const [bundles, setBundles] = useState([]);
  const [categories, setCategories] = useState(AID_CATEGORIES);
  const [backups, setBackups] = useState(DEFAULT_BACKUPS);
  const [shifts, setShifts] = useState([]);
  const [shiftVolunteers, setShiftVolunteers] = useState([]);
  const [selectedShiftId, setSelectedShiftId] = useState('SHIFT-001');
  const [shiftVolunteerChoice, setShiftVolunteerChoice] = useState('A');
  const [shiftResultById, setShiftResultById] = useState({});
  const [selectedId, setSelectedId] = useState('BLANKET-001');
  const [queueFilter, setQueueFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newCategory, setNewCategory] = useState('School Supplies');
  const [newItemName, setNewItemName] = useState('');
  const [newQuantity, setNewQuantity] = useState('12');
  const [newUnit, setNewUnit] = useState('kits');
  const [newPickupLocation, setNewPickupLocation] = useState('');
  const [newNeededBy, setNewNeededBy] = useState('');
  const [newCutoff, setNewCutoff] = useState('15');
  const [createError, setCreateError] = useState(null);
  const [backupChoiceByBundle, setBackupChoiceByBundle] = useState({});
  const [responderByBundle, setResponderByBundle] = useState({});
  const [codesByBundle, setCodesByBundle] = useState(readStoredCodes);
  const [staleByBundle, setStaleByBundle] = useState({});
  const [raceByBundle, setRaceByBundle] = useState({});
  const [resultByBundle, setResultByBundle] = useState({});
  const [csvScope, setCsvScope] = useState('all');
  const [csvDate, setCsvDate] = useState(todayUtcDate);
  const [csvStatus, setCsvStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [skew, setSkew] = useState(0);

  const mutationInFlightRef = useRef(false);
  const pollInFlightRef = useRef(false);

  const mergeBundleState = useCallback((bundleState) => {
    if (!bundleState?.bundle) return;
    setSkew(bundleState.serverTime - Date.now());
    setBundles((prev) => {
      if (!prev.length) return [bundleState];
      const idx = prev.findIndex((b) => b.bundle === bundleState.bundle);
      if (idx < 0) return [...prev, bundleState];
      const current = prev[idx];
      if (bundleState.revision < current.revision) return prev;
      const copy = [...prev];
      copy[idx] = bundleState;
      return copy;
    });
  }, []);

  const mergeShiftState = useCallback((shiftState) => {
    if (!shiftState?.shiftId) return;
    setShifts((prev) => {
      if (!prev.length) return [shiftState];
      const idx = prev.findIndex((s) => s.shiftId === shiftState.shiftId);
      if (idx < 0) return [...prev, shiftState];
      if (shiftState.revision < prev[idx].revision) return prev;
      const copy = [...prev];
      copy[idx] = shiftState;
      return copy;
    });
  }, []);

  const refreshAll = useCallback(async () => {
    if (pollInFlightRef.current || mutationInFlightRef.current) return;
    pollInFlightRef.current = true;
    try {
      const [resp, shiftResp] = await Promise.all([fetchBundles(), fetchShifts()]);
      setIsOffline(false);
      if (Array.isArray(resp.bundles)) {
        setSkew((resp.serverTime || Date.now()) - Date.now());
        setBundles((prev) =>
          resp.bundles.map((incoming) => {
            const existing = prev.find((b) => b.bundle === incoming.bundle);
            return existing && existing.revision > incoming.revision ? existing : incoming;
          })
        );
      }
      if (Array.isArray(resp.backups) && resp.backups.length) {
        setBackups(resp.backups);
      }
      if (Array.isArray(resp.categories) && resp.categories.length) {
        setCategories(resp.categories);
      }
      if (Array.isArray(shiftResp?.shifts)) {
        setShifts((prev) =>
          shiftResp.shifts.map((incoming) => {
            const existing = prev.find((s) => s.shiftId === incoming.shiftId);
            return existing && existing.revision > incoming.revision ? existing : incoming;
          })
        );
      }
      if (Array.isArray(shiftResp?.volunteers) && shiftResp.volunteers.length) {
        setShiftVolunteers(shiftResp.volunteers);
      }
      setApiError(resp.http !== 200 ? OUTCOME_MESSAGES[resp.outcome] || resp.outcome : null);
    } catch {
      setIsOffline(true);
      setApiError('Local API unreachable on port 3001. Verify DynamoDB Local and SAM.');
    } finally {
      pollInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timeoutId = null;
    async function pollLoop() {
      await refreshAll();
      if (!cancelled) timeoutId = setTimeout(pollLoop, 950);
    }
    pollLoop();
    const tickId = setInterval(() => setTick(Date.now()), 200);
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
      clearInterval(tickId);
    };
  }, [refreshAll]);

  useEffect(() => {
    sessionStorage.setItem('lastbundle-multi-codes', JSON.stringify(codesByBundle));
  }, [codesByBundle]);

  async function performShift(shiftId, actionName, body = {}) {
    mutationInFlightRef.current = true;
    setBusy(true);
    setApiError(null);
    try {
      const resp = await callShiftApi(shiftId, actionName, body);
      setIsOffline(false);
      if (resp.state) mergeShiftState(resp.state);
      setShiftResultById((prev) => ({ ...prev, [shiftId]: resp }));
    } catch {
      setIsOffline(true);
      setApiError('Shift request failed because the local API did not respond.');
    } finally {
      mutationInFlightRef.current = false;
      setBusy(false);
    }
  }

  const activeShift = shifts.find((s) => s.shiftId === selectedShiftId) || shifts[0] || null;
  const activeShiftId = activeShift?.shiftId || selectedShiftId;
  const shiftOpenCount = shifts.filter((s) => s.status === 'OPEN').length;
  const shiftActiveCount = shifts.filter((s) => s.status === 'CLAIMED' || s.status === 'CHECKED_IN').length;
  const shiftDoneCount = shifts.filter((s) => s.status === 'COMPLETED').length;
  const shiftAction = nextShiftAction(activeShift?.status);
  const shiftCanAct = Boolean(shiftAction.id && activeShift && !busy && !isOffline);

  function triggerActiveShiftDockAction() {
    if (!shiftCanAct) return;
    if (shiftAction.id === 'claim') {
      return performShift(activeShiftId, 'claim', { volunteer: shiftVolunteerChoice });
    }
    if (shiftAction.id === 'check-in') {
      return performShift(activeShiftId, 'check-in', { volunteer: activeShift.volunteer });
    }
    return performShift(activeShiftId, shiftAction.id, {});
  }

  const state = bundles.find((b) => b.bundle === selectedId) || bundles[0] || null;
  const activeBundleId = state?.bundle || selectedId;
  const codes = codesByBundle[activeBundleId] || {};
  const staleResult = staleByBundle[activeBundleId] || null;
  const race = raceByBundle[activeBundleId] || null;
  const result = resultByBundle[activeBundleId] || null;

  const backupOptions = Array.isArray(state?.backupOptions) && state.backupOptions.length
    ? state.backupOptions
    : backups.map((b, i) => ({
        id: b.id,
        label: b.label,
        demoEtaMinutes: b.demoEtaMinutes ?? (b.id === 'B' ? 6 : 10),
        eligible: b.available !== false,
        recommended: i === 0,
        rank: i + 1,
        etaLabel: `Demo ETA: ${b.demoEtaMinutes ?? (b.id === 'B' ? 6 : 10)} min`,
        exclusionReason: null,
      }));
  const eligibleBackups = backupOptions.filter((b) => b.eligible);
  const hasEligibleBackup = state?.hasEligibleBackup ?? eligibleBackups.length > 0;
  const recommendedBackup = eligibleBackups.find((b) => b.recommended) || eligibleBackups[0] || null;
  const manualChoiceId = backupChoiceByBundle[activeBundleId];
  const validManualChoice = eligibleBackups.find((b) => b.id === manualChoiceId);
  const chosenBackup = validManualChoice || recommendedBackup || backupOptions[0];
  const chosenBackupId = chosenBackup?.id || 'B';

  const status = state?.status;
  const count = state?.completionCount ?? 0;
  const secondsLeft = state?.deadline ? Math.max(0, Math.ceil((state.deadline - tick - skew) / 1000)) : 0;
  const offerSecondsLeft = state?.offerExpiresAt
    ? Math.max(0, Math.ceil((state.offerExpiresAt - tick - skew) / 1000))
    : 0;
  const reassigned = Boolean(
    state?.events?.some(
      (e) => e.type === 'REASSIGNED' || e.type === 'OFFER_CREATED' || e.type === 'OFFER_ACCEPTED'
    )
  );
  const isLoading = !state && !isOffline;
  const tone = getTone({ isLoading, isOffline, status });
  const statusText = isOffline
    ? 'API offline'
    : isLoading
      ? 'Connecting…'
      : STATUS_LABELS[status] || status;

  const visibleByCategory = categoryFilter === 'all'
    ? bundles
    : bundles.filter((b) => (b.category || 'Winter Essentials') === categoryFilter);
  const attentionBundles = visibleByCategory.filter((b) => queueGroupFor(b.status) === 'attention');
  const inProgressBundles = visibleByCategory.filter((b) => queueGroupFor(b.status) === 'progress');
  const completedBundles = visibleByCategory.filter((b) => queueGroupFor(b.status) === 'completed');

  const allAttentionCount = bundles.filter((b) => queueGroupFor(b.status) === 'attention').length;
  const allProgressCount = bundles.filter((b) => queueGroupFor(b.status) === 'progress').length;
  const allCompletedCount = bundles.filter((b) => queueGroupFor(b.status) === 'completed').length;

  async function handleCreatePickup(e) {
    e.preventDefault();
    setCreateError(null);
    mutationInFlightRef.current = true;
    setBusy(true);
    try {
      const resp = await createPickupApi({
        category: newCategory,
        itemName: newItemName,
        quantity: Number.parseInt(newQuantity, 10),
        unit: newUnit,
        pickup: newPickupLocation,
        neededBy: newNeededBy,
        cutoffMinutes: Number.parseInt(newCutoff, 10),
      });
      setIsOffline(false);
      if (resp.http === 201 && resp.state) {
        mergeBundleState(resp.state);
        setSelectedId(resp.state.bundle);
        setResultByBundle((prev) => ({ ...prev, [resp.state.bundle]: resp }));
        setQueueFilter('all');
        setCategoryFilter('all');
        setNewItemName('');
        setNewPickupLocation('');
        setNewNeededBy('');
        setShowCreateForm(false);
      } else {
        setCreateError(OUTCOME_MESSAGES[resp.outcome] || resp.outcome);
      }
    } catch {
      setIsOffline(true);
      setCreateError('Unable to reach local SAM API.');
    } finally {
      mutationInFlightRef.current = false;
      setBusy(false);
    }
  }

  const queueGroups = [
    { key: 'attention', label: 'Needs attention', items: attentionBundles },
    { key: 'progress', label: 'In progress', items: inProgressBundles },
    { key: 'completed', label: 'Completed', items: completedBundles },
  ].filter((group) => queueFilter === 'all' || group.key === queueFilter);
  const visibleQueueGroups =
    queueFilter === 'all' ? queueGroups.filter((group) => group.items.length > 0) : queueGroups;

  const otherBundleIds = bundles
    .map((b) => b.bundle)
    .filter((id) => id !== activeBundleId);

  async function perform(bundleId, action, body = {}) {
    mutationInFlightRef.current = true;
    setBusy(true);
    setApiError(null);
    try {
      const resp = await callBundleApi(bundleId, action, body);
      setIsOffline(false);
      if (resp.state) mergeBundleState(resp.state);
      setResultByBundle((prev) => ({ ...prev, [bundleId]: resp }));
      if (action === 'reset' && resp.http === 200) {
        setCodesByBundle((prev) => ({ ...prev, [bundleId]: {} }));
        setRaceByBundle((prev) => ({ ...prev, [bundleId]: null }));
        setStaleByBundle((prev) => ({ ...prev, [bundleId]: null }));
      }
      if (resp.pickupCode && body.volunteer) {
        setCodesByBundle((prev) => ({
          ...prev,
          [bundleId]: { ...(prev[bundleId] || {}), [body.volunteer]: resp.pickupCode },
        }));
      }
      if (action === 'pickup' && resp.outcome === 'STALE_CODE') {
        setStaleByBundle((prev) => ({ ...prev, [bundleId]: resp }));
      }
    } catch {
      setIsOffline(true);
      setApiError('Request failed because the local API did not respond.');
    } finally {
      mutationInFlightRef.current = false;
      setBusy(false);
    }
  }

  async function toggleBackupRoster(backupId, currentAvailable) {
    mutationInFlightRef.current = true;
    setBusy(true);
    setApiError(null);
    try {
      const resp = await setBackupAvailabilityApi(backupId, !currentAvailable);
      setIsOffline(false);
      setResultByBundle((prev) => ({
        ...prev,
        [activeBundleId]: { http: resp.http, outcome: resp.outcome },
      }));
    } catch {
      setIsOffline(true);
      setApiError('Failed to update backup availability.');
    } finally {
      mutationInFlightRef.current = false;
      setBusy(false);
      await refreshAll();
    }
  }

  async function runRace(bundleId) {
    const bundleCodes = codesByBundle[bundleId] || {};
    const holder = bundles.find((b) => b.bundle === bundleId)?.volunteer;
    const activeCode = bundleCodes[holder];
    if (!activeCode) return;

    mutationInFlightRef.current = true;
    setBusy(true);
    setApiError(null);
    setRaceByBundle((prev) => ({ ...prev, [bundleId]: null }));
    setResultByBundle((prev) => ({ ...prev, [bundleId]: null }));
    try {
      const raw = await Promise.allSettled([
        callBundleApi(bundleId, 'pickup', { code: activeCode }),
        callBundleApi(bundleId, 'pickup', { code: activeCode }),
      ]);
      const outcomes = raw.map((entry) =>
        entry.status === 'fulfilled' ? entry.value : { http: 0, outcome: 'NETWORK_ERROR' }
      );
      outcomes.forEach((o) => o.state && mergeBundleState(o.state));
      setRaceByBundle((prev) => ({ ...prev, [bundleId]: outcomes }));
    } finally {
      mutationInFlightRef.current = false;
      setBusy(false);
      await refreshAll();
    }
  }

  async function downloadHistoryCsv() {
    setCsvStatus(null);
    const param = csvScope === 'date' && csvDate ? csvDate : 'all';
    try {
      if (isDemoFallback()) {
        const url = URL.createObjectURL(new Blob([demoEngine.historyCsv()], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'last-bundle-demo-history.csv';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setCsvStatus(`Downloaded ${link.download}`);
        return;
      }
      const response = await fetch(`/api/history.csv?date=${encodeURIComponent(param)}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({ outcome: 'CSV_ERROR' }));
        setCsvStatus(`Export failed: ${err.outcome || response.status}`);
        return;
      }
      const csvText = await response.text();
      const url = URL.createObjectURL(new Blob([csvText], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = param === 'all' ? 'last-bundle-history-all.csv' : `last-bundle-history-${param}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCsvStatus(`Downloaded ${link.download}`);
    } catch {
      setCsvStatus('CSV download failed — API unreachable.');
    }
  }

  const isBackupHolder = Boolean(state?.volunteer && state.volunteer !== 'A' && state.volunteer !== '-');
  const isAMissed = status === 'NO_SHOW' && !isBackupHolder;
  const isAwaitingOffer = status === 'AWAITING_ACCEPTANCE';
  const isBackupMissed = status === 'NO_SHOW' && isBackupHolder;
  const isAClaimed = status === 'CLAIMED' && state?.volunteer === 'A';
  const isBackupClaimed = status === 'CLAIMED' && isBackupHolder;
  const showCountdown = isAClaimed || isBackupClaimed;
  const actingOfferVolunteer = responderByBundle[activeBundleId] || state?.offerVolunteer || 'B';

  const action = nextDeskAction({
    status,
    volunteer: state?.volunteer,
    codes,
    staleChecked: Boolean(staleResult),
    hasEligibleBackup,
  });
  const receiptReady = Boolean(createHandoffReceipt(state));
  const actionReady = Boolean(
    action.id &&
      !isOffline &&
      (!busy || action.id === 'receipt') &&
      (action.id !== 'receipt' || receiptReady) &&
      (action.id !== 'offer' || hasEligibleBackup)
  );

  function takeNextAction() {
    if (!actionReady) return;
    switch (action.id) {
      case 'claim':
        return perform(activeBundleId, 'claim', { volunteer: 'A' });
      case 'offer':
        return perform(activeBundleId, 'offer', { volunteer: chosenBackupId });
      case 'offer-accept':
        return perform(activeBundleId, 'offer-accept', { volunteer: actingOfferVolunteer });
      case 'reassign':
        return perform(activeBundleId, 'reassign', { volunteer: chosenBackupId });
      case 'extend-window':
        return perform(activeBundleId, 'extend-window');
      case 'check-in':
        return perform(activeBundleId, 'check-in', { volunteer: state.volunteer });
      case 'stale':
        return perform(activeBundleId, 'pickup', { code: codes.A });
      case 'race':
        return runRace(activeBundleId);
      case 'reset':
        return perform(activeBundleId, 'reset');
      case 'receipt': {
        const el = document.getElementById('handoff-receipt');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        document.getElementById('download-receipt-btn')?.focus();
        return;
      }
      default:
        return;
    }
  }

  const activeBackupCode = isBackupHolder ? codes[state.volunteer] : null;
  const timelineSteps = buildTimelineSteps(
    state,
    secondsLeft,
    chosenBackup?.label || `Backup ${chosenBackupId}`,
    offerSecondsLeft
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <Icon kind="box" size={16} />
          </span>
          <span className="brand-title">Last Bundle</span>
          <span className="brand-divider" aria-hidden="true">/</span>
          <span className="brand-context">Community Aid Desk</span>
        </div>

        <div className="topbar-right">
          <span className="mode-pill is-demo">Demo mode (scripted)</span>
          <button type="button" className="btn-back-landing" onClick={onOpenPilot}>
            Pilot mode
          </button>
          <button type="button" className="btn-back-landing" onClick={onOpenVolunteer}>
            Volunteer phone
          </button>
          <button type="button" className="btn-back-landing" onClick={onBackToLanding}>
            Overview
          </button>
          <span className={`conn-badge is-${isOffline ? 'offline' : isLoading ? 'loading' : 'live'}`}>
            <Icon kind={isOffline ? 'offline' : isLoading ? 'loader' : 'checkCircle'} size={13} />
            <span>{isOffline ? 'API offline' : isLoading ? 'Connecting' : isDemoFallback() ? 'Demo (in-browser)' : 'SAM local'}</span>
          </span>
          <button
            type="button"
            className="btn-reset-top"
            onClick={() =>
              activeTab === 'shifts'
                ? performShift(activeShiftId, 'reset')
                : perform(activeBundleId, 'reset')
            }
            disabled={busy || isOffline || (activeTab === 'shifts' ? !activeShift : !state)}
          >
            <Icon kind="refresh" size={13} />
            <span>{activeTab === 'shifts' ? 'Reset shift' : 'Reset bundle'}</span>
          </button>
        </div>
      </header>

      <main id="dispatch-main">
        <section className="desk-hero-banner" aria-label="Community Aid Desk overview">
          <div className="desk-hero-left">
            <div className="desk-hero-title-row">
              <h1>Community Aid Desk</h1>
              <div className="desk-mode-tabs" role="tablist" aria-label="Desk section">
                <button
                  type="button"
                  id="tab-pickups"
                  role="tab"
                  aria-selected={activeTab === 'pickups'}
                  className={`desk-mode-tab ${activeTab === 'pickups' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('pickups')}
                >
                  Aid Pickups ({bundles.length})
                </button>
                <button
                  type="button"
                  id="tab-shifts"
                  role="tab"
                  aria-selected={activeTab === 'shifts'}
                  className={`desk-mode-tab ${activeTab === 'shifts' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('shifts')}
                >
                  Volunteer Shifts ({shifts.length})
                </button>
              </div>
            </div>
            {activeTab === 'pickups' ? (
              <div className="desk-count-row" aria-label="Queue counts">
                <span className="desk-count-pill">
                  All <strong>{bundles.length}</strong>
                </span>
                <span
                  className={`desk-count-pill ${
                    allAttentionCount > 0 ? 'is-amber' : ''
                  }`}
                >
                  Needs attention <strong>{allAttentionCount}</strong>
                </span>
                <span className="desk-count-pill is-progress">
                  In progress <strong>{allProgressCount}</strong>
                </span>
                <span
                  className={`desk-count-pill ${
                    allCompletedCount > 0 ? 'is-green' : ''
                  }`}
                >
                  Completed <strong>{allCompletedCount}</strong>
                </span>
              </div>
            ) : (
              <div className="desk-count-row" aria-label="Shift counts">
                <span className="desk-count-pill">
                  All <strong>{shifts.length}</strong>
                </span>
                <span className="desk-count-pill is-progress">
                  Open <strong>{shiftOpenCount}</strong>
                </span>
                <span className="desk-count-pill is-progress">
                  Active <strong>{shiftActiveCount}</strong>
                </span>
                <span className={`desk-count-pill ${shiftDoneCount > 0 ? 'is-green' : ''}`}>
                  Finished <strong>{shiftDoneCount}</strong>
                </span>
              </div>
            )}
          </div>

          <div className="desk-hero-art">
            <BlanketBoxArtwork className="desk-art-frame" showDivider={false} />
          </div>
        </section>

        {activeTab === 'shifts' ? (
          <ShiftsPanel
            shifts={shifts}
            volunteers={shiftVolunteers}
            selectedShiftId={activeShiftId}
            onSelectShift={setSelectedShiftId}
            selectedVolunteer={shiftVolunteerChoice}
            onSelectVolunteer={setShiftVolunteerChoice}
            onShiftAction={performShift}
            busy={busy}
            isOffline={isOffline}
            isLoading={!activeShift && !isOffline}
            shiftResult={shiftResultById[activeShiftId] || null}
            Icon={Icon}
            formatTime={formatTime}
          />
        ) : (
        <div className="desk-two-col">
          <div className="queue-column">
            <section className="queue-panel" aria-label="Pickup dispatch queue">
              <div className="queue-panel-head">
                <h2 className="panel-heading">Pickup queue</h2>
                <div className="queue-head-actions">
                  <span className="queue-summary">
                    {visibleByCategory.length} {visibleByCategory.length === 1 ? 'route' : 'routes'}
                  </span>
                  <button
                    type="button"
                    id="toggle-create-pickup-btn"
                    className="btn-add-pickup"
                    aria-expanded={showCreateForm}
                    onClick={() => {
                      setCreateError(null);
                      setShowCreateForm((prev) => !prev);
                    }}
                  >
                    {showCreateForm ? 'Close form' : '+ Add pickup'}
                  </button>
                </div>
              </div>

              {showCreateForm && (
                <form className="create-pickup-form" id="create-pickup-form" onSubmit={handleCreatePickup}>
                  <div className="cpf-row">
                    <label>
                      Category
                      <select
                        id="create-category"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                      >
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Cutoff (min)
                      <input
                        id="create-cutoff"
                        type="number"
                        min="1"
                        max="120"
                        required
                        value={newCutoff}
                        onChange={(e) => setNewCutoff(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    Item name
                    <input
                      id="create-item-name"
                      type="text"
                      maxLength="80"
                      required
                      placeholder={
                        newCategory === 'Food Kits'
                          ? 'Sealed Shelf-Stable Meal Box'
                          : 'e.g. Backpack & Notebook Kit'
                      }
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                    />
                  </label>
                  <div className="cpf-row">
                    <label>
                      Quantity
                      <input
                        id="create-quantity"
                        type="number"
                        min="1"
                        max="10000"
                        required
                        value={newQuantity}
                        onChange={(e) => setNewQuantity(e.target.value)}
                      />
                    </label>
                    <label>
                      Unit
                      <input
                        id="create-unit"
                        type="text"
                        maxLength="40"
                        required
                        placeholder="kits, packs, sealed boxes"
                        value={newUnit}
                        onChange={(e) => setNewUnit(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    Pickup location
                    <input
                      id="create-pickup-location"
                      type="text"
                      maxLength="80"
                      required
                      placeholder="e.g. North Community Annex"
                      value={newPickupLocation}
                      onChange={(e) => setNewPickupLocation(e.target.value)}
                    />
                  </label>
                  <label>
                    Needed by (optional recipient group)
                    <input
                      id="create-needed-by"
                      type="text"
                      maxLength="80"
                      placeholder="e.g. Community Pantry (fictional group)"
                      value={newNeededBy}
                      onChange={(e) => setNewNeededBy(e.target.value)}
                    />
                  </label>
                  {createError && <p className="cpf-error" role="alert">{createError}</p>}
                  <div className="cpf-actions">
                    <button
                      type="submit"
                      id="submit-create-pickup-btn"
                      className="btn-cpf-submit"
                      disabled={busy || isOffline}
                    >
                      Save aid pickup
                    </button>
                  </div>
                </form>
              )}

              <div className="category-filter-row">
                <label className="cat-filter-label" htmlFor="category-filter">Category</label>
                <select
                  id="category-filter"
                  className="category-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="all">All categories ({bundles.length})</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="queue-tabs" role="tablist" aria-label="Queue filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueFilter === 'all'}
                  className={`tab-btn ${queueFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setQueueFilter('all')}
                >
                  All ({visibleByCategory.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueFilter === 'attention'}
                  className={`tab-btn ${attentionBundles.length > 0 ? 'has-amber' : ''} ${queueFilter === 'attention' ? 'is-active' : ''}`}
                  onClick={() => setQueueFilter('attention')}
                >
                  Needs attention ({attentionBundles.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueFilter === 'progress'}
                  className={`tab-btn ${queueFilter === 'progress' ? 'is-active' : ''}`}
                  onClick={() => setQueueFilter('progress')}
                >
                  In progress ({inProgressBundles.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueFilter === 'completed'}
                  className={`tab-btn ${completedBundles.length > 0 ? 'has-green' : ''} ${queueFilter === 'completed' ? 'is-active' : ''}`}
                  onClick={() => setQueueFilter('completed')}
                >
                  Completed ({completedBundles.length})
                </button>
              </div>

              <div className="queue-groups">
                {bundles.length === 0 ? (
                  <div className={`queue-state-box ${isOffline ? 'is-offline' : 'is-loading'}`} role="status">
                    <Icon kind={isOffline ? 'offline' : 'loader'} size={16} />
                    <span>
                      {isOffline
                        ? 'API offline — waiting for local SAM server on port 3001.'
                        : isLoading
                          ? 'Connecting to local dispatch API…'
                          : 'No aid pickups scheduled.'}
                    </span>
                  </div>
                ) : visibleByCategory.length === 0 ? (
                  <p className="queue-empty">No pickups in {categoryFilter}.</p>
                ) : (
                  visibleQueueGroups.map((group) => (
                    <div key={group.key} className={`queue-group group-${group.key}`}>
                      <div className="group-header">
                        <span className={`group-title group-${group.key}`}>
                          {group.label} ({group.items.length})
                        </span>
                      </div>
                      {group.items.length === 0 ? (
                        <p className="queue-empty">None in {group.label.toLowerCase()}.</p>
                      ) : (
                        <div className="queue-grid" role="list">
                          {group.items.map((item) => {
                            const isSelected = item.bundle === activeBundleId;
                            const itemTone = getTone({ isLoading: false, isOffline, status: item.status });
                            const itemLeft = item.deadline
                              ? Math.max(0, Math.ceil((item.deadline - tick - skew) / 1000))
                              : 0;
                            const qty = item.quantity ?? item.blankets ?? 12;
                            const unit = item.unit || 'blankets';
                            return (
                              <button
                                key={item.bundle}
                                type="button"
                                role="listitem"
                                aria-current={isSelected ? 'true' : undefined}
                                className={`queue-card tone-${itemTone} ${isSelected ? 'is-selected' : ''}`}
                                onClick={() => setSelectedId(item.bundle)}
                              >
                                <div className="qc-top">
                                  <div className="qc-title-with-art">
                                    <CategoryArtwork category={item.category || 'Winter Essentials'} size={34} />
                                    <div className="qc-title-group">
                                      <strong>{item.itemName || 'Blanket Bundle'}</strong>
                                      <span className="qc-id">{item.bundle}</span>
                                    </div>
                                  </div>
                                  <span className={`qc-pill tone-${itemTone}`}>
                                    {item.status === 'NO_SHOW'
                                      ? item.offerOutcome
                                        ? `${item.offerOutcome === 'DECLINED' ? 'Declined' : item.offerOutcome === 'EXPIRED' ? 'Expired' : 'Re-offer'}`
                                        : 'Offer backup'
                                      : STATUS_LABELS[item.status] || item.status}
                                  </span>
                                </div>
                                <div className="qc-cat-row">
                                  <span className="qc-category">{item.category || 'Winter Essentials'}</span>
                                  <span className={`risk-pill risk-${(item.riskLevel || 'LOW').toLowerCase()}`}>
                                    {item.riskLabel || 'Low risk'}
                                  </span>
                                </div>
                                <div className="qc-meta">
                                  <span>{qty} {unit}</span>
                                  <span>·</span>
                                  <span>{item.pickup}</span>
                                  <span>·</span>
                                  <span>Needed by: {item.neededBy || 'Not specified'}</span>
                                </div>
                                <div className="qc-foot">
                                  <span>
                                    {item.status === 'AWAITING_ACCEPTANCE'
                                      ? `Offer pending: ${item.offerVolunteerLabel}`
                                      : item.volunteerLabel || 'Unassigned'}
                                  </span>
                                  {item.status === 'CLAIMED' && <span className="qc-timer">{itemLeft}s</span>}
                                  {item.status === 'AWAITING_ACCEPTANCE' && (
                                    <span className="qc-timer">
                                      {item.offerExpiresAt
                                        ? `${Math.max(0, Math.ceil((item.offerExpiresAt - tick - skew) / 1000))}s`
                                        : ''}
                                    </span>
                                  )}
                                  {item.status === 'COMPLETED' && <span className="qc-done">1 / 1</span>}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="csv-controls">
                <select
                  aria-label="History CSV scope"
                  className="csv-select"
                  value={csvScope}
                  onChange={(e) => setCsvScope(e.target.value)}
                >
                  <option value="all">All dates</option>
                  <option value="date">Selected date (UTC)</option>
                </select>
                {csvScope === 'date' && (
                  <input
                    type="date"
                    aria-label="History CSV date"
                    className="csv-date"
                    value={csvDate}
                    onChange={(e) => setCsvDate(e.target.value)}
                  />
                )}
                <button
                  type="button"
                  id="download-csv-btn"
                  className="btn-csv"
                  disabled={isOffline}
                  onClick={downloadHistoryCsv}
                >
                  <Icon kind="download" size={14} />
                  <span>Download pickup history CSV</span>
                </button>
                {csvStatus && <span className="csv-note">{csvStatus}</span>}
              </div>
            </section>

            <section className="manual-panel" aria-labelledby="manual-heading">
              <div className="manual-head">
                <h2 id="manual-heading">Manual controls ({activeBundleId})</h2>
                <span>Scoped to selected bundle</span>
              </div>
              <div className="manual-grid">
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status !== 'OPEN'}
                  onClick={() => perform(activeBundleId, 'claim', { volunteer: 'A' })}
                >
                  Claim as A
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status !== 'NO_SHOW' || isBackupHolder}
                  onClick={() => perform(activeBundleId, 'offer', { volunteer: 'B' })}
                >
                  Offer to Backup B
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status !== 'NO_SHOW' || isBackupHolder}
                  onClick={() => perform(activeBundleId, 'offer', { volunteer: 'C' })}
                >
                  Offer to Backup C
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status === 'COMPLETED'}
                  onClick={() => perform(activeBundleId, 'set-cutoff', { minutes: 4 })}
                >
                  Tighten cutoff (4m)
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status === 'COMPLETED'}
                  onClick={() => perform(activeBundleId, 'set-cutoff', { minutes: 0 })}
                >
                  Cutoff passed (0m)
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || status === 'COMPLETED'}
                  onClick={() => perform(activeBundleId, 'extend-window')}
                >
                  Confirm new window (+15m)
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline}
                  onClick={() => {
                    const bObj = backups.find((x) => x.id === 'B');
                    toggleBackupRoster('B', bObj?.available !== false);
                  }}
                >
                  {backups.find((x) => x.id === 'B')?.available === false ? 'Mark B available' : 'Mark B unavailable'}
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline}
                  onClick={() => {
                    const cObj = backups.find((x) => x.id === 'C');
                    toggleBackupRoster('C', cObj?.available !== false);
                  }}
                >
                  {backups.find((x) => x.id === 'C')?.available === false ? 'Mark C available' : 'Mark C unavailable'}
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || !isBackupClaimed}
                  onClick={() => perform(activeBundleId, 'check-in', { volunteer: state.volunteer })}
                >
                  Confirm check-in
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={busy || isOffline || !reassigned || !codes.A}
                  onClick={() => perform(activeBundleId, 'pickup', { code: codes.A })}
                >
                  Try old code
                </button>
                <button
                  type="button"
                  className="btn-manual"
                  disabled={
                    busy ||
                    isOffline ||
                    !activeBackupCode ||
                    count > 0 ||
                    !['CLAIMED', 'CHECKED_IN'].includes(status)
                  }
                  onClick={() => runRace(activeBundleId)}
                >
                  Race replacement code
                </button>
              </div>
            </section>
          </div>

          <div className="detail-column">
            <section className="left-col" aria-label="Selected bundle status and controls">
              <div className={`status-panel tone-${tone}`}>
                <div className="panel-top-row">
                  <div className="panel-title-with-art">
                    <CategoryArtwork category={state?.category || 'Winter Essentials'} size={46} />
                    <div>
                      <span className="eyebrow-tag">
                        {state?.category || 'Winter Essentials'} · {state?.pickup || 'Winter Drive Desk'}
                      </span>
                      <h2 className="bundle-title">
                        {state?.itemName || 'Blanket Bundle'}{' '}
                        <span className="bundle-id-tag">({activeBundleId})</span>
                        <span className="bundle-count">
                          {' '}· {state?.quantity ?? state?.blankets ?? 12} {state?.unit || 'blankets'}
                        </span>
                      </h2>
                    </div>
                  </div>

                  <span className={`status-badge tone-${tone}`} aria-live="polite">
                    <Icon kind={getStatusIcon(tone)} size={16} />
                    <span>{statusText}</span>
                  </span>
                </div>

              {state && (
                <div
                  className={`pickup-risk-card risk-${(state.riskLevel || 'LOW').toLowerCase()}`}
                  data-testid="pickup-risk"
                  role="status"
                  aria-label="Pickup risk assessment"
                >
                  <div className="risk-card-head">
                    <span className="risk-badge-label">
                      <Icon kind={getRiskIcon(state.riskLevel)} size={15} />
                      <strong>Pickup risk: {state.riskLabel || 'Low risk'}</strong>
                    </span>
                    <span className="risk-scope-tag">Applies to pickup</span>
                  </div>
                  <p className="risk-reason">{state.riskReason}</p>
                  <span className="risk-next-action">Next action: {state.riskNextAction}</span>
                </div>
              )}

              <div className="metrics-row">
                <div className="metric-box">
                  <span className="metric-label">Current volunteer</span>
                  <strong className="metric-value">
                    {isAwaitingOffer
                      ? `Pending: ${state?.offerVolunteerLabel}`
                      : state?.volunteerLabel || 'Unassigned'}
                  </strong>
                </div>

                <div className="metric-box">
                  <span className="metric-label">Needed by</span>
                  <strong className="metric-value" data-testid="needed-by">
                    {state?.neededBy || 'Not specified'}
                  </strong>
                </div>

                <div className="metric-box">
                  <span className="metric-label">Completion count</span>
                  <strong className={`metric-value ${count === 1 ? 'is-mint' : ''}`}>
                    <span data-testid="completion">{count} / 1</span> recorded
                  </strong>
                </div>

                <div className="metric-box">
                  <span className="metric-label">Pickup cutoff (demo)</span>
                  <strong className="metric-value">
                    {state?.cutoffRemainingMinutes ?? 14} min left
                  </strong>
                </div>
              </div>

              {isAwaitingOffer && (
                <div className="offer-pending-panel" role="region" aria-label="Pending backup offer">
                  <div className="countdown-panel is-b" aria-live="polite">
                    <div className="countdown-head">
                      <span className="countdown-label">
                        <Icon kind="clock" size={15} />
                        Awaiting acceptance — {state?.offerVolunteerLabel}
                      </span>
                      <span className="countdown-sub">Server-timed offer expiry</span>
                    </div>
                    <div className="countdown-digits">
                      <strong>{offerSecondsLeft}s</strong>
                      <span>
                        A’s old code is already revoked · Replacement code issued only upon acceptance
                      </span>
                    </div>
                    <div className="countdown-track" aria-hidden="true">
                      <div
                        className="countdown-fill"
                        style={{ width: `${Math.min(100, Math.max(0, (offerSecondsLeft / 12) * 100))}%` }}
                      />
                    </div>
                  </div>

                  <div className="offer-responder-row">
                    <span className="offer-responder-label">Respond as demo backup</span>
                    <div className="offer-responder-pills" role="radiogroup" aria-label="Responding synthetic volunteer">
                      {backups.map((b) => {
                        const selected = actingOfferVolunteer === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`responder-pill ${selected ? 'is-selected' : ''}`}
                            onClick={() =>
                              setResponderByBundle((prev) => ({
                                ...prev,
                                [activeBundleId]: b.id,
                              }))
                            }
                          >
                            {b.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="offer-action-row">
                    <button
                      type="button"
                      id="decline-offer-btn"
                      className="btn btn-decline-offer"
                      disabled={busy || isOffline}
                      onClick={() =>
                        perform(activeBundleId, 'offer-decline', { volunteer: actingOfferVolunteer })
                      }
                    >
                      Decline offer
                    </button>
                  </div>
                </div>
              )}

              {status === 'NO_SHOW' && state?.offerOutcome && (
                <div className="alert-panel is-danger" data-testid="offer-outcome-alert" role="status">
                  <Icon kind="alert" size={20} />
                  <div>
                    <strong>
                      Needs attention — Offer {state.offerOutcome.toLowerCase()}
                    </strong>
                    <p>
                      {state.offerOutcomeReason} · No replacement code was issued and cutoff was not extended.
                    </p>
                  </div>
                </div>
              )}

              {showCountdown && (
                <div className={`countdown-panel ${isBackupClaimed ? 'is-b' : 'is-a'}`} aria-live="polite">
                  <div className="countdown-head">
                    <span className="countdown-label">
                      <Icon kind="clock" size={15} />
                      {isBackupClaimed
                        ? `${state?.volunteerLabel || 'Backup'} check-in window`
                        : 'Volunteer A check-in window'}
                    </span>
                    <span className="countdown-sub">12-second server TTL</span>
                  </div>
                  <div className="countdown-digits">
                    <strong>{secondsLeft}s</strong>
                    <span>
                      {isBackupClaimed
                        ? 'Confirm check-in before timer expires'
                        : 'Let timer hit 0s to trigger missed pickup'}
                    </span>
                  </div>
                  <div className="countdown-track" aria-hidden="true">
                    <div
                      className="countdown-fill"
                      style={{ width: `${Math.min(100, Math.max(0, (secondsLeft / 12) * 100))}%` }}
                    />
                  </div>
                </div>
              )}

                  {isAMissed && (
                    <div className="backup-selector-panel" role="region" aria-label="Deadline-aware backup ranking">
                      {hasEligibleBackup ? (
                        <div className="alert-panel is-amber" role="status">
                          <Icon kind="alert" size={20} />
                          <div>
                            <strong>Needs attention — Send backup offer for {activeBundleId}</strong>
                            <p>
                              Backups ranked by demo ETA before the{' '}
                              {state?.cutoffRemainingMinutes ?? 14}-min closing cutoff. Offering atomically
                              revokes A’s old code; a replacement code is issued only when accepted.
                            </p>
                          </div>
                        </div>
                      ) : (
                    <div className="alert-panel is-amber" role="status" data-testid="no-backup-alert">
                      <Icon kind="alert" size={20} />
                      <div>
                        <strong>No backup can make it</strong>
                        <p>
                          No backup can arrive before the {state?.cutoffRemainingMinutes ?? 0}-min
                          pickup cutoff. Confirm a new window (+15 min) below—nothing is rescheduled
                          automatically.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="backup-options" role="radiogroup" aria-label="Ranked backup volunteers">
                    {backupOptions.map((backup) => {
                      const active = backup.eligible && chosenBackupId === backup.id;
                      return (
                        <button
                          key={backup.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={!backup.eligible}
                          className={`backup-option ${active ? 'is-selected' : ''} ${
                            !backup.eligible ? 'is-excluded' : ''
                          }`}
                          onClick={() =>
                            setBackupChoiceByBundle((prev) => ({
                              ...prev,
                              [activeBundleId]: backup.id,
                            }))
                          }
                        >
                          <div className="bo-head">
                            <Icon kind="users" size={14} />
                            <strong>{backup.label}</strong>
                            {backup.recommended && (
                              <span className="bo-badge is-rec">Recommended</span>
                            )}
                            {!backup.eligible && (
                              <span className="bo-badge is-excl">Excluded</span>
                            )}
                          </div>
                          <span className="bo-eta">{backup.etaLabel}</span>
                          {backup.exclusionReason && (
                            <span className="bo-reason">{backup.exclusionReason}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isBackupMissed && (
                <div className="alert-panel is-amber" role="status">
                  <Icon kind="alert" size={20} />
                  <div>
                    <strong>{state?.volunteerLabel || 'Backup'} missed check-in</strong>
                    <p>Reset this bundle to start a fresh pickup cycle.</p>
                  </div>
                </div>
              )}

              {isOffline && (
                <div className="alert-panel is-danger" role="alert">
                  <Icon kind="offline" size={20} />
                  <div>
                    <strong>Local SAM API offline</strong>
                    <p>{apiError}</p>
                  </div>
                </div>
              )}

              {!isOffline && apiError && (
                <div className="alert-panel is-danger" role="alert">
                  <Icon kind="alert" size={20} />
                  <div>
                    <strong>Dispatch notice</strong>
                    <p>{apiError}</p>
                  </div>
                </div>
              )}

              <div className="primary-cta-wrap">
                {action.id && (action.id !== 'receipt' || receiptReady) ? (
                  <button
                    type="button"
                    id={isAwaitingOffer ? 'accept-offer-btn' : undefined}
                    className={`btn btn-hero desktop-cta ${
                      isAMissed || isAwaitingOffer ? 'is-amber' : status === 'COMPLETED' ? 'is-mint' : 'is-cyan'
                    }`}
                    onClick={takeNextAction}
                    disabled={!actionReady}
                  >
                    <span>
                      {isAMissed && hasEligibleBackup
                        ? `Offer to backup — ${chosenBackup?.label || chosenBackupId}`
                        : isAwaitingOffer
                          ? `Accept offer (as ${backups.find((b) => b.id === actingOfferVolunteer)?.label || actingOfferVolunteer})`
                          : action.label}
                    </span>
                    <Icon kind="arrow" size={19} />
                  </button>
                ) : (
                  <div className="waiting-cta" role="status">
                    <Icon kind={isOffline ? 'offline' : 'clock'} size={17} />
                    <span>
                      {isAClaimed
                        ? `Waiting for 12s window to expire (${secondsLeft}s)`
                        : action.label}
                    </span>
                  </div>
                )}
              </div>

              <div className="codes-bar">
                <div className={`code-chip ${reassigned ? 'is-revoked' : ''}`}>
                  <span className="code-chip-label">Volunteer A</span>
                  <code>{codes.A || '—'}</code>
                  {reassigned && (
                    <span className="revoked-pill">
                      <Icon kind="lock" size={11} /> REVOKED
                    </span>
                  )}
                </div>

                <div className="code-chip">
                  <span className="code-chip-label">
                    {isBackupHolder ? `Volunteer ${state.volunteer}` : `Backup ${chosenBackupId}`}
                  </span>
                  <code>{activeBackupCode || '—'}</code>
                  {status === 'CHECKED_IN' && <span className="active-pill">CHECKED IN</span>}
                </div>
              </div>

              {reassigned && (
                <div className="isolation-note" role="status">
                  <Icon kind="shield" size={15} />
                  <span>
                    A’s old code was revoked on <strong>{activeBundleId}</strong>.{' '}
                    {otherBundleIds.length ? otherBundleIds.join(' and ') : 'Other pickups'} remain
                    untouched.
                  </span>
                </div>
              )}

              {staleResult && (
                <div className="stale-callout" role="status">
                  <Icon kind="lock" size={16} />
                  <div>
                    <strong>
                      Old code rejected · {staleResult.http} {staleResult.outcome}
                    </strong>
                    <span>
                      A’s revoked code cannot complete {activeBundleId}. Other pickups untouched.
                    </span>
                  </div>
                </div>
              )}
            </div>
            </section>

            {(race || receiptReady) && (
              <ProofAndReceiptStrip race={race} state={state} count={count} />
            )}

            <aside className="detail-subgrid" aria-label="Selected bundle timeline and audit log">
              <section className="side-panel" aria-labelledby="timeline-heading">
                <div className="side-head">
                  <h2 id="timeline-heading">Handoff timeline</h2>
                  <span className="side-sub">{activeBundleId}</span>
                </div>

                <ol className="v-timeline">
                  {timelineSteps.map((step) => (
                    <li key={step.key} className={`v-step is-${step.state}`}>
                      <span className="v-node" aria-hidden="true">
                        {step.state === 'done' && <Icon kind="check" size={12} />}
                        {step.state === 'exception' && <Icon kind="alert" size={12} />}
                        {step.state === 'current' && <Icon kind="clock" size={12} />}
                      </span>
                      <div className="v-body">
                        <div className="v-title-row">
                          <strong>{step.title}</strong>
                          {step.time && <time>{step.time}</time>}
                        </div>
                        <span>{step.detail}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="side-panel" aria-labelledby="audit-heading">
                <div className="side-head">
                  <h2 id="audit-heading">Audit log</h2>
                  <span className="side-sub">{activeBundleId} · DynamoDB</span>
                </div>

                {!state?.events?.length ? (
                  <p className="empty-log">
                    {isLoading ? 'Loading events…' : `No events recorded for ${activeBundleId} yet.`}
                  </p>
                ) : (
                  <ol className="audit-list">
                    {state.events.map((ev, idx) => (
                      <li
                        key={`${ev.type}-${ev.at}-${idx}`}
                        className={ev.type === 'COMPLETED' ? 'is-completed' : ''}
                      >
                        <span className="audit-dot" aria-hidden="true" />
                        <div className="audit-text">
                          <strong>{ev.type.replaceAll('_', ' ')}</strong>
                          <span>
                            {ev.volunteerLabel || `Volunteer ${ev.volunteer}`}
                            {ev.detail ? ` — ${ev.detail}` : ''}
                          </span>
                        </div>
                        <time>{formatTime(ev.at)}</time>
                      </li>
                    ))}
                  </ol>
                )}

                {result && result.outcome !== 'STATE' && (
                  <div className={`api-toast ${result.http === 200 ? 'is-ok' : 'is-err'}`} role="status">
                    <strong>
                      {result.http} · {result.outcome}
                    </strong>
                    <span>{OUTCOME_MESSAGES[result.outcome] || ''}</span>
                  </div>
                )}
              </section>
            </aside>
          </div>
        </div>
        )}
      </main>

      <div className="mobile-thumb-dock" aria-label="Quick dispatch action">
        {activeTab === 'shifts' ? (
          <>
            <div className="dock-info">
              <span
                className={`dock-dot tone-${
                  isOffline ? 'offline' : activeShift?.status === 'COMPLETED' ? 'completed' : 'active'
                }`}
                aria-hidden="true"
              />
              <div className="dock-text">
                <strong>
                  {isOffline
                    ? 'API offline'
                    : SHIFT_STATUS_LABELS[activeShift?.status] || 'Volunteer Shifts'}
                </strong>
                <span>
                  {activeShiftId} · {activeShift?.volunteerLabel || 'Unassigned'}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="btn dock-btn is-cyan"
              onClick={triggerActiveShiftDockAction}
              disabled={!shiftCanAct}
            >
              <span>{shiftAction.label}</span>
              <Icon kind="arrow" size={16} />
            </button>
          </>
        ) : (
          <>
            <div className="dock-info">
              <span className={`dock-dot tone-${tone}`} aria-hidden="true" />
              <div className="dock-text">
                <strong>
                  {showCountdown
                    ? `${secondsLeft}s left`
                    : isAwaitingOffer
                      ? `${offerSecondsLeft}s offer`
                      : statusText}
                </strong>
                <span>
                  {activeBundleId} ·{' '}
                  {isAwaitingOffer
                    ? `Offer to ${state?.offerVolunteerLabel}`
                    : isBackupClaimed
                      ? 'Confirm check-in'
                      : isAMissed
                        ? hasEligibleBackup
                          ? `Offer to ${chosenBackupId}`
                          : 'No backup can make it'
                        : state?.volunteerLabel || 'Unassigned'}
                </span>
              </div>
            </div>

            {action.id && (action.id !== 'receipt' || receiptReady) ? (
              <button
                type="button"
                className={`btn dock-btn ${
                  isAMissed || isAwaitingOffer ? 'is-amber' : status === 'COMPLETED' ? 'is-mint' : 'is-cyan'
                }`}
                onClick={takeNextAction}
                disabled={!actionReady}
              >
                <span>{action.label}</span>
                <Icon kind="arrow" size={16} />
              </button>
            ) : (
              <span className="dock-wait">
                {isAClaimed ? `Wait (${secondsLeft}s)` : statusText}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function hasRealWorkspace() {
  try {
    return Boolean(parseStoredState(window.localStorage.getItem(WORKSPACE_STORAGE_KEY)).workspace);
  } catch {
    return false;
  }
}

function hashToView(hash) {
  if (hash === '#dispatch') return 'dispatch';
  if (hash === '#pilot') return 'pilot';
  if (hash === '#volunteer') return 'volunteer';
  if (hash === '#login') return 'login';
  if (hash === '#my-pickups' || hash === '#volunteer-home') return 'my-pickups';
  if (hash === '#my-donations' || hash === '#donor-home') return 'my-donations';
  if (hash === '#app' || hash === '#workspace') return 'app';
  if (hash === '#report') return 'report';
  if (hash === '#track') return 'track';
  if (hash === '#transparency') return 'transparency';
  // Signed-in users land on their role home; returning NGOs without a
  // session go straight to their desk; first-time visitors see the landing.
  if (!hash) {
    const session = loadSession();
    if (session) return hashToView(roleHomeHash(session.role));
    if (hasRealWorkspace()) return 'app';
  }
  return 'landing';
}

function RootApp() {
  const [view, setView] = useState(() => hashToView(window.location.hash));
  const [session, setSession] = useState(() => loadSession());
  const [loginRole, setLoginRole] = useState('coordinator');

  useEffect(() => {
    const onHash = () => setView(hashToView(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function navigate(nextView) {
    if (nextView === 'landing') {
      if (window.location.hash) {
        history.pushState('', document.title, window.location.pathname + window.location.search);
      }
    } else {
      window.location.hash = `#${nextView}`;
    }
    setView(nextView);
    window.scrollTo(0, 0);
  }

  function openLogin(role) {
    if (role) setLoginRole(role);
    navigate('login');
  }

  // After any sign-in: demo sessions seed a sample workspace only when the
  // device has none (real data is never overwritten); a coordinator who
  // just created an account gets their workspace created from the form.
  function handleSignedIn(nextSession) {
    try {
      if (!hasRealWorkspace()) {
        if (nextSession.demo) {
          const seeded = seedDemoWorkspace();
          if (seeded) window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(seeded));
        } else if (nextSession.role === 'coordinator') {
          const created = createWorkspace({
            organisation: nextSession.workspaceName,
            coordinator: nextSession.name,
            city: nextSession.city || 'Chennai',
          });
          if (created.ok) {
            window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(created.state));
          }
        }
      }
    } catch { /* storage blocked: homes explain the next step */ }
    setSession(nextSession);
    navigate(roleHomeHash(nextSession.role).slice(1));
  }

  function handleLogout() {
    clearSession();
    setSession(null);
    navigate('landing');
  }

  function handleSwitchRole() {
    openLogin(session?.role);
  }

  if (view === 'login') {
    return (
      <LoginPage
        key={loginRole}
        initialRole={loginRole}
        onSignedIn={handleSignedIn}
        onBackToLanding={() => navigate('landing')}
      />
    );
  }
  if (view === 'my-pickups') {
    if (!session || session.role !== 'volunteer') {
      return (
        <LoginPage
          key="volunteer"
          initialRole="volunteer"
          onSignedIn={handleSignedIn}
          onBackToLanding={() => navigate('landing')}
        />
      );
    }
    return (
      <VolunteerHome
        session={session}
        onSwitchRole={handleSwitchRole}
        onLogout={handleLogout}
        onBackToLanding={() => navigate('landing')}
      />
    );
  }
  if (view === 'my-donations') {
    if (!session || session.role !== 'donor') {
      return (
        <LoginPage
          key="donor"
          initialRole="donor"
          onSignedIn={handleSignedIn}
          onBackToLanding={() => navigate('landing')}
        />
      );
    }
    return (
      <DonorHome
        session={session}
        onSwitchRole={handleSwitchRole}
        onLogout={handleLogout}
        onBackToLanding={() => navigate('landing')}
      />
    );
  }
  if (view === 'app') {
    return (
      <RealWorkspace
        session={session}
        onSwitchRole={handleSwitchRole}
        onLogout={handleLogout}
        onBackToLanding={() => navigate('landing')}
        onOpenDemo={() => navigate('dispatch')}
      />
    );
  }
  if (view === 'pilot') {
    return (
      <PilotCoordinatorDesk
        onBackToLanding={() => navigate('landing')}
        onOpenDemoMode={() => navigate('dispatch')}
        onOpenVolunteerPhone={() => navigate('volunteer')}
        Icon={Icon}
      />
    );
  }
  if (view === 'volunteer') {
    return (
      <VolunteerPhoneDesk
        onBackToLanding={() => navigate('landing')}
        onOpenCoordinator={() => navigate('pilot')}
        onOpenDemo={() => navigate('dispatch')}
        Icon={Icon}
      />
    );
  }
  if (view === 'report' || view === 'track' || view === 'transparency') {
    return (
      <CitizenReportPage
        key={view}
        initialTab={view === 'report' ? 'report' : view}
        onBackToLanding={() => navigate('landing')}
      />
    );
  }
  if (view === 'dispatch') {
    return (
      <DispatchDesk
        onBackToLanding={() => navigate('landing')}
        onOpenPilot={() => navigate('pilot')}
        onOpenVolunteer={() => navigate('volunteer')}
      />
    );
  }
  return (
    <LandingPage
      session={session}
      onOpenLogin={openLogin}
      onLogout={handleLogout}
      onOpenRoleHome={() => session && navigate(roleHomeHash(session.role).slice(1))}
      onOpenPilot={() => navigate('app')}
      onOpenVolunteer={() => openLogin('volunteer')}
      onOpenDesk={() => navigate('dispatch')}
      onOpenReport={() => navigate('report')}
      onOpenTransparency={() => navigate('transparency')}
    />
  );
}

createRoot(document.getElementById('root')).render(<RootApp />);

// PWA: offline app shell (never caches API/private data). Production only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
