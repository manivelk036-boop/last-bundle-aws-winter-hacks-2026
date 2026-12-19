// Role login for Last Bundle (demo, on this device).
//
// Three roles, one plain-English job each:
//   Coordinator — runs the NGO desk: adds pickups, sends offers, proves handoffs.
//   Volunteer   — accepts a pickup offer, then sees the exact address.
//   Donor       — asks for a donation pickup and tracks it.
//
// This is a local demo session in localStorage only. It is NOT real
// multi-device authentication: production uses AWS Cognito (the login page
// says so honestly). Passcodes are never stored in plain text — only a
// salted demo hash is kept, and the session never contains the passcode.

import {
  PICKUP_STATUS,
  addVolunteer,
  createPickup,
  createWorkspace,
  generatePickupCode,
  offerPickup,
  respondToOffer,
  verifyHandoff,
} from './workspace.js';

export const SESSION_STORAGE_KEY = 'lastbundle-session-v1';
export const ACCOUNTS_STORAGE_KEY = 'lastbundle-accounts-v1';
export const TOUR_STORAGE_KEY = 'lastbundle-tour-dismissed-v1';

export const ROLES = {
  coordinator: {
    id: 'coordinator',
    label: 'Coordinator',
    icon: '🧭',
    tone: 'green',
    job: 'I run the NGO desk — I add pickups and send them to volunteers.',
    homeHash: '#app',
    homeLabel: 'Coordinator desk',
  },
  volunteer: {
    id: 'volunteer',
    label: 'Volunteer',
    icon: '🤝',
    tone: 'gold',
    job: 'I collect pickups — I accept an offer, then I see the exact address.',
    homeHash: '#my-pickups',
    homeLabel: 'My pickups',
  },
  donor: {
    id: 'donor',
    label: 'Donor',
    icon: '🎁',
    tone: 'teal',
    job: 'I give items — I request a pickup and track it until handoff.',
    homeHash: '#my-donations',
    homeLabel: 'My donations',
  },
};

export const ROLE_IDS = Object.keys(ROLES);

export function isValidRole(role) {
  return ROLE_IDS.includes(String(role ?? '').trim().toLowerCase());
}

export function normalizeRole(role) {
  const value = String(role ?? '').trim().toLowerCase();
  return isValidRole(value) ? value : null;
}

// Header value sent to the backend (api.js): COORDINATOR / VOLUNTEER / DONOR.
export function roleHeaderValue(role) {
  const normalized = normalizeRole(role);
  return normalized ? normalized.toUpperCase() : null;
}

export function roleHomeHash(role) {
  const normalized = normalizeRole(role);
  return normalized ? ROLES[normalized].homeHash : '#login';
}

// Permission matrix — mirrors the backend role rules. The UI uses this to
// show only the actions a role may take; the backend remains the enforcer
// in production (Cognito groups), this is never a security boundary alone.
export const PERMISSIONS = {
  coordinator: [
    'viewAllPickups', 'createPickup', 'offerPickup', 'markMissedCheckIn',
    'verifyHandoff', 'viewExactAddress', 'manageVolunteers', 'manageShifts',
    'exportProof', 'syncWorkspace',
  ],
  volunteer: [
    'viewOffers', 'acceptOffer', 'declineOffer', 'viewExactAfterAccept',
    'showHandoffCode', 'viewShifts',
  ],
  donor: [
    'createDonationRequest', 'viewOwnDonations', 'trackDonation',
  ],
};

export function can(role, permission) {
  const normalized = normalizeRole(role);
  if (!normalized) return false;
  return (PERMISSIONS[normalized] || []).includes(permission);
}

const clean = (value, max = 120) => String(value ?? '').trim().slice(0, max);

export function workspaceCodeFromName(name) {
  const slug = clean(name, 80)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'LAST-BUNDLE';
}

export function normalizeWorkspaceCode(code) {
  return clean(code, 40).toUpperCase().replace(/\s+/g, '-');
}

