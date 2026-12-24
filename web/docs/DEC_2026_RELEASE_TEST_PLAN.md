# December 2026 Release Notes — Test Coverage

This report maps the six feature areas in **Ackord What's New Dec 2026.pdf** to source-backed Cypress scenarios. It records test evidence, not a claim that every release promise is fully verified.

## Summary

- Release areas reviewed: **6**
- Release-specific Cypress cases added: **7** (`R01`–`R07`)
- Release-specific focused rerun: **7 passed, 0 failed**
- R04 is fixed: team deletion now records and returns a `team.delete` audit entry.
- Existing coverage remains relevant: `N02`–`N03`, `N07`, `N11`–`N15`, `N17`–`N23`, `N28`–`N35`, `N38`–`N40`, `N56`, `N58`, and `N61`.
- The latest complete 97-test Cypress run passed 95 tests with 0 failures and 2 external-service tests pending.

## Release topic matrix

| PDF area | User scenarios / acceptance topics | Test cases and observed evidence | Status / remaining gap |
|---|---|---|---|
| 01 · Sign-in | Forgot-password works without an admin; generic response does not disclose account registration; reset links expire after one hour and work once; password minimum is 8 characters; email is delivered through tenant SMTP. | `N02` checks required email and generic success UI; `N03` checks mismatch, invalid-token error and successful reset using stubs; `R05` calls the backend for a known and unknown address and compares responses. | **Partial.** Known-vs-unknown response check passes. One-hour expiry, single-use token behavior, new-password login and actual reset email delivery are not independently exercised. |
| 02 · Admin / SMTP | Configure SMTP host, port, STARTTLS/SSL/None, sender and secret; save; keep saved secret hidden; test email; audit every change; use tenant SMTP for invites, accounts, meeting invitations and password resets. | `N58` tests configuration/test-email UI contract with stubs; `R06` saves SMTP settings against the isolated backend, verifies secret is not returned, and checks the `smtp.update` audit row. | **Partial.** Settings persistence, redaction and audit passed. Delivery to an SMTP sink and the four email-producing workflows are not verified; they require a provisioned SMTP test service. Encryption at rest is not directly asserted by Cypress. |
| 03 · Chat | Seen receipts in one-to-one/group chat; identify readers and reactors; remove own reaction; saved marker; add/remove group members by creator/admin; hide and restore chats. | `R01` verifies the Seen recipient title, reaction-user details and remove-own-reaction request; `R02` hides and restores a chat; `R07` verifies creator add/remove requests. `N20` exercises save/pin requests; `N21` covers a denied membership change. | **Partial.** Targeted tests passed. Saved-marker rendering/persistence and group admin-vs-member authorization matrix need more checks; the Seen tooltip is asserted by its title attribute rather than a browser-rendered tooltip. |
| 04 · Teams | Member profile cards; edit name/description/settings and reflect changes; owner/admin deletion with confirmation; archive instead of delete; audit deletion. | `N28` opens a profile and checks email/phone; `N30` checks archive cancellation; `N56` checks admin archive/restore; `R03` edits team details and checks persisted state plus `team.update`; `R04` deletes a team, confirms it is gone, then checks audit. | **Partial.** `R03` and `R04` pass. Profile title, presence and member-role presentation are not comprehensively verified. |
| 05 · Calendar & meetings | Day/Week/Month views; Today/previous/next for selected view; in-call chat panel and live messages; meeting invitations sent through organization SMTP. | `N32` exercises Day, Week and Month plus navigation; `N33`–`N35` cover schedule, RSVP, deep link, ICS and cancellation; `N40` is pending for the LiveKit integration. | **Partial / Blocked.** Calendar workflows pass in existing coverage. In-call chat requires a provisioned LiveKit meeting and is not exercised by the current isolated run; live meeting-email delivery also requires SMTP provisioning. |
| 06 · Everyday use | Clear all; reliable mark-all-read with no double counting; opening notification marks it read; explicit load failure/retry; Ctrl+E and Escape search; top-bar refresh; refreshed UI. | `N12`–`N15` exercise Activity data/filter/read/clear/refresh; `N07` covers search shortcut/clear/Escape; `N11` and `N61` cover refresh. | **Partial.** Activity and refresh scenarios are covered. `N07` failed in the full run because Escape left the old query in the URL. `N11`/`N61` cover request/state refresh but do not establish visual redesign or count behavior under repeated real events. UI polish requires visual/manual review. |

## Release-specific case details

| ID | Scenario | Test type | Result |
|---|---|---|---|
| R01 | Show message Seen recipient and reaction identities; remove current user's reaction. | Functional / UI | Passed |
| R02 | Hide a chat from the main list and restore it from Hidden chats. | Functional | Passed |
| R03 | Edit team name/description, verify persisted values and `team.update` audit entry. | Regression / Integration | Passed |
| R04 | Confirm team deletion, verify it no longer appears, and verify `team.delete` audit entry. | Functional / Regression | Passed |
| R05 | Compare actual backend password-reset responses for a registered and unregistered email. | Security / Negative | Passed |
| R06 | Save tenant SMTP settings, ensure the response omits the password and the audit log records the update. | Integration / Security | Passed |
| R07 | Add then remove a member as a group creator. | Functional / Permissions | Passed |

## Priority follow-up

1. **P0 — Maintain R04 audit coverage.** Team deletion now commits a `team.delete` audit row before the response. Keep this regression in the release run.
2. **P0 — Verify reset-token expiry and single use** through backend-level tests with controlled time; retain the generic-response check for known/unknown emails.
3. **P1 — Provision test SMTP.** Verify reset, invite, account-creation and meeting invitation delivery using a non-production mailbox/sink; never use real recipient addresses.
4. **P1 — Provision LiveKit.** Exercise in-call chat open/send/receive while joined, then close and re-open the panel.
5. **P1 — Expand chat and team assertions.** Verify saved marker persistence; owner/admin/member add/remove permissions; profile title, online status and owner/member role.
6. **P1 — Re-run Everyday Use cases** after correcting `N07`; assert repeated mark-all does not double-adjust badges and loading errors remain distinguishable from empty state.
7. **P2 — Visual review.** Compare Chat, Teams, Calendar, Admin and sign-in against approved screenshots at desktop/mobile sizes. The PDF's desktop-app statement relies on the shared web app and is not validated by these web-only Cypress tests.

## Execution

From `web/`, run the release-specific tests with:

```powershell
npm run test:e2e -- --spec 'cypress/e2e/coverage-release-dec-2026.cy.js'
```

Run the existing feature coverage separately with:

```powershell
npm run test:e2e -- --spec 'cypress/e2e/coverage-*.cy.js'
```

Both use the isolated E2E API/database runner. Live SMTP and LiveKit acceptance require separate, explicitly provisioned test services.
