# Last Bundle API — Route Reference

Base path `/api`. JSON in/out unless noted. Errors return
`{ "outcome": "<CODE>", "message": "..." }` with a matching HTTP status.
Map/coordinate privacy rules and the workspace-sync contract are detailed
in [MAP_AND_API.md](MAP_AND_API.md).

## Health & workspace sync (new)

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | none | `{status:"ok", service:"last-bundle", time, serverTime}`; no DB access |
| `POST /api/workspace/pickups` | `X-Workspace-Token` if `WORKSPACE_SYNC_TOKEN` set | Replace synced workspace pickup list (JSON array); returns count + redacted views |
| `GET /api/workspace/pickups` | same | Redacted pickup list (approximate coordinates, no exact address/pin) |
| `POST /api/workspace/records` | same | Append-only merge of audit records (`{"records":[...]}` or bare array, max 1000); deduped by `id`, never deletes |
| `GET /api/workspace/records` | same | Audit records, role-filtered (see below); whitelisted fields only — never exact address/codes |

### Workspace records (audit sync)

One record = one permanent audit event. Only these fields are accepted,
stored, and returned — anything else a client sends (`exactAddress`,
`code`, `latitude`, `instructions`, `phone`, …) is **stripped on ingest**
and never reaches storage, so it cannot leak back through GET or the
POST echo:

| Field | Required | Rules |
| --- | --- | --- |
| `id` | yes | `[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}`, dedupe key; first stored copy wins forever |
| `type` | yes | `ORDER_CREATED`, `OFFER_CREATED`, `OFFER_ACCEPTED`, `OFFER_DECLINED`, `CHECKIN_MISSED`, `COMPLETED`, `ADDRESS_REVEALED`, `DONATION_REQUESTED`, or `SHIFT_*` (e.g. `SHIFT_CLAIMED`, `SHIFT_FINISHED`) |
| `pickupId` | no | Same id pattern as `id` |
| `volunteerId` | no | Same id pattern as `id` |
| `volunteerName` | no | Display name, max 80 chars |
| `donorName` | no | Display name, max 80 chars |
| `status` | no | Upper-case token, e.g. `CLAIMED`, `COMPLETED` (normalised to upper case) |
| `at` | yes | Epoch milliseconds (number or numeric string); not before 2000, not more than 7 days in the future |
| `by` | no | Actor display name, max 80 chars |
| `sample` | no | Boolean, default `false`; marks demo/sample records |

**Planned whitelist addition (schema only, not yet implemented):**
`itemName` (display name, max 80 chars) and `category` (max 40 chars).
The workspace UI already sends both on every record
(`ui/src/records.js`), and both are safe to store and return: they say
*what* was picked up ("12 blankets", "Winter Essentials"), never
*where* — exact address, pickup/handoff code, coordinates,
instructions, and phone stay stripped, exactly as today. Until the
backend change lands, `WorkspaceSync` still strips `itemName` and
`category` on ingest, so a record read back from the backend does not
carry them yet. The implementing change must: add the two fields to
the `WorkspaceRecord` whitelist record and to `recordView`, trim and
length-cap them in `parseRecord` (blank → `null`), keep first-copy-wins
dedupe unchanged, and add `RecordsSyncTest` cases proving (1) both
fields round-trip through POST echo and GET, (2) over-length values
are capped/rejected per the limits above, and (3) `exactAddress` /
`code` sent alongside them are still stripped. It must be compiled
and test-run (`mvn test`) before it is claimed as implemented.

`POST` validates every entry before writing (one bad record → `400`
with `INVALID_WORKSPACE_RECORDS` / `INVALID_RECORD_ID` /
`INVALID_RECORD_TYPE` / `INVALID_RECORD_AT` / `INVALID_RECORD_STATUS` /
`INVALID_RECORD_SAMPLE`, nothing stored). Valid records are merged into
the stored set under DynamoDB key `WORKSPACE#RECORDS` (conditional
replace on revision): already-stored ids keep their original copy,
nothing is ever deleted, posting `[]` is a no-op, and an idempotent
re-sync skips the write. Body cap 1 MiB. Response:

```json
{ "outcome": "WORKSPACE_RECORDS_SYNCED", "count": 3, "total": 3, "stored": 3,
  "added": 1, "duplicates": 2, "syncedAt": 1766046724123,
  "records": [ /* whitelisted records, sorted by at then id */ ] }
```

