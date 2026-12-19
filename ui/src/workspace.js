// Real-world workspace logic (Phase 1).
// Pure, framework-free helpers so the same rules can be unit-tested with
// `node --test` and reused by the React desk. State is persisted by the UI
// in localStorage on this device; the AWS/Cognito multi-device phase will
// move these transitions behind the existing Lambda + DynamoDB API.

import { publicPickupLocation, validateCoordinates } from './geo.js';

export const WORKSPACE_STORAGE_KEY = 'lastbundle-real-workspace-v1';

export const AID_CATEGORIES = [
  'Winter Essentials',
  'Food Kits',
  'Hygiene Kits',
  'School Supplies',
  'Clothing Kits',
  'Household Essentials',
  'Baby Essentials',
  'Disaster Relief Kits',
];

export const PICKUP_STATUS = {
  READY: 'READY',
  AWAITING_ACCEPTANCE: 'AWAITING_ACCEPTANCE',
  ACCEPTED: 'ACCEPTED',
  NEEDS_ATTENTION: 'NEEDS_ATTENTION',
  COMPLETED: 'COMPLETED',
};

export const SHIFT_STATUS = {
  SCHEDULED: 'SCHEDULED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

export const BACKUP_APP = 'last-bundle';
export const BACKUP_VERSION = 1;

const clean = (value, max = 120) => String(value ?? '').trim().slice(0, max);

export function emptyWorkspaceState() {
  return { workspace: null, volunteers: [], pickups: [], shifts: [], workspaceLock: null };
}

export function validateOnboarding(input) {
  const workspace = {
    organisation: clean(input?.organisation, 80),
    coordinator: clean(input?.coordinator, 60),
    city: clean(input?.city, 60),
  };
  if (workspace.organisation.length < 2) return { ok: false, error: 'Enter the organisation / NGO name.' };
  if (workspace.coordinator.length < 2) return { ok: false, error: 'Enter the coordinator name.' };
  if (workspace.city.length < 2) return { ok: false, error: 'Enter the city / area.' };
  return { ok: true, workspace };
}

export function createWorkspace(input, now = Date.now()) {
  const result = validateOnboarding(input);
  if (!result.ok) return result;
  return {
    ok: true,
    state: {
      workspace: { ...result.workspace, createdAt: now },
      volunteers: [],
      pickups: [],
      shifts: [],
      workspaceLock: null,
    },
  };
}

export function parseStoredState(raw) {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return emptyWorkspaceState();
    const check = validateOnboarding(parsed.workspace || {});
    if (!check.ok) return emptyWorkspaceState();
    return {
      workspace: { ...check.workspace, createdAt: parsed.workspace.createdAt ?? null },
      volunteers: Array.isArray(parsed.volunteers)
        ? parsed.volunteers.filter((v) => v && v.id && clean(v.name))
        : [],
      pickups: Array.isArray(parsed.pickups)
        ? parsed.pickups
          .filter((p) => p && p.id && clean(p.itemName))
          .map(normalizeStoredPickup)
        : [],
      // Backward compatible: state saved before shifts / passcode lock
      // existed simply has no such fields and gets the empty defaults.
      shifts: Array.isArray(parsed.shifts)
        ? parsed.shifts.map(normalizeShift).filter(Boolean)
        : [],
      workspaceLock: normalizeLockRecord(parsed.workspaceLock),
    };
  } catch {
    return emptyWorkspaceState();
  }
}

// Backward compatible: pickups saved before map pins existed have no
// latitude/longitude and simply get nulls. An invalid or half pair is
// dropped to nulls rather than losing the whole pickup.
function normalizeStoredPickup(pickup) {
  const hasLat = pickup.latitude !== null && pickup.latitude !== undefined && pickup.latitude !== '';
  const hasLng = pickup.longitude !== null && pickup.longitude !== undefined && pickup.longitude !== '';
  if (!hasLat && !hasLng) return { ...pickup, latitude: null, longitude: null };
  const check = validateCoordinates(pickup.latitude, pickup.longitude);
  return check.ok
    ? { ...pickup, latitude: check.latitude, longitude: check.longitude }
    : { ...pickup, latitude: null, longitude: null };
}

export function addVolunteer(state, input, id) {
  const name = clean(input?.name, 60);
  const phone = clean(input?.phone, 20);
  if (name.length < 2) return { ok: false, error: 'Enter the volunteer name.' };
  if (phone && !/^[+\d][\d\s-]{6,18}$/.test(phone)) {
    return { ok: false, error: 'Enter a valid phone number, or leave it empty.' };
  }
  if (state.volunteers.some((v) => v.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: 'This volunteer is already on the roster.' };
  }
  const volunteer = { id, name, phone, available: true, addedAt: Date.now() };
  return { ok: true, volunteer, state: { ...state, volunteers: [...state.volunteers, volunteer] } };
}

export function removeVolunteer(state, volunteerId) {
  const busy = state.pickups.some(
    (p) => p.status !== PICKUP_STATUS.COMPLETED
      && (p.offeredVolunteerId === volunteerId || p.assignedVolunteerId === volunteerId),
  );
  if (busy) {
    return { ok: false, error: 'This volunteer has an active pickup. Reassign or complete it first.' };
  }
  return {
    ok: true,
    state: { ...state, volunteers: state.volunteers.filter((v) => v.id !== volunteerId) },
  };
}

