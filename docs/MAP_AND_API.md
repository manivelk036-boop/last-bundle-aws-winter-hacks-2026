# Map & API — Pickup Coordinates, Privacy Model, Workspace Sync

Last Bundle's map follows the same need-to-know rule as the exact street
address: **the exact pin is hidden until a volunteer accepts**. Before
acceptance, every API view exposes only an approximate area, so a map can
show "somewhere around here" without leaking a donor's doorstep.

## Privacy model

| Viewer | Exact address | Exact pin (`latitude`/`longitude`) | Approximate area |
| --- | --- | --- | --- |
| Coordinator (entered the pickup) | yes | yes | yes |
| Offered volunteer, before accept | `null`, `addressVisible: false` | `null` | yes — draw the circle |
| Assigned volunteer, after accept (claimed / checked in) | yes | yes | yes |
| Same volunteer after completion / missed check-in | `null` again | `null` again | yes |
| Workspace sync list (`GET /api/workspace/pickups`) | never returned | never returned | yes |
| CSV export, share text, receipt | coordinator CSV has the address (coordinator-only); share/receipt never do | **never** | n/a |

Rules enforced in `Coordinates.java` and the pickup views:

- Coordinates are optional, but must come as a pair: latitude `-90..90`,
  longitude `-180..180`, both finite. Anything else is rejected with
  `400 INVALID_COORDINATES` (same error style as `INVALID_CATEGORY` etc.).
- The approximate point is the exact pin snapped to a ~0.005° grid
  (≈550 m of latitude), nudged when needed so the circle centre never
  coincides with the exact pin. Suggested circle radius:
  `approxRadiusMeters: 500`.
- Accepting an offer writes the existing `ADDRESS_REVEALED` audit event;
  its detail now reads "Exact address, coordinates & handoff instructions
  unlocked for assigned volunteer".
- Exact coordinates are never written to CSV, share text, or receipts.
  The coordinator JSON export includes them, like the exact address,
  because it is the coordinator's own authenticated data — treat that
  export as private.

### Pickup location fields (all pickup views)

```json
{
  "areaHint": "North District",
  "addressVisible": false,
  "pickupAddress": null,
  "latitude": null,
  "longitude": null,
  "approximate": { "latitude": 13.085, "longitude": 80.27, "radiusMeters": 500 },
  "coordinatesApproximate": true,
  "approxRadiusMeters": 500
}
```

After acceptance (or in the coordinator view) `latitude`/`longitude` carry
the exact pin and `coordinatesApproximate` is `false`. If a pickup has no
pin, `latitude`, `longitude`, and `approximate` are all `null` — draw no
marker, just the area hint.

Frontend map guidance: pre-accept, draw a **circle** (centre
`approximate`, radius `approximate.radiusMeters`) with an "approximate
area" label — never a precise-looking pin. Post-accept, draw the exact pin
and enable directions. Approximate distance ("~2.3 km away") should be
measured to the approximate centre, never the exact pin, so it cannot be
used to triangulate.

## API contract (new / changed)

All routes ride the existing SAM `/api/{proxy+}` API Gateway route; no
template route change was needed.

### `GET /api/health`

