# Last Bundle — Complete Problem Statement (Top to Bottom)

## 1. Title
**Last Bundle — One missed pickup. Not one missed winter. Ever.**
Citizen Report → NGO/Government Dispatch → Volunteer Delivery → Proof of Delivery Tracking

## 2. Background
Every winter night in Chennai and cities across India, people sleep on roadsides, bus stands, railway platforms, and near shelters in the cold. Citizens who see them call helplines such as **1913** in Chennai, and municipal shelters exist. NGOs, government teams, donors, and volunteers distribute blankets, jackets, food kits, hygiene kits, and medicine.

The intention is good. The system around it is broken.

## 3. The Core Problem
There is no complete, transparent, end-to-end tracking system that proves a donated item actually reached the exact person it was meant for.

Citizens report. Items are handed to volunteers. After that, nobody can reliably answer:
- Did the blanket reach that person at that bus stand?
- Who delivered it, when, and where?
- What happens if the volunteer does not arrive?
- Was the same delivery claimed twice?
- Can the citizen, donor, NGO, or government verify the outcome?

## 4. Problems in Detail

### 4.1 No Proof of Delivery
Government/NGO items (blanket, food, mosquito net, jacket) are given to volunteers, but there is no dedicated app that confirms delivery to the intended person using **photo proof, geo-tagging, timestamp, or a beneficiary code/OTP**. Delivery is assumed, not proven.

### 4.2 No Transparency or Tracking
Citizens who report a person in need get no tracking ID and no status updates. Donors do not know whether their donation reached someone. Coordinators depend on phone calls and WhatsApp messages. There is no public, privacy-safe transparency layer showing reported → dispatched → delivered → proof-verified counts.

### 4.3 Exact Address and Privacy Leakage
Pickup locations are shared in WhatsApp groups with exact addresses, landmarks, and sometimes photos of vulnerable people. Anyone in the group can see, forward, or misuse this information. There is no need-to-know system where a volunteer sees only an approximate area before accepting and the exact location only after acceptance.

### 4.4 Missed Pickups Are Lost
If a volunteer accepts a pickup and does not arrive, the item often never reaches the person that night. There is no automatic missed check-in detection, no one-tap backup volunteer offer, and no recovery flow before the shelter/kitchen closes.

### 4.5 Double Claims and Stale Codes
Two volunteers can claim or complete the same delivery. Old handoff codes keep working after reassignment. There is no atomic single-completion guarantee (1/1), no stale-code rejection, and no audit trail of who revealed the address and who completed the handoff.

### 4.6 Coordinator Chaos
Coordinators manage everything manually: WhatsApp groups, phone calls, spreadsheets. Existing volunteer-management software is built for large organisations — per-seat pricing punishes including volunteers, reporting is locked behind higher tiers, setup needs configuration and fees, scheduling is confusing, and none of it is built around winter pickup recovery or proof of delivery.

### 4.7 No Records
Volunteer order history, missed check-ins, address-reveal events, receipts, and delivery proof are not stored in one structured database. Reports for donors, NGOs, or government cannot be generated reliably. Records are lost when chats are cleared or volunteers change phones.

### 4.8 Roles Have No Separate, Safe Access
Coordinators, volunteers, donors, and citizens all operate through the same chats. A donor can see things they should not; a volunteer can see exact addresses before committing; a citizen cannot report without joining a group. There is no role-based login (Coordinator / Volunteer / Donor) with scoped access.

## 5. Who Faces This Problem
- **People in need** on roadsides and shelters who miss blankets, food, and medicine on cold nights.
- **Citizens** who report someone and never learn the outcome.
- **NGO / shelter coordinators** who must recover missed pickups before closing, without leaking addresses.
- **Field volunteers** who need clear offers, approximate area first, exact location after acceptance, and fair records of their work.
- **Donors** who give items and want proof they reached a person.
- **Government / municipal teams** who need transparent, auditable delivery data without exposing vulnerable people.

