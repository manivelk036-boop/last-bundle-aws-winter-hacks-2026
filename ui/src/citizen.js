// Citizen Report -> Dispatch -> Volunteer Delivery -> Proof of Delivery.
// Pure logic + device storage helpers. Reports live on this device until
// the AWS backend (DynamoDB + Cognito) is deployed at submission time;
// the same shapes map to REPORT# / PROOF# items there. Exact location and
// photos are never included in public/transparency views.

import { validateCoordinates } from './geo.js';

export const CITIZEN_REPORTS_KEY = 'lastbundle-citizen-reports-v1';

export const NEED_CATEGORIES = [
  { id: 'blanket', label: 'Blanket / warm clothes', aidCategory: 'Winter Essentials', itemName: 'Blanket & warm clothes', unit: 'bundles' },
  { id: 'food', label: 'Food / water', aidCategory: 'Food Kits', itemName: 'Food kit', unit: 'kits' },
  { id: 'shelter', label: 'Shelter / rescue', aidCategory: 'Disaster Relief Kits', itemName: 'Shelter assistance', unit: 'persons' },
  { id: 'medical', label: 'Medical help', aidCategory: 'Disaster Relief Kits', itemName: 'Medical assistance', unit: 'persons' },
  { id: 'hygiene', label: 'Hygiene kit', aidCategory: 'Hygiene Kits', itemName: 'Hygiene kit', unit: 'kits' },
  { id: 'other', label: 'Other help', aidCategory: 'Household Essentials', itemName: 'Help bundle', unit: 'bundles' },
];

export const REPORT_STATUS = {
  REPORTED: 'REPORTED',
  DISPATCHED: 'DISPATCHED',
  DELIVERED: 'DELIVERED',
  PROOF_VERIFIED: 'PROOF_VERIFIED',
};

export const REPORT_STATUS_LABELS = {
  REPORTED: 'Reported — waiting for dispatch',
  DISPATCHED: 'Dispatched — volunteer assigned',
  DELIVERED: 'Delivered — proof recorded',
  PROOF_VERIFIED: 'Proof verified',
};

const clean = (v, max = 240) => String(v ?? '').trim().slice(0, max);

export function generateTrackingId(random = Math.random) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) suffix += alphabet[Math.floor(random() * alphabet.length)];
  return `LB-${suffix}`;
}

export function generateBeneficiaryCode(random = Math.random) {
  return String(1000 + Math.floor(random() * 9000));
}

function normalizePhoto(photo) {
  if (!photo || typeof photo !== 'object') return null;
  const dataUrl = typeof photo.dataUrl === 'string' && photo.dataUrl.startsWith('data:image/')
    ? photo.dataUrl.slice(0, 400000) : null;
  if (!dataUrl && !photo.name) return null;
  return {
    name: clean(photo.name, 120) || 'photo.jpg',
    type: clean(photo.type, 60) || 'image/jpeg',
    size: Number.isFinite(Number(photo.size)) ? Number(photo.size) : null,
    dataUrl,
  };
}

export function validateCitizenReport(input) {
  const need = NEED_CATEGORIES.find((c) => c.id === input?.needCategory);
  const report = {
    needCategory: need?.id || '',
    description: clean(input?.description, 500),
    areaHint: clean(input?.areaHint, 120),
    landmark: clean(input?.landmark, 240),
    peopleCount: Number(input?.peopleCount || 1),
    reporterName: clean(input?.reporterName, 60),
    reporterContact: clean(input?.reporterContact, 80),
    latitude: null,
    longitude: null,
    photo: normalizePhoto(input?.photo),
  };
  const hasLat = input?.latitude !== null && input?.latitude !== undefined && String(input.latitude).trim() !== '';
  const hasLng = input?.longitude !== null && input?.longitude !== undefined && String(input.longitude).trim() !== '';
  if (hasLat !== hasLng) return { ok: false, error: 'Location pin is incomplete. Tap “Use my location” again or enter the area manually.' };
  if (hasLat && hasLng) {
    const coords = validateCoordinates(input.latitude, input.longitude);
    if (!coords.ok) return { ok: false, error: coords.error };
    report.latitude = coords.latitude;
    report.longitude = coords.longitude;
  }
  if (!need) return { ok: false, error: 'Select what help is needed.' };
  if (report.areaHint.length < 2) return { ok: false, error: 'Enter the area (e.g. Egmore, near bus stand).' };
  if (report.description.length < 5) return { ok: false, error: 'Describe briefly who needs help and where they are.' };
  if (!Number.isInteger(report.peopleCount) || report.peopleCount < 1 || report.peopleCount > 1000) {
    return { ok: false, error: 'Number of people must be between 1 and 1,000.' };
  }
  return { ok: true, report };
}

