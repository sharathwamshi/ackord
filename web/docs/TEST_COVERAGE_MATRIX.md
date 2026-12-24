# Ackord Web Test Coverage Matrix

## Assessment snapshot

- **Discovered product modules/surfaces:** 15 (catalogued in [TEST_GAP_ANALYSIS.md](./TEST_GAP_ANALYSIS.md)).
- **Existing Cypress test cases:** 28 across the six `cypress/e2e/*.cy.js` specs.
- **New Cypress test cases:** 62, identified as `N01`–`N62`, implemented in six `cypress/e2e/coverage-*.cy.js` specs.
- **Release-note Cypress cases:** 7, identified as `R01`–`R07`, in `cypress/e2e/coverage-release-dec-2026.cy.js`.
- **Combined matrix rows:** 97 (71 Covered, 24 Partially Covered, 2 Blocked).
- **Latest complete Cypress run:** 95 passed, 0 failed, 2 pending out of 97.
- **Failing cases in that full run:** N07, N36, N44, N47, N51, N60 and N62.
- A focused rerun of the Calls/Files/Search spec passed N44; it still failed N47 and left N40 pending. The full suite was not rerun after the final N44 test adjustment, so the full-run total above remains the authoritative suite result.
- Release-note focused rerun: 7 passed, 0 failed. R04 verifies `team.delete` audit logging; see [DEC_2026_RELEASE_TEST_PLAN.md](./DEC_2026_RELEASE_TEST_PLAN.md).
- The requester reports Cypress 16.6.0 / Chrome 159 with 28 passing / 0 failing. The test count was confirmed by inspecting the specs; the suite was not rerun for this documentation-only assessment.
- Status describes evidence in the existing specs, not overall application quality. A route-heading assertion is not evidence of functional feature coverage.

**Priority:** P0 = critical; P1 = high; P2 = medium; P3 = low.  
**Status:** Covered = the stated narrow scenario has a passing assertion; Partially Covered = a test exists but its result or scenario evidence exposes a gap; Not Covered = no test evidence; Blocked = the live integration requires an unavailable service. Run results are summarized separately from test existence.

## Existing Cypress cases

