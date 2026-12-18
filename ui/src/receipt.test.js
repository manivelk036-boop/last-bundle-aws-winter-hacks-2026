import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandoffReceipt } from './receipt.js';

const completed = {
  status: 'COMPLETED',
  completionCount: 1,
  bundle: 'BLANKET-001',
  pickup: 'Winter Drive Desk',
  blankets: 12,
  volunteer: 'B',
  pickupCode: 'DO_NOT_EXPORT',
  activeHash: 'PRIVATE_HASH',
  events: [
    { type: 'CLAIMED', volunteer: 'A' },
    { type: 'REASSIGNED', volunteer: 'B' },
    { type: 'COMPLETED', volunteer: 'B', at: 1797491000000 },
  ],
};

test('does not generate a receipt before completion or after reset', () => {
  for (const status of ['OPEN', 'CLAIMED', 'AWAITING_ACCEPTANCE', 'NO_SHOW', 'CHECKED_IN']) {
    assert.equal(createHandoffReceipt({ ...completed, status }), null);
  }
});

test('builds a receipt from recorded completion only, with no code or hash', () => {
  const receipt = createHandoffReceipt(completed);
  assert.equal(receipt.filename, 'last-bundle-BLANKET-001-receipt.txt');
  assert.match(receipt.text, /Synthetic data/);
  assert.match(receipt.text, /Needed by: Not specified/);
  assert.match(receipt.text, /Collected by: Volunteer B/);
  assert.match(receipt.text, /Quantity: 12 blankets/);
  assert.match(receipt.text, /Completed at \(UTC\): 2026-/);
  assert.match(receipt.text, /Claimed \(Volunteer A\) → Reassigned \(Volunteer B\) → Completed \(Volunteer B\)/);
  assert.doesNotMatch(receipt.text, /DO_NOT_EXPORT|PRIVATE_HASH/);
});

test('supports named backup volunteer labels, neededBy group, and offer audit trail without leaking codes', () => {
  const receipt = createHandoffReceipt({
    ...completed,
    bundle: 'AID-004',
    category: 'School Supplies',
    itemName: 'Backpack & Notebook Kit',
    quantity: 20,
    unit: 'packs',
    pickup: 'North Annex',
    neededBy: 'Community Pantry',
    defaultCutoffMinutes: 18,
    volunteer: 'C',
    volunteerLabel: 'Backup C · Omar (South)',
    events: [
      { type: 'CLAIMED', volunteer: 'A', volunteerLabel: 'Volunteer A' },
      { type: 'OFFER_CREATED', volunteer: 'C', volunteerLabel: 'Backup C · Omar (South)' },
      { type: 'OFFER_ACCEPTED', volunteer: 'C', volunteerLabel: 'Backup C · Omar (South)' },
      { type: 'COMPLETED', volunteer: 'C', volunteerLabel: 'Backup C · Omar (South)', at: 1797491000000 },
    ],
  });
  assert.equal(receipt.filename, 'last-bundle-AID-004-receipt.txt');
  assert.match(receipt.text, /Category: School Supplies/);
  assert.match(receipt.text, /Item: Backpack & Notebook Kit/);
  assert.match(receipt.text, /Desk: North Annex/);
  assert.match(receipt.text, /Needed by: Community Pantry/);
  assert.match(receipt.text, /Quantity: 20 packs/);
  assert.match(receipt.text, /Cutoff window: 18 min/);
  assert.match(receipt.text, /Backup offered \(Backup C · Omar \(South\)\) → Offer accepted \(Backup C · Omar \(South\)\)/);
  assert.match(receipt.text, /Collected by: Backup C · Omar \(South\)/);
  assert.doesNotMatch(receipt.text, /DO_NOT_EXPORT|PRIVATE_HASH/);
});

test('requires exactly one valid completion for the assigned volunteer', () => {
  for (const patch of [
    { completionCount: 2 },
    { events: [] },
    { volunteer: 'A' },
    { events: [...completed.events, completed.events.at(-1)] },
    { events: [{ type: 'COMPLETED', volunteer: 'B', at: 'invalid' }] },
  ]) {
    assert.equal(createHandoffReceipt({ ...completed, ...patch }), null);
  }
});
