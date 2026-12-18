# Last Bundle — Hackathon Submission & 2-Minute Demo Script

## Project Summary (Short Description)
**Tagline:** Recover stranded community aid pickups with deadline-aware backup acceptance, need-to-know address privacy, and atomic single-handoff proof on AWS.

### The Problem
Small volunteer aid drives (winter blankets, sealed food kits, hygiene supplies) break down in the "last mile" before distribution cutoff. When an assigned volunteer misses check-in, coordinators scramble across group chats—accidentally leaking street pickup addresses to everyone and creating double-pickup chaos when an old handoff code and a backup code are both used.

### What Last Bundle Does
Last Bundle separates **Pilot Operations** from **Scripted Demo** on one React + Java 17 AWS SAM codebase:
- **Empty-Start NGO Pilot Desk (`#pilot`)**: Coordinators onboard volunteers, create pickups across 8 aid categories with handoff instructions and real minute windows, track separated risk levels (`High`, `Medium`, `Low`), rank backups against remaining cutoff time, and verify final completion once (`1 / 1`).
- **Mobile Volunteer Phone (`#volunteer`)**: Role-scoped phone view where unassigned offers hide exact street addresses (`areaHint` only) until acceptance, reveal instructions and a one-time handoff code (`P-...`) exclusively to the holding volunteer, and support volunteer shifts (`Tutoring`, `Elderly Visits`, `Community Clean-up`).
- **Atomic Single-Use Proof**: Powered by DynamoDB conditional puts (`rev = :prior`), offering a backup atomically invalidates prior codes (`409 STALE_CODE`), and racing the replacement code guarantees exactly one `200 COMPLETED` and one `409 ALREADY_COMPLETED`.

### How We Built It
- **Frontend:** React 19, Vite 7, responsive cream/forest-green editorial design tested at `1366×768` and `390×844` mobile.
- **Backend & AWS Free Tier Stack:** AWS Lambda (Java 17), Amazon API Gateway, Amazon DynamoDB (`PAY_PER_REQUEST`, single hash-key table with strongly consistent reads and conditional optimistic concurrency), packaged via AWS SAM (`template.yaml`) and verified locally with SAM Local + DynamoDB Local.

---

## 2-Minute Demo Pitch Script (0:00 – 2:00)

- **0:00 – 0:20 · Hook & Problem**
  > "Imagine 24 sealed food boxes sitting at a partner pantry 15 minutes before closing, and the volunteer assigned to pick them up doesn't show. In most local aid drives, coordinators end up posting addresses and handoff codes into group chats—exposing exact locations to uninvolved volunteers and risking duplicate handoffs when two people arrive. Last Bundle fixes that recovery handoff cleanly."

- **0:20 – 0:45 · Landing & Empty-Start Pilot Workspace (`#pilot`)**
  > "From our landing page, coordinators can open either our scripted Demo Mode or a completely empty Pilot Workspace—no fake timers, no seeded volunteers, no Reset button. I've initialized a workspace (`Maple Aid Hub`), added two field volunteers, and created a `Food Kits` pickup with handoff instructions, an area hint, and real UTC minute windows."

- **0:45 – 1:15 · Need-to-Know Privacy & Missed Check-In (`#volunteer` -> `#pilot`)**
  > "When I offer the pickup to Volunteer 1, their mobile phone view (`390px`) sees only the `North District` area hint—the street address and loading-door instructions remain redacted on the server until they tap Accept, which unlocks their single-use code while keeping active codes invisible to the coordinator. Now suppose Volunteer 1 misses check-in: the backend automatically moves the pickup to `Needs attention`, ranks Volunteer 2 by travel time vs cutoff, and atomically revokes Volunteer 1's code when we offer the backup."

- **1:15 – 1:45 · Backup Acceptance, Race Protection & Receipt**
  > "Volunteer 2 accepts on their phone, unlocks the address and fresh code, and checks in. Back on the Coordinator Desk, entering Volunteer 1's old code returns `409 STALE_CODE`. Even if two completion requests race simultaneously on Volunteer 2's code, DynamoDB conditional writes record exactly one `200 COMPLETED` (`1 / 1`) and reject the duplicate with `409 ALREADY_COMPLETED`. We finish with a code-free handoff receipt, coordinator-only CSV export, and a separate Volunteer Shifts tracker that stays out of pickup reports."

- **1:45 – 2:00 · Architecture & Close**
  > "The entire stack runs on AWS Free Tier services—Lambda on Java 17, API Gateway, and DynamoDB conditional writes—with every transition audited and durable across server restarts. Last Bundle turns fragile volunteer coordination into a reliable, verifiable handoff. Thank you!"