export function createCitizenReport(input, { id, now = Date.now(), random = Math.random } = {}) {
  const result = validateCitizenReport(input);
  if (!result.ok) return result;
  const report = {
    id: id || generateTrackingId(random),
    ...result.report,
    status: REPORT_STATUS.REPORTED,
    pickupId: null,
    assignedVolunteerId: null,
    assignedVolunteerName: '',
    beneficiaryCode: null,
    proof: null,
    createdAt: now,
    dispatchedAt: null,
    deliveredAt: null,
    history: [{ type: 'REPORTED', at: now, by: result.report.reporterName || 'Citizen' }],
  };
  return { ok: true, report };
}

// Pickup input for createPickup(): exact landmark/pin stay private behind
// the existing privacy shield (shown only after a volunteer accepts).
export function reportToPickupInput(report, { deadlineAt } = {}) {
  const need = NEED_CATEGORIES.find((c) => c.id === report.needCategory) || NEED_CATEGORIES[0];
  return {
    category: need.aidCategory,
    itemName: `${need.itemName} (${report.id})`,
    quantity: report.peopleCount || 1,
    unit: need.unit,
    areaHint: report.areaHint,
    pickupAddress: report.landmark || `${report.areaHint} — citizen report ${report.id}`,
    instructions: `Citizen report ${report.id}: ${report.description}`,
    neededBy: 'Person reported by citizen',
    deadlineAt: deadlineAt || new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    latitude: report.latitude ?? '',
    longitude: report.longitude ?? '',
    source: 'citizen-report',
    reportId: report.id,
  };
}

export function dispatchReport(reports, reportId, { pickupId, volunteerId = null, volunteerName = '', beneficiaryCode, now = Date.now(), random = Math.random } = {}) {
  const report = reports.find((r) => r.id === reportId);
  if (!report) return { ok: false, error: 'Report not found.' };
  if (report.status !== REPORT_STATUS.REPORTED) return { ok: false, error: 'This report is already dispatched.' };
  if (!pickupId) return { ok: false, error: 'Create the pickup first, then dispatch.' };
  const code = clean(beneficiaryCode, 10) || generateBeneficiaryCode(random);
  const updated = {
    ...report,
    status: REPORT_STATUS.DISPATCHED,
    pickupId,
    assignedVolunteerId: volunteerId,
    assignedVolunteerName: clean(volunteerName, 60),
    beneficiaryCode: code,
    dispatchedAt: now,
    history: [...report.history, { type: 'DISPATCHED', at: now, by: volunteerName || 'Coordinator' }],
  };
  return { ok: true, report: updated, reports: reports.map((r) => (r.id === reportId ? updated : r)) };
}

// Proof of Delivery: geo-tag + timestamp always recorded when available;
// verified when geo-tag is present AND (photo OR beneficiary code match).
export function buildProof(input = {}, { expectedBeneficiaryCode = null, now = Date.now() } = {}) {
  let geo = null;
  const hasLat = input.latitude !== null && input.latitude !== undefined && String(input.latitude).trim() !== '';
  const hasLng = input.longitude !== null && input.longitude !== undefined && String(input.longitude).trim() !== '';
  if (hasLat && hasLng) {
    const coords = validateCoordinates(input.latitude, input.longitude);
    if (coords.ok) {
      geo = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracyM: Number.isFinite(Number(input.accuracyM)) ? Math.round(Number(input.accuracyM)) : null,
      };
    }
  }
  const photo = normalizePhoto(input.photo);
  const enteredCode = clean(input.beneficiaryCode, 10);
  const beneficiaryCodeConfirmed = Boolean(
    expectedBeneficiaryCode && enteredCode && enteredCode === String(expectedBeneficiaryCode),
  );
  const beneficiaryCodeMismatch = Boolean(expectedBeneficiaryCode && enteredCode && !beneficiaryCodeConfirmed);
  const verified = Boolean(geo && (photo?.dataUrl || beneficiaryCodeConfirmed));
  return {
    geo,
    photo,
    beneficiaryCodeConfirmed,
    beneficiaryCodeMismatch,
    capturedAt: now,
    verified,
    method: [
      geo ? 'geo-tag' : null,
      photo?.dataUrl ? 'photo' : null,
      beneficiaryCodeConfirmed ? 'beneficiary code' : null,
    ].filter(Boolean).join(' + ') || 'timestamp only',
  };
}