## 6. Why Existing Systems Do Not Solve It
- **Helplines (e.g. 1913) and shelters** receive reports and provide beds, but do not provide citizen-to-delivery proof tracking.
- **WhatsApp + spreadsheets** leak addresses, allow double-claims, and lose records.
- **Large volunteer-management platforms** charge per seat, gate features, need heavy setup, and are donor-CRM add-ons — not pickup-native, not proof-of-delivery systems.

This unfilled gap — **Citizen Report → Dispatch → Volunteer Delivery → Proof of Delivery Tracking** — is exactly what Last Bundle builds.

## 7. The Solution: Last Bundle
Last Bundle is a real-world working application for NGO pickup coordinators, volunteers, donors, and citizens:

1. **Citizen Report** — Anyone can report a person who needs help (blanket, food, shelter, medical, hygiene) with area, private landmark, and map pin, without login. They receive a tracking ID and can follow Reported → Dispatched → Delivered → Proof Verified. Emergency guidance (call 1913) is shown on the page.
2. **Coordinator Dispatch** — Reports arrive in a coordinator inbox. One tap creates a pickup and assigns a volunteer. Exact landmark/pin stays behind a privacy shield until the volunteer accepts.
3. **Privacy-First Map** — Before acceptance, volunteers see only an approximate area circle on a live OpenStreetMap (Satellite and Google Map views available). After acceptance, the exact pin, address, instructions, and directions are revealed, and the reveal is audit-logged.
4. **Missed Pickup Recovery** — If a volunteer misses check-in, the old code is revoked and a backup volunteer is offered the pickup in one tap. Stale codes are rejected; completion is atomic and shown as 1/1, so double-completion is impossible.
5. **Proof of Delivery** — Delivery completion captures geo-tag with accuracy, timestamp, optional photo, and a beneficiary code. Geo plus photo/code marks the delivery Proof Verified in the proof pack, receipt, and records.
6. **Records Database** — Every order event (created, offered, accepted, declined, missed, address revealed, completed) is stored permanently per volunteer, with search, filters, volunteer summaries, and CSV/JSON export. Records never contain exact addresses or pickup codes.
7. **Role Logins** — Coordinator, Volunteer, and Donor each have their own OTP-first login and home, with scoped access: coordinator full, volunteer assigned-only, donor own donations only.
8. **Transparency Dashboard** — Public counts only: reported, dispatched, delivered, proof verified. No exact address, pin, photo, or contact is ever public.
9. **Unlimited Volunteers, No Per-Seat Charge** — Safety and proof are core, not paid tiers. A new NGO can start in one minute.
10. **AWS Backend** — Java Lambda, API Gateway, and DynamoDB with conditional writes for atomic handoffs, coordinate redaction, role access, OTP hashing, and records sync, designed for free-tier deployment (~₹0/month at pilot scale).

## 8. Expected Impact
- Fewer missed winter pickups; blankets and food reach people before closing.
- Proof for every handoff, so citizens, donors, NGOs, and government can trust the system.
- Privacy for vulnerable people: exact locations are need-to-know only.
- Fair, permanent volunteer records and auditable operations.
- A model shelters, helplines, and NGOs can adopt as their tracking layer.

## 9. Honest Boundaries
- Current live app stores data on-device (IndexedDB/localStorage); multi-phone sync begins after the AWS deployment approved at submission time.
- Demo login accounts, demo OTP, and sample data are clearly labelled; real email/SMS OTP uses AWS SES/SNS after deployment.
- Last Bundle does not claim direct integration with government or 1913 systems; it is the citizen/NGO-side tracking layer those systems can adopt.
- No fake NGO partners, users, or deployment claims are made.

## 10. One-Line Summary
**Last Bundle turns a citizen's report into a proven delivery — without leaking a vulnerable person's location, losing a missed pickup, or completing a handoff twice.**