export function validatePickupInput(input) {
  const pickup = {
    category: clean(input?.category, 40),
    itemName: clean(input?.itemName, 80),
    quantity: Number(input?.quantity),
    unit: clean(input?.unit, 30) || 'items',
    areaHint: clean(input?.areaHint, 80),
    pickupAddress: clean(input?.pickupAddress, 240),
    instructions: clean(input?.instructions, 240),
    neededBy: clean(input?.neededBy, 80),
    deadlineAt: input?.deadlineAt ? new Date(input.deadlineAt).getTime() : null,
    latitude: null,
    longitude: null,
  };
  // Optional exact map pin. Both coordinates or neither — a half pin would
  // silently point at the wrong place. The pin is private like the exact
  // address: only an approximate area shows before a volunteer accepts.
  const hasLat = input?.latitude !== null && input?.latitude !== undefined
    && String(input.latitude).trim() !== '';
  const hasLng = input?.longitude !== null && input?.longitude !== undefined
    && String(input.longitude).trim() !== '';
  if (hasLat !== hasLng) {
    return { ok: false, error: 'Enter both latitude and longitude for the map pin, or leave both empty.' };
  }
  if (hasLat && hasLng) {
    const coords = validateCoordinates(input.latitude, input.longitude);
    if (!coords.ok) return { ok: false, error: coords.error };
    pickup.latitude = coords.latitude;
    pickup.longitude = coords.longitude;
  }
  if (!AID_CATEGORIES.includes(pickup.category)) return { ok: false, error: 'Select a category.' };
  if (pickup.itemName.length < 2) return { ok: false, error: 'Enter the items to collect (e.g. Blanket Bundle).' };
  if (!Number.isInteger(pickup.quantity) || pickup.quantity < 1 || pickup.quantity > 10000) {
    return { ok: false, error: 'Quantity must be between 1 and 10,000.' };
  }
  if (pickup.areaHint.length < 2) return { ok: false, error: 'Enter an area hint — the zone only, not the exact address.' };
  if (pickup.pickupAddress.length < 6) {
    return { ok: false, error: 'Enter the exact pickup address. Only the volunteer who accepts will see it.' };
  }
  if (!pickup.deadlineAt || !Number.isFinite(pickup.deadlineAt)) {
    return { ok: false, error: 'Select the deadline / closing time.' };
  }
  return { ok: true, pickup };
}

export function createPickup(state, input, id, now = Date.now()) {
  const result = validatePickupInput(input);
  if (!result.ok) return result;
  const donorName = clean(input?.donorName, 60);
  const source = ['donor-request','citizen-report'].includes(input?.source) ? input.source : 'coordinator';
  const pickup = {
    id,
    ...result.pickup,
    // Donor-request pickups remember who asked, so the donor can track
    // them. Coordinator-created pickups simply leave these empty.
    donorName,
    donorContact: clean(input?.donorContact, 80),
    reportId: clean(input?.reportId, 20) || null,
    proof: null,
    source,
    status: PICKUP_STATUS.READY,
    offeredVolunteerId: null,
    assignedVolunteerId: null,
    activeCode: null,
    revokedCodes: [],
    completionCount: 0,
    createdAt: now,
    completedAt: null,
    audit: [{
      type: 'CREATED', at: now,
      by: source === 'citizen-report'
        ? 'Coordinator (citizen report)'
        : source === 'donor-request' && donorName
        ? `${donorName} (donor)`
        : state.workspace?.coordinator || 'Coordinator',
    }],
  };
  return { ok: true, pickup, state: { ...state, pickups: [pickup, ...state.pickups] } };
}

function updatePickup(state, pickupId, updater) {
  let found = null;
  const pickups = state.pickups.map((pickup) => {
    if (pickup.id !== pickupId) return pickup;
    found = updater(pickup);
    return found;
  });
  return { state: { ...state, pickups }, pickup: found };
}

const withAudit = (pickup, type, by, now) => ({
  ...pickup,
  audit: [...(pickup.audit || []), { type, at: now, by }],
});

export function offerPickup(state, pickupId, volunteerId, now = Date.now()) {
  const pickup = state.pickups.find((p) => p.id === pickupId);
  const volunteer = state.volunteers.find((v) => v.id === volunteerId);
  if (!pickup) return { ok: false, error: 'Pickup not found.' };
  if (!volunteer) return { ok: false, error: 'Select a volunteer. Add one to the roster first.' };
  if (pickup.status === PICKUP_STATUS.COMPLETED) return { ok: false, error: 'Pickup already completed.' };
  if (pickup.status === PICKUP_STATUS.ACCEPTED) {
    return { ok: false, error: 'A volunteer has already accepted. Mark the missed check-in first.' };
  }
  if (pickup.assignedVolunteerId === volunteerId) {
    return { ok: false, error: 'This volunteer missed the check-in. Select a different backup.' };
  }
  const busy = state.pickups.some(
    (p) => p.id !== pickupId && p.status === PICKUP_STATUS.ACCEPTED && p.assignedVolunteerId === volunteerId,
  );
  if (busy) return { ok: false, error: `${volunteer.name} is busy with another pickup.` };

  const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => withAudit({
    ...p,
    status: PICKUP_STATUS.AWAITING_ACCEPTANCE,
    offeredVolunteerId: volunteerId,
    // Any previous code is revoked the moment a backup is offered.
    revokedCodes: p.activeCode ? [...p.revokedCodes, p.activeCode] : p.revokedCodes,
    activeCode: null,
  }, 'OFFER_CREATED', volunteer.name, now));
  return { ok: true, state: next, pickup: updated };
}

