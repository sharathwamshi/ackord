# Runtime Validation Report

**Generated**: 2026-12-17T12:22:38+05:30
**Target**: Ackord repository root

## Summary

| Step | Status | Exit Code | Details |
|---|---|---:|---|
| Startup | PASS | n/a | `npm run test:e2e` started Vite and Flask; `/api/health` returned HTTP 200. |
| Integration tests | UNVERIFIED | n/a | No separate backend integration-test command was present or run. The browser suite exercised the live local API. |
| E2E tests | PASS | 0 | 6 Cypress specs; 28 passed, 0 failed, 0 skipped. |

**Overall**: NEEDS_SIGNOFF — the E2E suite passes, but a real application API error was observed during channel initialization; the test plan is broad but does not yet cover every listed workflow.

## Environment

- Docker: UNAVAILABLE — `docker info` did not find a responsive daemon.
- Node.js: AVAILABLE — v24.11.1.
- Cypress: AVAILABLE — package and binary v16.6.0; Electron headless browser.
- Playwright: NOT USED — Cypress was the requested browser-E2E stack.
- Infrastructure: isolated temporary SQLite database and upload directory; MySQL-specific behavior is not covered.
- Optional integrations: LiveKit and Anthropic were tested in their configured-off states; no external credentials were used.

## Test evidence

Command:

```powershell
npm run test:e2e -- --browser electron
```

Exit code: `0`

| Spec | Passed | Failed | Coverage |
|---|---:|---:|---|
| `activity.cy.js` | 3 | 0 | Activity feed failure/retry, failed mark-all-read and single-item read handling |
| `auth.cy.js` | 4 | 0 | Organisation signup, login/logout/session persistence, invalid credentials, browser validation, protected route and invalid invite |
| `calendar-admin.cy.js` | 4 | 0 | Meeting scheduling, invite revocation, admin user creation, profile persistence |
| `integrations.cy.js` | 3 | 0 | AI-off response, search server error/empty fallback, unavailable LiveKit |
| `navigation.cy.js` | 10 | 0 | Authenticated route rendering and member/admin access control |
| `teams-chat.cy.js` | 4 | 0 | Team and channel creation/validation, direct chat/message persistence, file upload and Files listing |
| **Total** | **28** | **0** | |

JavaScript syntax checks passed for Cypress specs, support files, and the E2E runner.

## Application issue observed

| Severity | Description | Evidence |
|---|---|---|
| Medium | `POST /api/read` returned HTTP 500 while opening a channel. Flask reported `sqlite3.IntegrityError: UNIQUE constraint failed: channel_reads.channel_id, channel_reads.user_id` when duplicate read markers were inserted. This was reproduced twice in the latest full-suite run. | Full-suite runner log; endpoint implementation in `backend/app/routes_chat.py` (`mark_read`) |

This was observed alongside passing Cypress assertions and does not change the E2E command's exit code. The backend source was not modified; this should be investigated and fixed by the application owner.

## Coverage gaps

The current suite is a strong initial baseline, not exhaustive coverage of every item in `TEST_PLAN.md`. Remaining journeys include valid invite acceptance and guest meeting flows; activity filters/read actions; broader chat/team CRUD and permissions; file deletion/download authorization; calendar RSVP/cancellation edge cases; additional admin settings; and saved-message/settings workflows. MySQL behavior and external service integrations also remain unverified.
