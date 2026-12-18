// Real-world workspace logic (Phase 1).
// Pure, framework-free helpers so the same rules can be unit-tested with
// `node --test` and reused by the React desk. State is persisted by the UI
// in localStorage on this device; the AWS/Cognito multi-device phase will
// move these transitions behind the existing Lambda + DynamoDB API.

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

const clean = (value, max = 120) => String(value ?? '').trim().slice(0, max);

export function emptyWorkspaceState() {
  return { workspace: null, volunteers: [], pickups: [] };
}

export function validateOnboarding(input) {
  const workspace = {
    organisation: clean(input?.organisation, 80),
    coordinator: clean(input?.coordinator, 60),
    city: clean(input?.city, 60),
  };
  if (workspace.organisation.length < 2) return { ok: false, error: 'Organisation / NGO name enter pannunga.' };
  if (workspace.coordinator.length < 2) return { ok: false, error: 'Coordinator name enter pannunga.' };
  if (workspace.city.length < 2) return { ok: false, error: 'City / area enter pannunga.' };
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
        ? parsed.pickups.filter((p) => p && p.id && clean(p.itemName))
        : [],
    };
  } catch {
    return emptyWorkspaceState();
  }
}

export function addVolunteer(state, input, id) {
  const name = clean(input?.name, 60);
  const phone = clean(input?.phone, 20);
  if (name.length < 2) return { ok: false, error: 'Volunteer name enter pannunga.' };
  if (phone && !/^[+\d][\d\s-]{6,18}$/.test(phone)) {
    return { ok: false, error: 'Phone number correct-ah enter pannunga, illana empty vidunga.' };
  }
  if (state.volunteers.some((v) => v.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: 'Indha volunteer already roster-la irukaanga.' };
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
    return { ok: false, error: 'Indha volunteer-ku active pickup iruku. First reassign / complete pannunga.' };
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
  };
  if (!AID_CATEGORIES.includes(pickup.category)) return { ok: false, error: 'Category select pannunga.' };
  if (pickup.itemName.length < 2) return { ok: false, error: 'Items enna-nu enter pannunga (e.g. Blanket Bundle).' };
  if (!Number.isInteger(pickup.quantity) || pickup.quantity < 1 || pickup.quantity > 10000) {
    return { ok: false, error: 'Quantity 1 – 10,000 kulla irukanum.' };
  }
  if (pickup.areaHint.length < 2) return { ok: false, error: 'Area hint enter pannunga — exact address illa, zone mattum.' };
  if (pickup.pickupAddress.length < 6) {
    return { ok: false, error: 'Exact pickup address enter pannunga. Idhu accept pannina volunteer-ku mattum theriyum.' };
  }
  if (!pickup.deadlineAt || !Number.isFinite(pickup.deadlineAt)) {
    return { ok: false, error: 'Deadline / closing time select pannunga.' };
  }
  return { ok: true, pickup };
}

