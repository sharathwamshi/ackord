# Ackord Web Test Gap Analysis

## Executive findings

The web source implements substantially more than the original 28 Cypress scenarios exercised. Static inspection confirms **15 testable product areas/surfaces**, **28 existing `it()` cases** across six specs, **62 broad coverage cases** (`N01`–`N62`), and **7 release-specific cases** (`R01`–`R07`). The complete Cypress suite was rerun through the project wrapper: **97 tests across 13 specs, 95 passed, 0 failed and 2 pending**. The pending tests require LiveKit and provider-backed AI services.

No complete module-level coverage can be claimed. At the module level, all 15 discovered surfaces have at least one test or smoke assertion, but all 15 remain only partially covered; many individual workflows are still untested. The real LiveKit media session and provider-backed AI response remain blocked by missing test services; desktop bridge behavior and real Socket.IO event/reconnect workflows remain untested.

### Coverage summary

| Measure | Finding |
|---|---|
| Discovered modules/surfaces | 15 |
| Existing Cypress tests | 28 |
| Existing exact-scenario rows | 11 Covered, 17 Partially Covered |
| Broad coverage cases | 62 (`N01`–`N62`) |
| Release-specific cases | 7 (`R01`–`R07`) |
| Combined new tests | 69 |
| Combined matrix rows | 97 |
| Combined scenario statuses | 71 Covered, 24 Partially Covered, 0 Not Covered, 2 Blocked |
| Latest complete Cypress run | 95 passed, 0 failed, 2 pending |
| Release-specific focused rerun | 7 passed, 0 failed |
| Focused follow-up | Calls/Files/Search passed the local retry and N23; N40 remains pending |
| Fully covered modules | 0 |
| Partially covered modules | 15 |
| Fully untested modules | 0; untested sub-features remain extensive |
| Untested acceptance sub-scenarios | Numerous; not separately countable from the source-based inventory |
| Blocked live integrations | 2 (LiveKit media and provider-backed AI) |

“Covered” in the matrix applies only to the narrow assertion in that row. It does not imply the entire named module is covered.

### Coverage by discovered module

| Module / surface | Current classification | Evidence and remaining gap |
|---|---|---|
| Authentication and access control | Partially covered | Invite acceptance, signup/session, recovery/reset, 401 expiry and Admin route denial have scenarios; broader token, guest-role and server-side authorization cases remain. |
| Shell and navigation | Partially covered | Responsive layout, refresh, badges, search query and profile actions are exercised; Escape handling and keyboard menu activation fail. |
| Realtime, presence and notifications | Partially covered | REST badges/presence refresh, incoming call and notification workflows are covered narrowly; real Socket.IO events, reconnect and desktop notifications are not. |
| Activity | Partially covered | Populated filters, mark-read/deep link, mark-all/clear and refresh are tested; role variants, all link types and persistent server-side state need more coverage. |
| Chat and messaging | Partially covered | Group creation, message send/actions, save/pin, membership/error behavior, hidden-chat restore, pagination and scoped files are sampled; cross-session realtime and many action boundaries remain. |
| Teams and channels | Partially covered | Public/private team/channel flows, discover/join, posts/threads, member roles, archive/mute, and scoped files are sampled; broader policy/permission combinations remain. |
| Calendar | Partially covered | Date views/ranges, meeting validation, RSVP, deep link, ICS and cancellation are exercised; failed-load alert is missing. |
| Calls and meetings | Partially covered | Directory, outgoing/incoming controls, guest lobby and configured-service fallback are tested; successful LiveKit media remains blocked. |
| Files | Partially covered | Filtering, metadata, deletion controls and multi-file message attachment are tested; upload boundary, paste/drop, interruption and cross-user permission cases remain. |
| Search | Partially covered | Multi-type results/navigation and query encoding pass; 500 response is shown as empty results instead of an explicit error. |
| AI Assistant | Partially covered | Stubbed multi-turn and context-panel modes plus configured-off response are tested; provider-backed response remains blocked. |
| Admin and organization governance | Partially covered | People search/role, invites, create/deactivate/reset, team archive, tenant settings and SMTP are sampled; overview failure raises an unhandled rejection and audit coverage is absent. |
| Profile and personal settings | Partially covered | Profile fields/password/presence and notification permission presentation have scenarios; persistence and cross-user propagation are not comprehensive. |
| Saved messages | Partially covered | N59 opens saved channel/chat items; N60 fails because the app reports a failed request as an empty list. |
| Responsive and desktop surfaces | Partially covered | N06 checks viewport/split-layout changes; N62 exposes a keyboard menu gap. Desktop bridge behavior remains untested. |

