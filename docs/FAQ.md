# Last Bundle — Frequently Asked Questions

## What is Last Bundle?
A pickup workspace for NGOs and volunteers that recovers missed winter
supply pickups without leaking exact addresses or double-completing a
handoff. Citizens can also report someone who needs help, and every
delivery can be proved (geo-tag, photo, beneficiary code).

## Who is it for?
NGO coordinators, field volunteers, donors, and citizens who spot a
person needing blankets, food, shelter, or medical help.

## When does a volunteer see the exact address?
Only after accepting a pickup. Before that they see the area hint,
items, deadline, and an approximate map circle — never the exact pin,
street address, instructions, or pickup code. The reveal is audited
(`ADDRESS_REVEALED`).

## What happens if a volunteer does not arrive?
The coordinator marks the missed check-in, the old pickup code is
revoked, and a backup volunteer is offered the pickup in one tap. The
stale code is rejected (`409 STALE_CODE`) and completion can happen
exactly once (`1 / 1`).

## How does Citizen Report work?
Anyone can report at `#report` with no login, get a tracking ID, and
follow Reported → Dispatched → Delivered → Proof verified at `#track`.
For emergencies, call the Chennai helpline **1913** first.

## Is my data public?
No. The transparency dashboard shows counts only — never exact
addresses, pins, photos, or contact details. Receipts and CSV exports
are code-free and exact-address-free.

## Does it work on a phone?
Yes — it is an installable PWA, phone-first, with large touch targets.

## Where is data stored today?
On the device (IndexedDB/localStorage) until the AWS deployment the
owner approves at submission time. Export a backup from the desk
before clearing browser data. See the honest boundaries in the README.

## What does it cost?
The pilot runs on the AWS Free Tier (Lambda, DynamoDB, API Gateway,
Cognito, SES) at roughly ₹0/month at pilot scale. Volunteers are
unlimited — there is no per-seat pricing, and safety/proof features
are never gated behind a paid tier.

## How do I try it?
Open the live app, pick a role at `#login`, and use a labelled demo
account (Meena / Priya / Arun) or the demo OTP shown in the banner.
