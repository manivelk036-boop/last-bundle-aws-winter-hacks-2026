# Last Bundle — Market Requirements Document (MRD)

| Field | Detail |
|---|---|
| Product | **Last Bundle** — Citizen Report → Dispatch → Volunteer Delivery → Proof of Delivery |
| Tagline | One missed pickup. Not one missed winter. Ever. |
| Version | 1.0 — Winter Hacks 2026 submission build |
| Live app | https://manivelk036-boop.github.io/last-bundle-aws-winter-hacks-2026/ |
| Related docs | [PRD](PRD.md) · [Problem Statement](PROBLEM_STATEMENT.md) · [Competitor Comparison](COMPETITOR_COMPARISON.md) |

> Honesty note: this document describes market *patterns* and the gap
> Last Bundle targets. It quotes no competitor pricing figures, claims
> no real NGO/government partnership, and invents no market-size or
> adoption numbers. Pilot targets are labelled as targets.

---

## 1. Market Problem

Every winter, the intent to help is abundant — citizens report people
sleeping rough, shelters and helplines (e.g. Chennai's **1913**) exist,
NGOs and government teams distribute blankets, jackets, food, and
medicine through volunteers. What the market lacks is the **tracking
layer** between intention and outcome:

- A citizen reports; nobody can show them what happened next.
- Items are handed to volunteers; delivery to the intended person is
  assumed, never proven (no photo / geo-tag / beneficiary-code proof).
- Exact locations leak through WhatsApp groups; vulnerable people are
  exposed to anyone in the chat.
- A volunteer no-show silently kills a delivery; there is no backup
  recovery before the shelter or kitchen closes.
- The same handoff can be claimed or completed twice.
- Coordinators run the night on chats, calls, and spreadsheets, with no
  records a donor, NGO, or auditor can trust.

**The unfilled gap:** *Citizen Report → Govt/NGO Dispatch → Volunteer
Delivery → Proof of Delivery Tracking* as one end-to-end, privacy-safe
system. That gap is Last Bundle's market.

## 2. Target Segments

| Segment | Who | Pain today | What they buy/adopt |
|---|---|---|---|
| **NGOs & mutual-aid groups** | Small/medium teams running winter drives, night shelters, food/blanket distribution | Missed pickups, address leaks, no proof for donors, spreadsheet chaos | Coordinator desk, backup recovery, records + proof pack, unlimited volunteers |
| **Government / municipal teams** | Shelter/helpline programmes (e.g. 1913-style rescue, corporation shelters) | Reports without delivery proof; no transparent outcome data | Citizen-report intake, dispatch, proof-verified counts, auditable records (adoption conversation, not claimed integration) |
| **Citizens** | Anyone who sees a person who needs help | Reporting feels like shouting into a void; no tracking, no outcome | No-login report + tracking ID + status, emergency guidance |
| **Donors** | Individuals, shops, CSR givers of blankets/food/kits | No evidence their donation reached a person | Donation request + 4-step tracking + proof-backed receipt |
| **Volunteers** | Field volunteers, student groups | Unclear offers, exact addresses blasted to groups, no fair record of work | Approximate area first, exact pin after accept, permanent order history |

**Beachhead:** one NGO / mutual-aid group running real winter nights in
one city (Chennai-first), proving report → proof on the ground before
any wider rollout.

## 3. Competitor Analysis

| Alternative | What it does well | Drawback for this job | Last Bundle answer |
|---|---|---|---|
| **WhatsApp groups + Google Sheets** | Everyone already has it; zero setup | Exact addresses leaked to whole groups; offers buried in chat; double-claims; records lost; no proof | WhatsApp stays the invite channel with address-free share text; claims, privacy shield, and proof live in Last Bundle |
| **Volunteer management systems (VMS)** | Mature rosters/scheduling for large organisations | Per-seat pricing punishes including volunteers; reporting/audit gated behind tiers; heavy setup and onboarding fees; event-shift grids, not deadline recovery | Unlimited volunteers, safety/proof in core, 1-minute start, deadline-first at-risk desk |
| **Signup tools** | Simple slot signups | No dispatch, no missed-check-in recovery, no address privacy, no delivery proof | Missed check-in → code revoked → one-tap backup is the headline flow |
| **Donor-CRM volunteer add-ons** | Fundraising pipelines | Volunteers are an afterthought; pickup logistics don't exist; dense legacy UX field teams avoid | Pickup-native model; clean English, phone-first, big touch targets |
| **Helplines & shelters (e.g. 1913)** | Trusted intake and beds; real rescue capacity | No citizen-to-delivery proof tracking; citizens/donors can't follow the outcome | Tracking layer they can adopt: report ID, dispatch, proof-verified transparency counts |

Detail: [COMPETITOR_COMPARISON.md](COMPETITOR_COMPARISON.md) — 13
drawbacks, each mapped to a shipped answer.

## 4. The Gap (Why Now)

- **Proof is the missing product.** Intake (helplines) and supply
  (donations) exist; verified delivery does not.
- **Privacy is now expected.** Sharing a vulnerable person's exact
  location in a group chat is a liability, not a workflow.
- **Small teams are priced out** of enterprise VMS by per-seat models,
  yet they run most winter-night distribution.
- **Free-tier cloud makes it viable:** Lambda + DynamoDB + API Gateway
  at pilot scale targets ~₹0/month, so safety tooling no longer needs
  enterprise budgets.
- **Phones are already in every volunteer's pocket** — a PWA with OTP
  login needs no app-store install or training manual.

## 5. Positioning

**For** NGO coordinators and citizen reporters who need winter help to
actually reach the person it was meant for, **Last Bundle** is the
pickup-recovery and proof-of-delivery app that **tracks a citizen
report to a proven delivery — without leaking exact locations, losing
missed pickups, or completing a handoff twice.**

Unlike WhatsApp + Sheets, it is a system of record with a privacy
shield and proof pack. Unlike enterprise VMS, it starts in one minute,
includes unlimited volunteers, and never gates safety behind a tier.
Unlike helplines alone, it closes the loop with tracking and proof.

**Message pillars:** Privacy shield · Missed-pickup recovery · Proof
for every handoff · Unlimited volunteers · Records you can hand to an
auditor.

## 6. Pricing Requirements

- **Free at pilot scale.** Frontend on GitHub Pages; AWS backend on
  free tier (~₹0/month target) with a budget alarm set before deploy.
- **Never per-seat.** Charging per volunteer punishes exactly the
  behaviour the product needs (more backups, bigger rosters).
- **Never gate safety/proof.** Address redaction, audit, stale-code
  rejection, single-completion, receipts, and records are core for
  every workspace.
- **Future pricing (only after pilot proof):** optional paid support /
  multi-city / reporting add-ons for larger organisations — decided
  with pilot data, not before. No pricing is charged or promised today.

## 7. Go-To-Market

1. **Hackathon proof (now):** Winter Hacks submission — live app, repo,
   2:50 demo video, animated README, PRD/MRD/problem statement.
2. **AWS deploy at submission time** (owner-approved): budget alarm,
   SAM deploy, Cognito + SES/SNS OTP, cross-phone sync.
3. **One-NGO pilot:** a single NGO/mutual-aid group, real winter nights,
   coordinator + volunteers onboarded in person, weekly feedback,
   measure report→proof times and recovered pickups.
4. **Citizen surface:** shareable report link/QR for the pilot area;
   transparency dashboard as the public trust page.
5. **Shelter/helpline conversations:** present pilot proof data as an
   adoptable tracking layer — no integration claimed before agreement.
6. **Open wider:** public onboarding for NGOs, multi-NGO isolation,
   notifications, then city-by-city expansion.

**Channels:** NGO/student volunteer communities, hackathon visibility,
citizen report link sharing, donor proof receipts as organic proof.

## 8. Market Requirements (What the Market Needs From the Product)

| ID | Requirement | Segment |
|---|---|---|
| MR-1 | Report in under a minute, no login, tracking ID issued | Citizen |
| MR-2 | Exact location hidden until volunteer accepts; reveal audited | NGO, volunteer, person in need |
| MR-3 | Missed pickup recoverable in one tap before closing | NGO coordinator |
| MR-4 | Delivery proof (geo + photo/code + time) on every completion | NGO, donor, government |
| MR-5 | Public transparency counts with zero personal/location exposure | Citizen, donor, government |
| MR-6 | Unlimited volunteers; no per-seat charge; safety never tier-gated | NGO |
| MR-7 | One-minute onboarding; clean English; phone-first PWA | NGO, volunteer |
| MR-8 | Permanent, exportable records for donors/auditors | NGO, government |
| MR-9 | Role-scoped access (coordinator/volunteer/donor) with OTP login | All |
| MR-10 | Pilot running cost ~₹0/month on free-tier cloud | NGO |

## 9. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| No pilot NGO yet — product unproven in the field | Adoption claims would be hollow | Say so plainly; beachhead is one pilot; measure before scaling claims |
| Single-device data until AWS deploy | No cross-phone sync; browser clear can lose data | Backup export/import + records export today; deploy at submission time with budget alarm |
| Demo OTP mistaken for real OTP | Trust damage | Labelled demo banner everywhere; real SES/SNS only after deploy |
| Privacy incident via photo/location misuse | Harm to vulnerable people | Need-to-know reveal, audit trail, public counts only, photo optional, records exclude exact address/code |
| Volunteer adoption friction | Fallback to WhatsApp chaos | WhatsApp invite/share built in; one-thumb volunteer view; no install (PWA) |
| Government/helpline adoption is slow | Long sales/approval cycles | Start with NGO pilot proof; position as adoptable layer, never claim integration early |
| Cloud cost surprise | Small NGO budget shock | Free-tier design, budget alarm first, owner approval before deploy/spend |
| Double-claim / stale-code disputes | Donor trust loss | Atomic 1/1 completion, stale-code rejection, per-pickup audit — tested (78/78 UI, 41/41 backend) |

## 10. Success Criteria (Market)

**Pilot targets — to be measured, not claimed:**
- One NGO completes a winter season pilot on Last Bundle.
- Majority of completed deliveries carry Proof Verified.
- Missed pickups recovered by backup before closing, measured weekly.
- Zero exact-address leaks and zero double-completions.
- Coordinator reports time saved vs WhatsApp + Sheets.

**Today (verified):** live app on GitHub Pages, full citizen→proof
cycle working, UI tests 78/78, backend tests 41/41, animated README,
complete problem statement, PRD + MRD published in-repo.
