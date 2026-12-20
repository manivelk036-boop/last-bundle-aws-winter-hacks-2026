import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OTP_MAX_ATTEMPTS,
  applyOtpInput,
  canResend,
  generateOtp,
  otpDigits,
  requestOtp,
  resendSecondsLeft,
  verifyOtp,
} from './otp.js';
import { completeOtpLogin, loadSession, signUp } from './auth.js';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const fixedRandom = () => 0.123456; // -> code 123456

test('request OTP validates role and contact, code is 6 digits', () => {
  assert.equal(generateOtp(fixedRandom), '123456');
  assert.equal(generateOtp(() => 0), '000000');
  assert.equal(requestOtp('admin', 'priya@example.com').ok, false);
  assert.equal(requestOtp('volunteer', 'not-a-contact').ok, false);
  const result = requestOtp('volunteer', 'priya@example.com', { now: 1000, random: fixedRandom });
  assert.equal(result.ok, true);
  assert.equal(result.demoCode, '123456');
  assert.equal(result.challenge.role, 'volunteer');
  // Plain code is not stored on the challenge, only its hash.
  assert.equal(JSON.stringify(result.challenge).includes('123456'), false);
});

test('verify OTP: correct code works once, wrong code counts attempts', () => {
  const { challenge } = requestOtp('donor', 'arun@example.com', { now: 0, random: fixedRandom });
  const wrong = verifyOtp(challenge, '000000', { now: 1000 });
  assert.equal(wrong.ok, false);
  assert.match(wrong.error, /does not match/);
  assert.equal(wrong.challenge.attempts, 1);
  const right = verifyOtp(wrong.challenge, '123456', { now: 2000 });
  assert.equal(right.ok, true);
  assert.equal(right.challenge.used, true);
  const again = verifyOtp(right.challenge, '123456', { now: 3000 });
  assert.equal(again.ok, false);
  assert.match(again.error, /already used/);
});

test('verify OTP: expiry and attempt limit lock the challenge', () => {
  const { challenge } = requestOtp('coordinator', 'meena@example.com', { now: 0, random: fixedRandom });
  const expired = verifyOtp(challenge, '123456', { now: 6 * 60 * 1000 });
  assert.equal(expired.ok, false);
  assert.equal(expired.expired, true);

  let current = challenge;
  for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) {
    current = verifyOtp(current, '999999', { now: 1000 }).challenge;
  }
  const locked = verifyOtp(current, '123456', { now: 1000 });
  assert.equal(locked.ok, false);
  assert.equal(locked.locked, true);
});

test('resend timer counts down from 30 seconds', () => {
  const { challenge } = requestOtp('volunteer', '+91 90000 00001', { now: 0, random: fixedRandom });
  assert.equal(canResend(challenge, 0), false);
  assert.equal(resendSecondsLeft(challenge, 0), 30);
  assert.equal(resendSecondsLeft(challenge, 29_500), 1);
  assert.equal(canResend(challenge, 30_000), true);
  assert.equal(resendSecondsLeft(challenge, 30_000), 0);
});

test('OTP edge cases: whitespace and non-digits are normalised safely', () => {
  assert.deepEqual(otpDigits(' 12 34 '), ['1', '2', '3', '4', '', '']);
  assert.deepEqual(otpDigits('abcdef'), ['', '', '', '', '', '']);
  assert.deepEqual(otpDigits(null), ['', '', '', '', '', '']);
  const { challenge } = requestOtp('volunteer', 'priya@example.com', { now: 0, random: fixedRandom });
  assert.equal(verifyOtp(challenge, '12345', { now: 1000 }).ok, false);
  assert.equal(verifyOtp(challenge, '1234567', { now: 1000 }).ok, false);
});

test('OTP boxes: typing, paste spread and clear', () => {
  assert.deepEqual(otpDigits('123'), ['1', '2', '3', '', '', '']);
  assert.deepEqual(applyOtpInput(otpDigits(''), 0, '123456'), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(applyOtpInput(otpDigits('12'), 2, '3456'), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(applyOtpInput(otpDigits('123456'), 5, ''), ['1', '2', '3', '4', '5', '']);
  assert.deepEqual(applyOtpInput(otpDigits(''), 0, 'a1b2'), ['1', '2', '', '', '', '']);
});

test('complete OTP login: returning account, new account needs profile', () => {
  const storage = fakeStorage();
  signUp('volunteer', {
    name: 'Priya', contact: 'priya@example.com', passcode: '4321', workspaceCode: 'WARM-HANDS-TRUST',
  }, { storage });
  const returning = completeOtpLogin('volunteer', 'priya@example.com', null, { storage });
  assert.equal(returning.ok, true);
  assert.equal(returning.returning, true);
  assert.equal(loadSession(storage).name, 'Priya');

  const needsProfile = completeOtpLogin('donor', 'new@example.com', null, { storage });
  assert.equal(needsProfile.ok, false);
  assert.equal(needsProfile.needsProfile, true);

  const created = completeOtpLogin('donor', 'new@example.com', {
    name: 'New Donor', workspaceCode: 'WARM-HANDS-TRUST',
  }, { storage });
  assert.equal(created.ok, true);
  assert.equal(created.session.role, 'donor');
  assert.equal(loadSession(storage).contact, 'new@example.com');
});
