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