### Evidence classes

**Narrow scenarios directly asserted:** valid invite acceptance, signup/session refresh/logout/relogin, password recovery/reset, 401 session expiry, responsive layout, Activity filters/read/clear/refresh, group chat and message actions, team/channel creation and management, calendar date/RSVP/cancel flows, call controls and guest admission request, file filtering/deletion/multi-file attach, multi-type Search results, stubbed AI/context modes, Admin user/invite/tenant/SMTP flows, Saved deep links and shell badge refresh. Several error-state/accessibility scenarios are deliberately failing to expose UI gaps; see the failure table.

**Partially covered modules:** all 15 rows above. Each has at least one test or smoke assertion, but none has evidence for a complete module workflow.

### Latest full-run failures and follow-up

| Case | Observed result |
|---|---|
| N07 | After clearing global search and pressing Escape on Search, the URL retained the previous encoded query. |
| N36 | A stubbed 500 is received, but the Calendar page does not render the asserted error alert. |
| N44 | The full run observed only one pending-file chip after two uploads. A focused rerun passed the revised sequential two-file picker flow and asserted both IDs; rerun the full suite to confirm stability. |
| N47 | Search 500 response was observed, but the UI did not expose the expected error alert and falls back to empty results. |
| N51 | Admin overview 500 caused an unhandled promise rejection (`Overview service unavailable.`). |
| N60 | Saved Messages API failure did not show an error alert; the UI presents the failure as an empty list. |
| N62 | Keyboard activation of the profile/status menu did not open the menu in the accessibility smoke test. |

The full broad run had 53 passes, 7 failures and 2 pending cases. N40 (LiveKit) and N49 (provider-backed AI) were pending because the required services were not provisioned. The focused Calls/Files/Search rerun passed N44 and N45–N46, failed N47 on its expected missing error UI, and left N40 pending. The release-note rerun passed all 7 cases, including R04's delete request, entity removal and `team.delete` audit record.

**Newly exercised, still incomplete:** Saved Messages has a populated-list/deep-link case; its failed-request state is currently rendered like an empty list. Responsive navigation has a narrow viewport-switch case; keyboard menu activation does not pass its smoke case. The December release-specific matrix is in [DEC_2026_RELEASE_TEST_PLAN.md](./DEC_2026_RELEASE_TEST_PLAN.md); R04 now passes after the deletion audit transaction was corrected. Desktop bridge behavior remains untested. Other broad scenarios are inventoried as `N01`–`N62` in the matrix and detailed in [TEST_SCENARIOS.md](./TEST_SCENARIOS.md).

**Environment-blocked end-to-end scenarios:** live authenticated LiveKit media connection (`N40`) and provider-backed AI response (`N49`) are explicitly pending in Cypress until suitable test services are provisioned. Existing cases exercise configured-off/missing-service behavior.

## Application discovery

### Routes and access boundaries

Routes are registered in [`src/main.jsx`](../src/main.jsx):

| Route | Access / behavior |
|---|---|
| `/login` | Public while signed out; authenticated users are redirected into `/app`. |
| `/signup` | Public organization signup; authenticated users are redirected into `/app`. |
| `/forgot-password` | Public password-reset request form. |
| `/reset-password/:token` | Public token-based password-reset form. |
| `/invite/:token` | Public invite lookup and acceptance. |
| `/join/:code` | Public guest meeting details and lobby request. |
| `/app/meet/:id` | Authenticated meeting join/media experience. |
| `/app` | Authenticated shell; index redirects to `/app/activity`. There is no separate dashboard page. |
| `/app/activity` | Activity/notification feed. |
| `/app/chat`, `/app/chat/:id` | Conversation list and selected conversation. |
| `/app/teams`, `/app/teams/c/:cid` | Team/channel list and selected channel. |
| `/app/calendar` | Calendar views, meeting creation/details. |
| `/app/calls` | People directory and call/instant-meeting actions. |
| `/app/files` | Organization-visible files. |
| `/app/assistant` | Prompt-based AI assistant. |
| `/app/search` | Search results across messages, people, teams/channels and files. |
| `/app/admin` | Admin-only shell route; non-admin users are redirected to `/app`. |
| Any unmatched path | Redirects to `/app` (which applies its normal access guard). |

