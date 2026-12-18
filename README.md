# Last Bundle — Winter Aid Dispatch & Verifiable Single-Handoff Platform

**Tech Sparks · WeMakeDevs Winter Hacks 2026 (AWS Builder Center)**

> **One winter moment:** A night shelter is waiting for blankets before closing tonight. When an assigned volunteer misses check-in, most volunteer hubs scramble in group chats—leaking donor street addresses to everyone and risking duplicate handoffs when two responders act on old and replacement pickup codes. **Last Bundle** stops address leaks before acceptance, finds a cutoff-eligible backup, and proves one handoff in Amazon DynamoDB.

---

## Problem
Winter mutual-aid drives fail most often in the final hour before shelter closing:
- **Stranded supplies at cutoff:** If Volunteer A misses check-in (`CHECKIN_MISSED`), coordinators need to see immediately which backup can still reach the donor before closing.
- **Address privacy leak:** Sharing pickup street addresses and codes in group chats exposes donors' locations to uninvolved volunteers.
- **Double-completion race conditions:** Once a pickup is reassigned, stale codes and duplicate completion requests can double-count or misroute a single bundle.

## Solution & Target Users
- **NGO Coordinators (`#pilot`)**: Start from a clean empty workspace (`0` volunteers, `0` pickups, `0` shifts), onboard/remove volunteers, create pickups across 8 categories with hidden donor addresses and handoff instructions, view backups ranked against cutoff, audit every `ADDRESS_REVEALED` and `COMPLETED` transition, export CSV/JSON, and verify completion once (`1 / 1`).
- **Field Volunteers (`#volunteer`)**: Sign in on mobile (`390px`), manage availability, inspect zone hints (`areaHint`) on pending offers without seeing street addresses, unlock exact pickup address/instructions and a single-use code (`P-...`) only after accepting, check in, and track community shifts.
- **Hackathon Evaluators (`#dispatch`)**: Test an isolated **Demo Mode** pre-loaded with synthetic winter items (`Blanket Bundle`, `Insulated Winter Jackets`, `Cold-Weather Winter Kit`) and `12s` check-in/offer replay controls without affecting any Pilot data.

---

## Key Features
1. **Need-to-Know Address + Map Pin Redaction & Reveal Auditing**
   - Unassigned and pending offers return `addressVisible: false` and `pickupAddress: null` from the Lambda API. The exact map pin is gated identically: `latitude`/`longitude` are `null` pre-accept, and the map instead gets an `approximate` area (point snapped to a ~0.005° grid + `radiusMeters: 500`, `coordinatesApproximate: true`) to draw as a circle.
   - Accepting an offer (`POST /api/pilot/volunteer/pickups/{id}/accept`) reveals the address, exact pin, and instructions only to the assigned volunteer and writes an immutable `ADDRESS_REVEALED` event to the DynamoDB audit log. Completed or missed pickups clear volunteer address/pin visibility again. Exact coordinates never appear in CSV, share text, or receipts. See [docs/MAP_AND_API.md](docs/MAP_AND_API.md).
2. **Atomic Single-Handoff Verification (`200` vs `409`)**
   - Every transition uses a DynamoDB conditional `PutItem` (`attribute_not_exists(id)` or `rev = :prior`).
   - Re-offering a missed pickup atomically stores a revoked hash (`409 STALE_CODE`). Racing the active code twice writes exactly **one `200 COMPLETED`** (`1 / 1`) and rejects the duplicate with **`409 ALREADY_COMPLETED`**.
   - Single-use pickup codes (`P-...`) are hashed via `SHA-256` and never exposed in coordinator GETs, CSV exports, JSON exports, receipts, or audit logs.
3. **Deadline-Aware Backup Ranking & Risk Signals**
   - Excludes busy or late backups against cutoff time and active assignment conflicts.
   - Separates pickup workflow status (`Ready`, `Awaiting acceptance`, `Needs attention`, `Completed`) from pickup risk (`High risk`, `Medium risk`, `Low risk`).
