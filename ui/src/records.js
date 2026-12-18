// Structured local database + permanent records layer.
//
// The workspace state (localStorage) remains the live working copy. This
// module turns it into a versioned database snapshot with named
// collections — users, workspaces, orders (pickups), volunteers,
// donations, shifts, audit, receipts — and stores that snapshot in
// IndexedDB (the browser's real database) when available, with a
// localStorage fallback. Every order event (created / offered / accepted /
// declined / missed / completed / address revealed) becomes a permanent
// record with a timestamp and status history, so volunteer order history
// is never lost even after a pickup completes.
//
// Honest boundary: this database lives on this device. The same record
// schema syncs to the Java backend (POST /api/workspace/records) when an
// API URL is configured, and to DynamoDB after an AWS deployment the
// coordinator approves. Records never contain exact addresses or codes.

export const DB_NAME = 'lastbundle-db';
export const DB_VERSION = 2;
export const DB_STORAGE_KEY = 'lastbundle-database-v2';
export const SYNC_QUEUE_KEY = 'lastbundle-sync-queue-v1';

export const COLLECTIONS = [
  'users', 'workspaces', 'orders', 'volunteers',
  'donations', 'shifts', 'audit', 'receipts', 'records',
];

const clean = (v, max = 120) => String(v ?? '').trim().slice(0, max);

export const RECORD_LABELS = {
  CREATED: 'Order created',
  DONATION_REQUESTED: 'Donation requested',
  OFFER_CREATED: 'Offered to volunteer',
  OFFER_ACCEPTED: 'Volunteer accepted',
  OFFER_DECLINED: 'Volunteer declined',
  CHECKIN_MISSED: 'Missed check-in',
  ADDRESS_REVEALED: 'Exact address revealed (audit)',
  COMPLETED: 'Handoff completed · 1 / 1',
  SHIFT_CREATED: 'Shift created',
  SHIFT_COMPLETED: 'Shift completed',
  SHIFT_CANCELLED: 'Shift cancelled',
};

// One permanent record per audit event. Deterministic id, so re-deriving
// from state never duplicates a record.
export function recordsFromState(state) {
  const volunteers = new Map((state?.volunteers || []).map((v) => [v.id, v.name]));
  const byName = new Map((state?.volunteers || []).map((v) => [v.name.toLowerCase(), v]));
  const records = [];
  for (const pickup of state?.pickups || []) {
    for (const [index, event] of (pickup.audit || []).entries()) {
      const type = event.type === 'CREATED' && pickup.source === 'donor-request'
        ? 'DONATION_REQUESTED' : event.type;
      records.push({
        id: `rec-${pickup.id}-${index}-${event.type}`,
        type,
        label: RECORD_LABELS[type] || type,
        pickupId: pickup.id,
        itemName: pickup.itemName,
        category: pickup.category,
        quantity: pickup.quantity,
        unit: pickup.unit,
        areaHint: pickup.areaHint,
        status: pickup.status,
        // Attribute each event to the volunteer who acted (audit `by`),
        // so a missed first volunteer keeps their own history even after
        // a backup completes the order.
        volunteerId: byName.get(clean(event.by, 80).toLowerCase())?.id
          || pickup.assignedVolunteerId || pickup.offeredVolunteerId || null,
        volunteerName: byName.get(clean(event.by, 80).toLowerCase())?.name
          || volunteers.get(pickup.assignedVolunteerId)
          || volunteers.get(pickup.offeredVolunteerId) || '',
        donorName: pickup.donorName || '',
        by: clean(event.by, 80),
        at: event.at || pickup.createdAt || null,
        sample: Boolean(pickup.sample), seq: index,
      });
    }
  }
  for (const shift of state?.shifts || []) {
    records.push({
      id: `rec-${shift.id}-created`, type: 'SHIFT_CREATED',
      label: RECORD_LABELS.SHIFT_CREATED, pickupId: null,
      itemName: shift.title, category: shift.role, quantity: shift.slots,
      unit: 'slots', areaHint: shift.locationArea || '', status: shift.status,
      volunteerId: null, volunteerName: '', donorName: '',
      by: 'Coordinator', at: shift.createdAt || shift.startsAt || null,
      sample: Boolean(shift.sample),
    });
    if (shift.completedAt) {
      records.push({
        id: `rec-${shift.id}-completed`, type: 'SHIFT_COMPLETED',
        label: RECORD_LABELS.SHIFT_COMPLETED, pickupId: null,
        itemName: shift.title, category: shift.role, quantity: shift.slots,
        unit: 'slots', areaHint: shift.locationArea || '', status: shift.status,
        volunteerId: null, volunteerName: '', donorName: '',
        by: 'Coordinator', at: shift.completedAt, sample: Boolean(shift.sample),
      });
    }
  }
  return records.sort((a, b) => ((b.at || 0) - (a.at || 0)) || ((b.seq || 0) - (a.seq || 0)));
}

