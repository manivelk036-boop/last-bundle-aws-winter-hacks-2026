import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVolunteer,
  assignShiftVolunteer,
  atRiskPickups,
  checkInDuePickups,
  clearWorkspaceLock,
  countdownLabel,
  createPickup,
  createShift,
  createWorkspace,
  emptyWorkspaceState,
  exportWorkspaceBackup,
  filterPickups,
  generatePickupCode,
  generateSalt,
  hashPasscode,
  inviteMessage,
  markMissedCheckIn,
  offerPickup,
  parseStoredState,
  pickupShareMessage,
  pickupUrgency,
  pickupsToCsv,
  proofPackSummary,
  receiptText,
  removeShift,
  removeVolunteer,
  respondToOffer,
  setShiftStatus,
  setWorkspaceLock,
  unassignShiftVolunteer,
  validatePasscode,
  validateWorkspaceBackup,
  verifyHandoff,
  verifyPasscode,
  volunteerOfferView,
  workspaceStats,
} from './workspace.js';

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);

function seededState() {
  const created = createWorkspace(
    { organisation: 'Warm Hands Trust', coordinator: 'Leo', city: 'Chennai' },
    NOW,
  );
  assert.equal(created.ok, true);
  let state = created.state;
  state = addVolunteer(state, { name: 'Maya', phone: '+91 98765 43210' }, 'vol-maya').state;
  state = addVolunteer(state, { name: 'Omar' }, 'vol-omar').state;
  const pickup = createPickup(state, {
    category: 'Winter Essentials',
    itemName: 'Blanket Bundle',
    quantity: 12,
    unit: 'blankets',
    areaHint: 'North zone, near bus stand',
    pickupAddress: '14, Rose Street, North Zone',
    instructions: 'Call donor at gate',
    neededBy: 'Night shelter',
    deadlineAt: NOW + 60 * 60 * 1000,
  }, 'pickup-1', NOW);
  assert.equal(pickup.ok, true);
  return pickup.state;
}

test('onboarding validates and stored state round-trips safely', () => {
  assert.equal(createWorkspace({ organisation: '', coordinator: 'Leo', city: 'Chennai' }).ok, false);
  const state = seededState();
  const restored = parseStoredState(JSON.stringify(state));
  assert.equal(restored.workspace.organisation, 'Warm Hands Trust');
  assert.equal(restored.volunteers.length, 2);
  assert.equal(restored.pickups.length, 1);
  assert.equal(parseStoredState('not json').workspace, null);
  assert.equal(parseStoredState(null).pickups.length, 0);
});

test('roster add/remove guards duplicates, bad phones, and busy volunteers', () => {
  const state = seededState();
  assert.equal(addVolunteer(state, { name: 'maya' }, 'vol-x').ok, false);
  assert.equal(addVolunteer(state, { name: 'Kavya', phone: 'abc' }, 'vol-x').ok, false);
  const offered = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  assert.equal(removeVolunteer(offered, 'vol-maya').ok, false);
  assert.equal(removeVolunteer(offered, 'vol-omar').ok, true);
});

test('pickup creation validates category, quantity, private address, deadline', () => {
  const state = seededState();
  const base = {
    category: 'Winter Essentials', itemName: 'Jackets', quantity: 5, unit: 'jackets',
    areaHint: 'East zone', pickupAddress: '9, Lake Road', deadlineAt: NOW + 1000,
  };
  assert.equal(createPickup(state, { ...base, category: 'Other' }, 'p2').ok, false);
  assert.equal(createPickup(state, { ...base, quantity: 0 }, 'p2').ok, false);
  assert.equal(createPickup(state, { ...base, pickupAddress: '' }, 'p2').ok, false);
  assert.equal(createPickup(state, { ...base, deadlineAt: null }, 'p2').ok, false);
  assert.equal(createPickup(state, base, 'p2', NOW).ok, true);
});

