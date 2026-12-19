# Roles, login and database design

Last Bundle has three roles. Everyone logs in with their own role, and each
role only sees what it needs.

| Role | Job in plain English | Sees |
|---|---|---|
| **Coordinator** | Runs the NGO desk: adds pickups, offers them to volunteers, checks proof. | Everything in their workspace, exact addresses and pins. |
| **Volunteer** | Accepts a pickup, collects it, completes the handoff with a code. | Offered/assigned pickups only. Approximate area before accepting; exact address, pin and code only after accepting. |
| **Donor** | Gives items and tracks what happened to the donation. | Only their own donations and status. Never the handoff code or another person's address. |

Cross-workspace access is always denied. The rules live in one place:
`src/main/java/techsparks/lastbundle/Roles.java` (`can`, `canViewPickup`,
`canViewExactAddress`), mirrored by `ui/src/auth.js`, and covered by
`RoleAccessTest`.

## Login today vs production

- **Today (demo):** login pages for each role run on the device
  (localStorage session, salted demo passcode hash, labelled demo accounts).
  The frontend sends `X-LastBundle-Role: COORDINATOR|VOLUNTEER|DONOR` on API
  calls as a placeholder.
- **Production (after Leo approves AWS deployment):** Amazon Cognito user
  pool with `custom:role` and `custom:workspaceId` claims, API Gateway
  Cognito authorizer on `/api/{proxy+}`, and the Lambda reads role/workspace
  from the verified JWT instead of the header. No password is ever stored by
  Last Bundle itself.

## DynamoDB single-table design

One table, workspace-partitioned. Existing conditional writes
(revision checks, single-handoff completion) stay unchanged.

| Item | PK | SK | Notes |
|---|---|---|---|
| Workspace | `WS#<workspaceId>` | `META` | name, city, code, createdBy |
| Membership | `WS#<workspaceId>` | `MEMBER#<userId>` | role, active; join by workspace code |
| User profile | `USER#<userId>` | `PROFILE` | name, contact; Cognito sub as userId |
| Pickup | `WS#<workspaceId>` | `PICKUP#<pickupId>` | status, category, approx + exact location (exact redacted per role), donorId, assignedVolunteerId, code hash, revision |
| Shift | `WS#<workspaceId>` | `SHIFT#<shiftId>` | slots, assignees, status |
| Audit event | `WS#<workspaceId>` | `AUDIT#<pickupId>#<epochMillis>` | ADDRESS_REVEALED, OFFERED, ACCEPTED, COMPLETED… |

GSIs:

- **GSI1 (user → workspaces):** PK `USER#<userId>`, SK `WS#<workspaceId>` —
  "my workspaces" at login.
- **GSI2 (desk queue):** PK `WS#<workspaceId>`, SK `STATUS#<status>#<deadline>`
  — at-risk pickups first without scanning.
- **GSI3 (donor tracking):** PK `USER#<donorId>`, SK `DONATION#<createdAt>` —
  donor's own donations only.

Access pattern checks happen in the Lambda before any item is returned:
role + membership + assignment/ownership (`Roles.canViewPickup`), and exact
address/pin/code fields are stripped unless `Roles.canViewExactAddress`
passes. CSV/receipt exports never contain exact coordinates or codes.

## Records / audit sync (implemented, not deployed)

The workspace UI's permanent record/audit trail syncs through
`POST|GET /api/workspace/records` (full contract in [API.md](API.md)).
In the table that exists today (single hash key `id`, attributes `rev` +
JSON `payload`, conditional replace on `rev` — same raw-row pattern as
pilot pickups/sessions) the keys are:

| Item | `id` key | Contents |
|---|---|---|
| Workspace pickups | `WORKSPACE#PICKUPS` | `{pickups:[...], syncedAt}` — replaced per sync, exact details stored but never returned |
| Workspace records | `WORKSPACE#RECORDS` | `{records:[...], syncedAt}` — append-only audit trail (below) |
| Pilot workspace | `PILOT#META`, `PILOT#VOLS`, `PILOT#INDEX`, `PILOT#PICKUP#<id>`, `PILOT#SHIFT#<id>`, `PILOT#SESSION#<hash>` | Pilot-mode state |

