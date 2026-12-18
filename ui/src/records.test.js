import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWorkspace, addVolunteer, createPickup, offerPickup,
  respondToOffer, markMissedCheckIn, verifyHandoff,
} from './workspace.js';
import {
  buildDatabase, clearSyncQueue, databaseCounts, filterRecords,
  loadSyncQueue, queueRecordsForSync, recordsForDonor,
  recordsForVolunteer, recordsFromState, recordsToCsv,
  sampleRecords, saveDatabase, volunteerRecordSummary,
} from './records.js';
import { syncRecordsToApi } from './api.js';

function scenario() {
  let { state } = createWorkspace(
    { organisation: 'Warm Hands Trust', coordinator: 'Meena', city: 'Chennai' }, 1000,
  );
  state = addVolunteer(state, { name: 'Priya', phone: '' }, 'vol-1').state;
  state = addVolunteer(state, { name: 'Kavin', phone: '' }, 'vol-2').state;
  const input = {
    category: 'Winter Essentials', itemName: 'Blanket Bundle', quantity: 12,
    unit: 'blankets', areaHint: 'Egmore', pickupAddress: '12 Secret Street, Egmore',
    instructions: 'Call gate', neededBy: 'Night shelter',
    deadlineAt: 9999999999999, donorName: 'Arun', donorContact: 'arun@example.com',
    source: 'donor-request',
  };
  state = createPickup(state, input, 'pickup-1', 2000).state;
  state = offerPickup(state, 'pickup-1', 'vol-1', 3000).state;
  state = respondToOffer(state, 'pickup-1', 'vol-1', true, 'P-SECRET', 4000).state;
  state = markMissedCheckIn(state, 'pickup-1', 5000).state;
  state = offerPickup(state, 'pickup-1', 'vol-2', 6000).state;
  state = respondToOffer(state, 'pickup-1', 'vol-2', true, 'P-NEWONE', 7000).state;
  state = verifyHandoff(state, 'pickup-1', 'P-NEWONE', 8000).state;
  return state;
}

test('every order event becomes a permanent record with timestamps', () => {
  const records = recordsFromState(scenario());
  const types = records.map((r) => r.type).reverse();
  assert.deepEqual(types, [
    'DONATION_REQUESTED', 'OFFER_CREATED', 'OFFER_ACCEPTED', 'ADDRESS_REVEALED',
    'CHECKIN_MISSED', 'OFFER_CREATED', 'OFFER_ACCEPTED', 'ADDRESS_REVEALED', 'COMPLETED',
  ]);
  assert.ok(records.every((r) => r.at && r.id));
  assert.equal(new Set(records.map((r) => r.id)).size, records.length);
});

test('records and database never contain exact address or codes', () => {
  const state = scenario();
  const text = JSON.stringify(buildDatabase(state))
    + recordsToCsv(recordsFromState(state));
  assert.ok(!text.includes('Secret Street'));
  assert.ok(!text.includes('P-SECRET') && !text.includes('P-NEWONE'));
});

test('database has versioned collections with counts', () => {
  const db = buildDatabase(scenario(), {
    session: { name: 'Meena', role: 'coordinator', contact: 'meena@example.com', workspaceCode: 'WARM' },
  });
  assert.equal(db.version, 2);
  const counts = databaseCounts(db);
  assert.equal(counts.orders, 1);
  assert.equal(counts.volunteers, 2);
  assert.equal(counts.donations, 1);
  assert.equal(counts.receipts, 1);
  assert.equal(counts.users, 1);
  assert.ok(counts.records >= 9);
});

test('volunteer and donor histories + summary', () => {
  const state = scenario();
  assert.ok(recordsForVolunteer(state, 'Priya').some((r) => r.type === 'CHECKIN_MISSED'));
  assert.ok(recordsForVolunteer(state, 'Kavin').some((r) => r.type === 'COMPLETED'));
  assert.ok(recordsForDonor(state, 'Arun').length >= 9);
  const summary = volunteerRecordSummary(state);
  assert.equal(summary.find((v) => v.name === 'Kavin').completed, 1);
  assert.equal(summary.find((v) => v.name === 'Priya').missed, 1);
});

test('filter, sample records labelled, sync queue', () => {
  const records = recordsFromState(scenario());
  assert.ok(filterRecords(records, { query: 'kavin' }).length > 0);
  assert.ok(filterRecords(records, { status: 'COMPLETED' }).length > 0);
  assert.ok(sampleRecords().every((r) => r.sample));
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  queueRecordsForSync(records, storage);
  queueRecordsForSync(records, storage); // dedupe
  assert.equal(loadSyncQueue(storage).length, records.length);
  clearSyncQueue(storage);
  assert.equal(loadSyncQueue(storage).length, 0);
});

test('saveDatabase falls back to localStorage without IndexedDB', async () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  const result = await saveDatabase(buildDatabase(scenario()), {
    indexedDBImpl: null, storage,
  });
  assert.equal(result.engine, 'localStorage');
  assert.ok(mem.size > 0);
});

test('records sync posts whitelisted fields only', async () => {
  let sent = null;
  const fetchImpl = async (url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return { ok: true, status: 200, json: async () => ({ stored: sent.body.records.length }) };
  };
  const result = await syncRecordsToApi(
    'https://api.example.com', recordsFromState(scenario()), { fetchImpl },
  );
  assert.equal(result.ok, true);
  assert.ok(sent.url.endsWith('/api/workspace/records'));
  assert.ok(!JSON.stringify(sent.body).includes('Secret'));
  const local = await syncRecordsToApi('', [], { fetchImpl });
  assert.equal(local.ok, false);
});
