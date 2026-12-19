import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_ACCOUNTS,
  PERMISSIONS,
  ROLES,
  can,
  clearSession,
  demoLogin,
  isValidContact,
  isValidRole,
  loadSession,
  logIn,
  normalizeWorkspaceCode,
  roleHeaderValue,
  roleHomeHash,
  seedDemoWorkspace,
  signUp,
  validateAuthInput,
  workspaceCodeFromName,
} from './auth.js';
import { PICKUP_STATUS } from './workspace.js';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    dump: () => [...map.values()].join(' '),
  };
}

const coordinatorInput = {
  name: 'Meena', contact: 'meena@example.com', passcode: '1234',
  workspaceName: 'Warm Hands Trust', city: 'Chennai',
};
const volunteerInput = {
  name: 'Priya', contact: '+91 90000 00001', passcode: '4321',
  workspaceCode: 'warm-hands-trust',
};
const donorInput = {
  name: 'Arun', contact: 'arun@example.com', passcode: '9999',
  workspaceCode: 'WARM-HANDS-TRUST',
};

test('roles are exactly coordinator, volunteer and donor with plain-English jobs', () => {
  assert.deepEqual(Object.keys(ROLES), ['coordinator', 'volunteer', 'donor']);
  assert.equal(isValidRole('Coordinator'), true);
  assert.equal(isValidRole('admin'), false);
  assert.equal(isValidRole(''), false);
  for (const role of Object.values(ROLES)) {
    assert.ok(role.job.length > 20, `${role.id} explains its job`);
    assert.ok(role.icon, `${role.id} has an icon`);
  }
  assert.equal(ROLES.coordinator.tone, 'green');
  assert.equal(ROLES.volunteer.tone, 'gold');
  assert.equal(ROLES.donor.tone, 'teal');
  assert.equal(roleHomeHash('coordinator'), '#app');
  assert.equal(roleHomeHash('volunteer'), '#my-pickups');
  assert.equal(roleHomeHash('donor'), '#my-donations');
  assert.equal(roleHeaderValue('volunteer'), 'VOLUNTEER');
  assert.equal(roleHeaderValue('nobody'), null);
});

test('permission matrix mirrors the backend role rules', () => {
  assert.equal(can('coordinator', 'createPickup'), true);
  assert.equal(can('coordinator', 'verifyHandoff'), true);
  assert.equal(can('coordinator', 'acceptOffer'), false);
  assert.equal(can('volunteer', 'acceptOffer'), true);
  assert.equal(can('volunteer', 'viewExactAfterAccept'), true);
  assert.equal(can('volunteer', 'createPickup'), false);
  assert.equal(can('volunteer', 'viewExactAddress'), false);
  assert.equal(can('donor', 'createDonationRequest'), true);
  assert.equal(can('donor', 'viewOwnDonations'), true);
  assert.equal(can('donor', 'viewAllPickups'), false);
  assert.equal(can('nobody', 'createPickup'), false);
  assert.deepEqual(Object.keys(PERMISSIONS), ['coordinator', 'volunteer', 'donor']);
});

test('auth input validation is role-aware', () => {
  assert.equal(validateAuthInput('coordinator', coordinatorInput).ok, true);
  assert.equal(
    validateAuthInput('coordinator', coordinatorInput).account.workspaceCode,
    'WARM-HANDS-TRUST',
  );
  assert.equal(validateAuthInput('volunteer', volunteerInput).ok, true);
  assert.equal(validateAuthInput('donor', donorInput).ok, true);
  // Coordinator must name a workspace; joiners must give a code.
  assert.equal(validateAuthInput('coordinator', { ...coordinatorInput, workspaceName: '' }).ok, false);
  assert.equal(validateAuthInput('volunteer', { ...volunteerInput, workspaceCode: '' }).ok, false);
  assert.equal(validateAuthInput('donor', { ...donorInput, workspaceCode: 'x' }).ok, false);
  // Name, contact and passcode rules.
  assert.equal(validateAuthInput('donor', { ...donorInput, name: 'A' }).ok, false);
  assert.equal(validateAuthInput('donor', { ...donorInput, contact: 'not-a-contact' }).ok, false);
  assert.equal(validateAuthInput('donor', { ...donorInput, passcode: '12' }).ok, false);
  assert.equal(validateAuthInput('donor', { ...donorInput, passcode: 'abcd' }).ok, false);
  assert.equal(validateAuthInput('admin', donorInput).ok, false);
  assert.equal(isValidContact('a@b.co'), true);
  assert.equal(isValidContact('+91 90000 00001'), true);
  assert.equal(isValidContact('hello'), false);
  assert.equal(workspaceCodeFromName('Warm Hands Trust!'), 'WARM-HANDS-TRUST');
  assert.equal(normalizeWorkspaceCode(' warm hands '), 'WARM-HANDS');
});