4. **8 Aid Categories + Volunteer Shifts**
   - Categories: `Winter Essentials`, `Food Kits`, `Hygiene Kits`, `School Supplies`, `Clothing Kits`, `Household Essentials`, `Baby Essentials`, `Disaster Relief Kits`.
   - Separate **Volunteer Shifts** (`Tutoring`, `Elderly Visits`, `Community Clean-up`) never issue pickup codes and never appear in pickup CSV exports.
5. **Privacy, Export & Workspace Deletion Controls**
   - Coordinator-authenticated history CSV (`/api/pilot/history.csv`), secret-free workspace JSON export (`/api/pilot/export`), volunteer removal, and passcode-confirmed workspace deletion (`/api/pilot/workspace/delete`). See [docs/PRIVACY_AND_TERMS.md](docs/PRIVACY_AND_TERMS.md).

---

## Real-World Use (Phase 1 — Working App, Not Just a Demo)

Last Bundle now opens as a **real working workspace** for an NGO, with the
scripted winter demo kept separate and clearly labelled:

- **NGO onboarding (`#app`)**: Create a workspace with organisation name,
  coordinator name, and city/area in about a minute. Returning coordinators
  on the same device go straight to their desk; the workspace can be reset
  or deleted from the desk footer.
- **Real pickup creation**: Create pickups across the 8 aid categories with
  items, quantity, an area hint volunteers see first, the exact pickup
  address kept private, optional instructions, who it is needed by, and a
  deadline. An empty desk shows a clear first-pickup call to action.
- **Volunteer roster & invites**: Add/remove volunteers (phone optional) and
  copy a WhatsApp-ready invite message naming your organisation.
- **Same safety rules as the pilot**: exact address and instructions stay
  hidden until a volunteer accepts, every reveal is written to the audit
  trail (`ADDRESS_REVEALED`), a missed check-in revokes the old code
  (`STALE_CODE`), handoff verification completes exactly once (`1 / 1`,
  duplicates blocked), and receipts/CSV stay code-free and
  exact-address-free.
- **Volunteer Shifts**: Create packing/delivery/shelter shifts with role,
  date/time, area, and slots; assign/unassign roster volunteers and
  complete, cancel, or reopen shifts — persisted with the workspace.
- **Map with privacy shield**: Pickups can carry a map pin; volunteers see an approximate-area circle before accepting and the exact pin (with directions) only after. Map toggle: OpenStreetMap (default, free/no key) | Satellite | Google Map (free embed iframe, no API key/billing; approximate point pre-accept, exact only after; embed shows one Google marker, no custom pins/circle). The backend sync endpoints (`GET /api/health`, `POST`/`GET /api/workspace/pickups`) store the workspace list server-side and only ever return the redacted view — see [docs/MAP_AND_API.md](docs/MAP_AND_API.md).
- **Live deadline desk**: Countdown chips tick every 30 seconds, overdue
  and at-risk pickups highlight automatically, and accepted pickups past
  their check-in deadline surface a "Volunteer didn't arrive" prompt to mark the
  miss and offer a backup (in-app only; no fake notifications).
- **Search & filter**: Find pickups by text, status, or category, sorted
  by deadline or newest first.
- **Passcode lock**: Optional 4–8 digit coordinator passcode, stored only
  as a salted SHA-256 hash (WebCrypto; clearly-labelled weaker fallback if
  unavailable). This is a device lock, not account authentication.
- **Backup export/import**: Download a full workspace JSON backup and
  restore it later, so clearing the browser does not lose NGO data. The
  backup contains exact pickup addresses, so the app warns clearly to
  keep it private; restore validates the file and confirms overwrite.
- **Type**: Plus Jakarta Sans with a clear weight hierarchy (400 body,
  500 labels/meta, 600 buttons/nav, 700 section headings, 800 hero headline
  only), with Hind Madurai kept in the stack only as a fallback font.
- **Role login (`#login`)** is OTP-first and neat: Coordinator / Volunteer /
  Donor tabs, email or phone, **Send OTP**, six code boxes with a 30-second
  resend timer, then the role home; passcode login is a secondary option and
  labelled demo accounts remain one tap away. Demo honesty: no real email/SMS
  is sent before deployment, so the demo code shows in a labelled banner;
  production sends it via Amazon SES/SNS from the backend `OtpService`
  (salted SHA-256 hash storage, 5-minute expiry, attempt limit, single use).