test('address stays hidden before accept and reveal is audited after', () => {
  let state = seededState();
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  const view = volunteerOfferView(state.pickups[0]);
  assert.equal(view.addressVisible, false);
  assert.equal(view.pickupAddress, null);
  assert.equal(view.areaHint, 'North zone, near bus stand');

  // Only the offered volunteer can accept.
  assert.equal(respondToOffer(state, 'pickup-1', 'vol-omar', true, 'P-AAAAAA', NOW).ok, false);

  const accepted = respondToOffer(state, 'pickup-1', 'vol-maya', true, 'P-AAAAAA', NOW);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.pickup.status, 'ACCEPTED');
  assert.ok(accepted.pickup.audit.some((e) => e.type === 'ADDRESS_REVEALED' && e.by === 'Maya'));
});

test('missed check-in revokes old code; backup completes exactly once', () => {
  let state = seededState();
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  state = respondToOffer(state, 'pickup-1', 'vol-maya', true, 'P-OLD111', NOW).state;
  state = markMissedCheckIn(state, 'pickup-1', NOW).state;
  assert.equal(state.pickups[0].status, 'NEEDS_ATTENTION');

  // Same volunteer cannot be re-offered their own missed pickup.
  assert.equal(offerPickup(state, 'pickup-1', 'vol-maya', NOW).ok, false);

  state = offerPickup(state, 'pickup-1', 'vol-omar', NOW).state;
  state = respondToOffer(state, 'pickup-1', 'vol-omar', true, 'P-NEW222', NOW).state;

  const stale = verifyHandoff(state, 'pickup-1', 'P-OLD111', NOW);
  assert.equal(stale.ok, false);
  assert.equal(stale.outcome, 'STALE_CODE');

  const wrong = verifyHandoff(state, 'pickup-1', 'P-XXXXXX', NOW);
  assert.equal(wrong.outcome, 'WRONG_CODE');

  const done = verifyHandoff(state, 'pickup-1', 'p-new222', NOW);
  assert.equal(done.ok, true);
  assert.equal(done.pickup.completionCount, 1);

  const duplicate = verifyHandoff(done.state, 'pickup-1', 'P-NEW222', NOW);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.outcome, 'ALREADY_COMPLETED');
});

test('declined offer returns pickup to needs attention', () => {
  let state = seededState();
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  const declined = respondToOffer(state, 'pickup-1', 'vol-maya', false, null, NOW);
  assert.equal(declined.ok, true);
  assert.equal(declined.pickup.status, 'NEEDS_ATTENTION');
  assert.equal(declined.pickup.offeredVolunteerId, null);
});

test('CSV and receipt are code-free and exact-address-free', () => {
  let state = seededState();
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  state = respondToOffer(state, 'pickup-1', 'vol-maya', true, 'P-SECRET', NOW).state;
  state = verifyHandoff(state, 'pickup-1', 'P-SECRET', NOW).state;

  const csv = pickupsToCsv(state);
  assert.match(csv, /Blanket Bundle/);
  assert.match(csv, /1 \/ 1/);
  assert.doesNotMatch(csv, /P-SECRET|Rose Street/);

  const receipt = receiptText(state, state.pickups[0]);
  assert.match(receipt, /Completions: 1 \/ 1/);
  assert.doesNotMatch(receipt, /P-SECRET|Rose Street/);
  assert.equal(receiptText(state, { status: 'READY', completionCount: 0 }), null);
});