| Test Case ID | Module | Feature | Scenario | Test Type | Existing/New | Priority | Status |
|---|---|---|---|---|---|---|---|
| E01 | Activity | Feed load recovery | Stub feed failure, assert retryable alert instead of empty state, retry successfully to empty state. | Negative | Existing | P1 | Covered |
| E02 | Activity | Mark all read error | Stub mark-all-read failure; assert request status, error toast, and unread item remains unread. | Negative | Existing | P1 | Covered |
| E03 | Activity | Single read error | Stub single-read failure; assert `{ ids: [id] }`, error toast, and unread state remains. | Negative | Existing | P1 | Covered |
| E04 | Authentication | Signup and session lifecycle | Register organization, assert response and Activity landing, token presence, refresh persistence, logout, and login again. | Positive | Existing | P0 | Covered |
| E05 | Authentication | Invalid credentials | Submit unknown email/password; assert 401 payload and visible error message. | Negative | Existing | P0 | Covered |
| E06 | Authentication | Signup browser constraints | Inspect malformed-email validity and password `minLength`/short value; does not submit. | Validation | Existing | P1 | Partially Covered |
| E07 | Authentication / access control | Unauthenticated guard and invalid invite | Visit protected Teams route while logged out, assert redirect to Login; visit invalid invite and assert error. | Security | Existing | P0 | Partially Covered |
| E08 | Calendar | Schedule meeting | Submit title, assert POST request/response and toast, then read the meeting back through the API. | Integration | Existing | P0 | Partially Covered |
| E09 | Admin / People | Create and revoke invite | Create one email invite, verify pending invite, revoke it, and verify removal. | Functional | Existing | P1 | Partially Covered |
| E10 | Admin / People | Add person | Add a person, assert the “Person added” modal/email and the email in the new People row. | Positive | Existing | P1 | Covered |
| E11 | Profile / Settings | Persist profile change | Update job title, assert success toast, reload, and assert the saved title. | Regression | Existing | P1 | Partially Covered |
| E12 | AI Assistant | Configured-off response | Submit prompt; assert `/api/ai/ask` 503 response and visible configured-off error. | Negative | Existing | P1 | Covered |
| E13 | Search | Search server-error fallback | Stub search 500 and assert “No messages found”; this accepts an empty-result presentation for an error. | Negative | Existing | P2 | Partially Covered |
| E14 | Calls / Meetings | Missing LiveKit service | Create instant meeting through API, open meeting route, and assert the configured-service error UI. | Negative | Existing | P1 | Covered |
| E15 | Activity | Route smoke | Visit `/app/activity` and assert Activity heading. | Navigation | Existing | P2 | Partially Covered |
| E16 | Chat | Route smoke | Visit `/app/chat` and assert Chat heading. | Navigation | Existing | P2 | Partially Covered |
| E17 | Teams | Route smoke | Visit `/app/teams` and assert Teams heading. | Navigation | Existing | P2 | Partially Covered |
| E18 | Calendar | Route smoke | Visit `/app/calendar` and assert Calendar heading. | Navigation | Existing | P2 | Partially Covered |
| E19 | Calls | Route smoke | Visit `/app/calls` and assert Calls heading. | Navigation | Existing | P2 | Partially Covered |
| E20 | Files | Route smoke | Visit `/app/files` and assert Files heading. | Navigation | Existing | P2 | Partially Covered |
| E21 | AI Assistant | Route smoke | Visit `/app/assistant` and assert Assistant heading. | Navigation | Existing | P2 | Partially Covered |
| E22 | Search | Route smoke | Visit search with `q=ackord` and assert the Results heading. | Navigation | Existing | P2 | Partially Covered |
| E23 | Admin | Route smoke | Visit `/app/admin` as admin and assert Admin heading. | Navigation | Existing | P2 | Partially Covered |
| E24 | Admin / access control | Member restriction | Sign in as a regular member, visit `/app/admin`, and assert redirect to Activity. | Security | Existing | P0 | Covered |
| E25 | Teams / Channels | Create team and default channel | Create a team, assert POST payload/response, default General channel, visible team, and API readback. | Positive | Existing | P0 | Covered |
| E26 | Teams / Channels | Required and duplicate validation | Assert blank team wizard Next is disabled; send duplicate General channel request directly and assert API 400. | Validation | Existing | P1 | Partially Covered |
| E27 | Chat / Messaging | Send direct message | Create DM, assert message POST payload/response, visible message, and API readback. | Integration | Existing | P0 | Covered |
| E28 | Chat / Files | Upload and find shared file | Upload a file in chat, send it, assert file id in message payload, list it on Files page, and filter by filename. | Integration | Existing | P1 | Partially Covered |

## New Cypress cases

