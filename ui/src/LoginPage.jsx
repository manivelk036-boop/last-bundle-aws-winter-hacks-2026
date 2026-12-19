import React, { useEffect, useRef, useState } from 'react';
import './workspace.css';
import './auth.css';
import { DEMO_ACCOUNTS, ROLES, completeOtpLogin, demoLogin, logIn, signUp } from './auth.js';
import { applyOtpInput, otpDigits, requestOtp, resendSecondsLeft, verifyOtp } from './otp.js';

// Neat split-screen role login (#login):
//   left  — deep-green brand panel, headline, three glass pickup cards
//   right — one clean white card: role tabs, email/phone, OTP login
//           (Gmail style), passcode as a secondary option, demo chips.
// Demo honesty: no real email/SMS is sent until AWS SES/SNS deployment,
// so the demo code is shown in a labelled banner on the OTP step.

const GLASS_CARDS = [
  { icon: '🧶', title: 'Blanket Bundle', meta: '12 blankets · Egmore', status: 'Recovered 1/1', tone: 'green' },
  { icon: '🧥', title: 'Winter Jackets', meta: '8 jackets · Vepery', status: 'Backup on the way', tone: 'gold' },
  { icon: '🍱', title: 'Food Kits', meta: '20 kits · Central', status: 'Address private', tone: 'teal' },
];