test('invite message and stats are workspace-aware', () => {
  const state = seededState();
  const message = inviteMessage(state.workspace, 'Kavya', 'https://example.org/#app');
  assert.match(message, /Warm Hands Trust \(Chennai\)/);
  assert.match(message, /Hi Kavya/);
  assert.match(message, /https:\/\/example\.org\/#app/);
  assert.deepEqual(workspaceStats(state), {
    total: 1, needsAttention: 1, inProgress: 0, completed: 0, volunteers: 2,
  });
  assert.match(generatePickupCode(() => 0), /^P-[A-Z2-9]{6}$/);
});

test('WhatsApp pickup share text is address-free and code-free', () => {
  let state = seededState();
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  state = respondToOffer(state, 'pickup-1', 'vol-maya', true, 'P-SECRET', NOW).state;
  const message = pickupShareMessage(state.workspace, state.pickups[0], 'https://example.org/#app');
  assert.match(message, /Blanket Bundle/);
  assert.match(message, /North zone/);
  assert.doesNotMatch(message, /Rose Street|P-SECRET|Call donor/);
});

test('urgency levels and at-risk ordering follow deadline', () => {
  const state = seededState();
  const pickup = state.pickups[0];
  assert.equal(pickupUrgency(pickup, pickup.deadlineAt + 60000).level, 'overdue');
  assert.equal(pickupUrgency(pickup, pickup.deadlineAt - 30 * 60000).level, 'critical');
  assert.equal(pickupUrgency(pickup, pickup.deadlineAt - 120 * 60000).level, 'soon');
  assert.equal(pickupUrgency(pickup, pickup.deadlineAt - 600 * 60000).level, 'ok');
  assert.equal(pickupUrgency({ ...pickup, status: 'COMPLETED' }, NOW).level, 'done');
  // READY pickup is at-risk even with a far deadline.
  assert.deepEqual(atRiskPickups(state, NOW).map((p) => p.id), ['pickup-1']);
});

test('proof pack summary counts receipts, audit, and reveals', () => {
  let state = seededState();
  assert.deepEqual(proofPackSummary(state), {
    receiptsReady: 0, auditEvents: 1, addressReveals: 0, totalPickups: 1, proofVerified: 0,
  });
  state = offerPickup(state, 'pickup-1', 'vol-maya', NOW).state;
  state = respondToOffer(state, 'pickup-1', 'vol-maya', true, 'P-ABC123', NOW).state;
  state = verifyHandoff(state, 'pickup-1', 'P-ABC123', NOW).state;
  const summary = proofPackSummary(state);
  assert.equal(summary.receiptsReady, 1);
  assert.equal(summary.addressReveals, 1);
  assert.ok(summary.auditEvents >= 5);
});

const shiftInput = {
  title: 'Blanket packing',
  role: 'Packing',
  date: '2026-12-19',
  start: '10:00',
  end: '12:00',
  locationArea: 'North zone hall',
  slots: 2,
};

test('shift creation validates input, accepts both time forms, sorts by start', () => {
  const state = seededState();
  assert.deepEqual(emptyWorkspaceState().shifts, []);
  assert.equal(emptyWorkspaceState().workspaceLock, null);
  assert.deepEqual(state.shifts, []);

  assert.equal(createShift(state, { ...shiftInput, title: '' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, role: '' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, locationArea: '' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, slots: 0 }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, slots: 1.5 }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, end: '09:00' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, date: '', start: '', end: '' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, volunteerId: 'vol-ghost' }, 's1', NOW).ok, false);
  assert.equal(createShift(state, { ...shiftInput, slots: 1, volunteerIds: ['vol-maya', 'vol-omar'] }, 's1', NOW).ok, false);

  const created = createShift(state, { ...shiftInput, volunteerId: 'vol-maya' }, 'shift-1', NOW);
  assert.equal(created.ok, true);
  assert.equal(created.shift.status, 'SCHEDULED');
  assert.deepEqual(created.shift.volunteerIds, ['vol-maya']);
  assert.equal(created.shift.location, 'North zone hall');
  assert.ok(created.shift.endsAt > created.shift.startsAt);

  // startsAt/endsAt form + earlier shift sorts first.
  const earlier = createShift(created.state, {
    title: 'Morning delivery', role: 'Delivery',
    startsAt: NOW - 3600000, endsAt: NOW, location: 'East zone', slots: 1,
  }, 'shift-0', NOW);
  assert.equal(earlier.ok, true);
  assert.deepEqual(earlier.state.shifts.map((s) => s.id), ['shift-0', 'shift-1']);
  assert.equal(createShift(earlier.state, shiftInput, 'shift-1', NOW).ok, false);
});