No auth, no database access (safe for uptime checks and "is the backend
up?" UI probes).

```json
{ "status": "ok", "service": "last-bundle",
  "time": "2026-12-18T09:32:04.123Z", "serverTime": 1766046724123 }
```

### `POST /api/workspace/pickups`

Syncs the real-workspace pickup list from the frontend. Body is a JSON
array (a `{ "pickups": [...] }` wrapper is also accepted). The posted list
**replaces** the previously synced set — the workspace UI owns the list
and pushes its current state. Max 200 pickups, 64 KB body.

Accepted fields per pickup (aliases in brackets): `id` (required,
`[A-Za-z0-9_-]{1,64}`), `category` (one of the 8 aid categories),
`items` [`itemName`] (required), `quantity`, `unit`, `areaHint`,
`exactAddress` [`pickupAddress`], `instructions`
[`handoffInstructions`], `neededBy`, `latitude`, `longitude`,
`deadline` [`deadlineAt`] (epoch millis or ISO-8601), `status`
(`READY`, `OPEN`, `AWAITING_ACCEPTANCE`, `ACCEPTED`, `CLAIMED`,
`CHECKED_IN`, `NEEDS_ATTENTION`, `NO_SHOW`, `COMPLETED`; default
`READY`), `assignedVolunteerId`, `offeredVolunteerId`.

Exact address/coordinates/instructions are stored but **never echoed
back**. Response:

```json
{ "outcome": "WORKSPACE_PICKUPS_SYNCED", "count": 2, "stored": 2,
  "syncedAt": 1766046724123, "pickups": [ /* redacted views */ ] }
```

Validation failures reject the whole sync (nothing is written) with
`400` and an `outcome` such as `INVALID_WORKSPACE_PICKUPS`,
`INVALID_COORDINATES`, `INVALID_CATEGORY`, `INVALID_STATUS`.

### `GET /api/workspace/pickups`

Returns the redacted list for map/list rendering — approximate
coordinates only, `exactAddress`/`pickupAddress` always `null`,
`addressVisible: false`, regardless of pickup status (this endpoint has
no volunteer identity, so it can never unlock exact details; that only
happens through the pilot accept flow).

```json
{ "outcome": "WORKSPACE_PICKUPS", "count": 2, "syncedAt": 1766046724123,
  "pickups": [ /* redacted views */ ] }
```

### Coordinates on existing create routes

- `POST /api/pilot/pickups` (coordinator) — optional `latitude` /
  `longitude` in the JSON body.
- `POST /api/bundles` (demo) — optional `latitude` / `longitude`.
  Demo seed bundles carry fictional city-centre pins; the demo state view
  shows the approximate circle until claimed/checked in, then the pin.

Storage note: workspace sync reuses the existing raw-row abstraction
(DynamoDB payload blob + conditional replace on revision, key
`WORKSPACE#PICKUPS`), exactly like pilot pickups/sessions. No DynamoDB
schema change; works against DynamoDB Local and managed DynamoDB alike.
Old pickup rows without coordinates deserialize with `null` pins.

## Auth boundary (read before deploying)

Workspace sync has **no per-NGO identity yet**. Locally it is open for
development. If the `WORKSPACE_SYNC_TOKEN` environment variable is set
(SAM parameter `WorkspaceSyncToken`), callers must send it as the
`X-Workspace-Token` header or get `401 UNAUTHENTICATED`. Set that token
before any public deployment — and treat it as a stopgap until Amazon
Cognito per-NGO auth (see
[PRODUCTION_ARCHITECTURE.md](PRODUCTION_ARCHITECTURE.md)) replaces it.
Until then the real workspace is effectively single-device/local, with
this sync as the bridge to the backend.

## Run locally

Backend tests (Windows, JDK 17+ / Maven 3.9+):

```powershell
mvn.cmd test
```

> The coordinate/sync tests in `MapPrivacyTest` were added on a machine
> without a JDK/Maven and have **not been run yet** — first `mvn test`
> on Windows is the verification step.

Full local stack (DynamoDB Local + SAM Local + Vite UI), from the repo
root — see README "Run Locally" for the Docker/SAM terminals, then:

```powershell
# Terminal 2: frontend
cd ui
npm.cmd ci
$env:VITE_API_TARGET = "http://127.0.0.1:3003"
npm.cmd run dev -- --port 5178
```

Quick checks once SAM Local is up:

```powershell
curl.exe http://127.0.0.1:3003/api/health
curl.exe http://127.0.0.1:3003/api/workspace/pickups
```

## Deploy (needs Leo's AWS approval — not deployed)

Nothing here is deployed and no AWS spend has been incurred. Deployment
is the existing SAM flow (README "Deploy to AWS") with two additions:

1. Pass a strong `WorkspaceSyncToken` (and keep it secret; the frontend
   must send it as `X-Workspace-Token`, which means it is only a
   stopgap — real multi-NGO use needs Cognito).
2. Cost: Lambda + API Gateway + DynamoDB `PAY_PER_REQUEST` at pilot
   volume should stay inside/near AWS Free Tier, but it is **not
   guaranteed free** — set the $2 monthly budget alarm from
   [PRODUCTION_ARCHITECTURE.md](PRODUCTION_ARCHITECTURE.md) first and
   get explicit owner approval before `sam deploy`.

```powershell
sam validate --region us-east-1
sam build
sam deploy --guided --parameter-overrides DdbEndpoint="" DdbTableName="LastBundleProd" WorkspaceSyncToken="<secret>" AlarmEmail="ops@example.org"
```