export default function LoginPage({ onSignedIn, onBackToLanding, initialRole = 'coordinator' }) {
  const [role, setRole] = useState(ROLES[initialRole] ? initialRole : 'coordinator');
  // step: 'contact' (email + send OTP) | 'otp' (enter code) |
  //       'profile' (new account details) | 'passcode' (secondary option)
  const [step, setStep] = useState('contact');
  const [mode, setMode] = useState('login'); // passcode step: login | signup
  const [form, setForm] = useState({ name: '', contact: '', passcode: '', workspaceName: '', workspaceCode: '', city: '' });
  const [challenge, setChallenge] = useState(null);
  const [demoCode, setDemoCode] = useState('');
  const [digits, setDigits] = useState(otpDigits(''));
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const otpRefs = useRef([]);
  const meta = ROLES[role];
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  useEffect(() => {
    if (step !== 'otp' || !challenge) return undefined;
    const tick = () => setSecondsLeft(resendSecondsLeft(challenge));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [step, challenge]);

  function pickRole(next) {
    setRole(next);
    setError('');
    setNotice('');
    if (step === 'otp' || step === 'profile') setStep('contact');
  }

  function sendOtp(event) {
    event?.preventDefault();
    const result = requestOtp(role, form.contact);
    if (!result.ok) { setError(result.error); return; }
    setChallenge(result.challenge);
    setDemoCode(result.demoCode);
    setDigits(otpDigits(''));
    setError('');
    setNotice('');
    setStep('otp');
    // Demo only: a production build never sees the code in the browser.
    console.info(`[Last Bundle demo] OTP for ${form.contact}: ${result.demoCode}`);
    setTimeout(() => otpRefs.current[0]?.focus(), 60);
  }

  function handleOtpChange(index, rawValue) {
    const next = applyOtpInput(digits, index, rawValue);
    setDigits(next);
    setError('');
    const typed = rawValue.replace(/\D/g, '');
    if (typed) {
      const focusAt = Math.min(index + typed.length, 5);
      otpRefs.current[focusAt]?.focus();
      if (next.every(Boolean)) verifyCode(next.join(''));
    }
  }

  function handleOtpKey(index, event) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  function verifyCode(code) {
    const result = verifyOtp(challenge, code);
    setChallenge(result.challenge);
    if (!result.ok) { setError(result.error); return; }
    const done = completeOtpLogin(role, form.contact, null);
    if (done.ok) { onSignedIn(done.session); return; }
    if (done.needsProfile) { setStep('profile'); setError(''); return; }
    setError(done.error);
  }

  function submitOtp(event) {
    event.preventDefault();
    verifyCode(digits.join(''));
  }

  function submitProfile(event) {
    event.preventDefault();
    const done = completeOtpLogin(role, form.contact, form);
    if (!done.ok) { setError(done.error); return; }
    onSignedIn(done.session);
  }

  function submitPasscode(event) {
    event.preventDefault();
    const result = mode === 'signup' ? signUp(role, form) : logIn(role, form);
    if (!result.ok) { setError(result.error); return; }
    onSignedIn(result.session);
  }

  function handleDemo(demoRole) {
    const result = demoLogin(demoRole);
    if (!result.ok) { setError(result.error); return; }
    onSignedIn(result.session);
  }

  const workspaceFields = role === 'coordinator' ? (
    <>
      <label>Organisation / workspace name
        <small>You create the workspace. Volunteers and donors join with its code.</small>
        <input value={form.workspaceName} onChange={set('workspaceName')}
          placeholder="e.g. Warm Hands Trust" autoComplete="organization" required />
      </label>
      <label>City / area
        <input value={form.city} onChange={set('city')} placeholder="e.g. Chennai" autoComplete="address-level2" />
      </label>
    </>
  ) : (
    <label>Workspace code
      <small>Ask your coordinator for this code. Demo code: WARM-HANDS-TRUST</small>
      <input value={form.workspaceCode} onChange={set('workspaceCode')}
        placeholder="e.g. WARM-HANDS-TRUST" autoComplete="off" required />
    </label>
  );

  return (
    <div className="lb-split">
      <aside className="lb-split-brand" aria-label="About Last Bundle">
        <button type="button" className="lb-split-logo" onClick={onBackToLanding}>
          <span className="lb-split-logo-mark" aria-hidden="true">♥</span>
          <span>Last<em>Bundle</em></span>
        </button>
        <p className="lb-split-eyebrow">Winter shelter dispatch</p>
        <h1 className="lb-split-headline">One missed pickup.<br /><span>Not one missed winter.</span></h1>
        <p className="lb-split-sub">
          NGOs recover winter donation pickups before shelter closing — without
          leaking the donor's address in a group chat, and without double handoffs.
        </p>
        <div className="lb-glass-list" aria-hidden="true">
          {GLASS_CARDS.map((c) => (
            <div key={c.title} className="lb-glass-card">
              <span className={`lb-glass-icon is-${c.tone}`}>{c.icon}</span>
              <span className="lb-glass-text"><strong>{c.title}</strong><small>{c.meta}</small></span>
              <span className={`lb-glass-status is-${c.tone}`}>{c.status}</span>
            </div>
          ))}
        </div>
        <ul className="lb-split-trust">
          <li>✓ Unlimited volunteers</li>
          <li>✓ Address stays private</li>
          <li>✓ Proof for every handoff</li>
        </ul>
      </aside>

      <main className="lb-split-formside">
        <section className="lb-split-card" aria-label={`${meta.label} login`}>
          <div className="lb-split-cardbrand">
            <span className="lb-split-logo-mark is-small" aria-hidden="true">♥</span>
            <span>Last<em>Bundle</em></span>
          </div>
          <h2>{step === 'profile' ? 'Almost done' : 'Welcome back!'}</h2>
          <p className="lb-split-cardsub">
            {step === 'contact' && 'Log in with a one-time code sent to your email or phone.'}
            {step === 'otp' && `Enter the 6-digit code for ${form.contact}.`}
            {step === 'profile' && 'One last step — tell us who you are.'}
            {step === 'passcode' && (mode === 'signup' ? 'Create your account with a passcode.' : 'Log in with your passcode.')}
          </p>

          <div className="lb-role-tabs" role="tablist" aria-label="Choose your role">
            {Object.values(ROLES).map((r) => (
              <button key={r.id} type="button" role="tab" aria-selected={role === r.id}
                className={`lb-role-tab is-${r.tone}${role === r.id ? ' is-active' : ''}`}
                onClick={() => pickRole(r.id)}>
                <span className="lb-role-tab-icon" aria-hidden="true">{r.icon}</span>
                <span className="lb-role-tab-label">{r.label}</span>
              </button>
            ))}
          </div>
          <p className="lb-split-rolejob">{meta.job}</p>

          {step === 'contact' && (
            <form className="lb-auth-form" onSubmit={sendOtp}>
              <label>Email or phone
                <input value={form.contact} onChange={set('contact')} type="text"
                  placeholder="e.g. priya@example.com" autoComplete="username" required />
              </label>
              {error && <p className="lb-auth-error" role="alert">{error}</p>}
              <button type="submit" className={`lb-auth-submit lb-split-submit is-${meta.tone}`}>
                Send OTP <span aria-hidden="true">→</span>
              </button>
              <p className="lb-split-alt">
                Prefer a passcode?{' '}
                <button type="button" onClick={() => { setStep('passcode'); setMode('login'); setError(''); }}>
                  Log in with passcode
                </button>
              </p>
            </form>
          )}

          {step === 'otp' && (
            <form className="lb-auth-form" onSubmit={submitOtp}>
              <p className="lb-otp-demo" role="status">
                Demo mode — no real email/SMS yet (AWS SES/SNS after deploy).
                Your code is <strong>{demoCode}</strong>
              </p>
              <div className="lb-otp-boxes" role="group" aria-label="6-digit OTP">
                {digits.map((digit, index) => (
                  <input key={index} ref={(el) => { otpRefs.current[index] = el; }}
                    className="lb-otp-box" value={digit} inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit ${index + 1}`}
                    onChange={(e) => handleOtpChange(index, e.target.value)}
                    onKeyDown={(e) => handleOtpKey(index, e)} />
                ))}
              </div>
              {error && <p className="lb-auth-error" role="alert">{error}</p>}
              <button type="submit" className={`lb-auth-submit lb-split-submit is-${meta.tone}`}>
                Verify and log in <span aria-hidden="true">→</span>
              </button>
              <p className="lb-split-alt">
                {secondsLeft > 0 ? (
                  <>Resend code in {secondsLeft}s</>
                ) : (
                  <button type="button" onClick={() => sendOtp()}>Resend code</button>
                )}
                {' · '}
                <button type="button" onClick={() => { setStep('contact'); setError(''); }}>
                  Change email/phone
                </button>
              </p>
            </form>
          )}

          {step === 'profile' && (
            <form className="lb-auth-form" onSubmit={submitProfile}>
              <label>Your name
                <input value={form.name} onChange={set('name')} placeholder="e.g. Priya" autoComplete="name" required />
              </label>
              {workspaceFields}
              {error && <p className="lb-auth-error" role="alert">{error}</p>}
              <button type="submit" className={`lb-auth-submit lb-split-submit is-${meta.tone}`}>
                Enter Last Bundle <span aria-hidden="true">→</span>
              </button>
            </form>
          )}

          {step === 'passcode' && (
            <form className="lb-auth-form" onSubmit={submitPasscode}>
              <label>Your name
                <input value={form.name} onChange={set('name')} placeholder="e.g. Priya" autoComplete="name" required />
              </label>
              <label>Email or phone
                <input value={form.contact} onChange={set('contact')}
                  placeholder="e.g. priya@example.com" autoComplete="username" required />
              </label>
              {workspaceFields}
              <label>
                <span className="lb-pass-row">Passcode (4–8 digits)
                  <button type="button" className="lb-forgot"
                    onClick={() => setNotice('Use OTP login above — no passcode needed. Production reset comes with AWS Cognito.')}>
                    Forgot passcode?
                  </button>
                </span>
                <input type="password" inputMode="numeric" value={form.passcode}
                  onChange={(e) => setForm({ ...form, passcode: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  placeholder="••••" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required />
              </label>
              {notice && <p className="lb-auth-notice">{notice}</p>}
              {error && <p className="lb-auth-error" role="alert">{error}</p>}
              <button type="submit" className={`lb-auth-submit lb-split-submit is-${meta.tone}`}>
                {mode === 'signup' ? `Create ${meta.label} account` : `Log in as ${meta.label}`} <span aria-hidden="true">→</span>
              </button>
              <p className="lb-split-alt">
                {mode === 'login' ? (
                  <>New to Last Bundle?{' '}
                    <button type="button" onClick={() => { setMode('signup'); setError(''); }}>Create account</button>
                  </>
                ) : (
                  <>Already have an account?{' '}
                    <button type="button" onClick={() => { setMode('login'); setError(''); }}>Log in</button>
                  </>
                )}
                {' · '}
                <button type="button" onClick={() => { setStep('contact'); setError(''); }}>Use OTP instead</button>
              </p>
            </form>
          )}

          <div className="lb-split-or"><span>or</span></div>
          <div className="lb-split-demo">
            <p>Try a demo account — sample data, nothing real:</p>
            <div className="lb-split-demo-row">
              {Object.values(ROLES).map((r) => (
                <button key={r.id} type="button" className={`lb-demo-chip is-${r.tone}`} onClick={() => handleDemo(r.id)}>
                  Demo {r.label} · {DEMO_ACCOUNTS[r.id].name}
                </button>
              ))}
            </div>
          </div>
          <p className="lb-split-secure">🔒 Demo login on this device. Production: AWS Cognito + SES/SNS OTP.</p>
        </section>
      </main>
    </div>
  );
}