test('shift assign/unassign/status/remove guards follow the lifecycle', () => {
  let state = createShift(seededState(), shiftInput, 'shift-1', NOW).state;

  assert.equal(assignShiftVolunteer(state, 'nope', 'vol-maya').ok, false);
  assert.equal(assignShiftVolunteer(state, 'shift-1', 'vol-ghost').ok, false);
  state = assignShiftVolunteer(state, 'shift-1', 'vol-maya').state;
  assert.equal(assignShiftVolunteer(state, 'shift-1', 'vol-maya').ok, false); // duplicate
  state = assignShiftVolunteer(state, 'shift-1', 'vol-omar').state;
  state = addVolunteer(state, { name: 'Kavya' }, 'vol-kavya').state;
  assert.equal(assignShiftVolunteer(state, 'shift-1', 'vol-kavya').ok, false); // slots full

  state = unassignShiftVolunteer(state, 'shift-1', 'vol-omar').state;
  assert.equal(unassignShiftVolunteer(state, 'shift-1', 'vol-omar').ok, false);
  state = assignShiftVolunteer(state, 'shift-1', 'vol-kavya').state;

  assert.equal(setShiftStatus(state, 'shift-1', 'DONE', NOW).ok, false);
  assert.equal(setShiftStatus(state, 'shift-1', 'SCHEDULED', NOW).ok, false); // already
  const cancelled = setShiftStatus(state, 'shift-1', 'CANCELLED', NOW);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.shift.cancelledAt, NOW);
  assert.equal(assignShiftVolunteer(cancelled.state, 'shift-1', 'vol-omar').ok, false);
  assert.equal(setShiftStatus(cancelled.state, 'shift-1', 'COMPLETED', NOW).ok, false); // must reopen first

  const reopened = setShiftStatus(cancelled.state, 'shift-1', 'SCHEDULED', NOW);
  assert.equal(reopened.ok, true);
  assert.equal(reopened.shift.cancelledAt, null);
  const completed = setShiftStatus(reopened.state, 'shift-1', 'COMPLETED', NOW);
  assert.equal(completed.shift.completedAt, NOW);
  assert.equal(assignShiftVolunteer(completed.state, 'shift-1', 'vol-omar').ok, false);
  assert.equal(removeShift(completed.state, 'shift-1').ok, false); // proof kept
  assert.equal(removeShift(reopened.state, 'shift-1').ok, true);
  assert.equal(removeShift(reopened.state, 'nope').ok, false);
});

test('stored state without shifts/lock stays backward compatible', () => {
  const legacy = seededState();
  delete legacy.shifts;
  delete legacy.workspaceLock;
  const restored = parseStoredState(JSON.stringify(legacy));
  assert.deepEqual(restored.shifts, []);
  assert.equal(restored.workspaceLock, null);

  let state = createShift(seededState(), shiftInput, 'shift-1', NOW).state;
  state = { ...state, workspaceLock: { algo: 'SHA-256', salt: 'abc123salt', hash: 'deadbeefcafe', extra: 'drop me' } };
  const roundTripped = parseStoredState(JSON.stringify(state));
  assert.equal(roundTripped.shifts.length, 1);
  assert.equal(roundTripped.shifts[0].title, 'Blanket packing');
  assert.deepEqual(roundTripped.workspaceLock, { algo: 'SHA-256', salt: 'abc123salt', hash: 'deadbeefcafe' });

  const badLock = parseStoredState(JSON.stringify({ ...state, workspaceLock: { algo: 'SHA-256' } }));
  assert.equal(badLock.workspaceLock, null);
  const badShift = parseStoredState(JSON.stringify({ ...state, shifts: [{ id: 'x' }, null, 'junk'] }));
  assert.deepEqual(badShift.shifts, []);
});

function filterState() {
  let state = seededState(); // pickup-1 Blanket Bundle, deadline NOW+1h, READY
  const add = (id, itemName, category, areaHint, neededBy, deadlineAt, createdAt) => {
    const result = createPickup(state, {
      category, itemName, quantity: 3, unit: 'kits', areaHint,
      pickupAddress: '1, Some Street', neededBy, deadlineAt,
    }, id, createdAt);
    assert.equal(result.ok, true);
    state = result.state;
  };
  add('pickup-2', 'Food Kit Box', 'Food Kits', 'East zone', 'Community kitchen', NOW + 30 * 60000, NOW + 1000);
  add('pickup-3', 'Blanket Bundle XL', 'Winter Essentials', 'East zone', 'Night shelter', NOW - 60000, NOW + 2000);
  // Complete pickup-3 (earliest deadline) to prove completed sorts last.
  state = offerPickup(state, 'pickup-3', 'vol-maya', NOW).state;
  state = respondToOffer(state, 'pickup-3', 'vol-maya', true, 'P-DONE11', NOW).state;
  state = verifyHandoff(state, 'pickup-3', 'P-DONE11', NOW).state;
  return state;
}

