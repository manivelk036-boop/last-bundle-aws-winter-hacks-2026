# Last Bundle — WeMakeDevs Winter Hacks 2026 Submission & Demo Script

> **Hackathon Track:** WeMakeDevs Winter Hacks (AWS Builder Center · Winter / Festive Theme)  
> **Repository Branch:** `feature/pilot-mvp` ([last-bundle-aws-winter-hacks-2026](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026))  
> **Synthetic Data Disclosure:** Demo bundles, shelter labels, and sample volunteers are synthetic for hackathon demonstration. No real nonprofits, partner deployments, or personal records are claimed.

---

## Hackathon Writeup

### The Winter Moment We Solve
Tonight, a winter shelter is waiting for thermal blankets and coats before closing. Volunteer A claims the donation pickup, then misses the check-in deadline. In most community drives, coordinators scramble in a messaging thread—leaking the donor's street address to an entire volunteer chat and risking duplicate pickup completions if Volunteer A shows up late with an old code while a backup arrives with a new one.

### What Last Bundle Does
Last Bundle splits into two isolated modes on one React + AWS SAM Java 17 backend:
1. **Live NGO Pilot Mode (`#pilot` + `#volunteer`)**: Starts completely empty (`0` volunteers, `0` pickups, `0` shifts). Coordinators create pickups with general zone hints (`areaHint`), exact `pickupAddress`, handoff instructions, and real minute deadlines. Offers show volunteers only the zone and item count until they accept on their phone—unlocking exact address, instructions, and a single-use `P-...` handoff code while writing an `ADDRESS_REVEALED` event to the DynamoDB audit log.
2. **Instant Winter Demo Mode (`#dispatch`)**: Showcases missed check-in recovery across winter items (`Blanket Bundle`, `Insulated Winter Jackets`, `Cold-Weather Winter Kit`), deadline-aware backup ranking (`Excluded` vs `Recommended`), `409 STALE_CODE` rejection, and atomic `200 / 409` duplicate completion blocking.

### Why AWS Fits Cleanly
Every pickup state transition is enforced on the backend via **AWS Lambda (Java 17)** + **Amazon API Gateway** + **Amazon DynamoDB conditional writes** (`attribute_not_exists(id)` or `rev = :prior`). Re-offering revokes old hashes atomically in one write, concurrent verifications cannot double-complete (`1 / 1`), active pickup codes (`SHA-256`) never leave volunteer scope until handoff, and the CloudFormation SAM template enables DynamoDB encryption, Point-in-Time Recovery, and CloudWatch monitoring within AWS Free Tier.

### Real-World Readiness & Next Steps
- **Included now:** Empty-start onboarding, RBAC (`401`/`403`), `ADDRESS_REVEALED` audit trail, volunteer deactivation/removal, secret-free CSV & JSON exports, passcode-confirmed workspace deletion, and draft Privacy Policy / Terms ([PRIVACY_AND_TERMS.md](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/docs/PRIVACY_AND_TERMS.md)).
- **Next on AWS ([PRODUCTION_ARCHITECTURE.md](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/docs/PRODUCTION_ARCHITECTURE.md)):** Multi-NGO tenant isolation via Amazon Cognito + event-driven offer/expiry alerts via Amazon EventBridge + SNS/SES.

---

## Timed Demo Pitch Script (2:30 — Under 3 Minutes)

- **0:00 – 0:25 · The Winter Problem (Show Landing Page `/` on Desktop)**
  > "It's winter, a shelter is waiting on blankets tonight before closing, and the assigned volunteer just missed check-in. Coordinators usually drop the donor's street address and pickup code into a group chat—leaking private addresses to everyone and causing duplicate handoffs. Last Bundle fixes both with privacy-first dispatch and DynamoDB conditional writes."

- **0:25 – 0:55 · Empty-Start Pilot + Hidden Address Privacy (`#pilot` + `#volunteer`)**
  > "From our landing page, an NGO coordinator opens Pilot Mode (`#pilot`) with zero pre-seeded data, registers two volunteers, and creates a `Thermal Blanket Bundle` pickup for a shelter closing soon—keeping donor address and instructions separate from the public zone hint. When offered to Volunteer 1, look at Volunteer 1's phone (`#volunteer`): before tapping Accept, only the area hint appears—no street address, no loading-door code."

- **0:55 – 1:35 · Missed Check-In & Cutoff-Aware Backup (`#pilot` or `#dispatch`)**
  > "When Volunteer 1 accepts, `ADDRESS_REVEALED` is audited and their one-time code unlocks on their phone—never visible to the coordinator. When Volunteer 1 misses check-in before closing, the pickup flips to `Needs attention` with `High risk`. Last Bundle checks registered volunteers against remaining cutoff time, excludes busy or late backups with clear reasons, and offers the pickup to the eligible backup—atomically revoking Volunteer 1's old code."

- **1:35 – 2:10 · Atomic Verification, Stale Rejection & Exports (`#pilot`)**
  > "The backup volunteer accepts on mobile, checks in, and meets the coordinator at handoff. Entering Volunteer 1's old code fails with `409 STALE_CODE`. Even if two requests race simultaneously with the backup's active code, DynamoDB's `rev = :prior` conditional write ensures **one `200 COMPLETED` (`1 / 1`)** and rejects the second with `409 ALREADY_COMPLETED`. We finish with a code-free receipt, pickup history CSV, full JSON export, and our separate Volunteer Shifts tracker."

- **2:10 – 2:30 · AWS Architecture & Close (Show Terminal with SAM + DynamoDB Local / Mermaid Diagram)**
  > "Last Bundle runs on AWS SAM, API Gateway, Java 17 Lambda, and DynamoDB conditional puts with PITR and CloudWatch alerts ready in `template.yaml`. One atomic recovery flow that protects donor privacy tonight and scales cleanly for real NGOs tomorrow. Thank you!"