`GET` returns `{outcome:"WORKSPACE_RECORDS", count, total, stored,
syncedAt, records}` where `count` is the number returned after role
filtering and `total`/`stored` is the full stored count.

Role filtering uses the placeholder `X-LastBundle-Role` header (not
authentication — the workspace token / future Cognito JWT is the real
gate; see [ROLES_AND_DATABASE.md](ROLES_AND_DATABASE.md)):

- No role header (local dev) or `COORDINATOR` → all records.
- `VOLUNTEER` → only records matching `?volunteerId=` and/or
  `?volunteerName=` (name match is case-insensitive; both must match if
  both are given). No identity parameter → empty list (fail closed).
- `DONOR` → only records matching `?donorName=`; none given → empty list.
- Unknown role value → `400 INVALID_ROLE` (GET and POST; POST writes nothing).

Any role may POST (a volunteer device legitimately syncs records it
holds locally); the filter only shapes the echoed/returned list.

## Pilot mode (coordinator + volunteer, token auth)

Tokens: `X-Pilot-Token` header or `Authorization: Bearer <token>`.

| Route | Role | Purpose |
| --- | --- | --- |
| `GET /api/pilot/status` | none | Workspace initialized?, categories |
| `POST /api/pilot/setup` | none | Create workspace, returns coordinator token |
| `POST /api/pilot/auth/coordinator` | none | Coordinator sign-in |
| `POST /api/pilot/auth/volunteer` | none | Volunteer sign-in (ID + PIN) |
| `GET /api/pilot/dashboard` | coordinator | Volunteers, pickups (exact address/pin), shifts |
| `POST /api/pilot/volunteers` | coordinator | Add volunteer (returns one-time PIN) |
| `POST /api/pilot/volunteers/{id}/availability` | coordinator | Set availability |
| `POST /api/pilot/volunteers/{id}/remove` | coordinator | Remove idle volunteer |
| `POST /api/pilot/pickups` | coordinator | Create pickup; optional `latitude`/`longitude` |
| `POST /api/pilot/pickups/{id}/offer` | coordinator | Offer to a volunteer |
| `POST /api/pilot/pickups/{id}/extend-window` | coordinator | Extend cutoff |
| `POST /api/pilot/pickups/{id}/verify-handoff` | coordinator | Verify pickup code (once) |
| `POST /api/pilot/shifts` | coordinator | Create volunteer shift |
| `GET /api/pilot/export` | coordinator | Workspace JSON export (private: exact addresses/pins) |
| `GET /api/pilot/history.csv` | coordinator | History CSV (never contains codes or coordinates) |
| `POST /api/pilot/workspace/delete` | coordinator | Delete workspace (passcode confirm) |
| `GET /api/pilot/volunteer/me` | volunteer | Own offers/assignments; exact address/pin only while assigned |
| `POST /api/pilot/volunteer/availability` | volunteer | Set own availability |
| `POST /api/pilot/volunteer/pickups/{id}/accept` | volunteer | Accept offer → code + exact address/pin, `ADDRESS_REVEALED` audit |
| `POST /api/pilot/volunteer/pickups/{id}/decline` | volunteer | Decline offer |
| `POST /api/pilot/volunteer/pickups/{id}/check-in` | volunteer | Check in |
| `POST /api/pilot/volunteer/shifts/{id}/claim\|check-in\|finish` | volunteer | Shift lifecycle |

## Demo mode (synthetic, isolated)

| Route | Purpose |
| --- | --- |
| `GET /api/bundles` | Demo bundles (approximate map circle until claimed) |
| `POST /api/bundles` | Create demo pickup; optional `latitude`/`longitude` |
| `GET /api/bundles/{id}/state` | Bundle state view |
| `POST /api/bundles/{id}/claim\|check-in\|offer\|offer-accept\|offer-decline\|reassign\|pickup\|extend-window\|set-cutoff\|reset` | Demo transitions |
| `POST /api/backups/{id}/availability` | Demo backup roster availability |
| `GET /api/history.csv` | Demo history CSV (no coordinates) |
| `GET /api/shifts`, `GET /api/shifts/{id}/state`, `POST /api/shifts/{id}/claim\|check-in\|finish\|reset` | Demo volunteer shifts |