test('filterPickups searches text, filters status/category, sorts deadline/newest', () => {
  const state = filterState();
  // Deadline sort: incomplete by deadline first, completed last despite earliest deadline.
  assert.deepEqual(filterPickups(state).map((p) => p.id), ['pickup-2', 'pickup-1', 'pickup-3']);
  assert.deepEqual(filterPickups(state, { sort: 'newest' }).map((p) => p.id), ['pickup-3', 'pickup-2', 'pickup-1']);
  assert.deepEqual(filterPickups(state, { query: 'blanket' }).map((p) => p.id), ['pickup-1', 'pickup-3']);
  assert.deepEqual(filterPickups(state, { query: 'EAST shelter' }).map((p) => p.id), ['pickup-3']);
  assert.deepEqual(filterPickups(state, { query: 'kitchen' }).map((p) => p.id), ['pickup-2']);
  assert.deepEqual(filterPickups(state, { query: 'winter' }).map((p) => p.id), ['pickup-1', 'pickup-3']);
  assert.deepEqual(filterPickups(state, { status: 'COMPLETED' }).map((p) => p.id), ['pickup-3']);
  assert.deepEqual(filterPickups(state, { status: 'ALL', category: 'Food Kits' }).map((p) => p.id), ['pickup-2']);
  assert.deepEqual(filterPickups(state, { category: 'ALL', query: 'nothing-matches' }), []);
  assert.deepEqual(filterPickups(emptyWorkspaceState()), []);
  // Original order untouched.
  assert.deepEqual(state.pickups.map((p) => p.id), ['pickup-3', 'pickup-2', 'pickup-1']);
});

test('backup round-trips shifts and lock, and rejects wrong files', async () => {
  let state = createShift(seededState(), { ...shiftInput, volunteerId: 'vol-maya' }, 'shift-1', NOW).state;
  const lock = await hashPasscode('2468', 'testsalt1234');
  state = setWorkspaceLock(state, lock).state;

  const backup = exportWorkspaceBackup(state, NOW);
  assert.equal(backup.app, 'last-bundle');
  assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, new Date(NOW).toISOString());
  assert.equal(backup.containsExactAddresses, true);
  assert.match(backup.warning, /exact pickup addresses/);
  // Snapshot is detached from live state.
  backup.state.pickups[0].itemName = 'Mutated';
  assert.equal(state.pickups[0].itemName, 'Blanket Bundle');
  backup.state.pickups[0].itemName = 'Blanket Bundle';

  const restored = validateWorkspaceBackup(JSON.stringify(backup));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.summary, {
    organisation: 'Warm Hands Trust', pickups: 1, volunteers: 2, shifts: 1,
  });
  assert.equal(restored.state.shifts[0].title, 'Blanket packing');
  assert.deepEqual(restored.state.shifts[0].volunteerIds, ['vol-maya']);
  assert.deepEqual(restored.state.workspaceLock, lock);
  assert.equal(validateWorkspaceBackup(backup).ok, true); // object form too

  assert.equal(validateWorkspaceBackup('not json').ok, false);
  assert.equal(validateWorkspaceBackup(null).ok, false);
  assert.equal(validateWorkspaceBackup({ ...backup, app: 'other-app' }).ok, false);
  assert.equal(validateWorkspaceBackup({ ...backup, version: 2 }).ok, false);
  assert.equal(validateWorkspaceBackup({ app: 'last-bundle', version: 1 }).ok, false);
  assert.equal(validateWorkspaceBackup({ ...backup, state: { ...backup.state, workspace: null } }).ok, false);
  assert.equal(validateWorkspaceBackup({ ...backup, state: { ...backup.state, shifts: 'junk' } }).ok, false);
});

