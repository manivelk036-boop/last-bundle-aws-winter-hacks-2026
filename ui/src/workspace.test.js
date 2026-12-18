import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVolunteer,
  createPickup,
  createWorkspace,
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
