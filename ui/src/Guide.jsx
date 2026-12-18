import React, { useState } from 'react';
import { ROLES, TOUR_STORAGE_KEY } from './auth.js';

// Plain-English guidance so anyone can understand Last Bundle in seconds:
// a 3-step first-run tour and one card per role.

export const TOUR_STEPS = [
  {
    icon: '🧭',
    title: '1. Coordinator adds a pickup',
    text: 'The NGO coordinator adds what to collect and where. The exact address stays hidden.',
  },
  {
    icon: '🤝',
    title: '2. Volunteer accepts',
    text: 'A volunteer accepts the offer. Only then do they see the exact address and a pickup code.',
  },
  {
    icon: '🧾',
    title: '3. Handoff code completes it',
    text: 'The coordinator enters the code at handoff. Proof is saved, and it can complete only once.',
  },
];

function tourDismissed() {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

// First-run 3-step tour. Dismissible; the choice is remembered on this device.
export function TourCards({ forceShow = false }) {
  const [dismissed, setDismissed] = useState(() => !forceShow && tourDismissed());
  if (dismissed) return null;
  function dismiss() {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch { /* storage blocked: hide for this visit only */ }
    setDismissed(true);
  }
  return (
    <section className="lb-tour" aria-label="How Last Bundle works in 3 steps">
      <div className="lb-tour-head">
        <h2>How it works — 3 simple steps</h2>
        <button type="button" className="lb-tour-dismiss" onClick={dismiss}>
          Got it, hide this ✕
        </button>
      </div>
      <div className="lb-tour-grid">
        {TOUR_STEPS.map((step) => (
          <article key={step.title} className="lb-tour-card">
            <span className="lb-tour-icon" aria-hidden="true">{step.icon}</span>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

// One card per role: icon, name, and the one-line job. Clicking a card
// (when onPick is given) selects that role on the login page.
export function RoleCards({ selectedRole = '', onPick = null }) {
  return (
    <div className="lb-role-grid" role={onPick ? 'radiogroup' : undefined} aria-label="Choose your role">
      {Object.values(ROLES).map((role) => {
        const selected = selectedRole === role.id;
        const content = (
          <>
            <span className="lb-role-icon" aria-hidden="true">{role.icon}</span>
            <strong>{role.label}</strong>
            <span className="lb-role-job">{role.job}</span>
            {onPick && <span className="lb-role-cta">{selected ? '✓ Selected' : `Log in as ${role.label} →`}</span>}
          </>
        );
        const className = `lb-role-card is-${role.tone}${selected ? ' is-selected' : ''}`;
        return onPick ? (
          <button
            key={role.id} type="button" role="radio" aria-checked={selected}
            className={className} onClick={() => onPick(role.id)}
          >
            {content}
          </button>
        ) : (
          <article key={role.id} className={className}>{content}</article>
        );
      })}
    </div>
  );
}

// Friendly empty state: what is missing, and the exact next step.
export function EmptyGuide({ icon = '🌱', title, text, actionLabel = '', onAction = null }) {
  return (
    <div className="lb-empty-guide">
      <span className="lb-empty-icon" aria-hidden="true">{icon}</span>
      <strong>{title}</strong>
      <p>{text}</p>
      {actionLabel && onAction && (
        <button type="button" className="rw-btn rw-btn-primary rw-btn-small" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
