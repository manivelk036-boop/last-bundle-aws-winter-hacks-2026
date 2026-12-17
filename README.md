# Last Bundle: Community Aid Desk

**Tech Sparks · AWS Winter Hacks · Local prototype**

When a volunteer misses a winter donation pickup, a coordinator can see who can still arrive before closing, reassign the pickup, and verify that the handoff was recorded once. This version supports eight aid categories and a separate Volunteer Shifts tab.

**[Demo walkthrough](docs/demo/COMMUNITY_AID_DESK.md) · [Run locally](#run-locally) · [Verify](#verify)**

Tested app checkpoint: [`3b9d4c3`](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026/commit/3b9d4c38af5ac82863e4efb317fe6c53f944e262). This branch adds documentation to that checkpoint. The [existing video](docs/demo/Last_Bundle_Hackathon_Demo.mp4) shows the older single-pickup baseline on `main`; a matching recording for Community Aid Desk is pending.

## What to try

- **Recover a missed pickup.** A misses check-in. A busy backup is excluded, and the desk recommends a backup who can arrive before closing. When nobody qualifies, the coordinator must explicitly choose whether to extend the window.
- **Check the handoff.** Reassignment invalidates the old code. When two valid redemption requests arrive together, one succeeds and the other is rejected as a duplicate. The outcome is visible in the audit trail, and the receipt and CSV omit pickup codes.
- **Run a volunteer shift.** Claim, check in, and finish a fictional shift. Shifts have their own workflow and do not generate pickup codes or appear in the pickup CSV.

## Run locally

Use Windows PowerShell, Git, Docker Desktop running Linux containers, AWS SAM CLI, and Node.js. The SAM container build uses Java 17 without requiring a host JDK. Initial setup downloads public images and dependencies. No AWS account, credentials, or deployment is required.

```powershell
git clone --branch docs/community-aid-demo https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026.git
cd last-bundle-aws-winter-hacks-2026
```

**Terminal 1, repository root:** Start DynamoDB Local and the SAM API. If you already have `last-bundle-net` and `last-bundle-ddb` running together, reuse them. Reuse the in-memory database only if you are okay with seeing demo records from earlier runs.

```powershell
docker network create last-bundle-net
docker run --rm -d --name last-bundle-ddb --network last-bundle-net amazon/dynamodb-local:1.25.1 -jar DynamoDBLocal.jar -inMemory -sharedDb
sam build --use-container
sam local start-api --host 127.0.0.1 --port 3001 --region us-east-1 --docker-network last-bundle-net --env-vars env.local.json --warm-containers LAZY
```

**Terminal 2, repository root:** Start the UI with its proxy pointing at the SAM port.

```powershell
cd ui
npm.cmd ci
$env:VITE_API_TARGET = 'http://127.0.0.1:3001'
npm.cmd run dev -- --port 5176
```

Open [the local dashboard](http://127.0.0.1:5176/) and select **Open dispatch desk**. Keep both terminals running. The first API call may take longer while Docker fetches or starts the Lambda runtime. The table is in memory and clears when the DynamoDB container stops.

## Verify

- From the repository root, run `mvn test` with Maven and JDK 17 configured.
- From `ui`, run `npm.cmd test` and `npm.cmd run build`.
- With the local app running, use the [two-minute walkthrough and expected results](docs/demo/COMMUNITY_AID_DESK.md) to check the actual SAM-backed workflow. The team's tested checkpoint reported 11/11 Maven tests, 7/7 UI tests, and passing live walkthroughs for deadline-aware reassignment, Aid Pickups, and Volunteer Shifts.

## Why AWS fits

React sends requests to the local SAM API. A Java Lambda handler uses DynamoDB conditional writes to prevent two redemptions from recording two completions for the same pickup. The server checks the deadline, and the audit trail shows the coordinator what happened.

This is a local demonstration with synthetic volunteers, pickup locations, and estimated arrival times. There is no field pilot or cloud deployment. The tested version does not include the proposed backup offer-and-accept step or pickup-risk badges.
