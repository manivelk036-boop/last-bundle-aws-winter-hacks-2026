# DynamoDB Data Model Guide

**Audience:** Maintainers

## Purpose

Understand single-table storage.

## Steps

1. Use workspace-scoped keys.
2. Conditional writes for acceptance/completion.
3. Append-only records with dedupe by id.
4. Redact exact fields in responses.

## Safety and privacy

Exact address is stored only where the assigned flow requires it.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
