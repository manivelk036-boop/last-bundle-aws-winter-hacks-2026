# Last Bundle — Community Aid Recovery & Verifiable Handoff Platform

**Tech Sparks · AWS Winter Hacks 2026**

Last Bundle is a lightweight dispatch and pickup-recovery platform for NGOs and volunteer hubs. When an assigned volunteer misses check-in right before distribution cutoff, Last Bundle recovers the pickup without exposing street addresses prematurely or allowing duplicate handoff completions.

---

## Problem
Community aid pickups often stall at the worst moment:
- A volunteer claims a supply run (food kits, winter blankets, hygiene supplies) and misses the check-in window near cutoff.
- Coordinators manually scramble across group chats to find who can still reach the pickup before closing.
- Sending pickup addresses and pickup codes over ad-hoc chat exposes exact locations to everyone and lets two responders act on old or duplicate handoff codes.

## Solution & Target Users
- **NGO Coordinators (`#pilot`)**: Create aid pickups across 8 categories with handoff instructions and real minute deadlines, onboard volunteers, view candidates ranked by travel estimate vs cutoff, export coordinator-only CSV history, and verify the final handoff once (`1 / 1`).
- **Field Volunteers (`#volunteer`)**: Sign in from a phone (`390px`), manage availability, see only pickups offered or assigned to them, unlock exact addresses, instructions, and a single-use code (`P-...`) only upon acceptance, check in, and complete community shifts.
- **Hackathon Evaluators (`#dispatch`)**: Try an isolated scripted Demo Mode with pre-seeded synthetic aid pickups, backup acceptance, and instant `12s` replay controls without affecting any Pilot data.

---

## Key Features
1. **Empty-Start Pilot Mode vs. Separate Demo Mode**
   - **Pilot Mode (`#pilot` & `#volunteer`)** starts strictly empty (`0` volunteers, `0` pickups, `0` shifts), with zero fake timers, zero pre-seeded volunteers, and no Reset button.
   - **Scripted Demo Mode (`#dispatch`)** preserves the instant hackathon walkthrough cleanly behind a `Demo mode (scripted)` header badge.
2. **Server-Enforced Role Separation & Need-to-Know Privacy**
   - Coordinator (`PC-...`) and Volunteer (`PV-...`) bearer tokens (`X-Pilot-Token` / `Authorization: Bearer`) are hashed (`SHA-256`) in DynamoDB. Unauthorized requests fail with `401` or `403`.
   - Volunteers never see pickups belonging to other volunteers. Before accepting an offer, only the general `areaHint` is exposed; `pickupAddress` and `handoffInstructions` stay `null` until accepted (`CLAIMED` / `CHECKED_IN`) and are hidden again once completed or missed.
   - Active pickup codes (`P-...`) are returned **once** to the accepting volunteer and stored exclusively as SHA-256 hashes (`activeHash`, `revokedHash`). Coordinators verify a volunteer's spoken/shown code without seeing active codes beforehand.
3. **Atomic Single-Handoff Verification & Backup Recovery**
   - Every transition uses a DynamoDB conditional `PutItem` (`attribute_not_exists(id)` or `rev = :prior`).
   - Re-offering a missed pickup atomically revokes any prior code hash (`409 STALE_CODE`).
   - Racing two verification requests yields exactly one `200 COMPLETED` (`1 / 1`) and one `409 ALREADY_COMPLETED`.
4. **Deadline-Aware Backup Ranking & Risk Separation**
   - Evaluates registered volunteers against remaining cutoff minutes and active assignment conflicts.
   - Separates pickup workflow status (`Ready`, `Awaiting acceptance`, `Needs attention`, `Completed`) from pickup risk (`High risk`, `Medium risk`, `Low risk`).
5. **8 Aid Categories, Volunteer Shifts, Receipts & CSV**
   - Pickup categories: `Winter Essentials`, `Food Kits`, `Hygiene Kits`, `School Supplies`, `Clothing Kits`, `Household Essentials`, `Baby Essentials`, `Disaster Relief Kits`.
   - Separate **Volunteer Shifts** tab (`Tutoring`, `Elderly Visits`, `Community Clean-up`) with claim, check-in, and finish lifecycle—strictly excluded from pickup CSVs and never issued pickup codes.
   - Code-free text receipt downloads and coordinator-only pickup CSV history (`/api/pilot/history.csv`).

---

## Tech Stack & AWS Services (Free Tier Ready)
- **Frontend**: React 19, Vite 7, Vanilla CSS, custom SVG aid category illustrations
- **Backend**: Java 17 Lambda (`aws-lambda-java-core`, AWS SDK for Java v2 DynamoDB, Jackson)
- **Testing**: JUnit 5 (`mvn test`), Node `node:test` (`npm --prefix ui test`), headless Chrome CDP end-to-end checks
- **AWS Free Tier Architecture**:
  - **AWS Amplify Hosting or Amazon S3 + CloudFront**: Serves the static React bundle (`ui/dist`) over HTTPS.
  - **Amazon API Gateway (REST API via SAM)**: Proxies `/api/*` requests directly to AWS Lambda.
  - **AWS Lambda (Java 17)**: Runs `Handler::handleRequest` serverlessly with zero idle cost.
  - **Amazon DynamoDB (`PAY_PER_REQUEST`)**: Single-table hash-key store (`id`) with strongly consistent reads and conditional optimistic concurrency (`rev = :prior`).

