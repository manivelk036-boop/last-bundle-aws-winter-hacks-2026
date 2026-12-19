// OTP login logic (demo, on this device).
//
// Gmail-style flow: enter email/phone -> 6-digit code -> verify -> role home.
// Honest demo boundary: NO real email/SMS is sent from the browser. Until the
// backend is deployed to AWS (SES for email, SNS for SMS), the demo code is
// shown on screen in a clearly labelled demo banner. Production OTP is
// issued and checked by the backend OtpService (hashed storage, 5-minute
// expiry, attempt limit, single use) — see docs/ROLES_AND_DATABASE.md.

import { isValidContact, normalizeRole } from './auth.js';

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_MS = 30 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export function generateOtp(random = Math.random) {
  return String(Math.floor(random() * 1_000_000)).padStart(OTP_LENGTH, '0');
}

// Demo-only hash so the plain code is not kept in component state longer
// than needed. Not cryptographic; production hashing is server-side SHA-256.
export function hashOtp(code, salt) {
  const text = `${salt}:${code}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Start an OTP challenge for a role + contact.
 * Returns { ok, challenge, demoCode } — demoCode is ONLY for the labelled
 * demo banner; a production build receives nothing and the code arrives by
 * email/SMS from AWS SES/SNS.
 */
export function requestOtp(role, contact, { now = Date.now(), random = Math.random } = {}) {
  const normalizedRole = normalizeRole(role);
  if (!normalizedRole) return { ok: false, error: 'Choose who you are: Coordinator, Volunteer, or Donor.' };
  const cleanContact = String(contact ?? '').trim();
  if (!isValidContact(cleanContact)) {
    return { ok: false, error: 'Enter a valid email address or phone number.' };
  }
  const code = generateOtp(random);
  const salt = Math.random().toString(36).slice(2, 10);
  return {
    ok: true,
    demoCode: code,
    challenge: {
      role: normalizedRole,
      contact: cleanContact,
      salt,
      codeHash: hashOtp(code, salt),
      issuedAt: now,
      expiresAt: now + OTP_TTL_MS,
      resendAt: now + OTP_RESEND_MS,
      attempts: 0,
      used: false,
    },
  };
}

export function canResend(challenge, now = Date.now()) {
  return Boolean(challenge) && now >= challenge.resendAt;
}

export function resendSecondsLeft(challenge, now = Date.now()) {
  if (!challenge) return 0;
  return Math.max(0, Math.ceil((challenge.resendAt - now) / 1000));
}

/**
 * Verify a typed code against a challenge. Pure: returns the next challenge
 * state so the UI can store it. Single use, expiry and attempt limit are
 * enforced here exactly like the backend OtpService.
 */
export function verifyOtp(challenge, typed, { now = Date.now() } = {}) {
  if (!challenge) return { ok: false, error: 'Request a code first.', challenge };
  if (challenge.used) return { ok: false, error: 'This code was already used. Request a new code.', challenge };
  if (now > challenge.expiresAt) {
    return { ok: false, error: 'This code has expired. Request a new code.', challenge, expired: true };
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many wrong tries. Request a new code.', challenge, locked: true };
  }
  const code = String(typed ?? '').replace(/\D/g, '');
  if (code.length !== OTP_LENGTH) {
    return { ok: false, error: `Enter the ${OTP_LENGTH}-digit code.`, challenge };
  }
  if (hashOtp(code, challenge.salt) !== challenge.codeHash) {
    const attempts = challenge.attempts + 1;
    const left = OTP_MAX_ATTEMPTS - attempts;
    return {
      ok: false,
      error: left > 0
        ? `That code does not match. ${left} ${left === 1 ? 'try' : 'tries'} left.`
        : 'Too many wrong tries. Request a new code.',
      challenge: { ...challenge, attempts },
      locked: left <= 0,
    };
  }
  return { ok: true, challenge: { ...challenge, used: true } };
}

// Helpers for the six OTP boxes in the UI.
export function otpDigits(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, OTP_LENGTH);
  return Array.from({ length: OTP_LENGTH }, (_, i) => digits[i] ?? '');
}

export function applyOtpInput(current, index, rawValue) {
  const digits = otpDigits(current.join(''));
  const typed = String(rawValue ?? '').replace(/\D/g, '');
  if (!typed) { digits[index] = ''; return digits; }
  // Paste / autofill: spread digits from the focused box onwards.
  for (let i = 0; i < typed.length && index + i < OTP_LENGTH; i += 1) {
    digits[index + i] = typed[i];
  }
  return digits;
}
