import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoEngine } from './demoApi.js';

test('demo engine seeds bundles, shifts, backups, categories', () => {
  const e = createDemoEngine(() => 1_000_000);
  const list = e.listBundles();
  assert.equal(list.http, 200);
  assert.equal(list.bundles.length, 3);
  assert.equal(list.bundles[0].bundle, 'BLANKET-001');
  assert.equal(list.categories.length, 8);
  assert.equal(e.listShifts().shifts.length, 3);
});

test('demo flow: claim, missed check-in, offer, accept, stale blocked, complete once', () => {
  let t = 1_000_000;
  const e = createDemoEngine(() => t);
  const claim = e.bundleAction('BLANKET-001', 'claim', { volunteer: 'A' });
  assert.equal(claim.outcome, 'CLAIMED');
  assert.match(claim.pickupCode, /^P-[A-Z0-9]{6}$/);
  const staleCode = claim.pickupCode;

  t += 13_000; // past 12s check-in window
  assert.equal(e.listBundles().bundles[0].status, 'NO_SHOW');

  const offer = e.bundleAction('BLANKET-001', 'offer', { volunteer: 'B' });
  assert.equal(offer.outcome, 'OFFER_CREATED');
  assert.equal(offer.state.offerVolunteer, 'B');

  const accept = e.bundleAction('BLANKET-001', 'offer-accept', { volunteer: 'B' });
  assert.equal(accept.outcome, 'OFFER_ACCEPTED');
  assert.notEqual(accept.pickupCode, staleCode);

  assert.equal(e.bundleAction('BLANKET-001', 'check-in', { volunteer: 'B' }).outcome, 'CHECKED_IN');

  const stale = e.bundleAction('BLANKET-001', 'pickup', { code: staleCode });
  assert.equal(stale.http, 409);
  assert.equal(stale.outcome, 'STALE_CODE');

  const done = e.bundleAction('BLANKET-001', 'pickup', { code: accept.pickupCode });
  assert.equal(done.outcome, 'COMPLETED');
  assert.equal(done.state.completionCount, 1);

  const dup = e.bundleAction('BLANKET-001', 'pickup', { code: accept.pickupCode });
  assert.equal(dup.http, 409);
  assert.equal(dup.outcome, 'ALREADY_COMPLETED');
});

test('demo engine: create pickup validates and adds; csv has no codes', () => {
  const e = createDemoEngine(() => 2_000_000);
  assert.equal(e.createBundle({ category: 'Nope' }).outcome, 'INVALID_CATEGORY');
  const created = e.createBundle({
    category: 'Food Kits', itemName: 'Rice Kits', quantity: 5, unit: 'kits',
    pickup: 'Central Desk', neededBy: '', cutoffMinutes: 15,
  });
  assert.equal(created.http, 201);
  assert.equal(e.listBundles().bundles.length, 4);
  const csv = e.historyCsv();
  assert.ok(csv.includes('BLANKET-001'));
  assert.ok(!/P-[A-Z0-9]{6}/.test(csv));
});

test('demo shifts claim/check-in/complete/reset', () => {
  const e = createDemoEngine(() => 3_000_000);
  assert.equal(e.shiftAction('SHIFT-001', 'claim', { volunteer: 'B' }).outcome, 'CLAIMED');
  assert.equal(e.shiftAction('SHIFT-001', 'check-in', {}).outcome, 'CHECKED_IN');
  assert.equal(e.shiftAction('SHIFT-001', 'complete', {}).outcome, 'COMPLETED');
  assert.equal(e.shiftAction('SHIFT-001', 'reset', {}).state.status, 'OPEN');
});
