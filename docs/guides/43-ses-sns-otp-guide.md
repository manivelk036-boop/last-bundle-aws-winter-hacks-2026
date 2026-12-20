# SES and SNS OTP Guide

**Audience:** Maintainers

## Purpose

Send real OTP by email and SMS.

## Steps

1. Verify SES sender identity.
2. Set SNS spending limits.
3. Keep 5-minute expiry and attempt lock.
4. Log delivery status without logging codes.

## Safety and privacy

Never log or store plaintext OTP codes.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
