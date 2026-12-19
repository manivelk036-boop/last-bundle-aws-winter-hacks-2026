# Last Bundle — Product Requirements Document (PRD)

| Field | Detail |
|---|---|
| Product | **Last Bundle** — Citizen Report → Dispatch → Volunteer Delivery → Proof of Delivery |
| Tagline | One missed pickup. Not one missed winter. Ever. |
| Version | 1.0 — Winter Hacks 2026 submission build |
| Live app | https://manivelk036-boop.github.io/last-bundle-aws-winter-hacks-2026/ |
| Repository | https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026 |
| Related docs | [Problem Statement](PROBLEM_STATEMENT.md) · [MRD](MRD.md) · [Competitor Comparison](COMPETITOR_COMPARISON.md) · [Roles & Database](ROLES_AND_DATABASE.md) · [Map & API](MAP_AND_API.md) |

---

## 1. Overview

Last Bundle helps NGO pickup coordinators and field volunteers recover
missed winter supply pickups before closing — without leaking exact
pickup addresses in group chats and without double-completing handoffs.

It closes the full cycle that today has no owner:

**Citizen Report → Coordinator Dispatch → Volunteer Delivery → Proof of
Delivery (photo + geo-tag + beneficiary code) → Transparency**

The hackathon submission *is* the real working app: a phone-first PWA
with role OTP logins, a coordinator desk, volunteer and donor homes, a
citizen report flow, a privacy-shield map, a records database, and a
tested AWS backend (Java Lambda + API Gateway + DynamoDB) ready to
deploy on the free tier at submission time.

## 2. Problem

Winter nights in Chennai and cities across India: people sleep on
roadsides, bus stands, and near shelters. Citizens call helplines such
as **1913**; shelters exist; NGOs and government teams hand blankets,
jackets, food, and medicine to volunteers. But nobody can prove the
item reached the exact person it was meant for. In detail:

1. **No proof of delivery** — no photo / geo-tag / beneficiary-code
   confirmation that government or NGO items reached the intended person.
2. **No tracking** — citizens get no tracking ID or status; donors never
   learn the outcome.
3. **Address leakage** — exact addresses and landmarks are forwarded in
   WhatsApp groups to everyone, forever.
4. **Missed pickups die silently** — a volunteer no-show kills the
   delivery; there is no backup recovery before closing.
5. **Double claims** — two volunteers can complete the same handoff;
   stale codes keep working after reassignment.
6. **Coordinator chaos** — WhatsApp + spreadsheets + phone calls; no
   deadline-first view of what must move tonight.
7. **No records** — order history, missed check-ins, and address-reveal
   events are lost when chats are cleared.
8. **No role safety** — coordinator, volunteer, donor, and citizen all
   share the same chat with the same visibility.

Full analysis: [PROBLEM_STATEMENT.md](PROBLEM_STATEMENT.md).

## 3. Goals and Non-Goals

### Goals
- **G1.** Every citizen report becomes a trackable delivery with a
  tracking ID and a visible status.
- **G2.** Exact location is need-to-know: approximate area before a
  volunteer accepts, exact pin/address only after acceptance, every
  reveal audit-logged.
- **G3.** A missed check-in is recoverable in one tap (backup offer,
  old code revoked, stale code rejected).
- **G4.** A handoff completes exactly once (`1 / 1`); duplicate
  completion is blocked.
- **G5.** Delivery proof = geo-tag + timestamp + photo and/or
  beneficiary code, stored in a permanent records database.
- **G6.** A new NGO starts in one minute, with unlimited volunteers and
  no per-seat charge; safety and proof are core, never paid tiers.
- **G7.** Public transparency shows counts only — never exact address,
  pin, photo, or contact details.

### Non-Goals
- Not a donor CRM or fundraising pipeline.
- Not a chat app (WhatsApp stays the invite channel; Last Bundle is the
  system of record).
- Not a replacement for helplines/shelters (e.g. 1913) — it is the
  tracking layer they and NGOs can adopt.
- No claim of government/1913 integration, real NGO partnership, or
  field validation until a pilot actually happens.

## 4. Personas

| Persona | Who they are | What they need |
|---|---|---|
| **Citizen reporter** | Sees a person who needs help on the roadside | Report in under a minute, no login, get a tracking ID, see the outcome |
| **Coordinator (Meena)** | Runs an NGO/shelter desk on winter nights | Deadline-first desk, one-tap dispatch and backup, proof for donors/auditors |
| **Volunteer (Priya)** | Field volunteer with a phone | Clear offers, approximate area first, exact pin after accept, fair work history |
| **Donor (Arun)** | Gives blankets/food/items | Request a pickup, track it, receive proof it reached someone |
| **Person in need** | Roadside/shelter resident | Receive the item tonight, with dignity and privacy — never exposed publicly |