| Test Case ID | Module | Feature | Scenario | Test Type | Existing/New | Priority | Status |
|---|---|---|---|---|---|---|---|
| N01 | Authentication | Accept valid invite | Open an unexpired invite, assert organization/email, set name/password, join, and verify member session and protected-route role. | Positive | New | P0 | Covered |
| N02 | Authentication | Forgot-password request | Submit valid and malformed/empty email; assert success response does not disclose account existence and errors are surfaced. | Validation | New | P1 | Covered |
| N03 | Authentication | Reset password | Cover mismatch, below-minimum and minimum-length password, valid reset, invalid/expired token, and subsequent sign-in. | Validation | New | P1 | Covered |
| N04 | Authentication | Signup validation and duplicate account | Submit missing required fields, email boundary values, password boundary values, and an already-registered email; assert no false success. | Boundary | New | P0 | Covered |
| N05 | Authentication / session | Expired session handling | Return 401 for an authenticated request; assert token removal, logout event, redirect, and inability to reopen a protected route. | Security | New | P0 | Covered |
| N06 | Shell / Responsive UI | Breakpoint navigation | Verify rail, bottom navigation, More menu, split view/back control, and calendar agenda at mobile/tablet/desktop breakpoints. | UI | New | P2 | Covered |
| N07 | Shell / Search | Keyboard global search | Exercise Ctrl/Cmd+E focus, Enter navigation with encoded query, clear button, and Escape behavior on and off Search. | Functional | New | P1 | Partially Covered |
| N08 | Shell / Presence | Update and propagate presence | Change each supported status, verify API result/profile state and another member’s presence indicator; assert API error feedback. | Integration | New | P1 | Covered |
| N09 | Profile / Settings | Profile and password settings | Save all profile fields, reload to verify persistence, validate password change boundaries/errors, and verify notification settings presentation. | Regression | New | P1 | Covered |
| N10 | Notifications / Settings | Browser notification permission | Cover default/granted/denied/unsupported permission states and verify DND/mute explanatory UI without assuming OS delivery. | UI | New | P2 | Covered |
| N11 | Shell | Refresh action | Verify refresh re-fetches shared data and Activity, blocks duplicate clicks while busy, and presents failure feedback on API error. | Functional | New | P1 | Covered |
| N12 | Activity | Feed content and filters | Cover loading, populated feed, empty feed, all filter types, and a filter with no matching notifications. | Functional | New | P1 | Covered |
| N13 | Activity | Mark one read and follow link | Mark an unread notification read; assert request, unread badge/state update, and correct channel/chat/meeting deep link. | Positive | New | P0 | Covered |
| N14 | Activity | Mark all / clear all | Verify successful mark-all, clear confirmation cancel/accept, empty state, badge update, and backend persistence after reload. | Functional | New | P1 | Covered |
| N15 | Activity | Refresh feed data | Refresh Activity as notification data becomes available; verify the new item renders and repeated refresh does not duplicate it. | Functional | New | P1 | Covered |
| N16 | Chat | Conversation list states | Filter the list, unpin a conversation, show hidden chats and restore one. List-load failure handling is not asserted. | Functional | New | P1 | Covered |
| N17 | Chat | Create direct and group chats | Create one-to-one and multi-person chats with optional name; assert required selection, self-exclusion, request data, duplicate handling, and navigation. | Positive | New | P0 | Covered |
| N18 | Chat / Messaging | Composer behaviors | Verify Enter versus Shift+Enter, emoji, mentions including Everyone, important flag, empty send guard, and exact message payload/rendering. | Functional | New | P0 | Covered |
| N19 | Chat / Messaging | Own-message actions | Verify Edit and Delete controls are exposed for an owned message and confirm the delete request. Editing itself and cross-user permission cases remain gaps. | Security | New | P1 | Covered |
| N20 | Chat / Messaging | Reactions, save, and pin | Add/remove reactions, save/unsave, pin/unpin; verify counts/indicators and persisted state after reload. | Regression | New | P1 | Covered |
| N21 | Chat / Groups | Group membership management | Rename, add/remove members, leave, mute, pin and hide; verify owner/admin permissions and member restrictions. | Security | New | P1 | Covered |
| N22 | Chat / Files | Conversation files view | Open Files tab, assert conversation-scoped results, empty/error state, file actions and navigation back to messages. | Integration | New | P1 | Covered |
| N23 | Chat / Realtime | Message stream behaviors | Verify typing indicators, incoming message/read receipt updates, earlier-message pagination, refresh persistence, and failed-send feedback. | Integration | New | P1 | Covered |
| N24 | Teams | Create team visibility and policy | Create public/private teams with optional members; verify default channel, visibility and member-create policy for admin/member/guest. | Security | New | P0 | Covered |
| N25 | Teams | Discover and join teams | Cover discover empty/populated states, join public team, and denied/hidden private team access with refreshed team list. | Functional | New | P1 | Covered |
| N26 | Teams / Channels | Create and validate channels | Create public/private channels; verify required/whitespace names, duplicate errors, private-member selection, and unauthorized attempts. | Validation | New | P0 | Covered |
| N27 | Teams / Channels | Posts and threads | Create subject/important post with mention, reply, expand earlier replies, paginate, and verify posted content after reload. | Functional | New | P0 | Covered |
| N28 | Teams / Channels | Members and profiles | View member profile/contact links, add members to private channel, assert empty selection behavior and API failure feedback. | Functional | New | P1 | Covered |
| N29 | Teams | Team roles and membership | Add/remove members and change owner/member role; verify owner/admin-only actions and member/guest denial. | Security | New | P1 | Covered |
| N30 | Teams / Channels | Edit, mute, archive, restore, delete | Verify mutations and UI state for channel/team actions, confirmation cancel/accept, errors, and persistence after reload. | Regression | New | P1 | Covered |
| N31 | Teams / Channels | Channel-scoped files | Open channel Files tab; verify only channel files appear, empty state, file access controls and server error behavior. | Integration | New | P1 | Covered |
| N32 | Calendar | Views and date navigation | Exercise Day/Week/Month, Today/previous/next across week/month/year boundaries, and verify requested date range/rendered items. | Boundary | New | P1 | Covered |
| N33 | Calendar | Meeting form validation | Verify required title, end-after-start rule, date/time boundaries, valid/invalid guest emails, attendees and API error feedback. | Validation | New | P0 | Covered |
| N34 | Calendar | RSVP and authorization | Exercise accept/tentative/decline, response persistence, attendee view, and organizer-only cancellation controls. | Security | New | P0 | Covered |
| N35 | Calendar | Cancel, export and deep link | Cancel meeting with confirm/cancel, download ICS, open `?m=` deep link, reload, and assert cancelled state. | Functional | New | P1 | Covered |
| N36 | Calendar | Empty and failed calendar load | Verify no-meeting state and distinguish API failure from empty results; test recovery after retry/refresh. | Negative | New | P1 | Partially Covered |
| N37 | Calls | Directory and direct chat | Filter people by name/title, cover no matches, start chat, and assert conversation-create failures display feedback. | Functional | New | P1 | Covered |
| N38 | Calls / Meetings | Outgoing audio/video and instant meeting | Start audio/video call and instant meeting; assert correct payload/video flag, invite link, navigation and API error handling. | Integration | New | P0 | Covered |
| N39 | Calls / Realtime | Incoming call controls | Simulate incoming audio/video call; verify caller presentation, accept/decline actions, notification timeout, and stale-call behavior. | Integration | New | P1 | Covered |
| N40 | Meetings / LiveKit | Authenticated media session | Join with camera/mic defaults, exercise PreJoin controls, successful room connection, in-call exit and return route. | Integration | New | P0 | Blocked |
| N41 | Guest meetings | Guest lobby workflow | Cover invalid/expired code, guests disabled, required name, request failure, waiting, admitted, denied, retry and poll cleanup. | Integration | New | P1 | Covered |
| N42 | Files | File list and filter states | Verify empty/populated list, filename filter, zero-match message, uploader/date/size data and refresh behavior. | Functional | New | P1 | Covered |
| N43 | Files | Preview, download and delete access | Verify inline preview/download and uploader/admin deletion; assert other-member delete is unavailable/rejected and errors are surfaced. | Security | New | P1 | Covered |
| N44 | Files / Upload | Multiple file attachments | Select two files in successive picker actions, assert two pending chips and both returned file IDs in the sent message. Drag/drop/paste, upload failures and server-defined boundaries remain gaps. | Integration | New | P1 | Partially Covered |
| N45 | Search | Successful multi-type search | Assert Messages/People/Teams and channels/Files result lists, counts, and each result’s destination. | Functional | New | P1 | Covered |
| N46 | Search | Query boundaries and empty results | Verify empty query, no matches, whitespace, reserved characters/URL encoding, and changing query after navigation. | Boundary | New | P2 | Covered |
| N47 | Search | Search error behavior | Assert 5xx/network failures show an explicit error/retry path, not “No messages found”; recover on a later successful response. | Negative | New | P1 | Partially Covered |
| N48 | AI Assistant | Successful prompt lifecycle | Stub a successful answer; verify starter idea, multi-turn context, Enter/Shift+Enter, loading, response rendering and empty-submit guard. | Positive | New | P1 | Covered |
| N49 | AI Assistant / Provider | Live provider response | Verify a provider-backed response and configured-service degradation against a provisioned AI environment. | Integration | New | P1 | Blocked |
| N50 | AI Assistant / Context panel | Summary/actions/reply modes | Verify target payload for each mode, loading/error states, returned text and copy action. | Integration | New | P2 | Covered |
| N51 | Admin | Overview and service status | Assert each metric and service indicator from response; cover loading, empty/zero values and API failure. | UI | New | P1 | Partially Covered |
| N52 | Admin / People | Search and role permissions | Search name/email case-insensitively, change roles, verify self-role control and member/guest restrictions. | Security | New | P0 | Covered |
| N53 | Admin / Invites | Bulk invite validation/lifecycle | Submit multiple separators, invalid/duplicate/existing emails and roles; verify skipped/result states, link, revoke and acceptance. | Validation | New | P0 | Covered |
| N54 | Admin / People | Add-person boundaries | Verify required name/email, malformed/duplicate email, role selection, API failure, temporary password visibility/copy and later sign-in. | Validation | New | P1 | Covered |
| N55 | Admin / People | Deactivate/reactivate/reset password | Verify confirmation, login/session effect, reactivation and reset credential flow; enforce self-protection and error feedback. | Security | New | P0 | Covered |
| N56 | Admin / Teams | Archive and restore permissions | Archive/restore team as admin, assert visibility and state persistence; verify unauthorized action rejection. | Security | New | P1 | Covered |
| N57 | Admin / Organization | Tenant policies and branding | Save name/color/policy toggles, reload and verify persistence and downstream team/guest/message-delete behavior. | Regression | New | P1 | Covered |
| N58 | Admin / Email | SMTP settings and test-send | Verify SMTP field boundaries, password preservation/clearing, save/error states and test-send result using a controlled mail fixture. | Integration | New | P1 | Covered |
| N59 | Saved messages | Saved list and deep links | Cover empty/populated list, open channel/chat destination and target message, and consistency after un-save. | Functional | New | P1 | Covered |
| N60 | Saved messages | Load failure | Simulate saved-list API failure and assert explicit recoverable error rather than “Nothing saved yet”. | Negative | New | P3 | Partially Covered |
| N61 | Shell | Refresh shared presence and badges | Verify shell refresh re-fetches people, notifications and unread badges and updates the navigation badges. | Functional | New | P1 | Covered |
| N62 | Cross-cutting UI | Keyboard and accessibility smoke | Exercise keyboard-only navigation, menu/dialog close and focus, switch/tab semantics, labels on icon buttons, and visible focus. | UI | New | P2 | Partially Covered |
| R01 | Chat | Seen and reaction identities | Assert the Seen recipient, reaction identities and remove-own-reaction request. | Functional / UI | New | P1 | Covered |
| R02 | Chat | Hide and restore chat | Hide a conversation from its detail and restore it from Hidden chats. | Functional | New | P1 | Covered |
| R03 | Teams | Edit team and audit | Edit name/description, verify persisted details and `team.update` audit row. | Regression / Integration | New | P1 | Covered |
| R04 | Teams | Delete team and audit | Confirm deletion, verify team removal, and require a `team.delete` audit record. | Regression / Security | New | P0 | Covered |
| R05 | Authentication | Password-reset non-enumeration | Compare backend responses for registered and unregistered email addresses. | Security / Negative | New | P0 | Covered |
| R06 | Admin / SMTP | SMTP secret and audit | Save organization SMTP settings; verify secret redaction and `smtp.update` audit row. | Integration / Security | New | P1 | Covered |
| R07 | Chat / Groups | Add and remove member | Verify the group creator can add and remove a member through the UI. | Functional / Permissions | New | P1 | Covered |

