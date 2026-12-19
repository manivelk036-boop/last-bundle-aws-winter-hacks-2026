// In-browser demo engine for Demo mode (#dispatch).
//
// The scripted demo normally talks to the Java/SAM API (/api/bundles …).
// On static hosting (GitHub Pages live link) there is no API, so the demo
// used to sit on "API offline" with every button disabled — a dead end for
// anyone opening the live link. This engine mirrors the backend workflow
// (same outcomes, same state shape) entirely in the browser with synthetic
// sample data, so the demo always works. It is labelled as demo in the UI
// and never touches real workspace data. When a real API answers, the UI
// uses the real API instead (see main.jsx fetch helpers).

export const DEMO_CATEGORIES = [
  'Winter Essentials', 'Food Kits', 'Hygiene Kits', 'School Supplies',
  'Clothing Kits', 'Household Essentials', 'Baby Essentials', 'Disaster Relief Kits',
];

const LABELS = { A: 'Volunteer A', B: 'Backup B · Maya (North)', C: 'Backup C · Omar (South)' };
const CHECK_IN_MS = 12_000;
const OFFER_MS = 30_000;

const SEED_BUNDLES = [
  { bundle: 'BLANKET-001', category: 'Winter Essentials', itemName: 'Blanket Bundle', quantity: 12, unit: 'blankets', pickup: 'Winter Drive Desk', neededBy: null, cutoffMinutes: 14 },
  { bundle: 'BLANKET-002', category: 'Clothing Kits', itemName: 'Insulated Winter Jackets', quantity: 10, unit: 'winter jackets', pickup: 'East Warming Center', neededBy: 'Maple Night Shelter', cutoffMinutes: 14 },
  { bundle: 'BLANKET-003', category: 'Disaster Relief Kits', itemName: 'Cold-Weather Winter Kit', quantity: 15, unit: 'winter kits', pickup: 'South Transit Hub', neededBy: 'Harbor Shelter', cutoffMinutes: 14 },
];

const SEED_SHIFTS = [
  { shiftId: 'SHIFT-001', category: 'Tutoring', title: 'After-School Reading Tutoring', scheduledTime: 'Sat · 10:00 AM – 12:00 PM', location: 'Maple Branch Library · Room 2B', summary: 'Synthetic grade-school reading table support (no student PII)' },
  { shiftId: 'SHIFT-002', category: 'Elderly Visits', title: 'Senior Courtyard Check-in', scheduledTime: 'Sat · 1:30 PM – 3:00 PM', location: 'Cedar Commons Courtyard', summary: 'Friendly porch wellness visit & winter comfort check (fictional site)' },
  { shiftId: 'SHIFT-003', category: 'Community Clean-up', title: 'Park Walkway Clean-up', scheduledTime: 'Sun · 9:00 AM – 11:30 AM', location: 'Riverside Trailhead Shelter', summary: 'Shared path sweep and winter salt bin restock (fictional location)' },
];

function newCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = 'P-';
  for (let i = 0; i < 6; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export function createDemoEngine(now = () => Date.now()) {
  let bundles;
  let shifts;
  let backups;
  let createdCount;

  function freshBundle(meta) {
    return {
      ...meta,
      status: 'OPEN',
      volunteer: '-',
      completionCount: 0,
      revision: 1,
      deadline: null,
      offerVolunteer: null,
      offerExpiresAt: null,
      offerOutcome: null,
      offerOutcomeReason: null,
      cutoffAt: now() + meta.cutoffMinutes * 60_000,
      codes: {}, // volunteerId -> active code (demo only, never exported)
      staleCodes: new Set(),
      events: [],
    };
  }

  function resetAll() {
    bundles = SEED_BUNDLES.map(freshBundle);
    shifts = SEED_SHIFTS.map((s) => ({ ...s, status: 'OPEN', volunteer: '-', revision: 1, events: [] }));
    backups = [
      { id: 'B', label: LABELS.B, available: true, demoEtaMinutes: 6 },
      { id: 'C', label: LABELS.C, available: true, demoEtaMinutes: 10 },
    ];
    createdCount = 0;
  }
  resetAll();

  // Timers are evaluated lazily on every read, like the backend does.
  function tick(b) {
    const t = now();
    if (b.status === 'CLAIMED' && b.deadline && t > b.deadline) {
      b.status = 'NO_SHOW';
      b.revision += 1;
      b.events.push({ type: 'NO_SHOW', volunteer: b.volunteer, volunteerLabel: LABELS[b.volunteer] || b.volunteer, at: t });
    }
    if (b.status === 'AWAITING_ACCEPTANCE' && b.offerExpiresAt && t > b.offerExpiresAt) {
      b.status = 'NO_SHOW';
      b.offerOutcome = 'EXPIRED';
      b.offerOutcomeReason = 'Offer expired before response.';
      b.events.push({ type: 'OFFER_EXPIRED', volunteer: b.offerVolunteer, volunteerLabel: LABELS[b.offerVolunteer], at: t });
      b.offerVolunteer = null;
      b.offerExpiresAt = null;
      b.revision += 1;
    }
  }

  function backupOptions(b) {
    return backups.map((bk, i) => {
      const busyElsewhere = bundles.some(
        (other) => other !== b && other.volunteer === bk.id
          && ['CLAIMED', 'CHECKED_IN'].includes(other.status),
      );
      const eligible = bk.available && !busyElsewhere && bk.id !== b.volunteer;
      return {
        id: bk.id,
        label: bk.label,
        demoEtaMinutes: bk.demoEtaMinutes,
        eligible,
        recommended: eligible && !backups.slice(0, i).some((x) => x.available),
        rank: i + 1,
        etaLabel: `Demo ETA: ${bk.demoEtaMinutes} min`,
        exclusionReason: !bk.available ? 'Marked unavailable' : busyElsewhere ? 'Busy on another pickup' : null,
      };
    });
  }

  function view(b) {
    tick(b);
    const options = backupOptions(b);
    const cutoffRemainingMinutes = Math.max(0, Math.round((b.cutoffAt - now()) / 60_000));
    const risk = b.status === 'NO_SHOW' || b.status === 'AWAITING_ACCEPTANCE'
      ? { riskLevel: 'HIGH', riskLabel: 'At risk', riskReason: 'Volunteer missed check-in', riskNextAction: 'Offer to a backup now' }
      : b.status === 'COMPLETED'
        ? { riskLevel: 'LOW', riskLabel: 'Done', riskReason: 'Handoff recorded once', riskNextAction: 'Download the receipt' }
        : { riskLevel: 'MEDIUM', riskLabel: 'Watch', riskReason: 'Check-in window running', riskNextAction: 'Confirm check-in' };
    return {
      bundle: b.bundle,
      category: b.category,
      itemName: b.itemName,
      quantity: b.quantity,
      blankets: b.quantity,
      unit: b.unit,
      pickup: b.pickup,
      neededBy: b.neededBy,
      status: b.status,
      volunteer: b.volunteer,
      volunteerLabel: b.volunteer === '-' ? 'Unassigned' : LABELS[b.volunteer] || b.volunteer,
      completionCount: b.completionCount,
      revision: b.revision,
      deadline: b.deadline,
      offerVolunteer: b.offerVolunteer,
      offerVolunteerLabel: b.offerVolunteer ? LABELS[b.offerVolunteer] : null,
      offerExpiresAt: b.offerExpiresAt,
      offerOutcome: b.offerOutcome,
      offerOutcomeReason: b.offerOutcomeReason,
      cutoffRemainingMinutes,
      backupOptions: options,
      hasEligibleBackup: options.some((o) => o.eligible),
      events: b.events.map((e) => ({ ...e })),
      serverTime: now(),
      ...risk,
    };
  }

  function shiftView(s) {
    return {
      ...s,
      volunteerLabel: s.volunteer === '-' ? 'Unassigned' : LABELS[s.volunteer] || s.volunteer,
      events: s.events.map((e) => ({ ...e })),
      serverTime: now(),
    };
  }

  const find = (id) => bundles.find((b) => b.bundle === id);
  const reply = (http, outcome, b, extra = {}) => ({ http, outcome, state: b ? view(b) : undefined, serverTime: now(), ...extra });

  function bundleAction(id, action, body = {}) {
    const b = find(id);
    if (!b) return { http: 404, outcome: 'NOT_FOUND', serverTime: now() };
    tick(b);
    const t = now();
    switch (action) {
      case 'state':
        return reply(200, 'STATE', b);
      case 'reset': {
        const fresh = freshBundle(SEED_BUNDLES.find((s) => s.bundle === id) || {
          bundle: b.bundle, category: b.category, itemName: b.itemName, quantity: b.quantity,
          unit: b.unit, pickup: b.pickup, neededBy: b.neededBy, cutoffMinutes: 14,
        });
        bundles[bundles.indexOf(b)] = fresh;
        return reply(200, 'RESET', fresh);
      }
      case 'claim': {
        if (b.status !== 'OPEN') return reply(409, 'ALREADY_ASSIGNED', b);
        b.status = 'CLAIMED';
        b.volunteer = body.volunteer || 'A';
        b.deadline = t + CHECK_IN_MS;
        b.codes[b.volunteer] = newCode();
        b.events.push({ type: 'CLAIMED', volunteer: b.volunteer, volunteerLabel: LABELS[b.volunteer], at: t });
        b.revision += 1;
        return reply(200, 'CLAIMED', b, { pickupCode: b.codes[b.volunteer] });
      }
      case 'offer':
      case 'reassign': {
        if (b.status !== 'NO_SHOW') return reply(409, 'NO_REASSIGNABLE_NO_SHOW', b);
        const target = body.volunteer;
        const option = backupOptions(b).find((o) => o.id === target);
        if (!option) return reply(400, 'INVALID_BACKUP_VOLUNTEER', b);
        if (!option.eligible) return reply(409, 'BACKUP_UNAVAILABLE', b);
        if (t > b.cutoffAt) return reply(409, 'PICKUP_CUTOFF_PASSED', b);
        // Revoke the missed volunteer's code immediately.
        if (b.codes[b.volunteer]) { b.staleCodes.add(b.codes[b.volunteer]); delete b.codes[b.volunteer]; }
        b.offerOutcome = null;
        b.offerOutcomeReason = null;
        if (action === 'offer') {
          b.status = 'AWAITING_ACCEPTANCE';
          b.offerVolunteer = target;
          b.offerExpiresAt = t + OFFER_MS;
          b.events.push({ type: 'OFFER_CREATED', volunteer: target, volunteerLabel: LABELS[target], at: t });
          b.revision += 1;
          return reply(200, 'OFFER_CREATED', b);
        }
        b.status = 'CLAIMED';
        b.volunteer = target;
        b.deadline = t + CHECK_IN_MS;
        b.codes[target] = newCode();
        b.events.push({ type: 'REASSIGNED', volunteer: target, volunteerLabel: LABELS[target], at: t });
        b.revision += 1;
        return reply(200, 'REASSIGNED', b, { pickupCode: b.codes[target] });
      }
      case 'offer-accept': {
        if (b.status !== 'AWAITING_ACCEPTANCE') return reply(409, 'OFFER_ALREADY_ACCEPTED', b);
        if (body.volunteer && body.volunteer !== b.offerVolunteer) return reply(409, 'OFFER_VOLUNTEER_MISMATCH', b);
        if (t > b.cutoffAt) return reply(409, 'PICKUP_CUTOFF_PASSED', b);
        b.status = 'CLAIMED';
        b.volunteer = b.offerVolunteer;
        b.offerVolunteer = null;
        b.offerExpiresAt = null;
        b.deadline = t + CHECK_IN_MS;
        b.codes[b.volunteer] = newCode();
        b.events.push({ type: 'OFFER_ACCEPTED', volunteer: b.volunteer, volunteerLabel: LABELS[b.volunteer], at: t });
        b.revision += 1;
        return reply(200, 'OFFER_ACCEPTED', b, { pickupCode: b.codes[b.volunteer] });
      }
      case 'offer-decline': {
        if (b.status !== 'AWAITING_ACCEPTANCE') return reply(409, 'OFFER_ALREADY_ACCEPTED', b);
        b.status = 'NO_SHOW';
        b.offerOutcome = 'DECLINED';
        b.offerOutcomeReason = 'Backup declined the offer.';
        b.events.push({ type: 'OFFER_DECLINED', volunteer: b.offerVolunteer, volunteerLabel: LABELS[b.offerVolunteer], at: t });
        b.offerVolunteer = null;
        b.offerExpiresAt = null;
        b.revision += 1;
        return reply(200, 'OFFER_DECLINED', b);
      }
      case 'check-in': {
        if (b.status !== 'CLAIMED') return reply(409, 'CHECK_IN_NOT_AVAILABLE', b);
        b.status = 'CHECKED_IN';
        b.events.push({ type: 'CHECKED_IN', volunteer: b.volunteer, volunteerLabel: LABELS[b.volunteer], at: t });
        b.revision += 1;
        return reply(200, 'CHECKED_IN', b);
      }
      case 'pickup': {
        const code = (body.code || '').trim().toUpperCase();
        if (!/^P-[A-Z0-9]{6}$/.test(code)) return reply(400, 'INVALID_CODE_FORMAT', b);
        if (b.status === 'COMPLETED') return reply(409, 'ALREADY_COMPLETED', b);
        if (b.staleCodes.has(code)) return reply(409, 'STALE_CODE', b);
        if (code !== b.codes[b.volunteer]) return reply(409, 'WRONG_CODE', b);
        b.status = 'COMPLETED';
        b.completionCount = 1;
        b.events.push({ type: 'COMPLETED', volunteer: b.volunteer, volunteerLabel: LABELS[b.volunteer], at: t });
        b.revision += 1;
        return reply(200, 'COMPLETED', b);
      }
      case 'extend-window': {
        b.cutoffAt = Math.max(b.cutoffAt, t) + 15 * 60_000;
        if (b.status === 'NO_SHOW') {
          b.status = 'OPEN';
          b.volunteer = '-';
          b.deadline = null;
        }
        b.revision += 1;
        return reply(200, 'WINDOW_EXTENDED', b);
      }
      case 'set-cutoff': {
        const minutes = Number(body.minutes);
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 120) return reply(400, 'INVALID_CUTOFF_MINUTES', b);
        b.cutoffAt = t + minutes * 60_000;
        b.revision += 1;
        return reply(200, 'CUTOFF_UPDATED', b);
      }
      default:
        return { http: 404, outcome: 'NOT_FOUND', serverTime: now() };
    }
  }

  function shiftAction(id, action, body = {}) {
    const s = shifts.find((x) => x.shiftId === id);
    if (!s) return { http: 404, outcome: 'NOT_FOUND', serverTime: now() };
    const t = now();
    const done = (http, outcome) => ({ http, outcome, state: shiftView(s), serverTime: t });
    switch (action) {
      case 'state': return done(200, 'STATE');
      case 'reset':
        s.status = 'OPEN'; s.volunteer = '-'; s.events = []; s.revision += 1;
        return done(200, 'RESET');
      case 'claim':
        if (s.status !== 'OPEN') return done(409, 'ALREADY_ASSIGNED');
        s.status = 'CLAIMED';
        s.volunteer = body.volunteer || 'A';
        s.events.push({ type: 'CLAIMED', volunteer: s.volunteer, volunteerLabel: LABELS[s.volunteer], at: t });
        s.revision += 1;
        return done(200, 'CLAIMED');
      case 'check-in':
        if (s.status !== 'CLAIMED') return done(409, 'CHECK_IN_NOT_AVAILABLE');
        s.status = 'CHECKED_IN';
        s.events.push({ type: 'CHECKED_IN', volunteer: s.volunteer, volunteerLabel: LABELS[s.volunteer], at: t });
        s.revision += 1;
        return done(200, 'CHECKED_IN');
      case 'complete':
        if (s.status !== 'CHECKED_IN') return done(409, 'CHECK_IN_NOT_AVAILABLE');
        s.status = 'COMPLETED';
        s.events.push({ type: 'COMPLETED', volunteer: s.volunteer, volunteerLabel: LABELS[s.volunteer], at: t });
        s.revision += 1;
        return done(200, 'COMPLETED');
      default:
        return { http: 404, outcome: 'NOT_FOUND', serverTime: now() };
    }
  }

  return {
    listBundles() {
      return {
        http: 200, outcome: 'BUNDLES', serverTime: now(),
        bundles: bundles.map(view),
        backups: backups.map((b) => ({ ...b })),
        categories: DEMO_CATEGORIES,
      };
    },
    createBundle(body = {}) {
      if (!DEMO_CATEGORIES.includes(body.category)) return { http: 400, outcome: 'INVALID_CATEGORY', serverTime: now() };
      if (!body.itemName?.trim()) return { http: 400, outcome: 'INVALID_ITEM_NAME', serverTime: now() };
      const qty = Number(body.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 10_000) return { http: 400, outcome: 'INVALID_QUANTITY', serverTime: now() };
      if (!body.unit?.trim()) return { http: 400, outcome: 'INVALID_UNIT', serverTime: now() };
      if (!body.pickup?.trim()) return { http: 400, outcome: 'INVALID_PICKUP_LOCATION', serverTime: now() };
      createdCount += 1;
      const b = freshBundle({
        bundle: `DEMO-${String(createdCount).padStart(3, '0')}`,
        category: body.category,
        itemName: body.itemName.trim(),
        quantity: qty,
        unit: body.unit.trim(),
        pickup: body.pickup.trim(),
        neededBy: body.neededBy?.trim() || null,
        cutoffMinutes: Math.min(120, Math.max(1, Number(body.cutoffMinutes) || 15)),
      });
      bundles.push(b);
      return reply(201, 'CREATED', b);
    },
    bundleAction,
    listShifts() {
      return {
        http: 200, outcome: 'SHIFTS', serverTime: now(),
        shifts: shifts.map(shiftView),
        volunteers: [
          { id: 'A', label: 'Volunteer A' },
          { id: 'B', label: 'Maya (North)' },
          { id: 'C', label: 'Omar (South)' },
        ],
      };
    },
    shiftAction,
    setBackupAvailability(id, available) {
      const bk = backups.find((x) => x.id === id);
      if (!bk) return { http: 404, outcome: 'NOT_FOUND', serverTime: now() };
      bk.available = Boolean(available);
      return { http: 200, outcome: 'ROSTER_UPDATED', serverTime: now() };
    },
    historyCsv() {
      const rows = [['bundle', 'category', 'item', 'status', 'volunteer', 'completions']];
      for (const b of bundles) {
        tick(b);
        rows.push([b.bundle, b.category, b.itemName, b.status, LABELS[b.volunteer] || 'Unassigned', String(b.completionCount)]);
      }
      return rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\n');
    },
  };
}

// Shared singleton for the page session.
export const demoEngine = createDemoEngine();
