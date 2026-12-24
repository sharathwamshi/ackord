# Ackord Web Regression Test Plan

## Purpose and current baseline

This plan turns the source-based coverage assessment into an execution order for the unchanged existing suite and the newly added coverage specs.

- Current suite: six specs, 28 `it()` cases. The requester reports **28 passing / 0 failing** on Cypress 16.6.0 and Chrome 159. The files confirm the test count; this assessment did not rerun the suite.
- Broad regression inventory: 62 cases (`N01`–`N62`); December release-specific additions: 7 cases (`R01`–`R07`). Total matrix: 97 cases across existing and new coverage.
- The new cases are implemented in six `cypress/e2e/coverage-*.cy.js` specs. The latest complete run used Cypress 16.6.0 / headless Electron 150 and completed **95 passed, 0 failed, 2 pending** across 97 tests and 13 specs.
- A focused rerun of `coverage-calls-files-search.cy.js` completed **9 passed, 1 failed, 1 pending**; N44 passed after adjusting its fixture flow, while N47 still failed on missing search error UI and N40 remained pending. The full suite was not rerun after the final N44 adjustment.
- The release-specific spec `coverage-release-dec-2026.cy.js` rerun completed **7 passed, 0 failed**. R04 now verifies team deletion and the `team.delete` audit assertion.
- No feature module is fully covered; scenarios marked Blocked are not treated as passing.
- Correct the interpretation of `E13` before treating its passing assertion as a healthy error-handling result: HTTP 500 is currently followed by an empty-results assertion.

The original six-spec suite was not rerun during this implementation. The user-reported 28/28 result is a baseline report, not a result independently reproduced here.

## Critical end-to-end workflows

1. **Organization onboarding and session security:** signup → Activity → browser refresh → logout → login; accept a real invite as a member; expire a token and verify protected-route behavior.
2. **Admin provisioning and least privilege:** admin invites/adds a person → invited member accepts/signs in → member is denied admin UI and admin APIs → deactivation/reset behavior is verified.
3. **Team collaboration:** create team/channel → manage membership and permissions → post and reply in a thread → confirm message/read state and scoped files persist for the correct users.
4. **Direct/group collaboration:** create DM/group → send/edit/react/save a message → attach a file → verify the other session sees correct updates and authorization boundaries.
5. **Scheduling and participation:** schedule meeting → validate attendees/guest links → RSVP or cancel according to role → open via deep link → join/leave meeting.
6. **Cross-module retrieval:** search messages/people/teams/files → navigate to result → inspect Activity/Saved deep links → refresh and verify persisted state.
7. **Guest access:** open guest link → enforce guest policy → request lobby admission → host admits/denies → verify terminal state. Media handoff requires LiveKit to be provisioned.

## Recommended execution order

### Phase 0 — Environment and data controls

1. Run `npm run test:e2e` from `web/` for the standard isolated headless run; [`scripts/run-e2e.js`](../scripts/run-e2e.js) starts the API and Vite, provisions a temporary SQLite database/uploads directory, waits for health checks, runs Cypress, then cleans up.
2. For interactive Cypress, use `npm run cy:open -- --spec 'cypress/e2e/activity.cy.js'` (or omit `--spec` to open all specs). This starts the isolated API and Vite servers before launching Cypress. Avoid invoking `npx cypress open` directly unless you have separately started both services.
3. Use unique fixture emails/entities and clean or isolated data for every run. Specs that use `cy.createTestMember()` create real test users; avoid running against shared production-like data.
4. Capture Cypress version, browser/version, commit, test command, spec count, pass/fail/pending counts and service configuration for each baseline.
5. Separate deterministic UI/API contract tests (controlled stubs) from provider-backed AI, LiveKit media and SMTP delivery jobs. Do not mark an unconfigured integration as passed.

### Phase 1 — Preserve and rerun the existing baseline

Run all six original specs independently and compare with the requester-reported baseline of 28 passing. Those specs remain unmodified. Review `E13` and decide an explicit error-state contract before changing that test; current behavior is not proof of correct error handling. Keep navigation heading checks as smoke coverage only, not as the module completion gate.

### Phase 2 — P0 critical regression

Run existing P0 cases (`E04`, `E05`, `E07`, `E24`, `E25`, `E27`) and new P0 cases:

`N01`, `N04`, `N05`, `N13`, `N17`, `N18`, `N24`, `N26`, `N27`, `N33`, `N34`, `N38`, `N52`, `N53`, `N55`.

Gate conditions:

- Authentication, invitation and authorization decisions match server responses; no unauthenticated/unauthorized access succeeds.
- Core team/message/meeting operations persist and remain visible to the correct user after reload.
- Invalid input and failed requests never produce a success-shaped empty state.
- No P0 failure may be waived as “environment flakiness” without identifying and documenting an external dependency.

### Phase 3 — P1 high-priority functional and integration regression

Run remaining P1 cases, including Activity read/clear, Chat and Teams actions, calendar, search, files, Admin state changes, Saved Messages and shell refresh. Current `N15`/`N61` cases exercise REST refresh only; they do not prove Socket.IO delivery/reconnect. Use separate browser contexts for future multi-user event and authorization coverage.

### Phase 4 — P2 and P3 experience, boundary and resilience regression

Run P2/P3 after the critical path: responsive breakpoints, keyboard/accessibility smoke, query/date boundaries, settings/notification presentation, low-priority saved-list failure behavior, and visual empty/error/loading states. Cover current source breakpoints around 760px and 900px instead of testing only a generic phone width.

### Phase 5 — Environment-gated provider tests

- **LiveKit (N40): Pending/Blocked** in the observed setup. Run a successful media-room test only in an isolated environment with valid LiveKit configuration and a controllable room; otherwise report it as blocked, not passed.
- **Provider-backed AI (N49): Pending/Blocked** in the observed setup. Keep deterministic success/error contract tests stubbed; run live AI validation only with an approved test provider/key and safe data.
- **SMTP (N58):** no delivery result is evidenced by existing tests. The configuration UI and controlled test fixture can be tested independently. Claim actual delivery only after a test mailbox/SMTP fixture confirms receipt.
- **December 2026 release checks:** run `npm run test:e2e -- --spec 'cypress/e2e/coverage-release-dec-2026.cy.js'`. It covers reset-response non-enumeration, SMTP secret redaction/audit, chat receipts/reactions/group membership, and team edit/delete auditing. R04 passes after the deletion audit transaction was corrected.

## Exit criteria

- Full deterministic suite is green, with no skipped/blocked scenario represented as a pass.
- P0 flows pass on a clean isolated database and are repeatable without relying on test order or stale browser storage.
- For each API failure case, the UI distinguishes failure from valid empty data and preserves correct state.
- P1 cases pass or have a documented owner, dependency and resolution date.
- P2/P3 results and known exclusions are reported separately from functional coverage.
- Live integration gates are reported as Pass, Fail or Blocked with service version/configuration; credentials are not copied into artifacts or logs.
- Coverage claims state the denominator and scenario status. Do not claim 100% coverage based on route rendering, line coverage, or the 28-test pass count.

## Reporting template

For each run, record:

| Field | Value |
|---|---|
| Commit / branch | |
| Date and test environment | |
| Cypress / browser version | |
| Command and specs | |
| Existing baseline (pass/fail/pending) | |
| P0 result | |
| P1 result | |
| P2/P3 result | |
| Blocked integrations and reason | |
| Defects / follow-up owner | |
| Data cleanup confirmed | |
