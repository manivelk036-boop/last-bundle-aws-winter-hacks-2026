import React from 'react';
import './landing.css';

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
    <div className="lb-hero-visual" aria-label="Illustration of a donation box with folded blankets, jackets and books, beside the Last Bundle phone app">
      <div className="lb-blob" aria-hidden="true" />
      <svg className="lb-box-scene" viewBox="0 0 640 560" role="img" aria-label="Warm donation box with folded winter blankets, jackets and books">
        <defs>
          <linearGradient id="lbWall" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FBEED3" /><stop offset="55%" stopColor="#F3DFBB" /><stop offset="100%" stopColor="#E9CF9F" />
          </linearGradient>
          <linearGradient id="lbGlow" x1="0.85" y1="0" x2="0.15" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" /><stop offset="100%" stopColor="#FFF6E9" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lbBoxFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DEB987" /><stop offset="100%" stopColor="#C39A63" />
          </linearGradient>
          <linearGradient id="lbBoxSide" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#CBA26E" /><stop offset="100%" stopColor="#A67C4A" />
          </linearGradient>
          <linearGradient id="lbBoxIn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7A5732" /><stop offset="100%" stopColor="#9A7448" />
          </linearGradient>
          <linearGradient id="lbGreenKnit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2F7D4F" /><stop offset="100%" stopColor="#1D5C3E" />
          </linearGradient>
          <linearGradient id="lbGoldKnit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E8B45A" /><stop offset="100%" stopColor="#C98F35" />
          </linearGradient>
          <linearGradient id="lbCreamKnit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F6EDD8" /><stop offset="100%" stopColor="#E3D2B2" />
          </linearGradient>
          <linearGradient id="lbRustKnit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#C96A4E" /><stop offset="100%" stopColor="#A34E36" />
          </linearGradient>
          <radialGradient id="lbShadow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor="#8A6A42" stopOpacity="0.45" /><stop offset="100%" stopColor="#8A6A42" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="640" height="560" fill="url(#lbWall)" />
        <polygon points="380,0 640,0 640,400 170,560 60,560" fill="url(#lbGlow)" />
        {/* plant */}
        <g stroke="#3E7D4E" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.85">
          <path d="M540 210 C530 150 500 115 462 100" />
          <path d="M548 215 C552 150 575 112 608 92" />
          <path d="M544 212 C540 140 545 95 530 55" />
        </g>
        <g fill="#4C945F" opacity="0.9">
          <ellipse cx="458" cy="98" rx="26" ry="13" transform="rotate(-32 458 98)" />
          <ellipse cx="612" cy="90" rx="27" ry="13" transform="rotate(28 612 90)" />
          <ellipse cx="528" cy="50" rx="24" ry="12" transform="rotate(-70 528 50)" />
          <ellipse cx="492" cy="128" rx="22" ry="11" transform="rotate(-18 492 128)" />
          <ellipse cx="580" cy="126" rx="22" ry="11" transform="rotate(18 580 126)" />
        </g>
        <ellipse cx="340" cy="500" rx="235" ry="38" fill="url(#lbShadow)" />
        <line x1="0" y1="472" x2="640" y2="472" stroke="#DCC39C" strokeWidth="2" />

        {/* box back flaps */}
        <polygon points="150,252 360,196 520,250 325,312" fill="url(#lbBoxIn)" />
        <polygon points="150,252 104,202 314,146 360,196" fill="#D8B07E" stroke="#A67D4F" strokeWidth="1.5" />
        <polygon points="360,196 404,150 564,204 520,250" fill="#E8C995" stroke="#A67D4F" strokeWidth="1.5" />

        {/* folded clothes stack */}
        <g>
          <path d="M172 292 C172 274 190 262 212 262 L452 262 C474 262 488 274 488 292 L488 332 L172 332 Z" fill="url(#lbRustKnit)" />
          <path d="M172 290 Q330 302 488 290" stroke="#8F4230" strokeWidth="2.5" fill="none" />
          <path d="M192 276 L468 276" stroke="#DE8A6E" strokeWidth="2" strokeDasharray="6 6" />
        </g>
        <g>
          <path d="M182 242 C182 224 200 212 222 212 L444 212 C466 212 480 224 480 242 L480 280 L182 280 Z" fill="url(#lbCreamKnit)" stroke="#D6C8AE" strokeWidth="1.5" />
          <path d="M182 244 Q331 256 480 244" stroke="#CBB894" strokeWidth="2" fill="none" />
          <path d="M202 228 L460 228" stroke="#FFFDF6" strokeWidth="2.5" strokeDasharray="5 7" />
        </g>
        <g>
          <path d="M196 196 C196 178 214 166 236 166 L430 166 C452 166 466 178 466 196 L466 232 L196 232 Z" fill="url(#lbGoldKnit)" />
          <path d="M196 198 Q331 210 466 198" stroke="#A9762B" strokeWidth="2.5" fill="none" />
          <path d="M216 182 L446 182" stroke="#F4CD82" strokeWidth="2" strokeDasharray="5 6" />
        </g>
        <g>
          <path d="M210 152 C210 134 228 122 250 122 L416 122 C438 122 452 134 452 152 L452 186 L210 186 Z" fill="url(#lbGreenKnit)" />
          <path d="M210 154 Q331 166 452 154" stroke="#14442D" strokeWidth="2.5" fill="none" />
          <path d="M230 138 L432 138" stroke="#5FA87C" strokeWidth="2" strokeDasharray="5 6" />
          <path d="M322 120 L322 188" stroke="#E8D8B8" strokeWidth="4" />
          <path d="M333 120 L333 188" stroke="#DFC9A1" strokeWidth="3" />
        </g>
        {/* books leaning */}
        <g transform="rotate(-8 470 300)">
          <rect x="442" y="216" width="34" height="104" rx="5" fill="#8C3B2E" />
          <rect x="442" y="216" width="9" height="104" fill="#6E2C21" />
          <rect x="456" y="232" width="14" height="4" rx="2" fill="#F2D8A7" />
          <rect x="456" y="242" width="14" height="4" rx="2" fill="#F2D8A7" opacity="0.7" />
        </g>
        <g transform="rotate(5 505 305)">
          <rect x="480" y="228" width="30" height="94" rx="5" fill="#27567A" />
          <rect x="480" y="228" width="8" height="94" fill="#1B405C" />
          <rect x="493" y="244" width="12" height="4" rx="2" fill="#CFE3F2" />
        </g>

        {/* box body */}
        <polygon points="150,252 325,312 325,492 150,430" fill="url(#lbBoxSide)" stroke="#8E673D" strokeWidth="1.5" />
        <polygon points="325,312 520,250 520,430 325,492" fill="url(#lbBoxFront)" stroke="#8E673D" strokeWidth="1.5" />
        <polygon points="325,312 520,250 544,304 350,368" fill="#EDCF9F" stroke="#A67D4F" strokeWidth="1.5" />
        <polygon points="150,252 325,312 300,364 126,302" fill="#DCB47F" stroke="#A67D4F" strokeWidth="1.5" />

        {/* box label */}
        <g transform="translate(368 356) rotate(-9)">
          <path d="M30 34 S8 22 8 10.5 C8 4.5 12.5 1 17 1c2 0 3.4.8 4.3 1.9C22.2 1.8 23.6 1 25.6 1 30 1 34.5 4.5 34.5 10.5 34.5 22 30 34 30 34Z" transform="translate(-9 -2) scale(1.15)" fill="#2E9E4F" />
          <text x="42" y="18" fill="#17352A" fontFamily="Fraunces, Georgia, serif" fontSize="21" fontWeight="700">Last Bundle</text>
          <text x="2" y="48" fill="#5C4630" fontFamily="Hind Madurai, sans-serif" fontSize="12.5" fontWeight="600">One handoff. Missed pickup, recovered.</text>
        </g>
        {/* tag */}
        <g transform="translate(196 330) rotate(-14)">
          <rect width="118" height="64" rx="7" fill="#FFFDF6" stroke="#B79C79" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="4" fill="none" stroke="#B79C79" strokeWidth="1.6" />
          <rect x="24" y="8" width="22" height="22" rx="5" fill="#14663C" />
          <path d="M29.5 19.5 34 24l7-8.5" stroke="#FFF6E9" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x="52" y="20" fill="#17352A" fontFamily="Hind Madurai, sans-serif" fontSize="11" fontWeight="700">BLANKET-001</text>
          <text x="52" y="33" fill="#5C7268" fontFamily="Hind Madurai, sans-serif" fontSize="9.5" fontWeight="600">12 BLANKETS</text>
          <line x1="10" y1="44" x2="108" y2="44" stroke="#E4D6BC" strokeWidth="1.5" />
          <text x="10" y="57" fill="#14663C" fontFamily="Hind Madurai, sans-serif" fontSize="8.5" fontWeight="700">WINTER DRIVE DESK · 1 / 1</text>
        </g>
      </svg>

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
        <p className="lb-phone-label">Enna pickup iruku?</p>
        <div className="lb-phone-tiles">
          <span className="t-green">🧣<small>Blankets</small></span>
          <span className="t-blue">🧥<small>Jackets</small></span>
          <span className="t-amber">🍱<small>Food</small></span>
          <span className="t-violet">📚<small>Books</small></span>
          <span className="t-rose">🧸<small>Toys</small></span>
          <span className="t-teal">💊<small>Medicine</small></span>
        </div>
        <div className="lb-phone-shield">🛡 Privacy shield on — exact address accept pannina dhaan theriyum</div>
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
  ['Volunteer varalana enna aagum?', 'Check-in time kadandha pickup “Needs attention” aagum. One tap-la backup volunteer-ku offer pogum, pazhaya code revoke aagum. Shelter closing-ku munnadiye recover pannalam.'],
  ['Exact address yaarukum theriyuma?', 'Illa. Accept panna volunteer-ku mattum dhaan exact address theriyum, andha reveal audit-la record aagum. WhatsApp group-la address leak aagadhu.'],
  ['Evlo volunteers add pannalam?', 'Unlimited. Per-seat charge illa — ella backup volunteers-ayum add pannalam, adhaan missed pickup recovery-ku mukkiyam.'],
  ['Proof eppadi kedaikum?', 'Ovvoru handoff-kum code-free receipt, audit trail, CSV export. Double completion system-e block pannum — 1 / 1 dhaan.'],
  ['App install pannanuma?', 'Illa. Browser-laye open pannalam, phone-la work aagum. 1 minute-la workspace start pannalam.'],
];

