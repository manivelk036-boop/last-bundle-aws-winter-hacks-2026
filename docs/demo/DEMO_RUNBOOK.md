# Demo runbook and release checklist

## Pick the code you are recording

- **Current public baseline (`main`)**: one synthetic bundle, a missed check-in, reassignment from A to B, old-code rejection, and one recorded completion. The [71-second demo](Last_Bundle_Hackathon_Demo.mp4) and [Windows SAM evidence](../../evidence/VERIFICATION.md) are for this version.
- **Candidate upgrade (not included in this commit)**: landing page, multiple pickup bundles, and deadline-aware backup recommendations. Do not present these features as part of the public baseline. Verify the candidate against real local SAM and record fresh footage before submitting it.

Use the instructions in the [README](../../README.md) for the public baseline. A working dashboard or a passing frontend build alone is not an end-to-end result.

## Candidate upgrade acceptance gates

Use synthetic volunteers, bundles, and ETAs. Record the tested commit SHA and actual outcomes next to each gate; leave any untested item unchecked.

- [ ] Open the landing page and enter the dispatch desk. Load three bundles from the real SAM Local API, not browser fixtures. Verify a loading or outage screen does not show fake totals or a fake pickup deadline.
- [ ] On one bundle, A misses the check-in. The desk explains why B is unavailable and recommends eligible C based on the estimated arrival and cutoff. The coordinator confirms the reassignment.
- [ ] The previous pickup code is rejected as stale. Two simultaneous submissions of the valid new code produce one completion and one duplicate rejection. Verify one persisted completion and one completion event after refreshing.
- [ ] In a separate run with no eligible backup, no assignment or deadline changes on its own. The cutoff changes only after the coordinator explicitly confirms a new window.
- [ ] Other bundles remain unchanged. Receipt and history export omit pickup codes and code hashes.
- [ ] Check the laptop and a narrow mobile layout. Keep actual state and results visible without relying on terminal-only proof.

## Suggested recording for the candidate

**0:00–0:15:** Set up the problem: the blanket pickup has a closing time and the assigned volunteer has not arrived.  
**0:15–0:30:** Open the dispatch desk and show the real local AWS setup (SAM, Java Lambda, DynamoDB Local).  
**0:30–1:15:** Show why B cannot take the job, why C can, and the coordinator’s reassignment.  
**1:15–1:45:** Show the stale-code rejection and exactly one completed handoff. State that ETA values and volunteers are demo data.  
**1:45–2:00:** Close on the result: the coordinator knows who can arrive before closing, and the desk has one auditable handoff.

Record against the exact public commit you intend to submit. Hide credentials, personal notifications, and invite codes. Confirm the YouTube link opens while signed out and that the write-up does not claim a field trial or cloud deployment.
