import React, { useState } from 'react';
import './workspace.css';
import './auth.css';
import { DEMO_ACCOUNTS, ROLES, demoLogin, logIn, signUp } from './auth.js';

// Split-screen role login (#login), inspired by modern split login layouts:
// left deep-green brand panel with floating glass pickup cards, right cream
// area with a big rounded white card. Original Last Bundle branding/copy.

const GLASS_CARDS = [
  { icon: '🧶', title: 'Blanket Bundle', meta: '12 blankets · Egmore', status: 'Recovered 1/1', tone: 'green', cls: 'is-a' },
  { icon: '🧥', title: 'Winter Jackets', meta: '8 jackets · Vepery', status: 'Backup on the way', tone: 'gold', cls: 'is-b' },
  { icon: '🍱', title: 'Food Kits', meta: '20 kits · Central', status: 'Address private', tone: 'teal', cls: 'is-c' },
];

export default function LoginPage({ onSignedIn, onBackToLanding, initialRole = 'coordinator' }) {
  const [role, setRole] = useState(ROLES[initialRole] ? initialRole : 'coordinator');
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', contact: '', passcode: '', workspaceName: '', workspaceCode: '', city: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const meta = ROLES[role];

  function pickRole(next) { setRole(next); setError(''); }
  function handleSubmit(event) {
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
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <div className="lb-split">
      <aside className="lb-split-brand" aria-label="About Last Bundle">
        <button type="button" className="lb-split-logo" onClick={onBackToLanding}>
          <span className="lb-split-logo-mark" aria-hidden="true">♥</span> Last<em>Bundle</em>
        </button>
        <p className="lb-split-eyebrow">Winter shelter dispatch</p>
        <h1 className="lb-split-headline">One missed pickup.<br /><span>Not one missed winter.</span></h1>
        <p className="lb-split-sub">
          NGOs recover winter donation pickups before shelter closing — without
          leaking the donor's address in a group chat, and without double handoffs.
        </p>
        <div className="lb-glass-stage" aria-hidden="true">
          {GLASS_CARDS.map((c) => (
            <div key={c.title} className={`lb-glass-card ${c.cls}`}>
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
        <p className="lb-split-foot">COORDINATORS · VOLUNTEERS · DONORS</p>
      </aside>

      <main className="lb-split-formside">
        <p className="lb-split-topnote">A WARMER WINTER, TOGETHER.</p>
        <section className="lb-split-card" aria-label={`${meta.label} login`}>
          <div className="lb-split-cardbrand">
            <span className="lb-split-logo-mark is-small" aria-hidden="true">♥</span>
            <span>Last<em>Bundle</em></span>
          </div>
          <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back!'}</h2>
          <p className="lb-split-cardsub">
            {mode === 'signup' ? 'Join Last Bundle in one minute.' : 'Log in to continue to Last Bundle.'}
          </p>

          <div className="lb-role-tabs" role="tablist" aria-label="Choose your role">
            {Object.values(ROLES).map((r) => (
              <button key={r.id} type="button" role="tab" aria-selected={role === r.id}
                className={`lb-role-tab is-${r.tone}${role === r.id ? ' is-active' : ''}`}
                onClick={() => pickRole(r.id)}>
                <span aria-hidden="true">{r.icon}</span> {r.label}
              </button>
            ))}
          </div>
          <p className="lb-split-rolejob">{meta.job}</p>

          <form className="lb-auth-form" onSubmit={handleSubmit}>
            <label>Your name
              <input value={form.name} onChange={set('name')} placeholder="e.g. Priya" autoComplete="name" required />
            </label>
            <label>Email or phone
              <input value={form.contact} onChange={set('contact')}
                placeholder="e.g. priya@example.com or +91 90000 00001" autoComplete="username" required />
            </label>
            {role === 'coordinator' ? (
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
            )}
            <label>
              <span className="lb-pass-row">Passcode (4–8 digits)
                <button type="button" className="lb-forgot"
                  onClick={() => setNotice('Demo login on this device: use a demo account below, or create a new account. Production password reset comes with AWS Cognito.')}>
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
          </form>

          <div className="lb-split-or"><span>or</span></div>
          <p className="lb-split-switch">
            {mode === 'login' ? (
              <>New to Last Bundle?{' '}
                <button type="button" onClick={() => { setMode('signup'); setError(''); }}>Create {meta.label} account</button>
              </>
            ) : (
              <>Already have an account?{' '}
                <button type="button" onClick={() => { setMode('login'); setError(''); }}>Log in</button>
              </>
            )}
          </p>
          <div className="lb-split-demo">
            <p>Try a demo account — sample data, nothing real:</p>
            <div className="lb-split-demo-row">
              {Object.values(ROLES).map((r) => (
                <button key={r.id} type="button" className={`lb-demo-chip is-${r.tone}`} onClick={() => handleDemo(r.id)}>
                  {r.icon} Demo {r.label} · {DEMO_ACCOUNTS[r.id].name}
                </button>
              ))}
            </div>
          </div>
          <p className="lb-split-secure">🔒 Demo login on this device. Production accounts use AWS Cognito.</p>
          <p className="lb-split-copy">Last Bundle — winter pickup recovery for NGOs</p>
        </section>
      </main>
    </div>
  );
}
