import React from 'react';
import './landing.css';
import './auth.css';
import { RoleCards, TourCards } from './Guide.jsx';
import { ROLES } from './auth.js';
import { HERO_IMAGE } from './heroImage.js';

/* Last Bundle landing — warm, human, phone-first.
   Original branding, copy and artwork. */

function LogoMark({ size = 40 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M24 42S8 32.5 8 19.8C8 12.9 13 8 18.6 8c2.4 0 4.2 1 5.4 2.4C25.2 9 27 8 29.4 8 35 8 40 12.9 40 19.8 40 32.5 24 42 24 42Z" fill="#2E9E4F" />
      <path d="M15 20.5 24 16l9 4.5v8L24 33l-9-4.5v-8Z" fill="#FFF6E9" />
      <path d="M15 20.5 24 25l9-4.5M24 25v8" stroke="#14663C" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M19.5 18.2 24 16l4.5 2.2" stroke="#F2B544" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function HeroScene() {
  return (
    <div className="lb-hero-visual" aria-label="Warm photo of a donation box with folded winter blankets, a jacket and books, beside the Last Bundle phone app">
      <div className="lb-blob" aria-hidden="true" />
      <figure className="lb-hero-photo">
        <img
          src={HERO_IMAGE}
          alt="Donation box with folded green, gold and cream winter blankets, a jacket and books in warm window light"
          width="1100"
          height="523"
          fetchpriority="high"
        />
        <figcaption className="lb-photo-tag">
          <span className="lb-photo-tag-check">✓</span>
          <span><strong>BLANKET-001 · 12 blankets</strong><small>Winter Drive Desk · recovered 1 / 1</small></span>
        </figcaption>
      </figure>

      <div className="lb-phone" aria-hidden="true">
        <div className="lb-phone-notch" />
        <div className="lb-phone-head">
          <LogoMark size={24} />
          <div>
            <strong>Last Bundle</strong>
            <span>Seva Trust · sample</span>
          </div>
          <span className="lb-phone-bell">●</span>
        </div>
        <div className="lb-phone-search">Search pickups, area, volunteer…</div>
        <div className="lb-phone-stats">
          <div><strong>5</strong><span>Pickups</span></div>
          <div className="is-alert"><strong>1</strong><span>At-risk</span></div>
          <div><strong>3</strong><span>Done 1/1</span></div>
        </div>
        <div className="lb-phone-alert">
          <strong>⚠ Food Kits — 45m left</strong>
          <span>Address hidden · backup ready</span>
          <em>One-tap backup →</em>
        </div>
        <p className="lb-phone-label">What needs picking up?</p>
        <div className="lb-phone-tiles">
          <span className="t-green">🧣<small>Blankets</small></span>
          <span className="t-blue">🧥<small>Jackets</small></span>
          <span className="t-amber">🍱<small>Food</small></span>
          <span className="t-violet">📚<small>Books</small></span>
          <span className="t-rose">🧸<small>Toys</small></span>
          <span className="t-teal">💊<small>Medicine</small></span>
        </div>
        <div className="lb-phone-shield">🛡 Privacy shield on — exact address shown only after acceptance</div>
        <div className="lb-phone-nav"><span>⌂<small>Desk</small></span><span>👥<small>Team</small></span><b>＋</b><span>🧾<small>Proof</small></span><span>◐<small>Shifts</small></span></div>
      </div>
    </div>
  );
}

const CATEGORIES = [
  ['🧣', 'Winter Essentials', 'Blankets, jackets, thermals', 't-green'],
  ['🍱', 'Food Kits', 'Meals & ration kits', 't-amber'],
  ['🧼', 'Hygiene Kits', 'Soap, towels, essentials', 't-teal'],
  ['📚', 'School Supplies', 'Books, bags, stationery', 't-violet'],
  ['👕', 'Clothing Kits', 'Everyday clothes, sorted', 't-blue'],
  ['🏠', 'Household Essentials', 'Kitchen & home basics', 't-rose'],
  ['🍼', 'Baby Essentials', 'Diapers, feed, blankets', 't-pink'],
  ['⛑', 'Disaster Relief Kits', 'Emergency bundles', 't-red'],
];

const FAQS = [
  ["If the volunteer doesn't arrive, what happens?", 'Once the check-in time passes, the pickup moves to “Needs attention”. One tap sends the offer to a backup volunteer and revokes the old code, so the pickup can still be recovered before the shelter closes.'],
  ['Can everyone see the exact address?', 'No. Only the volunteer who accepts can see the exact address, and that reveal is recorded in the audit trail. The address never leaks into a WhatsApp group.'],
  ['How many volunteers can we add?', 'Unlimited. There is no per-seat charge, so every backup volunteer can be added — that is what makes missed-pickup recovery possible.'],
  ['How do we get proof?', 'Every handoff gets a code-free receipt, an audit trail, and a CSV export. The system blocks double completion — exactly 1 / 1.'],
  ['I saw a person sleeping outside. What can I do?', 'Tap “Report someone who needs help”, pin the location, and save your tracking ID. The coordinator dispatches a volunteer, and you can track Reported → Dispatched → Delivered → Proof verified. In an emergency, call 1913 first.'],
  ['Do we need to install an app?', 'No. It opens in the browser and works on a phone. You can start a workspace in one minute.'],
];

export default function LandingPage({ onOpenPilot, onOpenVolunteer, onOpenDesk, onOpenLogin, session, onLogout, onOpenRoleHome, onOpenReport, onOpenTransparency }) {
  function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const nav = [
    ['How it works', 'how-it-works'],
    ['Categories', 'categories'],
    ['Privacy', 'privacy'],
    ['Proof', 'proof'],
    ['FAQ', 'faq'],
  ];

  return (
    <div className="lb-shell">
      <header className="lb-nav">
        <a href="#top" className="lb-brand" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
          <LogoMark size={42} />
          <span>Last<em>Bundle</em></span>
        </a>
        <nav className="lb-links" aria-label="Landing navigation">
          {nav.map(([label, id]) => (
            <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); scrollToSection(id); }}>{label}</a>
          ))}
        </nav>
        {session ? (
          <>
            <button type="button" className="lb-nav-login" onClick={onOpenRoleHome}>
              {ROLES[session.role].icon} {session.name} · {ROLES[session.role].homeLabel}
            </button>
            <button type="button" className="lb-nav-login" onClick={onLogout}>Log out</button>
          </>
        ) : (
          <button type="button" className="lb-nav-login" onClick={() => onOpenLogin()}>Log in</button>
        )}
        <button type="button" className="lb-nav-cta" onClick={onOpenPilot}>Open your workspace</button>
      </header>

      <main id="top">
        <section className="lb-hero" aria-labelledby="lb-hero-headline">
          <div className="lb-hero-copy">
            <span className="lb-eyebrow">❄ Winter shelter dispatch · Clean English interface</span>
            <h1 id="lb-hero-headline">
              One missed pickup.
              <span className="lb-accent">Not one missed</span>
              <span className="lb-accent">winter. <u>Ever.</u></span>
            </h1>
            <p className="lb-sub">
              Last Bundle is where NGOs recover winter donation pickups before shelter closing —
              blankets, jackets, food kits and more — without leaking the donor’s address
              in a group chat, and without double handoffs.
            </p>
            <ul className="lb-trust">
              <li><span>♡</span> Unlimited volunteers</li>
              <li><span>🛡</span> Address stays private</li>
              <li><span>🧾</span> Proof for every handoff</li>
            </ul>
            <div className="lb-actions">
              <button type="button" id="hero-open-pilot-btn" className="lb-btn-primary" onClick={onOpenPilot}>
                <span className="lb-btn-icon">▣</span>
                <span><small>Free web app · 1-min start</small><strong>Open your workspace</strong></span>
              </button>
              <button type="button" id="hero-open-desk-btn" className="lb-btn-secondary" onClick={onOpenDesk}>
                <span className="lb-btn-icon">▶</span>
                <span><small>Synthetic sample data</small><strong>See the demo</strong></span>
              </button>
            </div>
            <p className="lb-hero-note">✓ No install. No per-seat charge. If the volunteer doesn't arrive, a backup is ready.</p>
            <div className="lb-actions" style={{ marginTop: 14 }}>
              <button type="button" id="hero-report-btn" className="lb-btn-primary" onClick={onOpenReport}>
                <span className="lb-btn-icon">📍</span>
                <span><small>No login · get a tracking ID</small><strong>Report someone who needs help</strong></span>
              </button>
              <button type="button" className="lb-btn-secondary" onClick={onOpenTransparency}>
                <span className="lb-btn-icon">🧾</span>
                <span><small>Reported → delivered → proof</small><strong>Transparency dashboard</strong></span>
              </button>
            </div>
            <p className="lb-hero-note">Citizen report → coordinator dispatch → volunteer delivery → Proof of Delivery (geo-tag + photo / beneficiary code).</p>
            <button type="button" className="lb-volunteer-link" onClick={() => onOpenLogin()}>
              Already have a role? Log in as Coordinator, Volunteer or Donor →
            </button>
            <button type="button" className="lb-volunteer-link" onClick={onOpenVolunteer}>
              See the volunteer phone view →
            </button>
          </div>
          <HeroScene />
        </section>

        <section id="roles" className="lb-section" aria-labelledby="roles-heading">
          <div className="lb-section-head">
            <span className="lb-tag">Who is it for?</span>
            <h2 id="roles-heading">Three roles. <em>One simple job each.</em></h2>
            <p>Tap your role to log in. Each role opens its own simple home page.</p>
          </div>
          <RoleCards onPick={(role) => onOpenLogin(role)} />
          <div style={{ marginTop: 22 }}>
            <TourCards />
          </div>
        </section>

        <section id="how-it-works" className="lb-section" aria-labelledby="how-heading">
          <div className="lb-section-head">
            <span className="lb-tag">How it works</span>
            <h2 id="how-heading">Missed pickup, <em>recovered</em> — in three steps.</h2>
          </div>
          <div className="lb-steps">
            <article><span className="lb-step-num">01</span><div className="lb-step-icon t-amber">⏰</div><h3>Spot the miss</h3><p>If the volunteer misses check-in, the pickup moves straight to <strong>Needs attention</strong>, with a deadline countdown, before the shelter closes.</p></article>
            <article><span className="lb-step-num">02</span><div className="lb-step-icon t-green">🤝</div><h3>One-tap backup</h3><p>The exact address is shown only when the backup volunteer accepts. The old code is revoked at once, so nobody can double-claim the pickup.</p></article>
            <article><span className="lb-step-num">03</span><div className="lb-step-icon t-teal">🧾</div><h3>Prove one handoff</h3><p>Completion is exactly <strong>1 / 1</strong>. A code-free receipt, audit trail, and CSV keep proof ready for the donor and the shelter.</p></article>
          </div>
        </section>

        <section id="categories" className="lb-section lb-section-cream" aria-labelledby="cat-heading">
          <div className="lb-section-head">
            <span className="lb-tag">Categories</span>
            <h2 id="cat-heading">Whatever the pickup, <em>one desk.</em></h2>
          </div>
          <div className="lb-cats">
            {CATEGORIES.map(([icon, name, desc, tone]) => (
              <article key={name} className="lb-cat"><span className={`lb-cat-icon ${tone}`}>{icon}</span><h3>{name}</h3><p>{desc}</p></article>
            ))}
          </div>
        </section>

        <section className="lb-section" aria-labelledby="why-heading">
          <div className="lb-section-head">
            <span className="lb-tag">Why Last Bundle</span>
            <h2 id="why-heading">No WhatsApp chaos. <em>No per-seat bill.</em></h2>
          </div>
          <div className="lb-compare">
            <article className="lb-compare-old"><h3>WhatsApp + Sheets</h3><ul><li>Exact address visible to everyone</li><li>Double-claims; unclear who went</li><li>If the volunteer doesn't arrive, the pickup is missed</li><li>No proof, no receipt</li></ul></article>
            <article className="lb-compare-old"><h3>Big volunteer software</h3><ul><li>Per-seat charges — adding backups raises the bill</li><li>Heavy setup and configuration</li><li>Reporting locked behind higher plans</li><li>Dense admin screens, hard to use in the field</li></ul></article>
            <article className="lb-compare-new"><span className="lb-compare-badge">Last Bundle</span><h3>Pickup-native, human-first</h3><ul><li>🛡 Privacy shield + audited reveal</li><li>🤝 One-tap backup, old code revoked</li><li>♡ Unlimited volunteers, 1-min start</li><li>🧾 Proof pack: receipt + audit + CSV</li></ul></article>
          </div>
        </section>

        <section id="privacy" className="lb-split" aria-labelledby="privacy-heading">
          <div>
            <span className="lb-tag">Privacy shield</span>
            <h2 id="privacy-heading">The address, <em>only after acceptance.</em></h2>
            <p>An offer shows only an area hint — “Near Anna Nagar, 12 blankets”. The exact home address goes only to the volunteer who accepts, and that reveal is recorded in the audit trail. Donor privacy and volunteer safety both stay protected.</p>
            <ul className="lb-checks"><li>✓ Area hint first, exact address later</li><li>✓ ADDRESS_REVEALED audit event</li><li>✓ The address never appears in WhatsApp shares</li></ul>
          </div>
          <div className="lb-shield-card" aria-hidden="true">
            <div className="lb-shield-row is-hidden"><span>👀 Offer view</span><strong>Near Anna Nagar · 12 blankets</strong><em>Exact address hidden 🛡</em></div>
            <div className="lb-shield-arrow">↓ after acceptance</div>
            <div className="lb-shield-row is-shown"><span>✅ Priya accepted</span><strong>Exact address + instructions</strong><em>Reveal audited · code issued</em></div>
          </div>
        </section>

        <section id="proof" className="lb-section lb-section-dark" aria-labelledby="proof-heading">
          <div className="lb-section-head is-light">
            <span className="lb-tag is-gold">Proof pack</span>
            <h2 id="proof-heading">Proof for <em>every handoff.</em></h2>
            <p>Stale codes are rejected and duplicate completion is blocked — the system proves exactly <strong>1 / 1</strong>. The receipt contains no code and no exact address.</p>
          </div>
          <div className="lb-proof-grid">
            <article><strong>1 / 1</strong><span>single completion</span></article>
            <article><strong>409</strong><span>stale / duplicate blocked</span></article>
            <article><strong>🧾</strong><span>code-free receipt</span></article>
            <article><strong>CSV</strong><span>audit + history export</span></article>
          </div>
          <button type="button" className="lb-btn-primary lb-proof-cta" onClick={onOpenDesk}>
            <span className="lb-btn-icon">▶</span>
            <span><small>Synthetic sample data</small><strong>Try proof in demo</strong></span>
          </button>
        </section>

        <section id="faq" className="lb-section" aria-labelledby="faq-heading">
          <div className="lb-section-head">
            <span className="lb-tag">FAQ</span>
            <h2 id="faq-heading">Questions? <em>Here are the answers.</em></h2>
          </div>
          <div className="lb-faq">
            {FAQS.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </section>

        <section className="lb-final">
          <LogoMark size={54} />
          <h2>This winter, <em>no pickup gets missed.</em></h2>
          <p>Start your NGO workspace in one minute. Add every volunteer.</p>
          <button type="button" className="lb-btn-primary" onClick={onOpenPilot}>
            <span className="lb-btn-icon">▣</span>
            <span><small>Free web app</small><strong>Open your workspace</strong></span>
          </button>
        </section>
      </main>

      <footer className="lb-footer">
        <span className="lb-brand is-small"><LogoMark size={30} /><span>Last<em>Bundle</em></span></span>
        <span>Real NGO workspace · Demo uses synthetic data only · Clean English interface</span>
        <button type="button" onClick={onOpenVolunteer}>Volunteer phone →</button>
      </footer>
    </div>
  );
}
