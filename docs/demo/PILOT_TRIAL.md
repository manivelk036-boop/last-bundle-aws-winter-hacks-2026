# Last Bundle: first-user pilot trial

This walkthrough is for the **local Pilot MVP**, reported at `1956a7a` in the team's Windows checkout. The app for that commit is not included in this docs branch. Use [the Community Aid Desk walkthrough](COMMUNITY_AID_DESK.md) for the existing hackathon candidate. This trial is not a field deployment.

## Set up without touching existing data

- Start the Pilot MVP against a fresh, separate local DynamoDB test table. Confirm that the coordinator page offers setup rather than asking for a passcode for an existing workspace.
- Set a test coordinator passcode in the UI and add two fictional volunteers. Share the test credentials privately with the participants only. Do not put them in screenshots or Git.
- On the machine running the app, use `http://127.0.0.1:5178/#pilot` for the coordinator and `http://127.0.0.1:5178/#volunteer` for the volunteer if Vite is running on port 5178. Use separate browser profiles to keep sessions distinct. Simulate a phone with a narrow viewport; loopback URLs won't open from a separate phone.
- Keep existing workspaces and tables untouched. If setup shows an unfamiliar workspace, stop and confirm the local configuration rather than deleting records or guessing the passcode.

## Give participants a task, not button-by-button directions

| Who | Task | What to observe |
| --- | --- | --- |
| Coordinator | Create a fictional food-kit pickup and offer it to the first volunteer. | Can they tell what is required and whether the volunteer has accepted? |
| First volunteer | Review the offer and decline it. | Can they see the area and deadline without seeing the exact address? Is the decline outcome clear? |
| Coordinator | Recover the pickup with the second volunteer without extending the cutoff. | Is the next action obvious, and can they tell who can arrive in time? |
| Second volunteer | Accept, check in, and show the single-use code to the coordinator. | Do the address and handoff instructions become clear only when needed? |
| Coordinator | Verify the handoff and find its history. | Can they tell that it completed once and does not need another action? |

Record where each person paused, what they expected, and whether they finished unassisted. Fix the first confusing screen before adding another feature. Save only redacted screenshots and notes.

## Before inviting a real organization

Verify secure setup and account recovery, rate-limited authentication, HTTPS, durable storage and tested backups, and a clear policy for addresses and audit retention. Agree on how volunteers learn about offers and cutoff changes; the current local trial is not a notification service. A SAM process restart with the same database running is not evidence that records survive loss of the database container.