Demo accounts (Meena / Priya / Arun) are synthetic and labelled as demo.

## 5. User Stories

**Citizen**
- As a citizen, I report a person who needs a blanket with a map pin and
  private landmark, so help can find them without exposing them publicly.
- As a citizen, I track my report (Reported → Dispatched → Delivered →
  Proof Verified) with my tracking ID.

**Coordinator**
- As a coordinator, I see citizen reports in an inbox and dispatch one
  to a volunteer in one tap.
- As a coordinator, I see at-risk pickups sorted by deadline with
  countdowns, so nothing dies at closing unnoticed.
- As a coordinator, when a volunteer doesn't arrive, I offer the pickup
  to a backup in one tap and the old code stops working.
- As a coordinator, I export code-free, address-free records/receipts
  (CSV/JSON) for donors and auditors.

**Volunteer**
- As a volunteer, I see only an approximate area circle before accepting,
  and the exact pin, address, instructions, and directions after.
- As a volunteer, I complete delivery with geo-tag, photo, and the
  beneficiary code, so my work is proven.
- As a volunteer, my order history (offered/accepted/declined/missed/
  completed) is kept fairly, even if a backup finishes my missed pickup.

**Donor**
- As a donor, I request a donation pickup and track it in four steps.
- As a donor, I never see pickup codes or other people's addresses.

## 6. Features (Shipped in the Live App)

### 6.1 Citizen Report (`#report`, `#track`)
- No-login report: need category (blanket, food, shelter, medical,
  hygiene), area, private landmark, map pin, description, optional photo.
- Tracking ID `LB-XXXXXX`; status tracking Reported → Dispatched →
  Delivered → Proof Verified.
- Emergency guidance on-page: call **1913** for immediate rescue.

### 6.2 Coordinator Desk (`#app`)
- NGO onboarding (organisation, coordinator, city) in one minute;
  workspace code for volunteers/donors to join.
- Citizen-report inbox → one-tap pickup creation + volunteer assignment;
  4-digit beneficiary code generated per dispatch.
- Pickup creation across 8 aid categories + Volunteer Shifts: items,
  quantity/unit, area hint, private exact address, instructions,
  needed-by, deadline, map pin picker with place search.
- At-risk strip sorted by deadline, live countdowns, overdue highlight,
  "Volunteer didn't arrive" prompt when check-in time passes.
- Volunteer roster (add/remove, duplicate/busy guards), WhatsApp-ready
  invite and address-free share copy.
- Search/filter/sort, backup export/import, optional workspace passcode.

### 6.3 Privacy-Shield Map
- Live OpenStreetMap by default (free, no API key), Satellite and Google
  Map embed toggles, Nominatim place search, locate, expand, legend.
- Before accept: approximate area circle only; exact coordinates are
  structurally absent from the offer view and share text.
- After accept: exact pin + address + Google Maps directions;
  `ADDRESS_REVEALED` audit event written.

### 6.4 Safe Handoff
- Atomic single completion (`1 / 1`); duplicate completion blocked
  (`409 ALREADY_COMPLETED` in the backend design).
- Missed check-in revokes the old code; stale code rejected
  (`409 STALE_CODE`); same volunteer cannot be re-offered their own
  missed pickup.

### 6.5 Proof of Delivery + Proof Pack
- Completion captures geo-tag with accuracy, timestamp, optional photo,
  and beneficiary code. Geo + photo/code ⇒ **Proof Verified**.
- Per-pickup audit trail, code-free and exact-address-free receipt,
  CSV export.

### 6.6 Records Database
- Structured on-device database (IndexedDB, localStorage fallback):
  users, workspaces, orders, volunteers, donations, shifts, audit,
  receipts, records.
- Every order event is a permanent record with timestamp and status
  history; records never contain exact address or pickup code.
- Records page: search, status filter, volunteer-wise summary
  (offered/accepted/declined/missed/completed), CSV + JSON export, print.
- Volunteer "My order history" and donor "My donation history".
- Offline sync queue to the backend records API (whitelisted fields only).

### 6.7 Role OTP Login (`#login`)
- Coordinator / Volunteer / Donor role picker with plain-English job
  descriptions; split-screen login, email/phone → 6-box OTP → profile.
- Demo quick-login labelled "Demo"; demo code shown in a labelled banner
  until AWS SES/SNS deployment.
- Role-scoped access enforced in the backend design: coordinator full,
  volunteer assigned-only (exact address after accept), donor own
  donations only, cross-workspace always denied.

