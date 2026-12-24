# Runtime Validation Report

**Generated**: 2026-12-24T11:04:47+05:30
**Target**: Ackord repository root

## Summary

| Step | Status | Exit Code | Details |
|---|---|---:|---|
| Web build | PASS | 0 | `npm run build` completed successfully. |
| Startup | PASS | n/a | `npm run test:e2e -- --browser electron` started Vite and Flask; `/api/health` returned HTTP 200. |
| Integration tests | UNVERIFIED | n/a | No separate backend integration-test command was present or run. The browser suite exercised the live local API. |
| E2E tests | PASS | 0 | 13 Cypress specs; 98 tests; 96 passed, 0 failed, 2 pending. |

**Overall**: PASS — build and all 13 Cypress specs passed; 96 tests passed, 0 failed, and 2 external-service tests remain pending.

## Environment

- Docker: UNAVAILABLE — `docker info` did not find a responsive daemon.
- Node.js: AVAILABLE — v24.11.1.
- Cypress: AVAILABLE — package and binary v16.6.0; Electron headless browser.
- Cypress run mode retry: AVAILABLE — runMode retries are set to 1 for transient DOM/API conditions.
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
| `coverage-activity-chat.cy.js` | 12 | 0 | Activity and chat coverage |
| `coverage-assistant-admin.cy.js` | 10 | 0 | Assistant, admin and settings coverage; 1 pending provider test |
| `coverage-auth-shell.cy.js` | 11 | 0 | Authentication and shell coverage |
| `coverage-calls-files-search.cy.js` | 10 | 0 | Calls, files and search coverage; 1 pending LiveKit test |
| `coverage-release-dec-2026.cy.js` | 7 | 0 | December 2026 release coverage |
| `coverage-saved-shell.cy.js` | 4 | 0 | Saved messages and shell coverage |
| `coverage-teams-calendar.cy.js` | 14 | 0 | Teams and calendar coverage |
| `integrations.cy.js` | 3 | 0 | AI-off response, search server error/empty fallback, unavailable LiveKit |
| `navigation.cy.js` | 10 | 0 | Authenticated route rendering and member/admin access control |
| `teams-chat.cy.js` | 4 | 0 | Team and channel creation/validation, direct chat/message persistence, file upload and Files listing |
| **Total** | **96** | **0** | **2 pending** |

The 98-test total includes one pending test in `coverage-assistant-admin.cy.js`
and one in `coverage-calls-files-search.cy.js`.

JavaScript syntax checks passed for Cypress specs, support files, and the E2E runner.

## Issues and runner verification

- No `POST /api/read` HTTP 500 responses were logged in the latest full-suite
  run; the requests returned HTTP 200, including the concurrent read-marker
  regression case. The prior duplicate-key failure is addressed by the
  idempotent upsert in `backend/app/routes_chat.py`.
- Occupied port 5173 during a focused Cypress run. The launcher selected an
  available Vite port and `coverage-teams-calendar.cy.js` passed all 14 tests.
- Jenkins' required video artifact directory exists and contains one video.

## Coverage gaps

The current suite is a strong initial baseline, not exhaustive coverage of every item in `TEST_PLAN.md`. Remaining journeys include valid invite acceptance and guest meeting flows; activity filters/read actions; broader chat/team CRUD and permissions; file deletion/download authorization; calendar RSVP/cancellation edge cases; additional admin settings; and saved-message/settings workflows. MySQL behavior and external service integrations also remain unverified.
