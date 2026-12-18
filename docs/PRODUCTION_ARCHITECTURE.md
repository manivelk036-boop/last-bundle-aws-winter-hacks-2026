# Last Bundle — Production AWS Architecture & Multi-NGO Scaling Guide

> **Scope note:** This document describes the target AWS architecture beyond the local SAM pilot. Nothing here is live in an AWS account until you explicitly deploy it.

---

## 1. Multi-NGO Identity & Roles (Amazon Cognito)
The local Pilot MVP validates role separation (`COORDINATOR` vs `VOLUNTEER`) using server-issued `SHA-256` bearer tokens stored in DynamoDB. For multi-NGO production deployments:

- **Amazon Cognito User Pool** + API Gateway Cognito Authorizer replaces static passcode/PIN sign-in:
  - **Cognito Groups:** `ngo-admin`, `coordinator`, `volunteer`
  - **Custom claim:** `custom:ngoId` isolating every NGO's data cleanly at the authorization layer
- **Tenant Partitioning in DynamoDB:**
  - Single-table keys shift from `PILOT#META` / `PILOT#PICKUP#001` to composite keys `{ pk: "NGO#<ngoId>", sk: "PICKUP#<id>" }` (or hash prefix `NGO#<ngoId>#...`) so no tenant can read or mutate another NGO's roster or pickups.
- **Role Matrix:**
  - `ngo-admin`: manage coordinator accounts, export compliance archives, rotate retention window, delete workspace.
  - `coordinator`: onboard/remove volunteers, create pickups, offer pickups to backups, verify final handoff (`1 / 1`), export CSV/JSON.
  - `volunteer`: view only assigned/offered pickups (with `areaHint` pre-accept and unlocked address/instructions post-accept), check in, claim/finish volunteer shifts.

---

## 2. Event-Driven Notifications (EventBridge + SNS / SES)
Instead of polling dashboards to catch expiring pickups, production emits domain events to **Amazon EventBridge**:

```mermaid
flowchart LR
  Lambda["LastBundle Lambda"] -->|"PutEvents (PickupAtRisk / BackupNeeded / Accepted / Completed)"| EB["Amazon EventBridge Bus"]
  EB -->|"Rule: PickupAtRisk / BackupNeeded"| CoordAlert["Amazon SES / SNS -> Coordinator"]
  EB -->|"Rule: OfferCreated"| VolAlert["Amazon SNS SMS / Push -> Volunteer"]
  EB -->|"Rule: Accepted (ADDRESS_REVEALED)"| Audit["DynamoDB Audit Log + Coordinator Alert"]
  EB -->|"Rule: Completed (1/1)"| Receipt["SES Code-Free Summary"]
  Sched["EventBridge Scheduler"] -->|"Sweep at deadline / offerExpiresAt"| Lambda
```

- **Why keep this outside the local MVP:** Local SAM/DynamoDB Local avoids AWS SES sandbox verification delays and SMS/email costs during evaluation; deadline expiry already evaluates deterministically against server UTC timestamps on every request.

---

## 3. Security, Cost Guardrails, & Operational Monitoring
1. **IAM Least Privilege:** [template.yaml](file:///D:/Last_Bundle_Tech_Sparks/Last_Bundle_Pilot/template.yaml) grants `LastBundleFunction` CRUD scoped strictly to `!Ref DdbTableName` via `DynamoDBCrudPolicy`—no wildcard `*` resources or admin policies.
2. **Encryption & Durability:** Managed `LastBundleTable` sets `SSESpecification: SSEEnabled: true` and `PointInTimeRecoverySpecification: PointInTimeRecoveryEnabled: true` for accidental-overwrite recovery.
3. **CloudWatch Logs & 5XX Alarm:** Sets 30-day log retention on `/aws/lambda/<function>` and optional `AlarmEmail` SNS alerts when Lambda errors >= 1 in 5 minutes.
4. **Zero-Cost Billing Alarm Setup (Run Manually Once in `us-east-1`):**
   ```powershell
   aws budgets create-budget --account-id <YOUR_ACCOUNT_ID> --budget '{
     "BudgetName": "LastBundleFreeTierGuard",
     "BudgetLimit": {"Amount": "2.00", "Unit": "USD"},
     "TimeUnit": "MONTHLY",
     "BudgetType": "COST"
   }'
   ```
5. **Frontend Hosting (`Amplify` or `S3 + CloudFront`):**
   - Build static assets via `npm.cmd --prefix ui run build` -> `ui/dist`.
   - Serve via AWS Amplify Hosting or S3 private bucket + CloudFront OAC, forwarding `/api/*` behavior strictly to the API Gateway `ApiEndpoint` output.