### 6.8 Transparency Dashboard (`#transparency`)
- Public counts only: reported / dispatched / delivered / proof
  verified. No exact address, pin, photo, or contact is public —
  covered by tests.

### 6.9 Platform
- Installable PWA (offline shell only; no private data cached),
  mobile-first, clean English UI, Plus Jakarta Sans.
- Demo mode (`#dispatch`) with clearly labelled synthetic data and an
  in-browser demo engine so the full script works on the live link.
- Backend: Java Lambda + API Gateway + DynamoDB (SAM), conditional
  writes, coordinate redaction, OTP hashing (salted SHA-256, 5-minute
  expiry, attempt lock), records sync, Cognito-ready authorizer design.

## 7. Functional Requirements

| ID | Requirement |
|---|---|
| FR-1 | Citizen can submit a report without login and receive a tracking ID |
| FR-2 | Citizen can track report status by tracking ID |
| FR-3 | Coordinator can convert a report into a pickup and assign a volunteer in one tap |
| FR-4 | Volunteer offer view must not contain exact address, exact coordinates, or pickup code |
| FR-5 | Accepting a pickup reveals exact pin/address/code and writes an `ADDRESS_REVEALED` audit event |
| FR-6 | Missed check-in revokes the active code and enables one-tap backup offer |
| FR-7 | Stale code completion is rejected; duplicate completion is rejected; completion shows `1 / 1` |
| FR-8 | Delivery completion captures geo-tag + timestamp, and photo and/or beneficiary code for Proof Verified |
| FR-9 | Every order event is stored as a permanent record without exact address or code |
| FR-10 | Records are searchable/filterable and exportable as CSV/JSON without exact address or code |
| FR-11 | Role logins scope access: coordinator full, volunteer assigned-only, donor own-only |
| FR-12 | Transparency page exposes aggregate counts only |
| FR-13 | Workspace backup export/import validates data and warns it may contain exact addresses |
| FR-14 | Demo/sample data is always labelled; demo OTP is never presented as real email/SMS |

## 8. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Privacy | Need-to-know location; public surfaces carry no exact address/pin/photo/contact; share text address-free by construction |
| Safety | Atomic handoff via DynamoDB conditional writes in the backend; single active code per pickup |
| Performance | Phone-first; map lazy-loaded; usable on low-end Android and slow networks; PWA offline shell |
| Accessibility | Large touch targets (≥48px on key controls), labelled inputs/buttons, keyboard-scrollable tables, reduced-motion support |
| Language | Clean English UI (no Tanglish in product), plain words for field actions |
| Cost | Free-tier AWS at pilot scale (~₹0/month target); budget alarm before deploy; no per-seat pricing |
| Reliability | Offline-tolerant records queue with retry; honest Local/Connected sync state — never faked |
| Security | OTP codes hashed, expiring, single-use, attempt-limited; passcode is a device lock only, labelled as such |

## 9. Success Metrics

**Product (pilot targets, to be measured — not claimed yet):**
- Report → dispatch time; dispatch → delivery time.
- Missed pickups recovered by backup before closing (%).
- Deliveries with Proof Verified (% of completed).
- Double-completion incidents: **0**.
- Exact-address leaks in share/public surfaces: **0**.
- Coordinator time saved vs WhatsApp + Sheets (pilot interview).

**Quality (measured today):**
- UI tests **78/78 pass**; backend tests **41/41 pass**.
- Live app loads on GitHub Pages; demo script runs end-to-end in-browser.

## 10. Roadmap

1. **Submit** — Winter Hacks submission (repo + writeup + 2:50 demo video).
2. **AWS deploy (submission time, owner-approved)** — budget alarm first,
   SAM deploy, Cognito logins, SES/SNS real OTP, cross-phone sync.
3. **NGO pilot** — one NGO/mutual-aid group, real winter nights,
   feedback loop, records/reporting for their donors.
4. **Citizen scale** — helpline/shelter adoption conversations,
   notifications (EventBridge/SNS), multi-NGO tenant isolation.
5. **Open wider** — public onboarding, pricing only if it never gates
   safety/proof or charges per volunteer seat.

## 11. Honest Boundaries

- **Live today:** full frontend on GitHub Pages; data is on-device
  (IndexedDB/localStorage). Clearing browser data without a backup
  export loses it. There is no cross-phone sync yet.
- **Not yet deployed:** AWS backend is built and tested but not
  deployed; deployment happens at submission time with the owner's
  approval. Until then OTP is demo-shown, not emailed/texted.
- **No fake claims:** demo bundles, shelters, volunteers, and records
  are synthetic and labelled. No real NGO partnership, government/1913
  integration, field validation, or public adoption is claimed.
- Invite is manual WhatsApp copy-paste; no WhatsApp API or push
  notifications yet.
