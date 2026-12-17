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

## Verification for this checkpoint

The team's Windows run reported **11/11 Maven tests**, **7/7 UI tests**, a passing production build, and passing live SAM Local walkthroughs for deadline-aware reassignment, Aid Pickups, and Volunteer Shifts. The browser run checked desktop (1366 px) and mobile (390 px), pickup and shift persistence after reload, and category metadata in the pickup receipt and CSV. The local preview in that run was `http://127.0.0.1:5176/#dispatch`, backed by SAM on port `3001`. These are local addresses on the machine running the demo.

This is a local prototype with no live AWS deployment or field trial. In this checkpoint, the coordinator's reassignment issues the replacement code directly. A separate volunteer offer-and-accept step and the proposed risk badges are not part of this version.
