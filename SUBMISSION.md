# Last Bundle — WeMakeDevs Winter Hacks 2026 Submission & Demo Script

> **Hackathon:** WeMakeDevs Winter Hacks (AWS Builder Center · Winter / Festive Theme)
> **Live app:** https://manivelk036-boop.github.io/last-bundle-aws-winter-hacks-2026/
> **Repo:** https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026 (real app on `feature/real-world-app`)
> **Synthetic data disclosure:** Demo bundles, shelter labels, sample volunteers, and sample records are synthetic and labelled. No real nonprofits, partner deployments, or personal records are claimed.

---

## Hackathon writeup

### The winter moment we solve
Tonight, a winter shelter is waiting for thermal blankets and coats before closing. Volunteer A claims the donation pickup, then misses the check-in deadline. In most community drives, coordinators scramble in a messaging thread — leaking the donor's street address to an entire volunteer chat, risking duplicate completions if Volunteer A shows up late with an old code while a backup arrives with a new one, and losing every record of what happened into chat history.

### What Last Bundle does — the submission is the real app
The live link above is the actual product, not a demo build:

1. **Role OTP login (`#login`)** — Coordinator, Volunteer, and Donor each get their own login and home. Gmail-style OTP: email/phone → Send OTP → 6-digit code. Demo mode shows the code in a labelled banner; production sends it via Amazon SES/SNS from the backend `OtpService` (hashed storage, 5-minute expiry, attempt limit, single use).
2. **Coordinator desk (`#app`)** — 1-minute NGO onboarding, unlimited volunteer roster with WhatsApp invites, real pickup creation across 8 aid categories, live countdown/at-risk desk, missed check-in prompt with one-tap backup and instant old-code revocation (`STALE_CODE`), volunteer shifts, search/filter, passcode device lock, backup export/import.
3. **Privacy shield + live maps** — volunteers see only an area hint and an approximate circle on OpenStreetMap (Satellite and Google Map toggles included) until they accept; exact pin, address, and one-time code unlock on accept, and every reveal is audited (`ADDRESS_REVEALED`). Exact coordinates never appear in share text, CSV, receipts, or records.
4. **Volunteer & donor homes** — volunteers manage offers and see their full order history; donors request pickups and track them in 4 steps. Role access is enforced in the backend: coordinator full, volunteer assigned-only, donor own donations only, cross-workspace always denied.
5. **Records database** — every order event (created, offered, accepted, declined, missed, revealed, completed `1/1`) is a permanent record in a structured IndexedDB database today, with a coordinator Records page (search, filter, volunteer-wise summary, CSV/JSON export) and append-only backend sync to DynamoDB on deployment. A backup completing a pickup never erases the first volunteer's missed history.
6. **Citizen Report → Dispatch → Proof of Delivery (`#report` / `#track` / `#transparency`)** — Chennai has the 1913 shelter helpline and shelters, but no end-to-end proof that items reached the person. Any citizen reports someone who needs help (map pin, need category, private landmark, optional photo, no login) and gets a tracking ID. The coordinator's inbox dispatches it as a pickup to a volunteer (privacy shield intact, beneficiary code issued). Delivery completion captures geo-tag + photo and/or beneficiary code with timestamp — geo-tag plus photo/code is **proof verified**. A public transparency dashboard shows reported → dispatched → delivered → proof-verified counts with no exact address/pin/photo/contact. Emergency guidance (1913) is shown on the report page; no government integration is claimed.
7. **Proof pack** — code-free receipt, CSV, and audit trail in the core product. Single handoff verification completes exactly once; duplicates are blocked.

### Why it beats existing tools
Volunteer platforms charge per seat (punishing adding backups), gate reporting behind tiers, and need configuration-heavy setup; WhatsApp groups leak exact addresses, double-claim, and lose missed check-ins with no records. Last Bundle answers each drawback: unlimited volunteers, 1-minute start, privacy shield, one-tap backup, role OTP login, records database, proof pack in the core, clean English phone-first UI. Full comparison: [docs/COMPETITOR_COMPARISON.md](docs/COMPETITOR_COMPARISON.md).

