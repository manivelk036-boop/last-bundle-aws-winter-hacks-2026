# AWS Deployment Checklist

**Audience:** Maintainers

## Purpose

Deploy backend safely at submission/pilot time.

## Steps

1. Set a budget alarm first.
2. Review SAM template and region.
3. Deploy API Gateway, Lambda and DynamoDB.
4. Verify health endpoint.
5. Configure sync token or Cognito.
6. Test redaction before real data.

## Safety and privacy

Do not deploy or spend without explicit owner approval.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