export function isValidContact(contact) {
  const value = clean(contact, 80);
  if (!value) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return true;
  return /^[+\d][\d\s-]{6,18}$/.test(value);
}

// Validates a login / create-account form for one role. Coordinators create
// a workspace (workspaceName); volunteers and donors join one (workspaceCode).
export function validateAuthInput(role, input) {
  const normalizedRole = normalizeRole(role);
  if (!normalizedRole) return { ok: false, error: 'Choose who you are: Coordinator, Volunteer, or Donor.' };
  const name = clean(input?.name, 60);
  const contact = clean(input?.contact, 80);
  const passcode = String(input?.passcode ?? '');
  const workspaceName = clean(input?.workspaceName, 80);
  const workspaceCode = normalizeWorkspaceCode(input?.workspaceCode);
  const city = clean(input?.city, 60);

  if (name.length < 2) return { ok: false, error: 'Enter your name.' };
  if (!isValidContact(contact)) {
    return { ok: false, error: 'Enter a valid phone number or email address.' };
  }
  if (!/^\d{4,8}$/.test(passcode)) {
    return { ok: false, error: 'Passcode must be 4 to 8 digits.' };
  }
  if (normalizedRole === 'coordinator') {
    if (workspaceName.length < 2) {
      return { ok: false, error: 'Enter your organisation / workspace name. You are creating the workspace.' };
    }
  } else if (workspaceCode.length < 3) {
    return { ok: false, error: 'Enter the workspace code your coordinator gave you.' };
  }
  return {
    ok: true,
    account: {
      role: normalizedRole,
      name,
      contact,
      workspaceName: normalizedRole === 'coordinator' ? workspaceName : '',
      workspaceCode: normalizedRole === 'coordinator'
        ? workspaceCodeFromName(workspaceName)
        : workspaceCode,
      city: city || 'Chennai',
    },
    passcode,
  };
}