### Architecture Diagram
```mermaid
flowchart LR
  Coord["NGO Coordinator Browser (#pilot)"] --> CF["Amplify / S3 + CloudFront UI"]
  Vol["Volunteer Phone (#volunteer)"] --> CF
  CF -->|"/api/* HTTPS"| APIGW["Amazon API Gateway"]
  APIGW --> Lambda["AWS Lambda (Java 17 · Handler / PilotService)"]
  Lambda -->|"Consistent Read & Conditional Put (rev = :prior)"| DDB["Amazon DynamoDB (LastBundleTable)"]
  Local["Local Dev: Vite + SAM Local + Docker DynamoDB Local"] -.->|"Same codebase & SAM template"| APIGW
```

---

## Environment Configuration
Copy the example files before customizing local endpoints (never commit real AWS keys, passcodes, or PINs):
- Backend env template: [.env.example](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/.env.example)
- UI proxy template: [ui/.env.example](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/ui/.env.example)

---

## Run Locally (Windows PowerShell — No AWS Sign-In Required)

### Prerequisites
- Docker Desktop (Linux containers running)
- AWS SAM CLI, JDK 17+ (`JAVA_HOME` configured), Maven 3.9+, Node.js 22+

### Terminal 1: Start DynamoDB Local & Build + Start SAM API
```powershell
docker network create last-bundle-net
docker run --rm -d --name last-bundle-ddb --network last-bundle-net -p 127.0.0.1:8000:8000 amazon/dynamodb-local:1.25.1 -jar DynamoDBLocal.jar -inMemory -sharedDb

sam validate --region us-east-1
sam build
sam local start-api --host 127.0.0.1 --port 3003 --region us-east-1 --docker-network last-bundle-net --env-vars env.local.json --warm-containers LAZY
```
*(To keep separate isolated tables—such as Pilot vs Demo—pass a dedicated `--env-vars` JSON setting `DDB_TABLE`.)*

### Terminal 2: Start Vite UI
```powershell
cd ui
npm.cmd ci
$env:VITE_API_TARGET = "http://127.0.0.1:3003"
npm.cmd run dev -- --port 5178
```

Open:
- Landing Page: `http://127.0.0.1:5178/`
- Pilot Coordinator Desk: `http://127.0.0.1:5178/#pilot`
- Volunteer Phone: `http://127.0.0.1:5178/#volunteer`
- Scripted Demo Mode: `http://127.0.0.1:5178/#dispatch`

### Run Tests & Build
```powershell
mvn.cmd test
npm.cmd --prefix ui test
npm.cmd --prefix ui run build
```

---

## Deploy on AWS (Optional Free Tier Deployment)
[template.yaml](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/template.yaml) provisions `LastBundleFunction`, API Gateway (`/api/{proxy+}`), and an on-demand `AWS::DynamoDB::Table` (`LastBundleTable`) when `DdbEndpoint` is left empty (`""`):

1. Build & deploy the backend stack with AWS SAM:
   ```powershell
   sam build
   sam deploy --guided --parameter-overrides DdbEndpoint="" DdbTableName="LastBundleProd"
   ```
   *(Use your own AWS CLI profile locally; never store AWS credentials in the repo.)*
2. Build the frontend bundle:
   ```powershell
   npm.cmd --prefix ui run build
   ```
3. Host `ui/dist` in **AWS Amplify Hosting** or an **S3 bucket + CloudFront** distribution with a `/api/*` behavior forwarding to the `ApiEndpoint` stack output from `sam deploy`.

---

## Pilot Demo Flow
1. Open `#pilot` and initialize a workspace name + coordinator passcode (starts at `0` volunteers, `0` pickups, `0` shifts).
2. Register two synthetic volunteers (e.g., `VOL-001`, `VOL-002`) with zone and travel estimates, sharing each temporary PIN out-of-band.
3. Create an aid pickup (`Food Kits`, `Winter Essentials`, etc.) with `areaHint`, exact `pickupAddress`, `handoffInstructions`, and minute windows (`offerMinutes`, `checkInMinutes`, `cutoffMinutes`).
4. Offer the pickup to `VOL-001`. On `#volunteer`, observe that `pickupAddress` and `handoffInstructions` stay hidden until `VOL-001` taps **Accept pickup** (unlocking address, instructions, and one-time code `P-...`).
5. Let check-in expire (`CHECKIN_MISSED` / `Needs attention`), offer the pickup to backup `VOL-002` (atomically revoking `VOL-001`'s code), let `VOL-002` accept and tap **Check in at pickup**, then verify on `#pilot` that `VOL-001`'s old code returns `409 STALE_CODE` while racing `VOL-002`'s code produces one `200 COMPLETED` (`1 / 1`) and one `409 ALREADY_COMPLETED`.
6. Download the code-free handoff receipt and coordinator CSV (`/api/pilot/history.csv`), then test a volunteer shift under **Volunteer Shifts**.

---

## Future Scope
- Amazon Cognito authentication & SMS/push offer alerts via Amazon SNS + EventBridge scheduled expiry sweeps
- Multi-coordinator NGO hub permissions and PIN rotation/reset flows
- Server-side route ETA calculations and S3 archival/backup policies once real field privacy governance is approved
