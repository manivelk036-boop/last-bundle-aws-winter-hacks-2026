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
