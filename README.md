# Last Bundle
**Tech Sparks • AWS Winter Hacks • Local synthetic prototype**

**[Watch the baseline demo](#demo-video) · [Run the baseline](#run-on-windows) · [Check the test evidence](#evidence) · [Find the upgraded app](#choose-a-demo-version)**

A winter blanket pickup can be stranded when its assigned volunteer does not show. Last Bundle lets a coordinator recover one pickup: A claims, the check-in window expires, B gets a new code, and the desk can prove that the handoff was recorded only once.

**What’s different in this demo:** missed-pickup workflows already exist. The focus here is the verifiable handoff for a small blanket drive: the reassignment revokes A’s code, and simultaneous redemption attempts can write only one completion. [Food Rescue Hero documents existing reminders, substitute notifications, and missed-rescue tracking](https://foodrescuehero.org/streamlining-for-good-food-rescue-hero-maximizes-impact-through-2023-tech-improvements/). No field validation or nonprofit partnership is claimed.

## Choose a demo version

- **`main`** runs the single-pickup baseline shown in the [71-second recording](docs/demo/Last_Bundle_Hackathon_Demo.mp4). The setup below is for this version.
- **[Community Aid Desk](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026/tree/feature/multi-pickup-dispatch)** is the separate SAM Local-tested checkpoint `3b9d4c3`, with deadline-aware backups, eight Aid Pickup categories, and a Volunteer Shifts tab. See its [setup and verification guide](https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026/tree/docs/community-aid-demo). The baseline recording does not show this version.

### Baseline pickup in four steps

![Four steps in the baseline demo: missed check-in, backup assigned, old code rejected, one recorded handoff](docs/diagrams/baseline-handoff-animated.svg)

Volunteer A misses check-in. The coordinator assigns B. A’s old code is rejected. Of two attempts with B’s new code, only one records a handoff.

## Run on Windows
Install WSL, Docker Desktop, and SAM CLI if needed. Use **Docker Desktop’s Linux containers** and keep it running. Use Windows **PowerShell**. If you already extracted the private ZIP, open the folder containing `template.yaml` and skip cloning. Otherwise, clone this repository:

```powershell
git clone https://github.com/manivelk036-boop/last-bundle-aws-winter-hacks-2026.git
cd last-bundle-aws-winter-hacks-2026
```

Open the folder that contains `template.yaml` in Antigravity or VS Code. If your download extracted into two nested folders, use the inner project folder. In the SAM terminal, `Test-Path .\template.yaml` should return `True`; run SAM from there, not from `ui`.

Check the prerequisites once:
```powershell
docker version
sam --version
java -version
mvn --version
node --version
```

`docker version` should show both **Client** and **Server**. If only the client appears or Windows reports `dockerDesktopLinuxEngine` is missing, open Docker Desktop and wait for the Linux engine before starting SAM.

JDK **17** (set `JAVA_HOME` to it), Maven 3.9+, and Node **22.12+** are recommended. Initial setup downloads public images and packages. There is no AWS sign-in, live cloud deployment, payment, or real AWS key needed.

**Terminal 1: start DynamoDB Local and the Lambda API**
```powershell
docker network create last-bundle-net
docker run --rm -d --name last-bundle-ddb --network last-bundle-net amazon/dynamodb-local:1.25.1 -jar DynamoDBLocal.jar -inMemory -sharedDb
sam validate --region us-east-1
sam build
sam local start-api --host 127.0.0.1 --port 3000 --region us-east-1 --docker-network last-bundle-net --env-vars env.local.json --warm-containers LAZY
```

Run one line at a time. If Docker says the network already exists, reuse it. If the named container is already running and on this network, reuse it instead of running a duplicate. In Windows, standalone SAM uses Docker Desktop’s configured engine. The separate DynamoDB container uses hostname **`last-bundle-ddb`**, not `localhost`, from inside the SAM Lambda container. No host database port is needed. DynamoDB creates a scratch table on the first successful API call. The first call can be slower while Docker downloads the Lambda image or Java warms up.

If `sam build` fails because Maven cannot find the right JDK or `JAVA_HOME`, keep Docker running and build with `sam build --use-container` instead. After SAM starts, check it from a separate PowerShell window:

```powershell
Invoke-RestMethod 'http://127.0.0.1:3000/api/state'
```

If this request fails, check the SAM terminal and Docker first. If it succeeds but the dashboard does not load, check the Vite terminal and make sure ports `3000` and `5173` are not occupied by another demo.

**Terminal 2: start the React dashboard**
```powershell
cd ui
npm.cmd ci
npm.cmd run dev
```
Open **http://127.0.0.1:5173**. Keep both terminals running. Vite forwards `/api` to localhost:3000. Do not use `sam deploy`; this is an unauthenticated demonstration.

## Run the demo
1. Click **Reset demo** if a previous run is still visible. Click **Claim as A**.
2. Let the **12-second** check-in timer reach zero. The server reports **Missed check-in**. Click **Reassign to B**.
3. Click **Check B in to stop the timer** if you need a moment to explain the proof.
4. Click **Try A’s old code**. Expect `409 STALE_CODE`.
5. Click **Race B’s code twice**. The browser starts two HTTP requests without waiting for either to finish. Expect one `200 COMPLETED`, one `409 ALREADY_COMPLETED`, and **1 / 1** on the dashboard with one completion in the audit trail.

For a stricter concurrency test, open a third terminal in the project root:
```powershell
py -3 scripts/verify.py --runs 3
```
This resets the synthetic demo between runs. It opens two independent TCP connections, releases both from a barrier, checks that both requests overlap, and verifies the outcomes and persisted count. Do not run it while staging a screen recording.

**If SAM is blocked on your laptop:** stop the SAM terminal first. The same Lambda handler can run through its standalone Java adapter. If DynamoDB was started as above, stop it and restart it with the loopback port published:
```powershell
docker stop last-bundle-ddb
docker run --rm -d --name last-bundle-ddb --network last-bundle-net -p 127.0.0.1:8000:8000 amazon/dynamodb-local:1.25.1 -jar DynamoDBLocal.jar -inMemory -sharedDb
mvn clean package
$env:DDB_ENDPOINT = 'http://127.0.0.1:8000'
$env:CHECK_IN_SECONDS = '12'
java -jar target/last-bundle-0.1.0.jar 3000
```
The React and test commands do not change. Label this runtime the Java adapter, not SAM, if you use it. To stop the demo, use Ctrl+C in the app terminals, then `docker stop last-bundle-ddb`. Optionally remove the now-unused network with `docker network rm last-bundle-net`.

## How it works
React sends HTTP to API Gateway/Lambda locally via SAM. A Java 17 Lambda handler reads a single versioned DynamoDB Local row using a strongly consistent read. A transition changes the bundle and its audit together with a **conditional put**; the expected revision must still match. A losing request re-reads the row rather than overwriting the winner. There is no application-wide lock: separate JVM workers can share the same table. Code digests are stored; raw demo codes are returned once only to the demo UI. The server, not the browser clock, decides expiration.

State flow: `OPEN → CLAIMED(A) → NO_SHOW (derived) → CLAIMED(B) → [CHECKED_IN(B)] → COMPLETED`. A check-in before expiry prevents a no-show. Once completed, no pickup code can add a second completion for that run.

Scope: one fictional bundle, one reassignment, in-memory database for the demo, no login, no personal data, no notification, no deployment. A database restart clears the demo. This is not ready to accept real credentials, personal data or public traffic.

### Where to find the AWS code

- [SAM template](template.yaml): declares the Java 17 Lambda and the local `/api/{proxy+}` route.
- [Lambda handler](src/main/java/techsparks/lastbundle/Handler.java): reads the API event and dispatches it to the pickup workflow with a server-side clock.
- [DynamoDB store](src/main/java/techsparks/lastbundle/DynamoStore.java): reads and conditionally writes the pickup revision, so a competing request cannot overwrite an accepted handoff.
- [Vite proxy](ui/vite.config.js): forwards the dashboard’s `/api` calls to SAM Local on port `3000`. The browser does not connect to DynamoDB directly.

## Before the team submits
- Pin the exact commit in the write-up. The repository link, test evidence, and recording should all show the same app version. Use the [demo runbook](docs/demo/DEMO_RUNBOOK.md) for the baseline, or record fresh footage if submitting Community Aid Desk.
- Rehearse the handoff from a fresh synthetic run. Show the deadline and the audit count on-screen so viewers can see the result without reading terminal logs alone.
- Verify each teammate’s individual check-in and AWS Builder Center student status on their own accounts. Record only what actually works. If a run used the Java adapter instead of SAM, do not label it as SAM; for the contest demo, run and show the SAM terminal and DynamoDB container.
- Public repository, short write-up, and a **public or unlisted YouTube video under 3 minutes** are required by the [official rules](https://www.wemakedevs.org/aws/winter/rules). Check the link signed out. Don’t include invite codes, account screens, credentials or personal records.
- Suggested disclosure: “We used ChatGPT (DORAEMON) to help draft the initial prototype, test scripts and documentation. Our team reviewed, adapted and validated the submitted implementation.” Keep the final sentence only after you actually do that work and list any other AI tools you use.
- This repository contains the prototype, not a live AWS deployment or a submitted hackathon entry.

## Demo video
[Download the 71-second Windows SAM demo](docs/demo/Last_Bundle_Hackathon_Demo.mp4). The recording shows the local dashboard and SAM logs; the verification card transcribes a separate passing acceptance run.

## Evidence
The [verification log](evidence/VERIFICATION.md) separates the Windows SAM run from the standalone Java adapter checks:

| Check | Recorded result |
| --- | --- |
| Former pickup code (Windows SAM) | `409 STALE_CODE` |
| Two attempts with the replacement code (Windows SAM) | One `200 COMPLETED`, one `409 ALREADY_COMPLETED`, and one stored completion |
| Independent workers (Java adapter + DynamoDB Local) | Three passing runs against the same table |
| Persistence (Java adapter) | Restarting the API worker kept the completion while DynamoDB Local stayed running |

The first Windows run crossed the demo’s 12-second check-in window before checking early reassignment; the retry passed. The Windows launch timing measures the clients, not overlap inside Lambda.

See [the diagram images](docs/diagrams/) for the workflow, class relationships, local architecture, and redemption sequence.

### Suggested 90-second recording
- **0–15s:** Show the single bundle and explain why a missed pickup can delay delivery.
- **15–35s:** Show the SAM API and DynamoDB Local container running, then claim as A and let the timer expire.
- **35–60s:** Reassign to B, check B in, and show the former code returning `409 STALE_CODE`.
- **60–90s:** Race the new code twice. Pause on both HTTP outcomes and the **1 / 1** completion count. Close with the scope: one synthetic pickup, locally tested.