- **Demo mode (`#dispatch`)** remains synthetic-only and never touches real
  workspace data. The AWS pilot desks (`#pilot`, `#volunteer`) are unchanged.

**Honest boundary:** Phase 1 persists workspace data in the browser's
`localStorage` on one device, so it works today with no account and no
server. The workspace-sync API now exists on the backend, but it has no
per-NGO identity yet (optional shared `WORKSPACE_SYNC_TOKEN` stopgap), so
this is **not** yet a live multi-device deployment, nothing is deployed
to AWS, and no real NGO partnership is claimed. The next phase — AWS deployment (with the owner's
approval), Amazon Cognito logins with per-NGO workspaces, and
EventBridge/SNS notifications — is documented in
[docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md) and reuses
the existing Lambda + DynamoDB conditional-write design.

### Why Last Bundle (vs existing tools)

Volunteer platforms punish adding volunteers with per-seat pricing, gate
reporting/automation behind tiers, and need configuration-heavy setup;
signup tools and WhatsApp groups leak exact donor addresses into chats,
double-claim bundles, and lose missed check-ins with no recovery or proof.
Last Bundle answers each drawback directly: **unlimited volunteers**,
**1-minute start**, **privacy shield** (area hint only until acceptance,
every reveal audited), **one-tap backup recovery** with instant code
revocation, an **at-risk deadline desk**, **clean English, phone-first**
actions, WhatsApp-ready address-free share text, and a **proof pack**
(receipt + CSV + audit) in the core product — not a paid tier. Full
drawback-by-drawback comparison:
[docs/COMPETITOR_COMPARISON.md](docs/COMPETITOR_COMPARISON.md).

Preview the real workspace locally (no backend needed):

```bash
cd ui
npm ci
npm run dev -- --port 5178
# open http://127.0.0.1:5178/#app
```

---

## AWS Architecture (Free Tier Ready)
- **Frontend Hosting**: **AWS Amplify Hosting or Amazon S3 + CloudFront** serving the React 19 + Vite build over HTTPS.
- **API & Compute**: **Amazon API Gateway** (`/api/{proxy+}`) + **AWS Lambda (Java 17)** running `Handler::handleRequest` — pilot/coordinator/volunteer routes, demo routes, `GET /api/health`, and workspace sync (`/api/workspace/pickups`). Route reference: [docs/API.md](docs/API.md); map privacy + sync contract: [docs/MAP_AND_API.md](docs/MAP_AND_API.md).
- **Map privacy**: `Coordinates` snaps pre-accept pins to a ~0.005° approximate grid (circle, not a pin); exact coordinates share the exact-address gate and the `ADDRESS_REVEALED` audit. Workspace sync stores exact details via the same DynamoDB raw-row conditional-write pattern (`WORKSPACE#PICKUPS`) and only returns redacted views.
- **Database**: **Amazon DynamoDB (`PAY_PER_REQUEST`)** with strongly consistent reads, conditional puts (`rev = :prior`), encryption at rest (`SSESpecification`), and Point-in-Time Recovery (`PointInTimeRecoveryEnabled: true`).
- **Observability & Alerts**: CloudWatch Logs (30-day retention) + optional SNS/CloudWatch 5XX error alarm in [template.yaml](template.yaml).
- **Production Scaling Roadmap**: Multi-NGO tenant isolation with **Amazon Cognito** (`ngo-admin`, `coordinator`, `volunteer`) and **EventBridge + SNS/SES** alerts documented in [docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md).

```mermaid
flowchart LR
  Coord["Coordinator Browser (#pilot)"] --> CF["Amplify / S3 + CloudFront UI"]
  Vol["Volunteer Phone (#volunteer)"] --> CF
  CF -->|"/api/* HTTPS"| APIGW["Amazon API Gateway"]
  APIGW --> Lambda["AWS Lambda (Java 17 · Handler / PilotService)"]
  Lambda -->|"Consistent Read & Conditional Put (rev = :prior)"| DDB["Amazon DynamoDB (LastBundleTable)"]
  Lambda --> Logs["CloudWatch Logs (30d) + 5XX Alarm -> SNS"]
  Local["Local Dev: Vite + SAM Local + DynamoDB Local"] -.->|"Identical template.yaml"| APIGW
```

