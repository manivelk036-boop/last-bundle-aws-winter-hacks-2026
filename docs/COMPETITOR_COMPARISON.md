# Why Last Bundle — Existing Options, Their Drawbacks, Our Answers

Last Bundle is built for one job: **recovering missed winter aid pickups
before closing, without leaking donor addresses or double-completing a
handoff.** This document compares the tools NGOs actually reach for today —
volunteer management systems (VMS) in the style of VolunteerHub / Better
Impact, signup tools in the style of SignUpGenius, WhatsApp groups +
Google Sheets, and donor-CRM volunteer add-ons — and shows, drawback by
drawback, how Last Bundle is designed to overcome each one.

> Honesty note: this describes common product *patterns* in each category,
> not audited claims about any single named product, and no competitor
> pricing figures are quoted. Last Bundle Phase 1 runs on one device
> (browser `localStorage`); the multi-device AWS phase (Cognito logins,
> per-NGO workspaces, notifications) is documented in
> [PRODUCTION_ARCHITECTURE.md](PRODUCTION_ARCHITECTURE.md) and is not yet
> deployed. No real NGO partnership is claimed.

## The comparison

| # | Drawback in existing options | Where it shows up | How Last Bundle overcomes it |
|---|---|---|---|
| 1 | **Per-seat pricing punishes volunteer inclusion** — every added volunteer raises the bill, so coordinators keep the roster small and share logins | VMS platforms, CRM add-ons | **Unlimited volunteers by design.** The roster has no seat limit in the product; adding a backup volunteer is a feature, not a billing event. |
| 2 | **Feature gating** — reporting, automation, and audit trails sit behind higher tiers, so small NGOs get the weakest safety tools | VMS platforms | **Safety is not a tier.** Address redaction, `ADDRESS_REVEALED` audit, stale-code rejection, single-completion proof, receipts and CSV are in the core desk for every workspace. |
| 3 | **Implementation/onboarding fees + configuration-heavy setup** — weeks of setup, training, and data migration before the first pickup | VMS platforms, CRM add-ons | **1-minute start.** Organisation, coordinator, city — then the desk is live. No configuration project, no migration, no training manual. |
| 4 | **Confusing scheduling** — shift grids built for events, not for "this bundle must move before the shelter closes tonight" | VMS, signup tools | **Deadline-first desk.** Pickups carry a closing deadline, urgency chips (countdown, at-risk highlighting), and an at-risk list sorted by deadline so the coordinator sees what dies first. |
| 5 | **Spreadsheet workarounds** — the real system is a Google Sheet nobody trusts, updated after the fact | Everywhere | **The desk is the record.** Pickup state, offers, acceptances, missed check-ins, and completions are recorded as they happen, with an audit trail per pickup and a code-free CSV export when a sheet is genuinely needed. |
| 6 | **Coordinator manual triage** — one person phoning around when a volunteer goes silent | WhatsApp + Sheets, signup tools | **Built-in missed-check-in recovery.** Mark "volunteer didn't arrive", the old code is revoked instantly, and a backup offer goes out in one tap. The same volunteer cannot be re-offered their own missed pickup. |
| 7 | **Dense, legacy UX** — cluttered admin screens that field volunteers avoid, so work falls back to chat | VMS platforms, CRM add-ons | **Clean English, phone-first.** Key actions use plain words ("Create a pickup", "Volunteer didn't arrive"), with big touch targets and a one-thumb volunteer view. (Hind Madurai remains only as a fallback font in the type stack.) |
| 8 | **Donor-CRM add-on architecture** — volunteers are an afterthought bolted onto fundraising software; pickup logistics don't exist | CRM add-ons | **Pickup-native.** Categories, quantities, area hints, private exact addresses, handoff codes, and receipts are the core model — not a custom field. |
| 9 | **WhatsApp group chaos** — offers buried in chat, nobody knows who claimed what, history unsearchable | WhatsApp groups | **WhatsApp as the invite channel, not the system of record.** One-tap copy of invite and address-free pickup share text for WhatsApp; claims and proof live in Last Bundle. |
| 10 | **Exact addresses leaked in chats** — donor door numbers forwarded to whole groups, forever | WhatsApp groups, Sheets | **Privacy shield.** Volunteers see only an area hint before accepting; the exact address and instructions are revealed only to the accepting volunteer, and every reveal is written to the audit trail. Share text is address-free by construction. |
| 11 | **Double-claims** — two volunteers travel for the same bundle; or the same handoff is "completed" twice | WhatsApp, signup tools, Sheets | **Atomic single handoff.** One active code, conditional-write completion in the AWS design, duplicate completion blocked (`1 / 1`), stale codes rejected (`STALE_CODE`). |
| 12 | **Missed check-ins with no recovery** — a no-show silently kills the pickup | Signup tools, WhatsApp | **Recovery is the headline flow**, not an edge case: missed check-in → code revoked → backup offered → new code → verified once. It is the demo, the desk, and the data model. |
| 13 | **No proof / receipt** — donors and shelters take completion on faith; disputes have no record | WhatsApp, Sheets, signup tools | **Proof pack.** Per-pickup audit trail, code-free and exact-address-free receipt download, and CSV export — evidence a coordinator can hand to a donor, shelter, or auditor. |

## What Last Bundle deliberately does not try to be

- Not a donor CRM: no fundraising pipelines, no donor marketing.
- Not an event-shift scheduler: Volunteer Shifts exist for simple rosters,
  but the product centre is pickup recovery.
- Not a chat app: it sends people *to* WhatsApp with safe, address-free
  text instead of replacing the channel volunteers already use.

## Where we are honest about the gap

Phase 1 is a single-device working app: data lives in the browser, the
volunteer view is on the same device, invites are copy-paste, and there
are no push notifications yet. The AWS phase closes exactly those gaps —
Cognito logins with per-NGO isolation, DynamoDB conditional writes behind
API Gateway + Lambda, EventBridge/SNS deadline alerts — reusing the same
safety rules that already run in the desk today. See
[PRODUCTION_ARCHITECTURE.md](PRODUCTION_ARCHITECTURE.md) and
[PRIVACY_AND_TERMS.md](PRIVACY_AND_TERMS.md).
