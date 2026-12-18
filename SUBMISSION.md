# Last Bundle — WeMakeDevs Winter Hacks 2026 Submission & Demo Script

> **Hackathon Track:** WeMakeDevs Winter Hacks (AWS Builder Center · Winter / Festive Theme)  
> **Canonical Branches:** `feature/real-world-app` (real working app) & `main` ([last-bundle-aws-winter-hacks-2026](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026))  
> **Synthetic Data Disclosure:** Demo bundles, shelter labels, and sample volunteers are synthetic for hackathon demonstration. No real nonprofits, partner deployments, or personal records are claimed.

---

## Hackathon Writeup

### The Winter Moment We Solve
Tonight, a winter shelter is waiting for thermal blankets and coats before closing. Volunteer A claims the donation pickup, then misses the check-in deadline. In most community drives, coordinators scramble in a messaging thread—leaking the donor's street address to an entire volunteer chat and risking duplicate pickup completions if Volunteer A shows up late with an old code while a backup arrives with a new one.

### What Last Bundle Does
The submission is the real working app, not a separate demo build:
1. **Real NGO Workspace (`#app`)**: 1-minute onboarding (organisation, coordinator, city), unlimited volunteer roster with WhatsApp invites, real pickup creation across 8 aid categories, privacy shield (area hint + approximate map circle only until acceptance; exact address and exact pin unlock on accept, every reveal audited as `ADDRESS_REVEALED`), live countdown/at-risk desk, missed check-in prompt with one-tap backup and instant old-code revocation (`STALE_CODE`), single handoff verification (`1 / 1`, duplicates blocked), proof pack (receipt + CSV + audit), volunteer shifts, search/filter, optional hashed passcode device lock, and backup export/import with a clear exact-address warning. Clean English interface, phone-first.
2. **AWS Pilot Mode (`#pilot` + `#volunteer`)**: The same safety rules enforced server-side on AWS SAM Java 17 Lambda + API Gateway + DynamoDB conditional writes.
3. **Instant Winter Demo Mode (`#dispatch`)**: Synthetic-only showcase of missed check-in recovery; never touches real workspace data.

### Why It Beats Existing Tools
Volunteer platforms charge per seat (punishing adding backups), gate reporting behind tiers, and need configuration-heavy setup; WhatsApp groups leak exact addresses, double-claim, and lose missed check-ins. Last Bundle answers each drawback: unlimited volunteers, 1-minute start, privacy shield, one-tap backup, proof pack in the core, and a clean English interface. Full comparison: [docs/COMPETITOR_COMPARISON.md](docs/COMPETITOR_COMPARISON.md).

### Why AWS Fits Cleanly
Every pickup state transition is enforced on the backend via **AWS Lambda (Java 17)** + **Amazon API Gateway** + **Amazon DynamoDB conditional writes** (`attribute_not_exists(id)` or `rev = :prior`). Re-offering revokes old hashes atomically in one write, concurrent verifications cannot double-complete (`1 / 1`), active pickup codes (`SHA-256`) never leave volunteer scope until handoff, and the CloudFormation SAM template enables DynamoDB encryption, Point-in-Time Recovery, and CloudWatch monitoring within AWS Free Tier.

### Real-World Readiness & Next Steps
- **Included now:** Real workspace (onboarding, pickups, roster, shifts, lock, backup, filters), RBAC (`401`/`403`) on the pilot API, `ADDRESS_REVEALED` audit trail, volunteer deactivation/removal, secret-free CSV exports, and draft Privacy Policy / Terms ([docs/PRIVACY_AND_TERMS.md](docs/PRIVACY_AND_TERMS.md)).
- **Honest boundary:** The real workspace persists on one device (`localStorage`) today, with backend workspace-sync + health endpoints ready (`/api/workspace/pickups`, `/api/health`) but no per-NGO identity yet; it is not yet a live multi-device deployment, nothing is deployed to AWS, and no real NGO partnership is claimed. AWS deployment needs the owner's approval.
- **Next on AWS ([docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md)):** Multi-NGO tenant isolation via Amazon Cognito + event-driven offer/expiry alerts via Amazon EventBridge + SNS/SES.

---

## Timed Demo Pitch Script (2:30 — Under 3 Minutes)

- **0:00 – 0:20 · Winter Problem (Landing `/`)**
  > "A shelter waits for blankets before closing; the volunteer misses check-in. Coordinators drop the donor's address into a group chat — leaking it to everyone and risking duplicate handoffs. Last Bundle is the real app that fixes both."

- **0:20 – 0:50 · 1-Minute Onboarding + Pickup (`#app`)**
  > "Create your NGO workspace in one minute — no per-seat charge, unlimited volunteers. Add two volunteers, create a Blanket Bundle pickup: area hint public, exact address behind the privacy shield."

- **0:50 – 1:20 · Privacy Shield + Map + Accept (Volunteer view)**
  > "The volunteer sees only the area hint and an approximate circle on the map — no exact pin, no address. On accept, the pin, address and one-time code unlock, and ADDRESS_REVEALED is written to the audit trail."

- **1:20 – 1:55 · Missed Check-In → One-Tap Backup**
  > "Deadline passes, the desk prompts 'Volunteer didn\'t arrive'. One tap offers the backup and revokes the old code instantly. The old code now fails: STALE_CODE."

- **1:55 – 2:15 · Proof Pack + Shifts/Backup**
  > "Backup completes the handoff exactly once — 1/1, duplicates blocked. Proof pack: receipt, CSV, audit. Shifts, passcode lock, and private backup export keep the NGO running daily."

- **2:15 – 2:30 · AWS + Close**
  > "Server-side, AWS SAM, API Gateway, Java Lambda and DynamoDB conditional writes enforce the same rules atomically. Privacy tonight, scale tomorrow. Thank you!"