export function respondToOffer(state, pickupId, volunteerId, accept, code, now = Date.now()) {
  const pickup = state.pickups.find((p) => p.id === pickupId);
  const volunteer = state.volunteers.find((v) => v.id === volunteerId);
  if (!pickup || !volunteer) return { ok: false, error: 'Pickup or volunteer not found.' };
  if (pickup.status !== PICKUP_STATUS.AWAITING_ACCEPTANCE || pickup.offeredVolunteerId !== volunteerId) {
    return { ok: false, error: 'This offer is not for you, or it has already been answered.' };
  }
  if (!accept) {
    const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => withAudit({
      ...p,
      status: PICKUP_STATUS.NEEDS_ATTENTION,
      offeredVolunteerId: null,
    }, 'OFFER_DECLINED', volunteer.name, now));
    return { ok: true, state: next, pickup: updated, outcome: 'OFFER_DECLINED' };
  }
  if (!code) return { ok: false, error: 'The pickup code could not be generated. Please try again.' };
  const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => {
    const accepted = withAudit({
      ...p,
      status: PICKUP_STATUS.ACCEPTED,
      offeredVolunteerId: null,
      assignedVolunteerId: volunteerId,
      activeCode: code,
    }, 'OFFER_ACCEPTED', volunteer.name, now);
    // Address reveal is always audited — same rule as the AWS pilot API.
    return withAudit(accepted, 'ADDRESS_REVEALED', volunteer.name, now);
  });
  return { ok: true, state: next, pickup: updated, outcome: 'OFFER_ACCEPTED' };
}

export function markMissedCheckIn(state, pickupId, now = Date.now()) {
  const pickup = state.pickups.find((p) => p.id === pickupId);
  if (!pickup) return { ok: false, error: 'Pickup not found.' };
  if (pickup.status !== PICKUP_STATUS.ACCEPTED) {
    return { ok: false, error: 'Only an accepted pickup can be marked as a missed check-in.' };
  }
  const volunteer = state.volunteers.find((v) => v.id === pickup.assignedVolunteerId);
  const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => withAudit({
    ...p,
    status: PICKUP_STATUS.NEEDS_ATTENTION,
    // Old code dies immediately; the volunteer stays recorded so the same
    // person cannot be re-offered their own missed pickup.
    revokedCodes: p.activeCode ? [...p.revokedCodes, p.activeCode] : p.revokedCodes,
    activeCode: null,
  }, 'CHECKIN_MISSED', volunteer?.name || 'Volunteer', now));
  return { ok: true, state: next, pickup: updated };
}

export function verifyHandoff(state, pickupId, rawCode, now = Date.now(), proof = null) {
  const pickup = state.pickups.find((p) => p.id === pickupId);
  const code = clean(rawCode, 40).toUpperCase();
  if (!pickup) return { ok: false, outcome: 'NOT_FOUND', error: 'Pickup not found.' };
  if (!code) return { ok: false, outcome: 'INVALID_CODE_FORMAT', error: 'Enter the pickup code.' };
  if (pickup.status === PICKUP_STATUS.COMPLETED) {
    return { ok: false, outcome: 'ALREADY_COMPLETED', error: 'Duplicate blocked — pickup already completed (1 / 1).' };
  }
  if (pickup.revokedCodes.includes(code)) {
    return { ok: false, outcome: 'STALE_CODE', error: "Old code rejected (STALE_CODE). Use the backup volunteer's new code." };
  }
  if (pickup.status !== PICKUP_STATUS.ACCEPTED || !pickup.activeCode) {
    return { ok: false, outcome: 'NOT_ACCEPTED', error: 'The code works only after a volunteer accepts.' };
  }
  if (code !== pickup.activeCode.toUpperCase()) {
    return { ok: false, outcome: 'WRONG_CODE', error: "The code does not match. Check the code the volunteer has." };
  }
  if (proof?.beneficiaryCodeMismatch) {
    return { ok: false, outcome: 'BENEFICIARY_CODE_MISMATCH', error: 'Beneficiary code does not match. Check the code and try again.' };
  }
  const volunteer = state.volunteers.find((v) => v.id === pickup.assignedVolunteerId);
  const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => {
    const done = withAudit({
      ...p,
      status: PICKUP_STATUS.COMPLETED,
      activeCode: null,
      completionCount: 1,
      completedAt: now,
      proof: proof || null,
    }, 'COMPLETED', volunteer?.name || 'Volunteer', now);
    return proof?.verified
      ? withAudit(done, 'PROOF_VERIFIED', 'Last Bundle proof check', now)
      : done;
  });
  return { ok: true, outcome: 'COMPLETED', state: next, pickup: updated };
}