test('passcode validates 4-8 digits and hash/verify round-trips', async () => {
  assert.equal(validatePasscode('1234').ok, true);
  assert.equal(validatePasscode('12345678').ok, true);
  assert.equal(validatePasscode('123').ok, false);
  assert.equal(validatePasscode('123456789').ok, false);
  assert.equal(validatePasscode('12a4').ok, false);
  assert.equal(validatePasscode('').ok, false);
  assert.equal(validatePasscode(null).ok, false);

  assert.match(generateSalt(() => 0), /^0{32}$/);
  assert.match(generateSalt(), /^[0-9a-f]{32}$/);
  assert.notEqual(generateSalt(), generateSalt());

  const record = await hashPasscode('2468', 'testsalt1234');
  assert.equal(record.salt, 'testsalt1234');
  assert.ok(record.algo === 'SHA-256' || record.algo.startsWith('fallback'));
  assert.doesNotMatch(record.hash, /2468/);
  assert.equal(await verifyPasscode('2468', record), true);
  assert.equal(await verifyPasscode('2469', record), false);
  assert.equal(await verifyPasscode('2468', null), false);
  assert.equal(await verifyPasscode('2468', { algo: 'SHA-256' }), false);
  assert.equal(await verifyPasscode('bad', record), false);
  await assert.rejects(() => hashPasscode('12', 'testsalt1234'));

  // Same passcode, different salt => different hash; auto-salt works.
  const other = await hashPasscode('2468', 'othersalt999');
  assert.notEqual(other.hash, record.hash);
  const auto = await hashPasscode('1357');
  assert.match(auto.salt, /^[0-9a-f]{32}$/);
  assert.equal(await verifyPasscode('1357', auto), true);

  // Without WebCrypto, hashing falls back to a clearly-labelled hash, and
  // that record still verifies after WebCrypto is back.
  const realCrypto = globalThis.crypto;
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  let fallbackRecord;
  try {
    fallbackRecord = await hashPasscode('2468', 'testsalt1234');
    assert.equal(fallbackRecord.algo, 'fallback-fnv1a');
    assert.match(fallbackRecord.hash, /^fallback-[0-9a-f]{16}$/);
    assert.equal(await verifyPasscode('2468', fallbackRecord), true);
    // A SHA-256 record cannot be verified without WebCrypto: fail closed.
    if (record.algo === 'SHA-256') assert.equal(await verifyPasscode('2468', record), false);
  } finally {
    Object.defineProperty(globalThis, 'crypto', { value: realCrypto, configurable: true });
  }
  assert.equal(await verifyPasscode('2468', fallbackRecord), true);
  assert.equal(await verifyPasscode('9999', fallbackRecord), false);

  const locked = setWorkspaceLock(seededState(), record);
  assert.equal(locked.ok, true);
  assert.deepEqual(locked.state.workspaceLock, record);
  assert.equal(setWorkspaceLock(seededState(), { algo: 'x' }).ok, false);
  assert.equal(clearWorkspaceLock(locked.state).state.workspaceLock, null);
});

test('checkInDuePickups lists only accepted pickups past deadline, most overdue first', () => {
  let state = seededState(); // pickup-1 deadline NOW+1h
  const add = (id, deadlineAt) => {
    state = createPickup(state, {
      category: 'Food Kits', itemName: `Kit ${id}`, quantity: 1, unit: 'kits',
      areaHint: 'East zone', pickupAddress: '1, Some Street', deadlineAt,
    }, id, NOW).state;
  };
  add('pickup-late', NOW - 30 * 60000);
  add('pickup-later', NOW - 5 * 60000);
  add('pickup-ready-overdue', NOW - 60 * 60000); // stays READY: not due

  const accept = (id, vol, code) => {
    state = offerPickup(state, id, vol, NOW).state;
    state = respondToOffer(state, id, vol, true, code, NOW).state;
  };
  accept('pickup-1', 'vol-maya', 'P-FUTURE'); // accepted but deadline ahead
  assert.deepEqual(checkInDuePickups(state, NOW), []);

  // Free Maya by completing, then accept the overdue ones with both volunteers.
  state = verifyHandoff(state, 'pickup-1', 'P-FUTURE', NOW).state;
  accept('pickup-later', 'vol-maya', 'P-LATER1');
  accept('pickup-late', 'vol-omar', 'P-LATE11');

  const due = checkInDuePickups(state, NOW);
  assert.deepEqual(due.map((p) => p.id), ['pickup-late', 'pickup-later']);
  assert.equal(due[0].urgency.level, 'overdue');
  assert.match(due[0].countdownLabel, /overdue/);
  assert.equal(due[0].countdownLabel, countdownLabel(due[0], NOW));
  // Exactly at the deadline counts as due.
  assert.deepEqual(checkInDuePickups(state, NOW - 30 * 60000).map((p) => p.id), ['pickup-late']);
});