// Demo-only salted hash (not cryptographic — production uses Cognito).
export function hashDemoPasscode(passcode, salt) {
  const text = `${salt}:${passcode}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson(storage, key, fallback) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  try {
    storage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadAccounts(storage = defaultStorage()) {
  const accounts = readJson(storage, ACCOUNTS_STORAGE_KEY, []);
  return Array.isArray(accounts) ? accounts.filter((a) => a && isValidRole(a.role)) : [];
}

const accountKey = (role, contact) => `${role}:${clean(contact, 80).toLowerCase()}`;

// Create a local demo account. Returns { ok, session } or { ok:false, error }.
export function signUp(role, input, { storage = defaultStorage(), now = Date.now() } = {}) {
  const result = validateAuthInput(role, input);
  if (!result.ok) return result;
  const accounts = loadAccounts(storage);
  const key = accountKey(result.account.role, result.account.contact);
  if (accounts.some((a) => accountKey(a.role, a.contact) === key)) {
    return { ok: false, error: 'An account with this phone/email already exists on this device. Use Log in instead.' };
  }
  const salt = Math.random().toString(36).slice(2, 10);
  const record = {
    ...result.account,
    salt,
    passcodeHash: hashDemoPasscode(result.passcode, salt),
    createdAt: now,
  };
  writeJson(storage, ACCOUNTS_STORAGE_KEY, [...accounts, record]);
  return { ok: true, session: startSession(record, { storage, now }) };
}

// Log in to a local demo account created on this device.
export function logIn(role, input, { storage = defaultStorage(), now = Date.now() } = {}) {
  const result = validateAuthInput(role, input);
  if (!result.ok) return result;
  const key = accountKey(result.account.role, result.account.contact);
  const record = loadAccounts(storage).find((a) => accountKey(a.role, a.contact) === key);
  if (!record) {
    return { ok: false, error: 'No account for this role and phone/email on this device yet. Switch to Create account, or use a Demo login below.' };
  }
  if (hashDemoPasscode(result.passcode, record.salt) !== record.passcodeHash) {
    return { ok: false, error: 'That passcode does not match this account. Check it and try again.' };
  }
  // Joining role must use the same workspace code as the account.
  if (result.account.role !== 'coordinator'
    && normalizeWorkspaceCode(result.account.workspaceCode) !== normalizeWorkspaceCode(record.workspaceCode)) {
    return { ok: false, error: `That workspace code does not match your account (your code is ${record.workspaceCode}).` };
  }
  return { ok: true, session: startSession(record, { storage, now }) };
}

export function findAccount(role, contact, { storage = defaultStorage() } = {}) {
  const normalized = normalizeRole(role);
  if (!normalized) return null;
  const key = accountKey(normalized, contact);
  return loadAccounts(storage).find((a) => accountKey(a.role, a.contact) === key) ?? null;
}

/**
 * Finish an OTP login after the code is verified (otp.js).
 * Existing account -> straight to the role home. New contact -> the caller
 * first collects a small profile (name + workspace) and passes it here;
 * without a profile this returns { ok:false, needsProfile:true }.
 */
export function completeOtpLogin(role, contact, profile, { storage = defaultStorage(), now = Date.now() } = {}) {
  const normalized = normalizeRole(role);
  if (!normalized) return { ok: false, error: 'Choose who you are: Coordinator, Volunteer, or Donor.' };
  if (!isValidContact(contact)) return { ok: false, error: 'Enter a valid email address or phone number.' };
  const existing = findAccount(normalized, contact, { storage });
  if (existing) return { ok: true, session: startSession(existing, { storage, now }), returning: true };
  if (!profile) return { ok: false, needsProfile: true };
  // New account via OTP: no passcode needed, a random one is hashed away so
  // the passcode login path stays consistent if they set one later.
  return signUp(normalized, {
    name: profile.name,
    contact,
    passcode: String(1000 + Math.floor(Math.random() * 9000)),
    workspaceName: profile.workspaceName,
    workspaceCode: profile.workspaceCode,
    city: profile.city,
  }, { storage, now });
}

export function startSession(account, { storage = defaultStorage(), now = Date.now(), demo = false } = {}) {
  const role = normalizeRole(account?.role);
  if (!role) return null;
  const session = {
    role,
    name: clean(account.name, 60),
    contact: clean(account.contact, 80),
    workspaceName: clean(account.workspaceName, 80),
    workspaceCode: normalizeWorkspaceCode(account.workspaceCode)
      || workspaceCodeFromName(account.workspaceName),
    city: clean(account.city, 60) || 'Chennai',
    demo: Boolean(demo || account.demo),
    signedInAt: now,
  };
  writeJson(storage, SESSION_STORAGE_KEY, session);
  return session;
}

export function loadSession(storage = defaultStorage()) {
  const session = readJson(storage, SESSION_STORAGE_KEY, null);
  if (!session || !isValidRole(session.role) || clean(session.name).length < 2) return null;
  return { ...session, role: normalizeRole(session.role), demo: Boolean(session.demo) };
}

export function clearSession(storage = defaultStorage()) {
  try {
    storage?.removeItem(SESSION_STORAGE_KEY);
  } catch { /* storage blocked: session simply ends with the page */ }
}

// Sample accounts for one-tap demo login. Clearly labelled "Demo" in the UI.
export const DEMO_ACCOUNTS = {
  coordinator: {
    role: 'coordinator', name: 'Meena', contact: 'meena@warmhands.example',
    workspaceName: 'Warm Hands Trust', workspaceCode: 'WARM-HANDS-TRUST',
    city: 'Chennai', demo: true,
  },
  volunteer: {
    role: 'volunteer', name: 'Priya', contact: 'priya@example.com',
    workspaceName: 'Warm Hands Trust', workspaceCode: 'WARM-HANDS-TRUST',
    city: 'Chennai', demo: true,
  },
  donor: {
    role: 'donor', name: 'Arun', contact: 'arun@example.com',
    workspaceName: 'Warm Hands Trust', workspaceCode: 'WARM-HANDS-TRUST',
    city: 'Chennai', demo: true,
  },
};

export function demoLogin(role, { storage = defaultStorage(), now = Date.now() } = {}) {
  const normalized = normalizeRole(role);
  if (!normalized) return { ok: false, error: 'Choose who you are: Coordinator, Volunteer, or Donor.' };
  return { ok: true, session: startSession(DEMO_ACCOUNTS[normalized], { storage, now, demo: true }) };
}

// ---------------------------------------------------------------------------
// Demo workspace seed. Only used when no real workspace exists on this
// device, so a demo login never overwrites real NGO data. It gives every
// role something real to do immediately: Priya has an offer waiting, Arun
// has one donation in progress and one completed, Meena sees the full desk.
// ---------------------------------------------------------------------------
export function seedDemoWorkspace(now = Date.now()) {
  const created = createWorkspace(
    { organisation: 'Warm Hands Trust', coordinator: 'Meena', city: 'Chennai' },
    now,
  );
  if (!created.ok) return null;
  let state = created.state;
  const add = (name, phone, id) => {
    const result = addVolunteer(state, { name, phone }, id);
    if (result.ok) state = result.state;
  };
  add('Priya', '+91 90000 00001', 'vol-demo-priya');
  add('Kavin', '+91 90000 00002', 'vol-demo-kavin');

  const deadline = (hours) => new Date(now + hours * 60 * 60 * 1000).toISOString();
  const addPickup = (input, id) => {
    const result = createPickup(state, input, id, now);
    if (result.ok) state = result.state;
    return result.ok ? result.pickup : null;
  };

  // Offered to Priya: she can accept and reveal the exact address.
  addPickup({
    category: 'Winter Essentials', itemName: 'Blanket Bundle', quantity: 12, unit: 'blankets',
    areaHint: 'Near Anna Nagar', pickupAddress: '14, 2nd Avenue, Anna Nagar, Chennai',
    instructions: 'Call at the gate.', neededBy: 'Night shelter',
    deadlineAt: deadline(3), latitude: 13.085, longitude: 80.21,
    donorName: 'Arun', donorContact: 'arun@example.com', source: 'donor-request',
  }, 'pickup-demo-blankets');
  const offered = offerPickup(state, 'pickup-demo-blankets', 'vol-demo-priya', now);
  if (offered.ok) state = offered.state;

  // Ready and unassigned: any volunteer can take it, coordinator can offer it.
  addPickup({
    category: 'Food Kits', itemName: 'Rice and Dal Kits', quantity: 20, unit: 'kits',
    areaHint: 'Near Egmore', pickupAddress: '8, Gandhi Irwin Road, Egmore, Chennai',
    instructions: '', neededBy: 'Community kitchen',
    deadlineAt: deadline(5), latitude: 13.0732, longitude: 80.2609,
  }, 'pickup-demo-food');

  // Completed donation from Arun: proof of a finished handoff (1 / 1).
  addPickup({
    category: 'Clothing Kits', itemName: 'Winter Jackets', quantity: 6, unit: 'jackets',
    areaHint: 'Near T. Nagar', pickupAddress: '22, GN Chetty Road, T. Nagar, Chennai',
    instructions: '', neededBy: 'Night shelter',
    deadlineAt: deadline(-2), latitude: 13.0418, longitude: 80.2341,
    donorName: 'Arun', donorContact: 'arun@example.com', source: 'donor-request',
  }, 'pickup-demo-jackets');
  const jacketsOffer = offerPickup(state, 'pickup-demo-jackets', 'vol-demo-kavin', now);
  if (jacketsOffer.ok) state = jacketsOffer.state;
  const code = generatePickupCode(() => 0.42);
  const accepted = respondToOffer(state, 'pickup-demo-jackets', 'vol-demo-kavin', true, code, now);
  if (accepted.ok) state = accepted.state;
  const completed = verifyHandoff(state, 'pickup-demo-jackets', code, now);
  if (completed.ok) state = completed.state;

  return state;
}

export { PICKUP_STATUS };
