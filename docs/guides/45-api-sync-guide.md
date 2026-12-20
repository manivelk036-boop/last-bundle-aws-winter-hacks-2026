# API Sync Guide

**Audience:** Maintainers

## Purpose

Sync device records to the backend.

## Steps

1. Configure API base URL.
2. Check health before sync.
3. Send whitelisted fields only.
4. Handle offline queue retries.
5. Verify connected chip only after real 2xx.

## Safety and privacy

Never fake a Connected state.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
