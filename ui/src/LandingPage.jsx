import React from 'react';
import './landing.css';
import BlanketBoxArtwork from './BlanketBoxArtwork.jsx';

export default function LandingPage({ onOpenPilot, onOpenVolunteer, onOpenDesk }) {
  function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="landing-shell">
      <header className="landing-header">
        <a href="#top" className="landing-brand">
          <span className="landing-logo-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7l9-4 9 4v10l-9 4-9-4z" />
              <path d="M3 7l9 4 9-4" />
              <path d="M12 11v10" />
            </svg>
          </span>
          <span className="landing-logo-text">Last Bundle</span>
        </a>

        <nav className="landing-nav" aria-label="Landing navigation">
          <a
            href="#how-it-works"
            className="nav-link"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('how-it-works');
            }}
          >
            How it works
          </a>
          <a
            href="#pickup-proof"
            className="nav-link"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('pickup-proof');
            }}
          >
            Pickup proof
          </a>
          <button type="button" className="nav-link nav-btn-link" onClick={onOpenVolunteer}>
            Volunteer phone
          </button>
          <button type="button" className="nav-cta" onClick={onOpenPilot}>
            Open your workspace
          </button>
        </nav>
      </header>

      <main id="top" className="landing-main">
        <section className="split-hero" aria-labelledby="hero-headline">
          <div className="hero-copy-col">
            <span className="hero-pill">Winter shelter dispatch · Privacy-first</span>
            <h1 id="hero-headline" className="hero-headline">
              A missed pickup shouldn’t stop a donation.{' '}
              <span className="hero-accent">Keep winter donations moving.</span>
            </h1>
            <p className="hero-sub">
              A night shelter is waiting for blankets before closing. When volunteer A misses
              check-in, Last Bundle keeps the donor’s street address hidden until a backup accepts,
              revokes A’s old code, and records one verified handoff — in Tamil + English,
              on your phone, in one minute.
            </p>
            <ul className="hero-points">
              <li>Unlimited volunteers — no per-seat charge for adding backups</li>
              <li>Privacy shield: exact address only after acceptance, reveal audited</li>
              <li>Missed check-in → one-tap backup, old code revoked</li>
              <li>Proof pack: receipt + CSV + audit, code-free</li>
              <li>Shifts, passcode lock, backup export — your whole desk in one place</li>
            </ul>
            <div className="hero-actions">
              <button
                type="button"
                id="hero-open-pilot-btn"
                className="btn-forest-primary"
                onClick={onOpenPilot}
              >
                <span>Open your workspace</span>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14" />
                  <path d="M13 6l6 6-6 6" />
                </svg>
              </button>
              <button
                type="button"
                id="hero-open-volunteer-btn"
                className="btn-outline-cream"
                onClick={onOpenVolunteer}
              >
                Volunteer phone
              </button>
              <button
                type="button"
                id="hero-open-desk-btn"
                className="btn-text-subtle"
                onClick={onOpenDesk}
              >
                Demo mode (synthetic data)
              </button>
            </div>
          </div>

          <div className="hero-visual-col">
            <BlanketBoxArtwork />
          </div>
        </section>

        <section id="how-it-works" className="steps-section" aria-labelledby="how-heading">
          <div className="section-intro">
            <span className="section-tag">How it works</span>
            <h2 id="how-heading">Spot a missed pickup → Assign a backup → Verify one handoff.</h2>
          </div>

          <div className="three-steps-grid">
            <article className="landing-step-card">
              <span className="landing-step-num">01</span>
              <h3>Protect the address &amp; spot a miss</h3>
              <p>
                Volunteers only see the zone until acceptance. If check-in expires before closing,
                the pickup moves straight into <strong>Needs attention</strong>.
              </p>
            </article>

            <article className="landing-step-card">
              <span className="landing-step-num">02</span>
              <h3>Offer a cutoff-eligible backup</h3>
              <p>
                Pick a registered volunteer who can still arrive before shelter closing. The prior
                code is revoked in one atomic DynamoDB update and the address reveal is audited.
              </p>
            </article>

            <article className="landing-step-card">
              <span className="landing-step-num">03</span>
              <h3>Verify one handoff</h3>
              <p>
                Old codes fail with <code>409 STALE_CODE</code>, concurrent redemptions write
                exactly <code>1 / 1</code> completion, and coordinators download a code-free receipt
                and history CSV.
              </p>
            </article>
          </div>
        </section>

        <section id="pickup-proof" className="proof-preview-section" aria-labelledby="proof-heading">
          <div className="proof-preview-copy">
            <span className="section-tag">Pickup proof</span>
            <h2 id="proof-heading">Single-use verification built into the dispatch desk</h2>
            <p>
              The real workspace runs today on your device; the AWS SAM + Java 17 Lambda +
              DynamoDB conditional-write backend is in this repo for multi-device scale —
              simultaneous redemption attempts never double-count a bundle.
            </p>
            <button type="button" className="btn-forest-outline" onClick={onOpenDesk}>
              Try it in demo mode (synthetic data)
            </button>
          </div>

          <div className="dark-ui-preview" aria-label="Compact preview of the dark dispatch console proof">
            <div className="preview-bar">
              <span className="preview-title">Last Bundle · Multi-Pickup Dispatch</span>
              <span className="preview-pill-mint">SAM local</span>
            </div>

            <div className="preview-bundle-row">
              <div>
                <strong>BLANKET-002 · Insulated Winter Jackets</strong>
                <span>10 winter jackets · East Warming Center</span>
              </div>
              <span className="preview-pill-amber">Old code rejected · 409</span>
            </div>

            <div className="preview-trio">
              <div className="pt-card pt-ok">
                <span>200 accepted</span>
                <strong>COMPLETED</strong>
              </div>
              <div className="pt-card pt-mid">
                <strong>1 / 1</strong>
                <span>completion</span>
              </div>
              <div className="pt-card pt-err">
                <span>409 duplicate blocked</span>
                <strong>ALREADY_COMPLETED</strong>
              </div>
            </div>

            <div className="preview-foot">
              <span>Code-free handoff receipt</span>
              <span>·</span>
              <span>Pickup history CSV</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Last Bundle · Real NGO workspace + demo (synthetic data only in demo) · Tamil + English</span>
        <button type="button" className="footer-link-btn" onClick={onOpenPilot}>
          Start your NGO workspace in 1 min →
        </button>
      </footer>
    </div>
  );
}
