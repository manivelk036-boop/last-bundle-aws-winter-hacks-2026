# Cognito Roadmap Guide

**Audience:** Maintainers

## Purpose

Move from demo login to production identity.

## Steps

1. Create user pool per environment.
2. Map roles to groups.
3. Scope workspace claims.
4. Migrate demo accounts deliberately.
5. Test cross-workspace denial.

## Safety and privacy

Role checks must fail closed on the server, not only hide UI.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
