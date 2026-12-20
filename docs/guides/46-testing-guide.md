# Testing Guide

**Audience:** Contributors

## Purpose

Run the test suites before pushing.

## Steps

1. Run UI tests in ui.
2. Run production build.
3. Run backend tests when Java changes.
4. Add a test for every privacy fix.

## Safety and privacy

A privacy change without a redaction test is incomplete.

Exact pickup addresses, exact pins before acceptance, pickup codes and beneficiary codes must never be shared in public posts or group chats. Public transparency shows counts only.

## Related

- [Problem statement](../PROBLEM_STATEMENT.md)
- [PRD](../PRD.md)
- [FAQ](../FAQ.md)