---

## Run Locally (Windows PowerShell — No AWS Account Needed)
Copy [.env.example](.env.example) and [ui/.env.example](ui/.env.example) if customizing ports or endpoints. Never store real passcodes, keys, or AWS secrets in `.env*` files.

### Prerequisites
- Docker Desktop (Linux containers running)
- AWS SAM CLI, JDK 17+ (`JAVA_HOME`), Maven 3.9+, Node.js 22+

### Terminal 1: DynamoDB Local & SAM Local API
```powershell
docker network create last-bundle-net
docker run --rm -d --name last-bundle-ddb --network last-bundle-net -p 127.0.0.1:8000:8000 amazon/dynamodb-local:1.25.1 -jar DynamoDBLocal.jar -inMemory -sharedDb

sam validate --region us-east-1
sam build
sam local start-api --host 127.0.0.1 --port 3003 --region us-east-1 --docker-network last-bundle-net --env-vars env.local.json --warm-containers LAZY
```

### Terminal 2: React UI
```powershell
cd ui
npm.cmd ci
$env:VITE_API_TARGET = "http://127.0.0.1:3003"
npm.cmd run dev -- --port 5178
```

Open:
- Landing & 1-min NGO Onboarding: `http://127.0.0.1:5178/`
- Pilot Coordinator Desk (empty start): `http://127.0.0.1:5178/#pilot`
- Volunteer Phone (`390px` mobile-first): `http://127.0.0.1:5178/#volunteer`
- Winter Scripted Demo Mode: `http://127.0.0.1:5178/#dispatch`

---

## Deploy to AWS (When Ready — Manual Approval Required)
[template.yaml](template.yaml) deploys the serverless backend and managed DynamoDB table (`DdbEndpoint=""`):

```powershell
sam validate --region us-east-1
sam build
sam deploy --guided --parameter-overrides DdbEndpoint="" DdbTableName="LastBundleProd" AlarmEmail="ops@example.org"
```
Then build and host `ui/dist` cleanly:
```powershell
npm.cmd --prefix ui run build
```
Upload `ui/dist` to **AWS Amplify Hosting** or an **S3 + CloudFront** distribution with `/api/*` routed to the `ApiEndpoint` stack output. Set a monthly `$2` Free-Tier budget alarm using [docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md).

---

## Test Evidence & Verification
- **Backend Unit Suite:** `23 / 23` passing (verified 2026-12-18 with Temurin JDK 21, including `MapPrivacyTest` coordinate validation, approximate-pin redaction, health and workspace sync; RBAC `401`/`403`, pre-accept address redaction, `ADDRESS_REVEALED` auditing, stale code `409 STALE_CODE`, duplicate `409 ALREADY_COMPLETED`). Run yourself: `mvn.cmd test` (Windows) or `mvn test`.
- **UI Tests & Build (`npm.cmd --prefix ui test && npm.cmd --prefix ui run build`):** `7 / 7` passing + Vite bundle cleanly built.
- **Live End-to-End SAM + DynamoDB Local Walkthrough:** Verified empty workspace startup, two-volunteer phone flow (`1366×768` desktop + `390×844` mobile), genuine UTC 1-minute expiry & missed check-in transitions, CSV/receipt code secrecy, and data survival across a real SAM Local server restart. See also baseline concurrency records in [evidence/VERIFICATION.md](evidence/VERIFICATION.md).
- **Synthetic Data Boundary:** All demo bundles (`Blanket Bundle`, `Insulated Winter Jackets`, `Cold-Weather Winter Kit`), shelters, and volunteer names are synthetic; no live NGO field partnerships or real recipient PII are claimed.

## PWA

Installable PWA: manifest + icons + theme colour, service worker caches only the app shell for offline opening (never API responses or private pickup data). Map tiles and sync still need internet.
