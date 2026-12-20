# Security Policy

## Reporting a vulnerability
Please report security issues privately to the repository owner
instead of opening a public issue — especially anything that could
expose a vulnerable person's exact location. Do not include a real
person's address, phone number, or pickup code in a report; use
synthetic data to demonstrate the problem.

## Security model (summary)
- **Need-to-know location:** exact address/pin/instructions/code are
  revealed only to the assigned volunteer after acceptance, and the
  reveal is written to the audit trail (`ADDRESS_REVEALED`).
- **Single handoff:** DynamoDB conditional writes reject stale codes
  (`409 STALE_CODE`) and duplicate completions
  (`409 ALREADY_COMPLETED`).
- **OTP:** 6-digit codes are stored only as salted SHA-256 hashes,
  expire in 5 minutes, allow 5 attempts, and are single-use.
- **Exports:** receipts, CSV, records, and the transparency dashboard
  never contain exact addresses or pickup codes.
- **Workspace passcode** is a device lock, not account authentication.
- **Sync token:** the optional `WORKSPACE_SYNC_TOKEN` is a stopgap
  until Amazon Cognito is deployed; treat it like a password.

## Honest boundaries
Until the owner-approved AWS deployment, workspace data lives on the
device (IndexedDB/localStorage) and demo logins/OTP are labelled
demo. Clearing browser data can lose local records — use the backup
export. See `docs/PRIVACY_AND_TERMS.md`.