test('pickup map pin is optional, must be a valid pair, and stays private pre-accept', () => {
  const state = seededState();
  const base = {
    category: 'Winter Essentials', itemName: 'Jackets', quantity: 5, unit: 'jackets',
    areaHint: 'East zone', pickupAddress: '9, Lake Road, East Zone', deadlineAt: NOW + 1000,
  };
  // No pin: fine, stored as nulls.
  const noPin = createPickup(state, base, 'p-nopin', NOW);
  assert.equal(noPin.ok, true);
  assert.equal(noPin.pickup.latitude, null);
  assert.equal(noPin.pickup.longitude, null);
  // Half a pin or an out-of-range pin: rejected.
  assert.equal(createPickup(state, { ...base, latitude: 13.0827 }, 'p-half').ok, false);
  assert.equal(createPickup(state, { ...base, longitude: 80.2707 }, 'p-half2').ok, false);
  assert.equal(createPickup(state, { ...base, latitude: 91, longitude: 80.2707 }, 'p-bad').ok, false);
  assert.equal(createPickup(state, { ...base, latitude: 'north', longitude: 80.2707 }, 'p-bad2').ok, false);
  // Valid pin (numeric strings from the form work too).
  const pinned = createPickup(
    state, { ...base, latitude: '13.0827', longitude: '80.2707' }, 'p-pin', NOW,
  );
  assert.equal(pinned.ok, true);
  assert.equal(pinned.pickup.latitude, 13.0827);
  assert.equal(pinned.pickup.longitude, 80.2707);

  // Volunteer offer view: approximate area only, exact pin structurally null.
  const view = volunteerOfferView(pinned.pickup);
  assert.equal(view.exactLocationVisible, false);
  assert.equal(view.latitude, null);
  assert.equal(view.longitude, null);
  assert.ok(view.approximateLocation);
  assert.notEqual(view.approximateLocation.latitude, 13.0827);
  assert.ok(view.approximateLocation.radiusMeters >= 500);

  // WhatsApp share: no exact coordinates, no address, no code.
  const message = pickupShareMessage(state.workspace, pinned.pickup, 'https://example.org/#app');
  assert.ok(!message.includes('13.0827'));
  assert.ok(!message.includes('80.2707'));
  assert.ok(!message.includes('9, Lake Road'));
  assert.ok(message.includes('East zone'));
});

test('stored pickups without pins stay compatible; invalid stored pins are dropped', () => {
  const state = seededState();
  const legacy = JSON.parse(JSON.stringify(state));
  delete legacy.pickups[0].latitude;
  delete legacy.pickups[0].longitude;
  const restoredLegacy = parseStoredState(JSON.stringify(legacy));
  assert.equal(restoredLegacy.pickups.length, 1);
  assert.equal(restoredLegacy.pickups[0].latitude, null);

  const corrupted = JSON.parse(JSON.stringify(state));
  corrupted.pickups[0].latitude = 999;
  corrupted.pickups[0].longitude = 80.2707;
  const restoredCorrupted = parseStoredState(JSON.stringify(corrupted));
  assert.equal(restoredCorrupted.pickups.length, 1);
  assert.equal(restoredCorrupted.pickups[0].latitude, null);
  assert.equal(restoredCorrupted.pickups[0].longitude, null);
});