// Versioned database snapshot with named collections (migration target
// from the v1 localStorage workspace).
export function buildDatabase(state, { session = null, now = Date.now() } = {}) {
  const records = recordsFromState(state);
  const orders = (state?.pickups || []).map((p) => ({
    id: p.id, itemName: p.itemName, category: p.category,
    quantity: p.quantity, unit: p.unit, areaHint: p.areaHint,
    status: p.status, source: p.source || 'coordinator',
    donorName: p.donorName || '', assignedVolunteerId: p.assignedVolunteerId,
    offeredVolunteerId: p.offeredVolunteerId, createdAt: p.createdAt,
    deadlineAt: p.deadlineAt, completedAt: p.completedAt,
    completionCount: p.completionCount, sample: Boolean(p.sample),
    // Deliberately no exact address, pin, instructions, or codes.
  }));
  return {
    name: DB_NAME, version: DB_VERSION, updatedAt: now,
    collections: {
      users: session ? [{
        id: `user-${clean(session.contact || session.name, 80)}`,
        name: session.name, role: session.role, contact: session.contact,
        workspaceCode: session.workspaceCode, demo: Boolean(session.demo),
      }] : [],
      workspaces: state?.workspace ? [{
        id: `ws-${clean(state.workspace.organisation, 80)}`,
        organisation: state.workspace.organisation,
        coordinator: state.workspace.coordinator, city: state.workspace.city,
        createdAt: state.workspace.createdAt ?? null,
      }] : [],
      orders,
      volunteers: (state?.volunteers || []).map((v) => ({
        id: v.id, name: v.name, phone: v.phone || '', addedAt: v.addedAt ?? null,
      })),
      donations: orders.filter((o) => o.source === 'donor-request'),
      shifts: (state?.shifts || []).map((s) => ({
        id: s.id, title: s.title, role: s.role, startsAt: s.startsAt,
        endsAt: s.endsAt, locationArea: s.locationArea, slots: s.slots,
        volunteerIds: s.volunteerIds || [], status: s.status,
      })),
      audit: records.filter((r) => r.type === 'ADDRESS_REVEALED'),
      receipts: orders.filter((o) => o.status === 'COMPLETED' && o.completionCount === 1)
        .map((o) => ({ id: `receipt-${o.id}`, pickupId: o.id, itemName: o.itemName, completedAt: o.completedAt })),
      records,
    },
  };
}

export function databaseCounts(db) {
  const counts = {};
  for (const name of COLLECTIONS) counts[name] = db?.collections?.[name]?.length || 0;
  return counts;
}

