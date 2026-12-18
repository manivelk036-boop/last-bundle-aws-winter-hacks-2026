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
            Open pilot workspace
          </button>
        </nav>
      </header>

      <main id="top" className="landing-main">
        <section className="split-hero" aria-labelledby="hero-headline">
          <div className="hero-copy-col">
            <span className="hero-pill">Winter blanket coordination</span>
            <h1 id="hero-headline" className="hero-headline">
              A missed pickup shouldn’t stop a donation.{' '}
              <span className="hero-accent">Keep winter donations moving.</span>
            </h1>
            <p className="hero-sub">
              When an assigned volunteer misses check-in, Last Bundle revokes the old code, assigns
              an available backup, and verifies one handoff in DynamoDB Local.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                id="hero-open-pilot-btn"
                className="btn-forest-primary"
                onClick={onOpenPilot}
              >
                <span>Open pilot workspace</span>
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
                Open scripted demo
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
              <h3>Spot a missed pickup</h3>
              <p>
                Every active bundle carries a 12-second server check-in window. Missed pickups move
                straight into <strong>Needs attention</strong> across the live queue.
              </p>
            </article>

            <article className="landing-step-card">
              <span className="landing-step-num">02</span>
              <h3>Assign a backup</h3>
              <p>
                Pick an available synthetic backup volunteer in one conditional update. Volunteer A’s
                previous code is revoked immediately without affecting other bundles.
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
              The live desk runs on React, Java 17 Lambda via AWS SAM, and strongly consistent
              DynamoDB Local writes—so simultaneous redemption attempts never double-count a bundle.
            </p>
            <button type="button" className="btn-forest-outline" onClick={onOpenDesk}>
              Test this flow live in the dispatch desk
            </button>
          </div>

          <div className="dark-ui-preview" aria-label="Compact preview of the dark dispatch console proof">
            <div className="preview-bar">
              <span className="preview-title">Last Bundle · Multi-Pickup Dispatch</span>
              <span className="preview-pill-mint">SAM local</span>
            </div>

            <div className="preview-bundle-row">
              <div>
                <strong>BLANKET-002</strong>
                <span>8 blankets · East Warming Center</span>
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
        <span>Last Bundle · Synthetic local winter dispatch prototype</span>
        <button type="button" className="footer-link-btn" onClick={onOpenDesk}>
          Open dispatch desk →
        </button>
      </footer>
    </div>
  );
}