### Verified modules and observed functionality

1. **Authentication and access control** — login, organization signup, forgot/reset password forms, invite acceptance, public/private routing, session restoration from `ackord.token`, logout, 401-driven logout event, and admin route guard.
2. **Application shell and navigation** — left navigation, mobile bottom navigation/More menu, organization branding, global search, keyboard shortcuts, refresh, profile/status menu, badge display, and incoming-call/lobby banners.
3. **Realtime, presence and notifications** — Socket.IO connectivity indicator, presence/status updates, notification events, unread badges, call/lobby events, desktop bridge hooks and browser Notification permission request.
4. **Activity** — notification feed, kind/unread filters, mark one/all read, clear all, supported notification deep links, retryable initial-load error.
5. **Chat and messaging** — direct/group conversations; search/filter, hidden/restore, pin/mute, membership; message composer, mentions, emoji, important flag, files; reactions, save/pin/edit/delete; read receipts, typing and earlier-message loading; in-call chat.
6. **Teams and channels** — create public/private teams, discover/join, channels including private membership, channel posts and threaded replies, member profiles, management/roles, mute/edit/archive/delete, channel files and meeting entry points.
7. **Calendar** — Day/Week/Month views, date navigation, scheduling with people/guest email/channel context, meeting detail, RSVP, cancellation, join link and ICS export.
8. **Calls and meetings** — people search, DM/audio/video call actions, instant meetings, incoming call accept/decline, authenticated PreJoin/LiveKit room, in-call chat, guest join and lobby states.
9. **Files** — shared-file lists in the global, conversation and channel scopes; filter, inline view, download and role/uploader-controlled delete; upload is provided through the message composer.
10. **Search** — query-driven message, people, team/channel and file result tabs with result-specific navigation.
11. **AI Assistant** — prompt-based assistant, starter prompts, multi-message local thread, configured-off/error output, and context panel modes for summary/action items/reply draft with copy.
12. **Admin and organization governance** — overview metrics/service configuration indicators; people search, roles, add/invite, deactivate/reactivate/reset password; team archive/restore; organization branding/policy; SMTP settings/test; audit log.
13. **Profile and personal settings** — presence, avatar color, name/title/phone/status message, password change, browser notification preference state, saved-message entry point.
14. **Saved messages** — Saved Messages modal with chat/channel deep links; the shell exposes it from the profile menu. There is no functional test evidence.
15. **Responsive and desktop surfaces** — Responsive split views, mobile navigation/calendar agenda and optional desktop bridge hooks. There is no functional test evidence.

The module inventory is limited to behavior present in the web source. “Dashboard” is not a separate feature: `/app` redirects to Activity. Profile and Saved Messages are shell modals, not standalone routes. Settings in Admin are organization settings, distinct from the user profile/settings modal.

## Existing test analysis

The existing specs contain 28 tests. Their setup uses [`cypress/support/commands.js`](../cypress/support/commands.js): admin setup provisions/logs in an admin through the API and UI, `cy.session()` caches sessions, and some specs create members through the admin API. The page objects wrap form/navigation steps but do not add assertions beyond the specs.

### `activity.cy.js` — 3 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E01 | Log in; stub `GET /api/notifications` as 500, reload, assert response, `[role=alert]` message and absence of empty-state title; change stub to 200 `[]`, click Try again, assert empty state and alert gone. | UI + intercepted API; retry path. | Good error/retry test. No normal populated feed, filters, successful mark-read/clear, or deep link. |
| E02 | Seed one unread notification; stub `POST /api/notifications/read` as 500; reload, assert unread class, click Mark all read, assert status/toast and unread class remains. | UI + intercepted API; verifies failure does not optimistically clear item. | Does not assert unchanged badge count or successful mark-all path. |
| E03 | Seed one unread item; stub same endpoint as 500; click row, assert request body `{ ids: [id] }`, response status, error toast and unread class. | UI + intercepted API. | Seed has no link, so it does not assert navigation behavior after the read failure; no successful read case. |