Record schema (whitelist — these are the only fields accepted, stored,
or returned; `exactAddress`, `code`, coordinates, instructions, phone,
etc. are stripped on ingest and never reach DynamoDB):

`id` (required, dedupe key), `type` (required: `ORDER_CREATED`,
`OFFER_CREATED`, `OFFER_ACCEPTED`, `OFFER_DECLINED`, `CHECKIN_MISSED`,
`COMPLETED`, `ADDRESS_REVEALED`, `DONATION_REQUESTED`, `SHIFT_*`),
`pickupId`, `volunteerId`, `volunteerName`, `donorName`, `status`,
`at` (required, epoch millis), `by`, `sample` (boolean, default false).

Planned addition (schema agreed, backend not yet updated): `itemName`
(max 80 chars) and `category` (max 40 chars), so a synced record still
says what was picked up after a backend round-trip. The UI already
sends both; the backend currently strips them. They carry no location
or code data, so the privacy rule above is unchanged — exact address,
pickup code, coordinates, instructions, and phone remain stripped.
Full contract and the required test cases are in
[API.md](API.md#workspace-records-audit-sync); do not treat the two
fields as stored until that change is compiled and `mvn test` passes.

Rules enforced by `WorkspaceSync.syncRecords` / `listRecords`:

- **Append-only, permanent:** merge by `id`, first stored copy wins,
  re-posting an id with different fields changes nothing, nothing is
  ever deleted (posting `[]` is a no-op). Max 1000 records per POST;
  one invalid record rejects the whole sync before any write.
- **Role filter on read** (placeholder `X-LastBundle-Role` header, not
  authentication): coordinator / no header (local dev) sees all;
  volunteer sees only `?volunteerId=` / `?volunteerName=` matches;
  donor sees only `?donorName=` matches; volunteer/donor without the
  identity parameter gets an empty list (fail closed); unknown role →
  `400 INVALID_ROLE`. Any role may POST; the filter shapes the echo.
- **Known limit:** records live in one DynamoDB item, and DynamoDB
  items cap at 400 KB (≈2,000 typical records). That is fine for a
  pilot, but before real multi-NGO volume this must migrate to the
  per-event items in the design above (`WS#<workspaceId>` /
  `AUDIT#<pickupId>#<epochMillis>`, one item per record, conditional
  put with `attribute_not_exists` for the same append-only guarantee).

## AWS deployment — exact steps + cost guardrails (needs Leo's approval)

**Status: NOT deployed.** Nothing in this repo is running on AWS, no AWS
spend has been incurred, and no step below may run until Leo explicitly
approves deployment (account, region, and budget). The records endpoint
above works locally against DynamoDB Local exactly as it would against
managed DynamoDB — deployment changes hosting, not the contract.

Order matters: budget alarm first, deploy second, verify third.

1. **Confirm account + region (Leo's call).** Existing examples use
   `us-east-1`; pick one region deliberately and deploy only there.
   Verify identity before anything else:
   `aws sts get-caller-identity` (account id must be Leo's intended one).
2. **Budget alarm before deploying** ($2/month guard, email at 80% and
   100%). AWS Budgets lives in `us-east-1` regardless of deploy region:

   ```json
   // budget.json
   {"BudgetName":"LastBundleFreeTierGuard","BudgetLimit":{"Amount":"2.00","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}
   // notifications.json
   [{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},
     "Subscribers":[{"SubscriptionType":"EMAIL","Address":"<Leo's email>"}]},
    {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},
     "Subscribers":[{"SubscriptionType":"EMAIL","Address":"<Leo's email>"}]}]
   ```

   ```powershell
   aws budgets create-budget --account-id <ACCOUNT_ID> --budget file://budget.json --notifications-with-subscribers file://notifications.json
   ```

   Confirm the subscription email, and check the console's Free Tier
   usage page — allowances/terms change (including for new accounts),
   so verify current terms instead of assuming "free".
3. **Prerequisites:** AWS SAM CLI, JDK 17+, Maven 3.9+, AWS credentials
   for the approved account. Run backend tests first: `mvn test`.
4. **Validate + build:** `sam validate --region <REGION>` then `sam build`.
5. **Deploy (only after Leo's explicit go-ahead):**

   ```powershell
   sam deploy --guided --parameter-overrides DdbEndpoint="" DdbTableName="LastBundleProd" WorkspaceSyncToken="<strong secret, not committed>" AlarmEmail="<ops email>"
   ```

   `DdbEndpoint=""` is what switches the template to managed DynamoDB
   (`PAY_PER_REQUEST` on-demand table + Lambda + API Gateway
   `/api/{proxy+}`). Review the changeset SAM prints before confirming.
6. **Verify immediately:** `GET <ApiEndpoint>/api/health` (no DB),
   `GET <ApiEndpoint>/api/workspace/records` with `X-Workspace-Token`,
   one sample `POST` + role-filtered `GET`, the `WORKSPACE#RECORDS`
   item in the DynamoDB console, and CloudWatch Logs for the function.
7. **Frontend:** `npm.cmd --prefix ui run build`, host `ui/dist` on
   Amplify Hosting or S3 + CloudFront with `/api/*` routed to the
   `ApiEndpoint` stack output.
8. **Rollback/teardown:** export records first (`GET
   /api/workspace/records` as coordinator), then `sam delete` removes
   the stack; the budget alarm stays as a guard.

Cost guardrails baked into the template / required at deploy time:

- **On-demand DynamoDB** (`BillingMode: PAY_PER_REQUEST`): no
  provisioned capacity, no minimum charge; per-request pricing beyond
  any free allowance. Idempotent record re-syncs skip the write.
- **Free-tier reality check:** Lambda and DynamoDB have historically
  had always-free allowances and API Gateway a 12-month one for new
  accounts, but terms change — pilot volume should be near-zero cost,
  **not guaranteed free**. Point-in-time recovery (enabled in the
  template) and CloudWatch logs/alarms/SNS email can each add small
  charges; the $2 budget alarm is the hard early warning, not a cap.
- **Abuse caps to set at approval time (not yet in template):** Lambda
  reserved concurrency (e.g. 10) and API Gateway stage throttling, so a
  runaway client cannot burn budget. The 1 MiB records body cap and
  1000-record sync cap already bound per-request work.
- **Auth stopgap honesty:** `WORKSPACE_SYNC_TOKEN` sent from a browser
  is visible to anyone who loads the page, and `X-LastBundle-Role` is
  self-declared. Until the Cognito authorizer (below) is live, a public
  deployment is for synthetic/sample data only — no real donor
  addresses, names, or NGO records.

## OTP login (email / phone code)

The login page is OTP-first, Gmail style: choose role → enter email or
phone → **Send OTP** → type the 6-digit code → land on the role home.
Passcode login stays as a secondary option.

- **Today (demo, no deployment):** no real email/SMS is sent from the
  browser. The code is shown in a clearly labelled demo banner on the OTP
  step (`ui/src/otp.js`), with the same rules as production: 6 digits,
  5-minute expiry, 30-second resend timer, 5 attempts, single use.
  A new contact completes a one-screen profile (name + workspace) after
  verifying; a returning contact goes straight to the role home.
- **Production (after Leo approves AWS deployment):** the backend
  `OtpService` issues the code and stores only a salted SHA-256 hash
  (DynamoDB item `OTP#<role>:<contact>` with TTL). The plain code is sent
  by **Amazon SES** (email) or **Amazon SNS** (SMS) and is never returned
  in an API response. Endpoints: `POST /api/auth/otp/request`
  (429 during the 30-second resend cooldown) and
  `POST /api/auth/otp/verify` (expiry / attempt-limit / single-use checks,
  then a Cognito-backed session with `custom:role` +
  `custom:workspaceId` claims).