// What a volunteer may see before accepting: area hint + approximate map
// area only, never the exact address, exact pin, instructions, or any code.
export function volunteerOfferView(pickup) {
  const location = publicPickupLocation(pickup);
  return {
    id: pickup.id,
    category: pickup.category,
    itemName: pickup.itemName,
    quantity: pickup.quantity,
    unit: pickup.unit,
    areaHint: pickup.areaHint,
    neededBy: pickup.neededBy,
    deadlineAt: pickup.deadlineAt,
    status: pickup.status,
    addressVisible: false,
    pickupAddress: null,
    instructions: null,
    exactLocationVisible: false,
    latitude: null,
    longitude: null,
    approximateLocation: location.approximate,
  };
}

export function inviteMessage(workspace, volunteerName, appUrl) {
  const org = workspace?.organisation || 'our NGO';
  const city = workspace?.city ? ` (${workspace.city})` : '';
  const hello = volunteerName ? `Hi ${volunteerName}, ` : 'Hi, ';
  const linkLine = appUrl ? `\nOpen Last Bundle: ${appUrl}` : '';
  return [
    `${hello}${org}${city} coordinates winter aid pickups on Last Bundle.`,
    'Would you like to join as a volunteer? A pickup offer first shows only the area; the exact address is shown only after you accept.',
    `Reply and we will add you to the roster.${linkLine}`,
    '— Last Bundle',
  ].join('\n');
}

const csvCell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;

export function pickupsToCsv(state) {
  const volunteerName = (id) => state.volunteers.find((v) => v.id === id)?.name || '';
  const header = [
    'pickup_id', 'category', 'item', 'quantity', 'unit', 'area_hint', 'needed_by',
    'deadline', 'status', 'volunteer', 'completions', 'completed_at',
  ];
  const rows = state.pickups.map((p) => [
    p.id,
    p.category,
    p.itemName,
    p.quantity,
    p.unit,
    p.areaHint,
    p.neededBy || '',
    p.deadlineAt ? new Date(p.deadlineAt).toISOString() : '',
    p.status,
    volunteerName(p.assignedVolunteerId),
    `${p.completionCount} / 1`,
    p.completedAt ? new Date(p.completedAt).toISOString() : '',
  ]);
  // Deliberately code-free and exact-address-free, like the pilot export.
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

export function receiptText(state, pickup) {
  if (!pickup || pickup.status !== PICKUP_STATUS.COMPLETED || pickup.completionCount !== 1) return null;
  const volunteer = state.volunteers.find((v) => v.id === pickup.assignedVolunteerId);
  const trail = (pickup.audit || []).map((event) => event.type).join(' → ');
  return [
    'LAST BUNDLE | HANDOFF RECEIPT',
    `Organisation: ${state.workspace?.organisation || ''}`,
    `Pickup: ${pickup.id}`,
    `Category: ${pickup.category}`,
    `Item: ${pickup.itemName} (${pickup.quantity} ${pickup.unit})`,
    `Area: ${pickup.areaHint}`,
    `Needed by: ${pickup.neededBy || 'Not specified'}`,
    `Collected by: ${volunteer?.name || 'Volunteer'}`,
    `Completed at: ${pickup.completedAt ? new Date(pickup.completedAt).toISOString() : ''}`,
    'Completions: 1 / 1',
    ...(pickup.proof ? [
      `Proof of delivery: ${pickup.proof.verified ? 'VERIFIED' : 'recorded'} (${pickup.proof.method || 'timestamp'})`,
      ...(pickup.proof.geo ? [`Geo-tag: ${pickup.proof.geo.latitude.toFixed(5)}, ${pickup.proof.geo.longitude.toFixed(5)}${pickup.proof.geo.accuracyM ? ` (±${pickup.proof.geo.accuracyM}m)` : ''}`] : []),
      ...(pickup.proof.capturedAt ? [`Proof captured at: ${new Date(pickup.proof.capturedAt).toISOString()}`] : []),
      ...(pickup.reportId ? [`Citizen report: ${pickup.reportId}`] : []),
    ] : []),
    `Audit trail: ${trail}`,
    '',
  ].join('\n');
}

export function workspaceStats(state) {
  return {
    total: state.pickups.length,
    needsAttention: state.pickups.filter(
      (p) => p.status === PICKUP_STATUS.NEEDS_ATTENTION || p.status === PICKUP_STATUS.READY,
    ).length,
    inProgress: state.pickups.filter(
      (p) => p.status === PICKUP_STATUS.AWAITING_ACCEPTANCE || p.status === PICKUP_STATUS.ACCEPTED,
    ).length,
    completed: state.pickups.filter((p) => p.status === PICKUP_STATUS.COMPLETED).length,
    volunteers: state.volunteers.length,
  };
}

// Address-free WhatsApp share text for a pickup. Deliberately built only
// from the volunteer-safe view fields, so the exact address, exact map
// pin, instructions, and codes can never leak into a group chat. No
// coordinates at all — the area hint text is the only location shared.
export function pickupShareMessage(workspace, pickup, appUrl) {
  const org = workspace?.organisation || 'our NGO';
  const deadline = pickup?.deadlineAt
    ? new Date(pickup.deadlineAt).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    })
    : '';
  const lines = [
    `${org} — pickup help needed`,
    `${pickup.itemName} (${pickup.quantity} ${pickup.unit}) · ${pickup.category}`,
    `Area: ${pickup.areaHint}`,
  ];
  if (pickup.neededBy) lines.push(`Needed by: ${pickup.neededBy}`);
  if (deadline) lines.push(`Deadline: ${deadline}`);
  lines.push('The exact address is shown only to the volunteer who accepts (privacy).');
  if (appUrl) lines.push(`Open Last Bundle: ${appUrl}`);
  lines.push('— Last Bundle');
  return lines.join('\n');
}