### `auth.cy.js` — 4 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E04 | Fill signup form with unique org/name/email/password; intercept registration; assert 200, Activity route/heading, token is a string; reload, sign out, sign in with same credentials and assert Activity. | UI + intercepted API; session persistence and relogin. | Does not assert token is nonempty or removed on logout; no duplicate signup, valid invite or recovery flow. |
| E05 | Intercept login; submit a unique nonexistent email and wrong password; assert 401, exact API error and visible UI error. | UI + intercepted API. | No empty required-field, malformed-login email, rate limiting or account lockout scenario (not asserted as a feature). |
| E06 | Enter malformed email and short password on signup; inspect browser `typeMismatch`, `minLength`, and current value length. | Browser-native validation only; no API call is asserted. | The test never submits, checks required fields, or validates exact 7/8-character boundary. |
| E07 | Visit `/app/teams` unauthenticated and assert Login route/heading; visit invalid invite token and assert invalid/expired message. | Browser route plus application/backend response. | No successful invite acceptance, expiry/session invalidation, guest role or other privileged API check. |

### `calendar-admin.cy.js` — 4 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E08 | Open Calendar, create meeting with unique title, assert POST payload title, 200 response/body, toast; authenticated `cy.request` fetches meetings and checks title exists. | UI + API request/response + readback. | Does not assert date/time, attendees, guest emails, visible calendar entry, validation, duplicate handling or failure UI. |
| E09 | Admin opens People; creates a single invite; asserts dialog contains email; returns to pending invites, revokes it, asserts list and email removed. | UI backed by real API. | No endpoint response assertion, invite acceptance, invalid/duplicate/multiple email handling, role selection or revoke failure. |
| E10 | Admin adds a person with name/email; asserts “Person added” modal/email; closes it and asserts email appears in table. | UI backed by real API. | No request/role assertion, malformed/duplicate email or error path; does not assert that a temporary password is visible in the modal or absent elsewhere after close. |
| E11 | Open profile Settings modal; change Job title; assert success toast; reload, reopen modal and assert value. | UI + persistence across reload. | Only one profile field and the success path; no password, other fields, validation or API failure. |

### `integrations.cy.js` — 3 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E12 | Open Assistant, submit prompt; assert `/api/ai/ask` returns 503 with configured-off text and matching visible assistant error. | UI + real API response. | Confirms only the configured-off case; no successful provider response, retry or multi-turn behavior. |
| E13 | Intercept exact search request with delayed 500; assert spinner, status 500, then “No messages found.” | UI + intercepted API. | Weak/misleading: a server error is asserted as an empty successful result. No explicit error state or retry; this should be corrected in a future test change only after approval. |
| E14 | Make real API request to create instant meeting; use returned id to visit meeting route; assert “Can’t join” and missing meeting-server message. | API setup + UI. | Explicitly exercises missing LiveKit configuration, not a successful meeting/media session. |

### `navigation.cy.js` — 10 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E15 | Log in as admin, visit `/app/activity`, assert Activity heading. | UI route smoke only. | No feed, filters, read action, API state, empty/error state or workflow assertion. |
| E16 | Log in as admin, visit `/app/chat`, assert Chat heading. | UI route smoke only. | No conversation-list state, chat creation, message, API state or workflow assertion. |
| E17 | Log in as admin, visit `/app/teams`, assert Teams heading. | UI route smoke only. | No team/channel state, post, membership, API state or workflow assertion. |
| E18 | Log in as admin, visit `/app/calendar`, assert Calendar heading. | UI route smoke only. | No calendar data, date navigation, meeting actions, API state or workflow assertion. |
| E19 | Log in as admin, visit `/app/calls`, assert Calls heading. | UI route smoke only. | No directory, call action, API state or meeting workflow assertion. |
| E20 | Log in as admin, visit `/app/files`, assert Files heading. | UI route smoke only. | No file listing, filtering, preview/download, permissions or API state assertion. |
| E21 | Log in as admin, visit `/app/assistant`, assert Assistant heading. | UI route smoke only. | No prompt, response, loading/error state or API assertion. |
| E22 | Log in as admin, visit `/app/search?q=ackord`, assert Results heading. | UI route smoke only. | No query handling, tabs, results, navigation, empty/error state or API assertion. |
| E23 | Log in as admin, visit `/app/admin`, assert Admin heading. | UI route smoke only. | No Admin tabs/data/actions, role constraints, API state or workflow assertion. |
| E24 | Create member via API, log in as member, visit `/app/admin`; assert redirect to Activity and heading. | API setup + UI route authorization. | Useful route guard evidence; does not assert Admin nav link is hidden or server-side authorization on admin endpoints. |