### Why AWS fits cleanly
Every pickup state transition is enforced server-side via **AWS Lambda (Java 17)** + **Amazon API Gateway** + **Amazon DynamoDB conditional writes** (`attribute_not_exists(id)` or `rev = :prior`): re-offering revokes old code hashes atomically, concurrent verifications cannot double-complete, and pickup codes (SHA-256) never leave volunteer scope until handoff. The SAM template enables DynamoDB encryption, Point-in-Time Recovery, and CloudWatch monitoring, and the whole stack fits the **AWS Free Tier** at pilot scale (Lambda 1M requests/month, DynamoDB 25 GB, Cognito thousands of users, API Gateway 1M calls in year one) — expected cost ~₹0/month, with a budget alarm set before deploy.

### Verification
- **UI tests 78/78 pass**, production build clean.
- **Backend tests 41/41 pass** (pilot workflow, map privacy, role access, OTP, records sync, stale/duplicate rejection).

### Honest boundary & next steps
Live today: the full frontend on GitHub Pages with an on-device IndexedDB records database. The AWS backend is built and tested but **not yet deployed** — deployment (with budget alarm first) happens at submission time with the owner's approval, turning on DynamoDB sync across phones, Cognito accounts, and real OTP email via SES. No real NGO partnership is claimed; the post-hackathon step is a pilot with one NGO/mutual-aid group. Production design: [docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md), [docs/ROLES_AND_DATABASE.md](docs/ROLES_AND_DATABASE.md).

---

## Timed demo script (2:30 — under 3 minutes)

Record on the live link. Use demo logins (labelled) and synthetic sample data only; keep real passcodes off screen.

> **Demo video status (checked 2026-12-19):** a captioned 2:30 cut following this exact script, with sample data labelled in-video, is prepared (`docs/demo/last-bundle-demo.mp4` + `poster.jpg`; see [docs/demo/README.md](docs/demo/README.md)). The video file itself still needs uploading/hosting and its public link added here before final submission — do not submit a link that does not resolve.

Each scene below lists the exact on-screen navigation (verified against the current app) so the recording never hunts for a button:

- **0:00 – 0:20 · Winter problem (landing `/`)**
  > "A shelter waits for blankets before closing; the volunteer misses check-in. Coordinators drop the donor's address into a group chat — leaking it to everyone, risking duplicate handoffs, and losing every record. Last Bundle is the real app that fixes all three. This is the live product."

- **0:20 – 0:45 · Role OTP login (`#login`)**
  - On screen: role tabs (Coordinator / Volunteer / Donor) → contact → **Send OTP** → 6-digit code from the labelled demo banner. (Faster alternative if timing slips: the "Try a demo account" chips at the bottom of the login card.)
  > "Three roles, three logins. Coordinator, Volunteer, Donor — Gmail-style OTP: email, Send OTP, six-digit code. Demo mode shows the code here; in production Amazon SES emails it. Logging in as the coordinator."

- **0:45 – 1:10 · Desk + pickup + map privacy (`#app`)**
  - On screen: **Coordinator desk** tab → create the pickup → switch to the **Volunteer view** tab and select the volunteer to show the area-only offer and approximate map circle.
  > "One-minute workspace, unlimited volunteers, no per-seat charge. Create a Blanket Bundle pickup with a map pin — area hint public, exact address and pin behind the privacy shield. The volunteer sees only this approximate circle on the live map."

- **1:10 – 1:40 · Accept, reveal, missed check-in → backup**
  - On screen: accept in **Volunteer view** (exact pin/address/code unlock) → back on **Coordinator desk**, use **"Volunteer didn't arrive — ready a backup"** / **One-tap backup** in the at-risk list.
  > "On accept, the exact pin, address and one-time code unlock, and ADDRESS_REVEALED is audited. But this volunteer misses check-in — the desk prompts me, one tap offers the backup and revokes the old code instantly. The old code now fails: STALE_CODE."

- **1:40 – 2:05 · Single handoff + records + proof**
  - On screen: complete the handoff, then scroll the **Coordinator desk** to **"🗄️ Records — order database"** (search/filter, volunteer summary, **Export records CSV**). Records contain no exact addresses or pickup codes.
  > "The backup completes exactly once — 1/1, duplicates blocked. And nothing is lost: the Records database keeps every event — offered, missed, revealed, completed — per volunteer, exportable to CSV. Receipt and audit complete the proof pack."

- **2:05 – 2:30 · AWS + close**
  > "Server-side, AWS SAM, API Gateway, Java Lambda and DynamoDB conditional writes enforce the same rules atomically — inside the Free Tier, with Cognito and SES ready at deploy. Privacy tonight, records forever, scale tomorrow. Thank you!"
