# Last Bundle — Draft Privacy Policy & Terms of Pilot Use

> **Status:** Draft template for pilot NGO deployments. Local demo modes (`#dispatch`) use synthetic sample records only and store no real personal data.

---

## 1. Draft Privacy Policy (Coordinator & Volunteer Pilot)

### What We Collect & Minimize
- **Coordinators:** Organization workspace display name and salted `SHA-256` passcode hash (`COORDINATOR` role). No coordinator email or phone is required in local Pilot Mode.
- **Volunteers:** First name / display label (`Samira K.`), zone hint (`North`), static travel estimate in minutes, generated ID (`VOL-xxx`), and salted `SHA-256` PIN hash.
- **Pickups:** Category, item name, quantity, unit, general `areaHint`, exact `pickupAddress`, `handoffInstructions`, optional shelter recipient label (`neededBy`), and UTC audit timestamps.

### Need-to-Know Address & Code Protection
- **Before Volunteer Acceptance:** Unassigned and pending-offer views expose only `areaHint` and item details. Exact `pickupAddress` and `handoffInstructions` remain hidden (`null`) on the server.
- **Upon Acceptance (`ADDRESS_REVEALED`):** Revealing the street address creates an immutable audit log entry (`ADDRESS_REVEALED`) recording which volunteer unlocked the address and when. Once a pickup is missed, cancelled, or completed, `pickupAddress` and `handoffInstructions` are no longer returned to volunteer endpoints.
- **Handoff Codes:** Single-use codes (`P-...`) are shown once to the accepting volunteer and hashed in DynamoDB (`activeHash` / `revokedHash`). Codes and hashes never appear in CSV exports, JSON workspace exports, receipts, or audit logs.

### Retention, Export, & Deletion
- Coordinators can download pickup history (`GET /api/pilot/history.csv`) or a full secret-free JSON snapshot (`GET /api/pilot/export`) at any time.
- Coordinators can delete all workspace records from DynamoDB (`Data & privacy -> Delete workspace` / `POST /api/pilot/workspace/delete`) after confirming their coordinator passcode.
- Recommended production policy: purge inactive completed pickup records and CloudWatch logs every **30 days** unless local nonprofit grant reporting requires longer anonymized retention (`history.csv`).

---

## 2. Draft Terms of Pilot Use
1. **Voluntary Mutual Aid Coordination:** Last Bundle is a dispatch coordination and single-handoff verification tool; each participating NGO or mutual-aid hub remains responsible for vetting its volunteers and verifying donor consent before entering real pickup addresses.
2. **Confidentiality:** Volunteers agree not to screenshot, copy, or redistribute unlocked donor addresses or handoff instructions outside the assigned pickup run.
3. **No Warranty / Local Synthetic Demo Boundary:** The Hackathon Demo Mode (`#dispatch`) contains exclusively synthetic records and intentionally simulates expired timers for demonstration. Do not enter sensitive health data, payment information, or government IDs into pickup fields.