export function createPickup(state, input, id, now = Date.now()) {
  const result = validatePickupInput(input);
  if (!result.ok) return result;
  const pickup = {
    id,
    ...result.pickup,
    status: PICKUP_STATUS.READY,
    offeredVolunteerId: null,
    assignedVolunteerId: null,
    activeCode: null,
    revokedCodes: [],
    completionCount: 0,
    createdAt: now,
    completedAt: null,
    audit: [{ type: 'CREATED', at: now, by: state.workspace?.coordinator || 'Coordinator' }],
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
  if (!pickup) return { ok: false, error: 'Pickup kedakala.' };
  if (!volunteer) return { ok: false, error: 'Volunteer select pannunga. Roster-la first add pannunga.' };
  if (pickup.status === PICKUP_STATUS.COMPLETED) return { ok: false, error: 'Pickup already completed.' };
  if (pickup.status === PICKUP_STATUS.ACCEPTED) {
    return { ok: false, error: 'Volunteer already accept pannitaanga. Missed check-in-na first mark pannunga.' };
  }
  if (pickup.assignedVolunteerId === volunteerId) {
    return { ok: false, error: 'Indha volunteer dhaan missed check-in. Vera backup select pannunga.' };
  }
  const busy = state.pickups.some(
    (p) => p.id !== pickupId && p.status === PICKUP_STATUS.ACCEPTED && p.assignedVolunteerId === volunteerId,
  );
  if (busy) return { ok: false, error: `${volunteer.name} vera pickup-la busy.` };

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
  if (!pickup || !volunteer) return { ok: false, error: 'Pickup / volunteer kedakala.' };
  if (pickup.status !== PICKUP_STATUS.AWAITING_ACCEPTANCE || pickup.offeredVolunteerId !== volunteerId) {
    return { ok: false, error: 'Indha offer ungalukku illa, or already respond panniyaachu.' };
  }
  if (!accept) {
    const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => withAudit({
      ...p,
      status: PICKUP_STATUS.NEEDS_ATTENTION,
      offeredVolunteerId: null,
    }, 'OFFER_DECLINED', volunteer.name, now));
    return { ok: true, state: next, pickup: updated, outcome: 'OFFER_DECLINED' };
  }
  if (!code) return { ok: false, error: 'Pickup code generate aagala. Thirumba try pannunga.' };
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
  if (!pickup) return { ok: false, error: 'Pickup kedakala.' };
  if (pickup.status !== PICKUP_STATUS.ACCEPTED) {
    return { ok: false, error: 'Accept panna pickup-ku mattum missed check-in mark panna mudiyum.' };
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

export function verifyHandoff(state, pickupId, rawCode, now = Date.now()) {
  const pickup = state.pickups.find((p) => p.id === pickupId);
  const code = clean(rawCode, 40).toUpperCase();
  if (!pickup) return { ok: false, outcome: 'NOT_FOUND', error: 'Pickup kedakala.' };
  if (!code) return { ok: false, outcome: 'INVALID_CODE_FORMAT', error: 'Pickup code enter pannunga.' };
  if (pickup.status === PICKUP_STATUS.COMPLETED) {
    return { ok: false, outcome: 'ALREADY_COMPLETED', error: 'Duplicate blocked — pickup already completed (1 / 1).' };
  }
  if (pickup.revokedCodes.includes(code)) {
    return { ok: false, outcome: 'STALE_CODE', error: 'Old code rejected (STALE_CODE). Backup-oda new code use pannunga.' };
  }
  if (pickup.status !== PICKUP_STATUS.ACCEPTED || !pickup.activeCode) {
    return { ok: false, outcome: 'NOT_ACCEPTED', error: 'Volunteer accept pannina apram dhaan code work aagum.' };
  }
  if (code !== pickup.activeCode.toUpperCase()) {
    return { ok: false, outcome: 'WRONG_CODE', error: 'Code match aagala. Volunteer kitta iruka code check pannunga.' };
  }
  const volunteer = state.volunteers.find((v) => v.id === pickup.assignedVolunteerId);
  const { state: next, pickup: updated } = updatePickup(state, pickupId, (p) => withAudit({
    ...p,
    status: PICKUP_STATUS.COMPLETED,
    activeCode: null,
    completionCount: 1,
    completedAt: now,
  }, 'COMPLETED', volunteer?.name || 'Volunteer', now));
  return { ok: true, outcome: 'COMPLETED', state: next, pickup: updated };
}

// What a volunteer may see before accepting: area hint only, never the
// exact address, instructions, or any code.
export function volunteerOfferView(pickup) {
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
  };
}

export function inviteMessage(workspace, volunteerName, appUrl) {
  const org = workspace?.organisation || 'our NGO';
  const city = workspace?.city ? ` (${workspace.city})` : '';
  const hello = volunteerName ? `Hi ${volunteerName}, ` : 'Hi, ';
  const linkLine = appUrl ? `\nOpen Last Bundle: ${appUrl}` : '';
  return [
    `${hello}${org}${city} Last Bundle-la winter aid pickups coordinate panrom.`,
    'Neenga volunteer-ah join panna mudiyuma? Pickup offer vandha area mattum dhaan first theriyum; accept pannina apram dhaan exact address theriyum.',
    `Reply pannunga, naan ungala roster-la add panren.${linkLine}`,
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
// from the volunteer-safe view fields, so the exact address, instructions,
// and codes can never leak into a group chat.
export function pickupShareMessage(workspace, pickup, appUrl) {
  const org = workspace?.organisation || 'our NGO';
  const deadline = pickup?.deadlineAt
    ? new Date(pickup.deadlineAt).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    })
    : '';
  const lines = [
    `${org} — pickup help thevai`,
    `${pickup.itemName} (${pickup.quantity} ${pickup.unit}) · ${pickup.category}`,
    `Area: ${pickup.areaHint}`,
  ];
  if (pickup.neededBy) lines.push(`Needed by: ${pickup.neededBy}`);
  if (deadline) lines.push(`Deadline: ${deadline}`);
  lines.push('Exact address accept pannina volunteer-ku mattum theriyum (privacy).');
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
  if (msLeft === null) return { level: 'ok', label: 'Deadline illa', msLeft };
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
  };
}

export function generatePickupCode(random = Math.random) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) suffix += alphabet[Math.floor(random() * alphabet.length)];
  return `P-${suffix}`;
}