// --- IndexedDB persistence (real browser database), localStorage fallback.
function openDb(indexedDBImpl) {
  return new Promise((resolve, reject) => {
    const request = indexedDBImpl.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of COLLECTIONS) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveDatabase(snapshot, { indexedDBImpl = globalThis.indexedDB, storage } = {}) {
  const store = storage ?? safeStorage();
  try { store?.setItem(DB_STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* quota */ }
  if (!indexedDBImpl) return { ok: true, engine: 'localStorage' };
  try {
    const db = await openDb(indexedDBImpl);
    await new Promise((resolve, reject) => {
      const tx = db.transaction([...COLLECTIONS, 'meta'], 'readwrite');
      for (const name of COLLECTIONS) {
        const objectStore = tx.objectStore(name);
        objectStore.clear();
        for (const row of snapshot.collections[name] || []) {
          if (row && row.id) objectStore.put(row);
        }
      }
      tx.objectStore('meta').put({
        key: 'snapshot', version: snapshot.version, updatedAt: snapshot.updatedAt,
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { ok: true, engine: 'IndexedDB' };
  } catch {
    return { ok: true, engine: 'localStorage' };
  }
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function loadDatabaseSnapshot(storage = safeStorage()) {
  try {
    const raw = storage?.getItem(DB_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && parsed.version === DB_VERSION ? parsed : null;
  } catch { return null; }
}

// --- Offline sync queue: record ids waiting to reach the backend.
export function loadSyncQueue(storage = safeStorage()) {
  try {
    const parsed = JSON.parse(storage?.getItem(SYNC_QUEUE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch { return []; }
}

export function queueRecordsForSync(records, storage = safeStorage()) {
  const queue = new Set(loadSyncQueue(storage));
  for (const record of records || []) if (record?.id) queue.add(record.id);
  const list = [...queue];
  try { storage?.setItem(SYNC_QUEUE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}

export function clearSyncQueue(storage = safeStorage()) {
  try { storage?.removeItem(SYNC_QUEUE_KEY); } catch { /* ignore */ }
  return [];
}

// --- Record queries for the Records page / role histories.
export function filterRecords(records, { query = '', status = 'ALL', type = 'ALL' } = {}) {
  const q = clean(query, 120).toLowerCase();
  return (records || []).filter((r) => {
    if (status !== 'ALL' && r.status !== status) return false;
    if (type !== 'ALL' && r.type !== type) return false;
    if (!q) return true;
    return [r.itemName, r.areaHint, r.category, r.volunteerName, r.donorName, r.label, r.by]
      .join(' ').toLowerCase().includes(q);
  });
}

export function volunteerRecordSummary(state, records = recordsFromState(state)) {
  return (state?.volunteers || []).map((volunteer) => {
    const mine = records.filter((r) => r.volunteerId === volunteer.id
      || r.volunteerName === volunteer.name);
    const count = (type) => mine.filter((r) => r.type === type).length;
    return {
      volunteerId: volunteer.id, name: volunteer.name,
      offered: count('OFFER_CREATED'), accepted: count('OFFER_ACCEPTED'),
      declined: count('OFFER_DECLINED'), missed: count('CHECKIN_MISSED'),
      completed: count('COMPLETED'), total: mine.length,
    };
  });
}

export function recordsForVolunteer(state, volunteerName) {
  const name = clean(volunteerName, 80).toLowerCase();
  return recordsFromState(state).filter(
    (r) => r.volunteerName.toLowerCase() === name || r.by.toLowerCase() === name,
  );
}

export function recordsForDonor(state, donorName) {
  const name = clean(donorName, 80).toLowerCase();
  return recordsFromState(state).filter((r) => r.donorName.toLowerCase() === name);
}

const csvCell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;

export function recordsToCsv(records) {
  const header = ['record_id', 'time', 'event', 'item', 'category', 'quantity', 'unit',
    'area', 'status', 'volunteer', 'donor', 'by', 'sample'];
  const rows = (records || []).map((r) => [
    r.id, r.at ? new Date(r.at).toISOString() : '', r.label, r.itemName,
    r.category, r.quantity, r.unit, r.areaHint, r.status,
    r.volunteerName, r.donorName, r.by, r.sample ? 'sample' : '',
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

export function recordsExportJson(state, now = Date.now()) {
  return JSON.stringify({
    app: 'last-bundle', kind: 'records-export', version: DB_VERSION,
    exportedAt: new Date(now).toISOString(),
    note: 'No exact addresses or pickup codes are included.',
    database: buildDatabase(state, { now }),
  }, null, 2);
}

// Labelled sample records so a new coordinator sees how Records looks.
export function sampleRecords(now = Date.now()) {
  const hour = 60 * 60 * 1000;
  return [
    { id: 'sample-rec-1', type: 'COMPLETED', label: RECORD_LABELS.COMPLETED, pickupId: 'sample-1', itemName: 'Blanket Bundle (sample)', category: 'Winter Essentials', quantity: 12, unit: 'blankets', areaHint: 'Egmore (sample)', status: 'COMPLETED', volunteerId: 'sample-vol', volunteerName: 'Priya (sample)', donorName: 'Arun (sample)', by: 'Priya (sample)', at: now - hour, sample: true },
    { id: 'sample-rec-2', type: 'OFFER_ACCEPTED', label: RECORD_LABELS.OFFER_ACCEPTED, pickupId: 'sample-1', itemName: 'Blanket Bundle (sample)', category: 'Winter Essentials', quantity: 12, unit: 'blankets', areaHint: 'Egmore (sample)', status: 'COMPLETED', volunteerId: 'sample-vol', volunteerName: 'Priya (sample)', donorName: 'Arun (sample)', by: 'Priya (sample)', at: now - 2 * hour, sample: true },
    { id: 'sample-rec-3', type: 'DONATION_REQUESTED', label: RECORD_LABELS.DONATION_REQUESTED, pickupId: 'sample-1', itemName: 'Blanket Bundle (sample)', category: 'Winter Essentials', quantity: 12, unit: 'blankets', areaHint: 'Egmore (sample)', status: 'COMPLETED', volunteerId: null, volunteerName: '', donorName: 'Arun (sample)', by: 'Arun (sample)', at: now - 3 * hour, sample: true },
  ];
}
