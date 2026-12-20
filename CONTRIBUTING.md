# Contributing to Last Bundle

Thanks for helping recover missed winter pickups. This project is a
real-world NGO workspace built for WeMakeDevs Winter Hacks 2026.

## Ground rules (non-negotiable)
- **Privacy first:** exact address, exact pin, instructions, and pickup
  code stay hidden until a volunteer accepts. Never log, export, or
  share them before acceptance.
- **Exactly one completion:** stale codes are rejected and a handoff
  completes `1 / 1` only. Do not weaken the conditional-write guards.
- **Honest claims:** demo/sample data stays labelled. Never claim real
  NGO partners, users, or a live backend that does not exist.
- **No spend/deploy** to AWS without the owner's explicit approval.

## Run locally
```bash
cd ui && npm install && npm run dev   # frontend, no AWS account needed
npm test                              # UI tests (node --test)
npm run build                         # production build
```
Backend (Java Lambda + DynamoDB, AWS SAM) lives in `src/` and
`template.yaml`; see `docs/API.md` and `docs/ROLES_AND_DATABASE.md`.

## Making a change
1. Keep changes small and finished; one concern per commit.
2. Add or extend tests for behaviour changes (`ui/src/*.test.js`).
3. Run `npm test` and `npm run build` before committing.
4. UI copy is clean English; use Plus Jakarta Sans (no generic
   Inter/Roboto/Poppins/Arial look).
5. Update README/docs when routes, counts, or boundaries change —
   including test-count badges if you add tests.

## Reporting issues
Include the route (`#app`, `#report`, …), role, steps to reproduce,
and what you expected. Never paste a real person's exact address,
phone number, or pickup code into an issue.