export function completeReportWithProof(reports, reportId, proof, { volunteerName = '', now = Date.now() } = {}) {
  const report = reports.find((r) => r.id === reportId);
  if (!report) return { ok: false, error: 'Report not found.' };
  if (report.status === REPORT_STATUS.DELIVERED || report.status === REPORT_STATUS.PROOF_VERIFIED) {
    return { ok: false, error: 'This report is already delivered (1 / 1).' };
  }
  if (proof?.beneficiaryCodeMismatch) {
    return { ok: false, error: 'Beneficiary code does not match. Check the code and try again.' };
  }
  const status = proof?.verified ? REPORT_STATUS.PROOF_VERIFIED : REPORT_STATUS.DELIVERED;
  const updated = {
    ...report,
    status,
    proof: proof || null,
    deliveredAt: now,
    history: [...report.history,
      { type: 'DELIVERED', at: now, by: volunteerName || 'Volunteer' },
      ...(proof?.verified ? [{ type: 'PROOF_VERIFIED', at: now, by: 'Last Bundle proof check' }] : [])],
  };
  return { ok: true, report: updated, reports: reports.map((r) => (r.id === reportId ? updated : r)) };
}

// Public tracking view: status + area only. Never exact pin, landmark,
// photo, reporter contact, or beneficiary code.
export function publicReportView(report) {
  if (!report) return null;
  const need = NEED_CATEGORIES.find((c) => c.id === report.needCategory);
  return {
    id: report.id,
    needLabel: need?.label || 'Help',
    areaHint: report.areaHint,
    peopleCount: report.peopleCount,
    status: report.status,
    statusLabel: REPORT_STATUS_LABELS[report.status] || report.status,
    createdAt: report.createdAt,
    dispatchedAt: report.dispatchedAt,
    deliveredAt: report.deliveredAt,
    proofVerified: report.status === REPORT_STATUS.PROOF_VERIFIED,
    proofMethod: report.proof?.method || null,
    history: (report.history || []).map((h) => ({ type: h.type, at: h.at })),
  };
}

export function transparencyStats(reports = [], pickups = []) {
  const delivered = reports.filter(
    (r) => r.status === REPORT_STATUS.DELIVERED || r.status === REPORT_STATUS.PROOF_VERIFIED,
  ).length;
  return {
    reported: reports.length,
    dispatched: reports.filter((r) => r.status !== REPORT_STATUS.REPORTED).length,
    delivered,
    proofVerified: reports.filter((r) => r.status === REPORT_STATUS.PROOF_VERIFIED).length,
    pickupsCompleted: pickups.filter((p) => p.status === 'COMPLETED').length,
    proofVerifiedPickups: pickups.filter((p) => p.status === 'COMPLETED' && p.proof?.verified).length,
  };
}

// --- device storage -------------------------------------------------------
function safeStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage; } catch { return null; }
}

export function loadCitizenReports(storage) {
  try {
    const raw = safeStorage(storage)?.getItem(CITIZEN_REPORTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((r) => r && r.id) : [];
  } catch { return []; }
}

export function saveCitizenReports(reports, storage) {
  try {
    safeStorage(storage)?.setItem(CITIZEN_REPORTS_KEY, JSON.stringify(reports));
    return true;
  } catch { return false; }
}

export function addCitizenReport(report, storage) {
  const reports = [report, ...loadCitizenReports(storage)];
  saveCitizenReports(reports, storage);
  return reports;
}

export function findReportByTrackingId(reports, trackingId) {
  const wanted = clean(trackingId, 20).toUpperCase();
  return reports.find((r) => r.id.toUpperCase() === wanted) || null;
}