// Deadline urgency for countdown chips and at-risk highlighting.
export function pickupUrgency(pickup, now = Date.now()) {
  if (!pickup || pickup.status === PICKUP_STATUS.COMPLETED) {
    return { level: 'done', label: 'Completed · 1 / 1', msLeft: null };
  }
  const msLeft = pickup.deadlineAt ? pickup.deadlineAt - now : null;
  if (msLeft === null) return { level: 'ok', label: 'No deadline', msLeft };
  const minutes = Math.round(msLeft / 60000);
  if (msLeft < 0) {
    const over = Math.abs(minutes);
    return {
      level: 'overdue',
      label: over >= 60 ? `${Math.floor(over / 60)}h ${over % 60}m overdue` : `${over}m overdue`,
      msLeft,
    };
  }
  if (minutes < 60) return { level: 'critical', label: `${Math.max(minutes, 1)}m left`, msLeft };
  if (minutes < 180) {
    return { level: 'soon', label: `${Math.floor(minutes / 60)}h ${minutes % 60}m left`, msLeft };
  }
  const hours = Math.floor(minutes / 60);
  return {
    level: 'ok',
    label: hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h left` : `${hours}h ${minutes % 60}m left`,
    msLeft,
  };
}

// Pickups that need coordinator action, most urgent first: missed/declined
// and unassigned first by deadline, then awaiting/accepted near deadline.
export function atRiskPickups(state, now = Date.now()) {
  const rank = {
    [PICKUP_STATUS.NEEDS_ATTENTION]: 0,
    [PICKUP_STATUS.READY]: 1,
    [PICKUP_STATUS.AWAITING_ACCEPTANCE]: 2,
    [PICKUP_STATUS.ACCEPTED]: 3,
  };
  return state.pickups
    .filter((p) => p.status !== PICKUP_STATUS.COMPLETED)
    .filter((p) => {
      if (p.status === PICKUP_STATUS.NEEDS_ATTENTION || p.status === PICKUP_STATUS.READY) return true;
      const { level } = pickupUrgency(p, now);
      return level === 'overdue' || level === 'critical' || level === 'soon';
    })
    .sort((a, b) => (rank[a.status] - rank[b.status])
      || ((a.deadlineAt || Infinity) - (b.deadlineAt || Infinity)));
}

// Proof pack summary: receipts ready, audit events recorded, completions.
export function proofPackSummary(state) {
  return {
    receiptsReady: state.pickups.filter(
      (p) => p.status === PICKUP_STATUS.COMPLETED && p.completionCount === 1,
    ).length,
    auditEvents: state.pickups.reduce((sum, p) => sum + (p.audit?.length || 0), 0),
    addressReveals: state.pickups.reduce(
      (sum, p) => sum + (p.audit || []).filter((e) => e.type === 'ADDRESS_REVEALED').length,
      0,
    ),
    totalPickups: state.pickups.length,
    proofVerified: state.pickups.filter((p) => p.proof?.verified).length,
  };
}

// ---------------------------------------------------------------------------
// Volunteer shifts
// A shift is { id, title, role, date, startsAt, endsAt, locationArea,
// location, slots, volunteerIds, status, notes, createdAt, completedAt,
// cancelledAt }. `location` mirrors `locationArea` for display code that
// expects the shorter name; both always hold the same area text (never an
// exact pickup address — shifts are area-level, like volunteer offers).
// ---------------------------------------------------------------------------

function parseShiftMoment(date, time) {
  if (time === null || time === undefined || time === '') return null;
  if (typeof time === 'number') return Number.isFinite(time) ? time : null;
  const text = clean(time, 60);
  if (!text) return null;
  // Bare clock time ("10:00" / "10:00:00") needs the shift date.
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) {
    if (!date) return null;
    const parsed = new Date(`${date}T${text.length === 5 ? `${text}:00` : text}`).getTime();
    return Number.isFinite(parsed) ? parsed : null;
  }
  const parsed = new Date(text).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

// Accepts startsAt/endsAt (ms, Date, or ISO string) or date + start/end
// (also startTime/endTime) where start/end may be "HH:MM" clock times.
function parseShiftTimes(input) {
  const date = clean(input?.date, 20) || null;
  const startsAt = parseShiftMoment(date, input?.startsAt ?? input?.start ?? input?.startTime);
  const endsAt = parseShiftMoment(date, input?.endsAt ?? input?.end ?? input?.endTime);
  return { date, startsAt, endsAt };
}

function normalizeShift(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const title = clean(raw.title, 80);
  if (title.length < 2) return null;
  const { date, startsAt, endsAt } = parseShiftTimes(raw);
  if (!startsAt || !endsAt || endsAt <= startsAt) return null;
  const slots = Number(raw.slots ?? raw.capacity ?? 1);
  const volunteerIds = Array.isArray(raw.volunteerIds)
    ? [...new Set(raw.volunteerIds.filter(Boolean))]
    : (raw.volunteerId ? [raw.volunteerId] : []);
  const locationArea = clean(raw.locationArea || raw.location || raw.areaHint || raw.area, 120);
  return {
    id: raw.id,
    title,
    role: clean(raw.role || raw.category, 60) || 'Volunteer',
    date,
    startsAt,
    endsAt,
    locationArea,
    location: locationArea,
    slots: Number.isInteger(slots) && slots >= 1 ? Math.min(slots, 100) : 1,
    volunteerIds,
    status: Object.values(SHIFT_STATUS).includes(raw.status) ? raw.status : SHIFT_STATUS.SCHEDULED,
    notes: clean(raw.notes, 240),
    createdAt: raw.createdAt ?? null,
    completedAt: raw.completedAt ?? null,
    cancelledAt: raw.cancelledAt ?? null,
  };
}

export function validateShiftInput(state, input) {
  const title = clean(input?.title, 80);
  const role = clean(input?.role || input?.category, 60);
  const locationArea = clean(input?.locationArea || input?.location || input?.areaHint || input?.area, 120);
  const slots = Number(input?.slots ?? input?.capacity ?? 1);
  const { date, startsAt, endsAt } = parseShiftTimes(input || {});
  const volunteerIds = [...new Set([
    ...(Array.isArray(input?.volunteerIds) ? input.volunteerIds : []),
    ...(input?.volunteerId ? [input.volunteerId] : []),
  ].filter(Boolean))];

  if (title.length < 2) return { ok: false, error: 'Enter a shift title (e.g. Blanket packing).' };
  if (role.length < 2) return { ok: false, error: 'Enter a shift role (e.g. Packing, Delivery).' };
  if (!startsAt || !endsAt) {
    return { ok: false, error: 'Select the shift date, start time, and end time.' };
  }
  if (endsAt <= startsAt) return { ok: false, error: 'The end time must be after the start time.' };
  if (locationArea.length < 2) return { ok: false, error: 'Enter the shift location / area.' };
  if (!Number.isInteger(slots) || slots < 1 || slots > 100) {
    return { ok: false, error: 'Slots must be between 1 and 100.' };
  }
  const volunteers = state?.volunteers || [];
  const unknown = volunteerIds.find((id) => !volunteers.some((v) => v.id === id));
  if (unknown) return { ok: false, error: 'The selected volunteer is not on the roster. Add them first.' };
  if (volunteerIds.length > slots) {
    return { ok: false, error: `This shift has only ${slots} slot${slots === 1 ? '' : 's'}. Reduce the number of volunteers.` };
  }
  return {
    ok: true,
    shift: {
      title, role, date, startsAt, endsAt, locationArea, location: locationArea,
      slots, volunteerIds, notes: clean(input?.notes, 240),
    },
  };
}

export function createShift(state, input, id, now = Date.now()) {
  const result = validateShiftInput(state, input);
  if (!result.ok) return result;
  if ((state.shifts || []).some((s) => s.id === id)) {
    return { ok: false, error: 'This shift already exists.' };
  }
  const shift = {
    id,
    ...result.shift,
    status: SHIFT_STATUS.SCHEDULED,
    createdAt: now,
    completedAt: null,
    cancelledAt: null,
  };
  const shifts = [...(state.shifts || []), shift].sort((a, b) => a.startsAt - b.startsAt);
  return { ok: true, shift, state: { ...state, shifts } };
}

function updateShift(state, shiftId, updater) {
  let found = null;
  const shifts = (state.shifts || []).map((shift) => {
    if (shift.id !== shiftId) return shift;
    found = updater(shift);
    return found;
  });
  return { state: { ...state, shifts }, shift: found };
}

export function assignShiftVolunteer(state, shiftId, volunteerId) {
  const shift = (state.shifts || []).find((s) => s.id === shiftId);
  const volunteer = (state.volunteers || []).find((v) => v.id === volunteerId);
  if (!shift) return { ok: false, error: 'Shift not found.' };
  if (!volunteer) return { ok: false, error: 'Select a volunteer. Add one to the roster first.' };
  if (shift.status === SHIFT_STATUS.COMPLETED) return { ok: false, error: 'Shift already completed.' };
  if (shift.status === SHIFT_STATUS.CANCELLED) return { ok: false, error: 'This shift is cancelled. Reopen it first.' };
  if ((shift.volunteerIds || []).includes(volunteerId)) {
    return { ok: false, error: `${volunteer.name} is already on this shift.` };
  }
  if ((shift.volunteerIds || []).length >= shift.slots) {
    return { ok: false, error: `Shift full (${shift.slots} / ${shift.slots} slots).` };
  }
  const { state: next, shift: updated } = updateShift(state, shiftId, (s) => ({
    ...s, volunteerIds: [...(s.volunteerIds || []), volunteerId],
  }));
  return { ok: true, state: next, shift: updated };
}

export function unassignShiftVolunteer(state, shiftId, volunteerId) {
  const shift = (state.shifts || []).find((s) => s.id === shiftId);
  if (!shift) return { ok: false, error: 'Shift not found.' };
  if (shift.status === SHIFT_STATUS.COMPLETED) return { ok: false, error: 'Shift already completed.' };
  if (!(shift.volunteerIds || []).includes(volunteerId)) {
    return { ok: false, error: 'This volunteer is not on the shift.' };
  }
  const { state: next, shift: updated } = updateShift(state, shiftId, (s) => ({
    ...s, volunteerIds: (s.volunteerIds || []).filter((id) => id !== volunteerId),
  }));
  return { ok: true, state: next, shift: updated };
}

export function setShiftStatus(state, shiftId, status, now = Date.now()) {
  const shift = (state.shifts || []).find((s) => s.id === shiftId);
  if (!shift) return { ok: false, error: 'Shift not found.' };
  if (!Object.values(SHIFT_STATUS).includes(status)) {
    return { ok: false, error: 'Select a valid shift status.' };
  }
  if (shift.status === status) return { ok: false, error: `Shift already ${status.toLowerCase()}.` };
  // Completed/cancelled shifts can only reopen to SCHEDULED; they cannot
  // jump straight to each other (proof/history stays honest).
  if (shift.status !== SHIFT_STATUS.SCHEDULED && status !== SHIFT_STATUS.SCHEDULED) {
    return { ok: false, error: 'Reopen the shift (scheduled) first, then change its status.' };
  }
  const { state: next, shift: updated } = updateShift(state, shiftId, (s) => ({
    ...s,
    status,
    completedAt: status === SHIFT_STATUS.COMPLETED ? now : null,
    cancelledAt: status === SHIFT_STATUS.CANCELLED ? now : null,
  }));
  return { ok: true, state: next, shift: updated };
}

export function removeShift(state, shiftId) {
  const shift = (state.shifts || []).find((s) => s.id === shiftId);
  if (!shift) return { ok: false, error: 'Shift not found.' };
  if (shift.status === SHIFT_STATUS.COMPLETED) {
    return { ok: false, error: 'A completed shift cannot be deleted — it is kept as proof.' };
  }
  return {
    ok: true,
    state: { ...state, shifts: (state.shifts || []).filter((s) => s.id !== shiftId) },
  };
}

// ---------------------------------------------------------------------------
// Pickup search / filter / sort for the coordinator desk.
// ---------------------------------------------------------------------------

export function filterPickups(state, options = {}) {
  const query = clean(options?.query, 120).toLowerCase();
  const status = clean(options?.status, 40) || 'ALL';
  const category = clean(options?.category, 60) || 'ALL';
  const sort = options?.sort === 'newest' ? 'newest' : 'deadline';
  const tokens = query.split(/\s+/).filter(Boolean);

  const matches = (state?.pickups || []).filter((pickup) => {
    if (status !== 'ALL' && pickup.status !== status) return false;
    if (category !== 'ALL' && pickup.category !== category) return false;
    if (!tokens.length) return true;
    const haystack = [pickup.itemName, pickup.areaHint, pickup.category, pickup.neededBy]
      .map((value) => String(value ?? '').toLowerCase())
      .join(' ');
    return tokens.every((token) => haystack.includes(token));
  });

  if (sort === 'newest') {
    return matches.sort((a, b) => ((b.createdAt || 0) - (a.createdAt || 0))
      || ((a.deadlineAt || Infinity) - (b.deadlineAt || Infinity)));
  }
  // Deadline: incomplete first (earliest deadline first), completed last.
  return matches.sort((a, b) => {
    const doneA = a.status === PICKUP_STATUS.COMPLETED ? 1 : 0;
    const doneB = b.status === PICKUP_STATUS.COMPLETED ? 1 : 0;
    return (doneA - doneB)
      || ((a.deadlineAt || Infinity) - (b.deadlineAt || Infinity))
      || ((b.createdAt || 0) - (a.createdAt || 0));
  });
}

// ---------------------------------------------------------------------------
// Backup export / import. Unlike the CSV/receipt/share exports, a backup is
// the full workspace state, so it DOES contain exact pickup addresses (and
// any active codes) — it must be treated like a private file.
// ---------------------------------------------------------------------------

export function exportWorkspaceBackup(state, now = Date.now()) {
  const snapshot = JSON.parse(JSON.stringify({
    ...state,
    shifts: state?.shifts || [],
    workspaceLock: state?.workspaceLock ?? null,
  }));
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    state: snapshot,
    containsExactAddresses: true,
    warning: 'Warning: this backup file contains exact pickup addresses and exact map pins. '
      + 'Keep it private and do not share it with anyone.',
  };
}

export function validateWorkspaceBackup(raw) {
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { ok: false, error: 'The backup file could not be read. Select a valid JSON file.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'The backup file is empty or invalid.' };
  }
  if (parsed.app !== BACKUP_APP) {
    return { ok: false, error: 'This is not a Last Bundle backup.' };
  }
  if (parsed.version !== BACKUP_VERSION) {
    return { ok: false, error: `Backup version ${parsed.version ?? '?'} is not supported (only version ${BACKUP_VERSION}).` };
  }
  if (!parsed.state || typeof parsed.state !== 'object' || !parsed.state.workspace) {
    return { ok: false, error: 'The backup has no workspace details.' };
  }
  for (const field of ['volunteers', 'pickups', 'shifts']) {
    if (parsed.state[field] !== undefined && !Array.isArray(parsed.state[field])) {
      return { ok: false, error: `The ${field} list in the backup is invalid.` };
    }
  }
  const state = parseStoredState(parsed.state);
  if (!state.workspace) {
    return { ok: false, error: 'The workspace details in the backup are invalid.' };
  }
  return {
    ok: true,
    state,
    exportedAt: parsed.exportedAt ?? null,
    summary: {
      organisation: state.workspace.organisation,
      pickups: state.pickups.length,
      volunteers: state.volunteers.length,
      shifts: state.shifts.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Coordinator passcode lock (device-local). Only a salted hash record
// { algo, salt, hash } is ever stored in state.workspaceLock — never the
// passcode itself. SHA-256 via WebCrypto when available; otherwise a
// clearly-labelled fallback hash so the UI can warn it is weaker.
// ---------------------------------------------------------------------------

export function validatePasscode(passcode) {
  const text = typeof passcode === 'number' ? String(passcode) : String(passcode ?? '');
  if (!/^\d{4,8}$/.test(text)) {
    return { ok: false, error: 'The passcode must be 4–8 digits (numbers only).' };
  }
  return { ok: true };
}

export function generateSalt(random) {
  const bytes = new Uint8Array(16);
  if (typeof random === 'function') {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(random() * 256) % 256;
  } else if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fallbackHashHex(text) {
  // 64-bit FNV-1a. NOT cryptographic — only used (and labelled) when
  // WebCrypto is unavailable, e.g. a non-secure context.
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

async function computePasscodeHash(passcode, salt, forceFallback = false) {
  const text = `${salt}:${passcode}`;
  if (!forceFallback && globalThis.crypto?.subtle?.digest) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { algo: 'SHA-256', hash };
  }
  return { algo: 'fallback-fnv1a', hash: `fallback-${fallbackHashHex(text)}` };
}

export async function hashPasscode(passcode, salt = generateSalt()) {
  const check = validatePasscode(passcode);
  if (!check.ok) throw new Error(check.error);
  const useSalt = clean(salt, 128) || generateSalt();
  const { algo, hash } = await computePasscodeHash(String(passcode), useSalt);
  return { algo, salt: useSalt, hash };
}

function normalizeLockRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const algo = clean(raw.algo, 40);
  const salt = clean(raw.salt, 128);
  const hash = clean(raw.hash, 256);
  if (!algo || salt.length < 8 || hash.length < 8) return null;
  return { algo, salt, hash };
}

export async function verifyPasscode(passcode, record) {
  const lock = normalizeLockRecord(record);
  if (!lock || !validatePasscode(passcode).ok) return false;
  const isFallback = lock.algo.startsWith('fallback') || lock.hash.startsWith('fallback-');
  // A SHA-256 record cannot be checked without WebCrypto; fail closed.
  if (!isFallback && !globalThis.crypto?.subtle?.digest) return false;
  const { hash } = await computePasscodeHash(String(passcode), lock.salt, isFallback);
  if (hash.length !== lock.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) diff |= hash.charCodeAt(i) ^ lock.hash.charCodeAt(i);
  return diff === 0;
}

export function setWorkspaceLock(state, record) {
  const lock = normalizeLockRecord(record);
  if (!lock) return { ok: false, error: 'The passcode lock record is invalid.' };
  return { ok: true, state: { ...state, workspaceLock: lock } };
}

export function clearWorkspaceLock(state) {
  return { ok: true, state: { ...state, workspaceLock: null } };
}

// ---------------------------------------------------------------------------
// Missed check-in due list: ACCEPTED pickups whose deadline has passed, so
// the coordinator can chase the volunteer or mark missed check-in. Each
// entry is the pickup plus its urgency + a ready countdown label.
// ---------------------------------------------------------------------------

export function countdownLabel(pickup, now = Date.now()) {
  return pickupUrgency(pickup, now).label;
}

export function checkInDuePickups(state, now = Date.now()) {
  return (state?.pickups || [])
    .filter((p) => p.status === PICKUP_STATUS.ACCEPTED && p.deadlineAt && p.deadlineAt <= now)
    .sort((a, b) => a.deadlineAt - b.deadlineAt)
    .map((pickup) => {
      const urgency = pickupUrgency(pickup, now);
      return { ...pickup, urgency, countdownLabel: urgency.label };
    });
}

export function generatePickupCode(random = Math.random) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) suffix += alphabet[Math.floor(random() * alphabet.length)];
  return `P-${suffix}`;
}
