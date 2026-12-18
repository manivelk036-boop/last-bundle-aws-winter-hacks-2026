import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDeskAction } from './desk-action.js';

const action = (status, volunteer, codes, staleChecked, hasEligibleBackup = true) =>
  nextDeskAction({ status, volunteer, codes, staleChecked, hasEligibleBackup }).id;

test('guides claim, wait, backup offer, acceptance, and check-in', () => {
  assert.equal(action('OPEN'), 'claim');
  assert.equal(action('CLAIMED', 'A'), null);
  assert.equal(action('NO_SHOW', 'A'), 'offer');
  assert.equal(action('NO_SHOW', '-'), 'offer');
  assert.equal(nextDeskAction({ status: 'NO_SHOW', volunteer: 'A' }).label, 'Send offer to backup');
  assert.equal(action('NO_SHOW', 'A', {}, false, false), 'extend-window');
  assert.equal(
    nextDeskAction({ status: 'NO_SHOW', volunteer: 'A', hasEligibleBackup: false }).label,
    'Confirm new window (+15 min)'
  );
  assert.equal(action('AWAITING_ACCEPTANCE', '-'), 'offer-accept');
  assert.equal(action('CLAIMED', 'B'), 'check-in');
  assert.equal(action('CLAIMED', 'C'), 'check-in');
});

test('tests old and current codes in order without acting on missing codes', () => {
  assert.equal(action('CHECKED_IN', 'B', { A: 'old', B: 'new' }, false), 'stale');
  assert.equal(action('CHECKED_IN', 'B', { A: 'old', B: 'new' }, true), 'race');
  assert.equal(action('CHECKED_IN', 'C', { A: 'old', C: 'newC' }, true), 'race');
  assert.equal(action('CHECKED_IN', 'B', {}, true), null);
});

test('offers receipt after completion or a fresh demo after backup misses', () => {
  assert.equal(action('COMPLETED', 'B'), 'receipt');
  assert.equal(action('COMPLETED', 'C'), 'receipt');
  assert.equal(action('NO_SHOW', 'B'), 'reset');
});