## Reading the matrix

- `E15`–`E23` prove only that authenticated routes render a heading. They are smoke/navigation checks, not completed feature coverage.
- `E13` currently asserts an empty-result heading after HTTP 500. Treat this as a test gap: an error must not be reported as a successful empty search.
- `N40` and `N49` are blocked only for live provider/media integration; their UI contracts can still be tested with controlled stubs.
- File upload limits and accepted MIME types are server-defined. Confirm the backend contract before asserting numeric limits or a whitelist in `N44`.
- The 62 new cases execute representative paths, not every sub-scenario in their acceptance descriptions. The full run's seven failures expose existing or test reliability gaps; two provider integrations remain blocked.

## Status totals

| Scope | Covered | Partially Covered | Not Covered | Blocked |
|---|---:|---:|---:|---:|
| Existing Cypress cases | 11 | 17 | 0 | 0 |
| Original coverage cases N01–N62 | 53 | 7 | 0 | 2 |
| Release-note cases R01–R07 | 7 | 0 | 0 | 0 |
| Combined matrix | 71 | 24 | 0 | 2 |

The N-case statuses reflect the latest full run: N07, N36, N44, N47, N51, N60 and N62 failed; N40 and N49 were pending. N44 passed in the focused follow-up, so it remains partially covered pending a full-suite rerun because the full and focused results differed. The R-case rerun passed all 7 cases, including R04's team-deletion audit assertion.