### `teams-chat.cy.js` — 4 tests

| ID | Actual steps and assertions | Test evidence | Gaps / quality |
|---|---|---|---|
| E25 | Create admin/member fixture; create team with name/description; assert create request payload, 200 response, default General channel, visible team, and API list contains team. | UI + API request/response + readback. | Only default public path with no selected extra members; no private/permission/discover/join coverage. |
| E26 | Open Create Team and assert Next disabled while name is blank; create a team; directly POST duplicate `General` channel and assert API 400/error text. | UI validation + direct API negative assertion. | Duplicate-channel failure bypasses channel UI, so no toast/error rendering asserted. No blank channel-name or private-channel boundary. |
| E27 | Start a DM with created member; assert recipient heading; send message; assert POST payload/body and response; assert visible text and API message-list readback. | UI + API request/response + readback. | Direct text-only happy path; no group, edit/delete, mentions, reactions, persistence after browser reload, failed send or realtime behavior. |
| E28 | In DM upload text file; assert upload status, pending/progress UI and attached chip; send message and assert file id; open Files, assert API response includes filename, filter, assert matching row. | UI + API upload/message/list. | Useful cross-surface upload path. Does not verify file bytes/content, download, preview, deletion authorization, upload failure/limits or zero-match state. |

## Duplicated, weak and missing evidence

- **No exact scenario duplicates were found.** Activity mark-all failure and single-read failure are related but exercise separate requests/state behavior. Route smoke tests overlap with the modules’ deeper tests only at the “page opened” level; they do not duplicate functional assertions.
- The nine route-heading tests provide broad mount confidence but can pass while data loaders or actions are broken; they do not count as functional coverage.
- `E13` codifies a misleading 500-to-empty-result behavior and must not be used as evidence that search error handling is correct.
- `E06` checks native validity properties without attempting submission; it does not prove that the browser prevents the request.
- `E26` tests duplicate-channel API rejection but bypasses the UI path that should display the failure.
- Positive Activity feed/filter/read/clear paths are absent despite three error-path tests.
- Chat, Teams, Calendar, Calls, Files, Search, Assistant and Admin each have major functional surfaces not covered by the existing narrow scenarios; see `N01`–`N62`.
- Settings, Saved Messages, incoming-call handling, guest join/lobby, WebSocket-driven updates, mobile breakpoints and accessibility/keyboard behavior have no functional Cypress evidence.
- The configured base viewport is 1440 × 1000 in [`cypress.config.js`](../cypress.config.js); specs do not change viewport.
- `scripts/run-e2e.js` provisions an isolated temporary SQLite database/uploads directory and starts backend + Vite for headless E2E. Prefer that controlled setup for future execution; interactive tests run against whatever services/database the developer starts.

## Highest-risk gaps

1. **Access/session lifecycle:** valid invite, password recovery, expired token, deactivated-user behavior and backend permission enforcement.
2. **Core collaboration:** group chat, channel posts/threads, member permissions, edits/deletes, reactions and cross-user realtime behavior.
3. **Business workflows:** meeting validation/RSVP/cancellation, call controls, guest lobby, file authorization and successful search.
4. **Misleading error presentation:** Search, Chat, Files, Saved and Calendar loaders contain client fallbacks that can represent server failures as empty data; tests should distinguish empty state from failure.
5. **Unavailable production integrations:** live LiveKit and provider-backed AI require a configured test environment before an end-to-end success claim.
6. **Responsive, accessibility and persistence coverage:** fixed desktop viewport leaves mobile layout, keyboard access, socket recovery and many browser-refresh behaviors unverified.

## Review boundary

This is a source-based coverage assessment, not an application security review, backend contract audit, accessibility certification or proof of production readiness. Backend-defined file limits, SMTP delivery, provider configuration and exact authorization rules should be confirmed against their API contracts/environment before writing assertions that assume specific limits or service behavior.
