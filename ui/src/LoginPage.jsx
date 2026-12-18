import React, { useState } from 'react';
import './workspace.css';
import './auth.css';
import { DEMO_ACCOUNTS, ROLES, demoLogin, logIn, signUp } from './auth.js';
import { RoleCards, TourCards } from './Guide.jsx';

// Role login page (#login). Pick who you are, then log in or create an
// account for that role. Demo quick-login buttons use sample accounts and
// are clearly labelled "Demo".

export default function LoginPage({ onSignedIn, onBackToLanding, initialRole = 'coordinator' }) {
  const [role, setRole] = useState(ROLES[initialRole] ? initialRole : 'coordinator');
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [form, setForm] = useState({
    name: '', contact: '', passcode: '', workspaceName: '', workspaceCode: '', city: '',
  });
  const [error, setError] = useState('');
  const meta = ROLES[role];

  function pickRole(next) {
    setRole(next);
    setError('');
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = mode === 'signup' ? signUp(role, form) : logIn(role, form);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSignedIn(result.session);
  }

  function handleDemo(demoRole) {
    const result = demoLogin(demoRole);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSignedIn(result.session);
  }

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <div className="lb-login-shell">
      <header className="rw-topbar">
        <button type="button" className="rw-brand" onClick={onBackToLanding}>← Last Bundle</button>
        <span className="rw-mode-pill">Log in</span>
      </header>

      <main className="lb-login-main">
        <section className="lb-login-hero">
          <p className="lb-login-eyebrow">Welcome to Last Bundle</p>
          <h1>Who are you?</h1>
          <p>
            Pick your role. Each role has its own simple home page —
            the coordinator runs the desk, the volunteer collects pickups,
            and the donor requests and tracks a donation.
          </p>
        </section>

        <RoleCards selectedRole={role} onPick={pickRole} />

        <div className="lb-login-grid">
          <section className="lb-login-card" aria-label={`${meta.label} login`}>
            <h2>{meta.icon} {meta.label} {mode === 'signup' ? '— create account' : '— log in'}</h2>
            <p className="lb-muted">{meta.job}</p>
            <div className="lb-auth-tabs" role="tablist" aria-label="Log in or create account">
              <button
                type="button" role="tab" aria-selected={mode === 'login'}
                className={mode === 'login' ? 'is-active' : ''}
                onClick={() => { setMode('login'); setError(''); }}
              >
                Log in
              </button>
              <button
                type="button" role="tab" aria-selected={mode === 'signup'}
                className={mode === 'signup' ? 'is-active' : ''}
                onClick={() => { setMode('signup'); setError(''); }}
              >
                Create account
              </button>
            </div>

            <form className="lb-auth-form" onSubmit={handleSubmit}>
              <label>
                Your name
                <input value={form.name} onChange={set('name')} placeholder="e.g. Priya" autoComplete="name" required />
              </label>
              <label>
                Phone or email
                <input
                  value={form.contact} onChange={set('contact')}
                  placeholder="e.g. +91 90000 00001 or priya@example.com"
                  autoComplete="username" required
                />
              </label>
              {role === 'coordinator' ? (
                <>
                  <label>
                    Organisation / workspace name
                    <small>You are creating the workspace. Volunteers and donors will join with its code.</small>
                    <input
                      value={form.workspaceName} onChange={set('workspaceName')}
                      placeholder="e.g. Warm Hands Trust" autoComplete="organization" required
                    />
                  </label>
                  <label>
                    City / area
                    <input value={form.city} onChange={set('city')} placeholder="e.g. Chennai" autoComplete="address-level2" />
                  </label>
                </>
              ) : (
                <label>
                  Workspace code
                  <small>Ask your coordinator for this code. Demo code: WARM-HANDS-TRUST</small>
                  <input
                    value={form.workspaceCode} onChange={set('workspaceCode')}
                    placeholder="e.g. WARM-HANDS-TRUST" autoComplete="off" required
                  />
                </label>
              )}
              <label>
                Passcode (4–8 digits)
                <input
                  type="password" inputMode="numeric" value={form.passcode}
                  onChange={(e) => setForm({ ...form, passcode: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  placeholder="••••" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required
                />
              </label>
              {error && <p className="lb-auth-error" role="alert">{error}</p>}
              <button type="submit" className={`lb-auth-submit is-${meta.tone}`}>
                {mode === 'signup' ? `Create ${meta.label} account →` : `Log in as ${meta.label} →`}
              </button>
            </form>
          </section>

          <section className="lb-login-card" aria-label="Demo quick login">
            <h2>Try it in one tap</h2>
            <p className="lb-muted">
              Sample accounts with sample pickups, so you can see exactly how
              each role works. Nothing here is real NGO data.
            </p>
            <div className="lb-demo-list">
              {Object.values(ROLES).map((demoRole) => (
                <button
                  key={demoRole.id} type="button" className="lb-demo-btn"
                  onClick={() => handleDemo(demoRole.id)}
                >
                  <span className="lb-demo-icon" aria-hidden="true">{demoRole.icon}</span>
                  <span>
                    <strong>Demo {demoRole.label} — {DEMO_ACCOUNTS[demoRole.id].name}</strong>
                    <span>{demoRole.job}</span>
                  </span>
                  <span className="lb-demo-badge">Demo</span>
                </button>
              ))}
            </div>
            <p className="lb-honest-note">
              Demo login on this device. Production uses AWS Cognito.
              Your account and session are saved only in this browser for now,
              so the same phone or computer remembers you.
            </p>
          </section>
        </div>

        <div style={{ marginTop: 22 }}>
          <TourCards />
        </div>
      </main>
    </div>
  );
}