export default function LandingPage({ onOpenPilot, onOpenVolunteer, onOpenDesk }) {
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
        <button type="button" className="lb-nav-cta" onClick={onOpenPilot}>Open your workspace</button>
      </header>

      <main id="top">
        <section className="lb-hero" aria-labelledby="lb-hero-headline">
          <div className="lb-hero-copy">
            <span className="lb-eyebrow">❄ Winter shelter dispatch · Tamil + English</span>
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
            <p className="lb-hero-note">✓ No install. No per-seat charge. Volunteer varalana, backup ready.</p>
            <button type="button" className="lb-volunteer-link" onClick={onOpenVolunteer}>
              Volunteer phone view paakanuma? →
            </button>
          </div>
          <HeroScene />
        </section>

        <section id="how-it-works" className="lb-section" aria-labelledby="how-heading">
          <div className="lb-section-head">
            <span className="lb-tag">How it works</span>
            <h2 id="how-heading">Missed pickup, <em>recovered</em> — moonu step dhaan.</h2>
          </div>
          <div className="lb-steps">
            <article><span className="lb-step-num">01</span><div className="lb-step-icon t-amber">⏰</div><h3>Spot the miss</h3><p>Volunteer check-in varalana, pickup straight-ah <strong>Needs attention</strong> — deadline countdown-oda, shelter closing-ku munnadiye theriyum.</p></article>
            <article><span className="lb-step-num">02</span><div className="lb-step-icon t-green">🤝</div><h3>One-tap backup</h3><p>Backup volunteer accept pannina mattum exact address theriyum. Pazhaya code appove revoke — yaarum double-claim panna mudiyadhu.</p></article>
            <article><span className="lb-step-num">03</span><div className="lb-step-icon t-teal">🧾</div><h3>Prove one handoff</h3><p>Completion <strong>1 / 1</strong> dhaan. Code-free receipt, audit trail, CSV — donor-kum shelter-kum proof ready.</p></article>
          </div>
        </section>

        <section id="categories" className="lb-section lb-section-cream" aria-labelledby="cat-heading">
          <div className="lb-section-head">
            <span className="lb-tag">Categories</span>
            <h2 id="cat-heading">Enna pickup irundhalum, <em>orey desk.</em></h2>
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
            <h2 id="why-heading">WhatsApp chaos-um illa. <em>Per-seat bill-um illa.</em></h2>
          </div>
          <div className="lb-compare">
            <article className="lb-compare-old"><h3>WhatsApp + Sheets</h3><ul><li>Exact address ellaarukum theriyum</li><li>Double-claim, yaar ponanga theriyadhu</li><li>Volunteer varalana pickup-e miss</li><li>Proof illa, receipt illa</li></ul></article>
            <article className="lb-compare-old"><h3>Big volunteer software</h3><ul><li>Per-seat charge — backup add panna bill</li><li>Setup + configuration kashtam</li><li>Reporting higher plan-la locked</li><li>English-only, field-ku heavy</li></ul></article>
            <article className="lb-compare-new"><span className="lb-compare-badge">Last Bundle</span><h3>Pickup-native, human-first</h3><ul><li>🛡 Privacy shield + audited reveal</li><li>🤝 One-tap backup, old code revoked</li><li>♡ Unlimited volunteers, 1-min start</li><li>🧾 Proof pack: receipt + audit + CSV</li></ul></article>
          </div>
        </section>

        <section id="privacy" className="lb-split" aria-labelledby="privacy-heading">
          <div>
            <span className="lb-tag">Privacy shield</span>
            <h2 id="privacy-heading">Address, <em>accept pannina dhaan.</em></h2>
            <p>Offer-la area hint mattum dhaan theriyum — “Anna Nagar pakkam, 12 blankets”. Exact veedu address accept panna volunteer-ku mattum, andha reveal audit-la record aagum. Donor privacy-um safe, volunteer safety-um safe.</p>
            <ul className="lb-checks"><li>✓ Area hint first, exact address later</li><li>✓ ADDRESS_REVEALED audit event</li><li>✓ WhatsApp share-la address varadhu</li></ul>
          </div>
          <div className="lb-shield-card" aria-hidden="true">
            <div className="lb-shield-row is-hidden"><span>👀 Offer view</span><strong>Anna Nagar pakkam · 12 blankets</strong><em>Exact address hidden 🛡</em></div>
            <div className="lb-shield-arrow">↓ accept pannina</div>
            <div className="lb-shield-row is-shown"><span>✅ Priya accepted</span><strong>Exact address + instructions</strong><em>Reveal audited · code issued</em></div>
          </div>
        </section>

        <section id="proof" className="lb-section lb-section-dark" aria-labelledby="proof-heading">
          <div className="lb-section-head is-light">
            <span className="lb-tag is-gold">Proof pack</span>
            <h2 id="proof-heading">Ovvoru handoff-kum <em>proof iruku.</em></h2>
            <p>Stale code reject, duplicate completion block — system-e <strong>1 / 1</strong> nu prove pannum. Receipt-la code-um illa, exact address-um illa.</p>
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
            <h2 id="faq-heading">Sandhegam iruka? <em>Idho answer.</em></h2>
          </div>
          <div className="lb-faq">
            {FAQS.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </section>

        <section className="lb-final">
          <LogoMark size={54} />
          <h2>Indha winter, <em>oru pickup-um miss aagadhu.</em></h2>
          <p>1 minute-la unga NGO workspace start pannunga. Ella volunteers-ayum add pannunga.</p>
          <button type="button" className="lb-btn-primary" onClick={onOpenPilot}>
            <span className="lb-btn-icon">▣</span>
            <span><small>Free web app</small><strong>Open your workspace</strong></span>
          </button>
        </section>
      </main>

      <footer className="lb-footer">
        <span className="lb-brand is-small"><LogoMark size={30} /><span>Last<em>Bundle</em></span></span>
        <span>Real NGO workspace · Demo-la synthetic data mattum · Tamil + English</span>
        <button type="button" onClick={onOpenVolunteer}>Volunteer phone →</button>
      </footer>
    </div>
  );
}
