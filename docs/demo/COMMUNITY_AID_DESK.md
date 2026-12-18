# Community Aid Desk: demo and verification

**Tested application:** [`3b9d4c3`](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026/commit/3b9d4c38af5ac82863e4efb317fe6c53f944e262) on `feature/multi-pickup-dispatch`. This branch adds documentation only. The existing 71-second video records the older single-pickup baseline on `main`. Record new footage before presenting this version.

## What to show in two minutes

| Time | Show | What the viewer should notice |
| --- | --- | --- |
| 0:00–0:20 | Open the landing page, enter the dispatch desk, and briefly show the SAM Local terminal. | React uses the Java Lambda through SAM with DynamoDB Local. All pickups, volunteers, and estimated arrival times in this demo are synthetic. |
| 0:20–1:05 | Show a missed check-in with a cutoff approaching. Backup B already has an active pickup. Choose eligible backup C and check C in. | The desk explains the conflict and shows how much time C has before closing. In the verified scenario, C had a four-minute margin. |
| 1:05–1:30 | Try the previous volunteer’s code, then run the two simultaneous redemption attempts with C’s code. Show the audit trail. | The old code returns `409 STALE_CODE`. One redemption succeeds and the duplicate returns `409 ALREADY_COMPLETED`. Only one completion is recorded. |
| 1:30–1:50 | Show a School Supplies pickup, its code-free receipt or the pickup CSV, then switch to Volunteer Shifts. | Aid Pickups supports eight categories. Volunteer Shifts has its own claim, check-in, and finish flow. It issues no pickup codes and does not appear in the pickup CSV. |
| 1:50–2:00 | Summarize what happens when no backup can arrive in time. | The coordinator sees the blocker and can explicitly extend the window. The app does not extend it automatically. |

## How a missed pickup gets recovered

The coordinator chooses the backup. The server checks whether that volunteer is free and can still arrive before pickup closes. If nobody qualifies, the cutoff stays unchanged unless the coordinator explicitly extends it.

```mermaid
flowchart TD
    A["A misses check-in"] --> B{"Can a backup arrive before cutoff without a conflict?"}
    B -->|No| C["Needs attention: keep cutoff unless coordinator extends it"]
    B -->|Yes| D["Coordinator reassigns to C"]
    D --> E["A's old code is rejected"]
    D --> F["C checks in and can redeem the replacement code"]
    F --> G["Two redemption attempts: one completion, one duplicate rejection"]
```

This shows direct reassignment in the verified checkpoint, not the separate Backup Acceptance feature.

## Before recording or submitting

- [ ] **Pin the version.** Use `git rev-parse --short HEAD` in the checkout you record. The filmed app must match `3b9d4c3` or a docs-only descendant for this walkthrough. Don't label the older single-pickup video as Community Aid Desk.
- [ ] **Warm up the real stack.** Open the dispatch desk and wait for the pickup queue to load from SAM Local. Rehearse the missed check-in and backup selection once, then reset the **demo data only** before recording.
- [ ] **Capture the outcome, not just clicks.** Show B excluded for an active assignment, C eligible before cutoff, the old code rejected, and the audit trail showing exactly one completion after the duplicate attempt. Crop out pickup codes, local credentials, and unrelated windows.
- [ ] **Check the submission links.** Use the public reference for the tested app, add the matching public or unlisted YouTube video once uploaded, and open both links in a signed-out window. Keep the video under three minutes and show the local SAM component.
- [ ] **Keep the fallback intact.** Don't present Backup Acceptance or risk badges as shipped until their own live SAM run passes. If the new branch is incomplete, record this checkpoint instead.

## Verification for this checkpoint

The team's Windows run reported **11/11 Maven tests**, **7/7 UI tests**, a passing production build, and passing live SAM Local walkthroughs for deadline-aware reassignment, Aid Pickups, and Volunteer Shifts. The browser run checked desktop (1366 px) and mobile (390 px), pickup and shift persistence after reload, and category metadata in the pickup receipt and CSV. The local preview in that run was `http://127.0.0.1:5176/#dispatch`, backed by SAM on port `3001`. These are local addresses on the machine running the demo.

This is a local prototype with no live AWS deployment or field trial. In this checkpoint, the coordinator's reassignment issues the replacement code directly. A separate volunteer offer-and-accept step and the proposed risk badges are not part of this version.