test('sign up, log out and log in round-trip per role; passcode never stored plain', () => {
  const storage = fakeStorage();
  for (const [role, input] of [
    ['coordinator', coordinatorInput],
    ['volunteer', volunteerInput],
    ['donor', donorInput],
  ]) {
    const created = signUp(role, input, { storage });
    assert.equal(created.ok, true, role);
    assert.equal(created.session.role, role);
    assert.equal(loadSession(storage).name, input.name);
    assert.equal('passcode' in created.session, false);
    clearSession(storage);
    assert.equal(loadSession(storage), null);
    const back = logIn(role, input, { storage });
    assert.equal(back.ok, true, `${role} can log back in`);
    clearSession(storage);
  }
  assert.equal(storage.dump().includes('1234'), false, 'no plain passcode in storage');
  assert.equal(storage.dump().includes('4321'), false);
});

test('duplicate sign-up, wrong passcode, wrong code and unknown account are rejected', () => {
  const storage = fakeStorage();
  assert.equal(signUp('volunteer', volunteerInput, { storage }).ok, true);
  assert.match(signUp('volunteer', volunteerInput, { storage }).error, /already exists/);
  assert.match(
    logIn('volunteer', { ...volunteerInput, passcode: '0000' }, { storage }).error,
    /does not match/,
  );
  assert.match(
    logIn('volunteer', { ...volunteerInput, workspaceCode: 'OTHER-CODE' }, { storage }).error,
    /workspace code does not match/,
  );
  assert.match(logIn('donor', donorInput, { storage }).error, /No account/);
  // Same contact may still hold a different role.
  assert.equal(signUp('donor', { ...donorInput, contact: volunteerInput.contact }, { storage }).ok, true);
});

test('demo login gives a labelled demo session for every role', () => {
  const storage = fakeStorage();
  for (const role of ['coordinator', 'volunteer', 'donor']) {
    const result = demoLogin(role, { storage });
    assert.equal(result.ok, true);
    assert.equal(result.session.demo, true);
    assert.equal(result.session.name, DEMO_ACCOUNTS[role].name);
    assert.equal(result.session.workspaceCode, 'WARM-HANDS-TRUST');
    clearSession(storage);
  }
  assert.equal(demoLogin('admin', { storage }).ok, false);
});

test('corrupt stored session is ignored', () => {
  const storage = fakeStorage();
  storage.setItem('lastbundle-session-v1', '{not json');
  assert.equal(loadSession(storage), null);
  storage.setItem('lastbundle-session-v1', JSON.stringify({ role: 'admin', name: 'Xy' }));
  assert.equal(loadSession(storage), null);
});

test('demo workspace seed gives every role real work to do', () => {
  const state = seedDemoWorkspace(1_700_000_000_000);
  assert.equal(state.workspace.organisation, 'Warm Hands Trust');
  assert.equal(state.volunteers.some((v) => v.name === 'Priya'), true);
  const offered = state.pickups.find((p) => p.id === 'pickup-demo-blankets');
  assert.equal(offered.status, PICKUP_STATUS.AWAITING_ACCEPTANCE);
  assert.equal(offered.offeredVolunteerId, 'vol-demo-priya');
  assert.equal(offered.donorName, 'Arun');
  const ready = state.pickups.find((p) => p.id === 'pickup-demo-food');
  assert.equal(ready.status, PICKUP_STATUS.READY);
  const done = state.pickups.find((p) => p.id === 'pickup-demo-jackets');
  assert.equal(done.status, PICKUP_STATUS.COMPLETED);
  assert.equal(done.completionCount, 1);
  assert.equal(done.activeCode, null);
});
