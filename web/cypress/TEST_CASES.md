# Ackord Web UI — Test Cases & User Use Cases

**Scope:** `web/` React 18 + Vite frontend (`cy.intercept()` stubbed/spied API perspective; no backend/mobile/desktop modifications).

---

## 1. End-to-End User Test Cases (Use Cases)

### UC-01: New Organisation Onboarding & Daily Collaboration Flow
1. **Signup & Session Restore:** Unauthenticated user visits `/signup`, enters organisation name, full name, work email, and password (≥ 8 chars), submits, and lands on `/app/activity` with `ackord.token` persisted. Reloading preserves the authenticated session.
2. **Activity Triage:** User filters Activity notifications (`Unread`, `Mentions`), marks one item read, clicks `Mark all read`, and deep-links from a notification to a channel or chat.
3. **Team & Channel Collaboration:** User navigates to `/app/teams`, creates a public or private team, creates a channel, posts a thread with Subject + Important flag + `@mention`, replies in thread, and checks the `Members` tab profile modal.
4. **Direct & Group Chat + File Sharing:** User navigates to `/app/chat`, creates a DM or group chat, attaches/uploads a file, sends messages, reacts, pins, saves, edits, and deletes a message.
5. **Calendar Scheduling & RSVP:** User navigates to `/app/calendar`, switches Day/Week/Month views, schedules a meeting with internal attendees and guest emails, opens `MeetingDetails`, exports `.ics`, and cancels or RSVPs.
6. **Calls & Meetings:** User navigates to `/app/calls`, searches for a colleague, triggers an audio/video call or instant meeting (`/app/meet/:id`), tests `PreJoin` / unavailable LiveKit error handling, and returns to the app.
7. **Files & Global Search:** User navigates to `/app/files` to filter/download/delete shared files, then presses `Ctrl+E` to focus topbar global search, submits a query to `/app/search?q=...`, and inspects Messages / People / Teams / Files tabs.
8. **AI Assistant:** User opens `/app/assistant` (and `AiPanel` from a chat/channel), submits a prompt or starter idea, and verifies response or `503` configured-off fallback.
9. **Administration (Admin Only):** Admin opens `/app/admin`, inspects `Overview`, adds/invites/deactivates/resets password for users in `People`, archives/restores a team in `Teams`, updates branding/policies/SMTP in `Settings`, and reviews `Audit log`.
10. **Profile, Saved Messages & Logout:** User opens `StatusMenu` → updates presence (`Busy`/`DND`), edits profile & password in `SettingsModal`, opens `SavedModal` to jump to a saved message, then clicks `Sign out` and confirms redirect to `/login` and protected route blocking.

### UC-02: Invited Member & Password Recovery Flow
1. User clicks `/invite/:token`, sees organisation/email details, sets name & password, submits, and enters `/app/activity` as a non-admin (`member`) user.
2. Member attempts to visit `/app/admin` directly and is redirected back to `/app/activity`.
3. User signs out, visits `/forgot-password`, submits work email, then opens `/reset-password/:token`, sets matching passwords, and returns to `/login`.

### UC-03: External Guest Meeting Lobby Flow
1. Unauthenticated guest visits `/join/:code`, sees meeting title & host org, enters their name, clicks `Ask to join`, sees `Waiting to be let in…` spinner while polling `/api/public/lobby/:request_id`, and handles either `admitted` (entering meeting room) or `denied` (`You weren't admitted`).

---

## 2. UI & Functional Test Cases

| Test ID | Module | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|---|
| TC-AUTH-01 | Auth (`/login`) | Valid login and session restore | User exists; `/api/auth/login` returns 200 + token | Visit `/login`, enter valid email & password, click `Sign in`, reload page | Redirects to `/app/activity`; `ackord.token` stored in `localStorage`; reload keeps user signed in | P0 | Automated |
| TC-AUTH-02 | Auth (`/login`) | Invalid credentials (401) | `/api/auth/login` returns 401 `{ error }` | Visit `/login`, enter wrong credentials, click `Sign in` | `.form-error` displays `Email or password is incorrect.` and stays on `/login` | P0 | Automated |
| TC-AUTH-03 | Auth (`/login`) | Empty / malformed email HTML5 validation | On `/login` | Type `bad-email` in email input, submit | Browser `validity.typeMismatch` is `true`; `/api/auth/login` is not called | P1 | Automated |
| TC-AUTH-04 | Auth (`/signup`) | Organisation signup happy path | `/api/auth/register-org` returns 200 | Visit `/signup`, fill org name, full name, email, 8+ char password, submit | Redirects to `/app/activity`; `ackord.token` saved | P0 | Automated |
| TC-AUTH-05 | Auth (`/signup`) | Password minimum length & duplicate email (400) | `/api/auth/register-org` returns 400 for duplicate | Enter short password (<8 chars) to verify `minLength=8`; then submit valid length with duplicate email | Short password fails native constraint; 400 displays `.form-error` message | P1 | Automated |
| TC-AUTH-06 | Auth (`/forgot-password`) | Request password reset link & error state | `/api/auth/forgot-password` 200 & 500 stubs | Visit `/forgot-password`, enter email, submit; retry on 500 | Shows `.form-success` confirmation on 200; `.form-error` on 500 | P1 | Automated |
| TC-AUTH-07 | Auth (`/reset-password/:token`) | Mismatch validation, valid reset, expired token (400) | `/api/auth/reset-password` stubbed | Enter mismatched confirm password → submit; then enter matching 8+ char passwords | Client shows `Passwords do not match.`; valid 200 navigates to `/login`; 400 shows error | P1 | Automated |
| TC-AUTH-08 | Auth (`/invite/:token`) | Valid invite acceptance & invalid/expired invite (404) | `/api/auth/invite/:token` stubbed | Visit valid invite, enter name & password, join; visit invalid token | Valid invite signs in to `/app/activity`; invalid token renders `.form-error` | P1 | Automated |
| TC-AUTH-09 | Auth Guards | Protected route redirect & logout cleanup | Unauthenticated; then authenticated | Visit `/app/teams` unauthenticated; sign in, then click `Sign out` | Unauthenticated redirects to `/login`; `Sign out` clears `ackord.token` and redirects to `/login` | P0 | Automated |
| TC-SHELL-01 | Shell & Nav | Desktop rail navigation across all routes | Signed in as admin | Click each nav item (`Activity`..`Admin`) | Correct `h2` heading renders for every route | P0 | Automated |
| TC-SHELL-02 | Shell & Nav | Non-admin access control on `/app/admin` | Signed in with `role: 'member'` | Confirm `Admin` link hidden in rail; visit `/app/admin` directly | `Admin` nav item is absent; direct visit redirects to `/app/activity` | P0 | Automated |
| TC-SHELL-03 | Shell & Shortcuts | Keyboard shortcuts `Ctrl+E` and `Escape` | Signed in on `/app/activity` | Press `Ctrl+E`, type query, press `Escape`; also submit search with `Enter` | `Ctrl+E` focuses `#global-search`; `Escape` clears query; `Enter` navigates to `/app/search?q=...` | P1 | Automated |
| TC-SHELL-04 | Shell & Status | Presence status change, Refresh button & error toast | Signed in | Open profile menu, select `Do not disturb`; click topbar `Refresh` (200 & 500) | `PATCH /api/auth/me` sends `{ status: 'dnd' }`; Refresh shows `Refreshed` toast on 200 or error toast on 500 | P1 | Automated |
| TC-SHELL-05 | Shell Responsive | Mobile viewport (`375x812`) bottom nav & `More` menu | Signed in at `375x812` | Inspect `.rail` and `.bottom-nav`; open `More` menu | Desktop `.rail` hidden; `.bottom-nav` visible; `More` opens `Calls`, `Files`, `Assistant`, `Admin` | P1 | Automated |
| TC-ACT-01 | Activity | Loading spinner, empty state, and populated feed | `/api/notifications` delayed then 200 | Load `/app/activity` with delay, then empty `[]`, then populated items | Spinner shown during load; empty state `You're all caught up` shown for `[]`; rows render when populated | P1 | Automated |
| TC-ACT-02 | Activity | Filter notifications (`All`, `Unread`, `Mentions`, `Replies`) | Mix of read/unread notifications | Select each filter in Filter menu | List filters accurately by read status and `kind` | P1 | Automated |
| TC-ACT-03 | Activity | Mark single notification read & deep link | Unread notification with `link: 'channel:10::55'` | Click unread row | `POST /api/notifications/read` `{ ids: [id] }` sent; row loses `.unread`; navigates to `/app/teams/c/10?msg=55` | P0 | Automated |
| TC-ACT-04 | Activity | Mark all read & Clear all (confirm/cancel) | Populated activity list | Click `Mark all read`; open filter menu → `Clear all` (cancel then accept) | `POST /api/notifications/read` clears unread styles; `DELETE /api/notifications` empties feed on confirm | P1 | Automated |
| TC-ACT-05 | Activity | Error state (500) and `Try again` recovery + failed read toast | `/api/notifications` 500 then 200 | Load on 500, click `Try again`; also test 500 on `Mark all read` | Shows `[role="alert"]` instead of empty state, recovers on retry; failed mark-read shows `.toast.error` | P0 | Automated |
| TC-CHAT-01 | Chat | Empty state, conversation list filter, and hidden chats toggle/restore | Signed in on `/app/chat` | Filter chat list; toggle `Hidden` chats and click unhide | Filter narrows visible rows; `Hidden` loads `?hidden=1`; unhide sends `PATCH { hidden: false }` | P1 | Automated |
| TC-CHAT-02 | Chat | Create 1:1 DM and Group chat with custom name | `NewChatModal` open; `/api/people` populated | Pick 1 person → `Start chat`; pick 2 people → enter group name → `Start chat` | `POST /api/conversations` receives expected `user_ids` and optional `title`; opens `/app/chat/:id` | P0 | Automated |
| TC-CHAT-03 | Chat | Send message (`Enter`), newline (`Shift+Enter`), `@mention`, emoji, important flag | Active conversation | Type text + `Shift+Enter`, insert emoji, trigger `@` mention (`Enter`/`Tab`), toggle Important, send | `POST /api/conversations/:id/messages` includes `body`, `mention_ids`, `important: true`; rendered in `.msg-text` | P0 | Automated |
| TC-CHAT-04 | Chat | Message actions: react, save, pin, edit (`Enter`/`Escape`), delete | Own message in conversation | React `👍`, open `•••` → `Save`, `Pin`, `Edit` (cancel with `Escape`, then save), `Delete` | Triggers `/react`, `/save`, `/pin`, `PATCH`, and `DELETE` endpoints; UI indicators update | P1 | Automated |
| TC-CHAT-05 | Chat | File upload in Composer & error handling (413/500) | Active conversation | Attach file via `input[type="file"]`; send message; test failed upload | `POST /api/files` attaches chip, `file_ids` sent with message; failed upload shows `.toast.error` | P0 | Automated |
| TC-CHAT-06 | Chat | Group management: rename, add/remove people, mute, pin, leave, hide | Active group chat | Open `More` menu → Pin, Mute, Rename group, Manage people, Leave | Sends `PATCH /api/conversations/:id`, `POST/DELETE .../members`, `POST .../leave` | P1 | Automated |
| TC-CHAT-07 | Chat | Responsive mobile chat list/detail toggle (`375x812`) | Viewport `375x812` | Open a chat and click mobile `Back` button | `.split.has-detail` switches to detail view; `Back` returns to `/app/chat` list | P2 | Automated |
| TC-TEAM-01 | Teams | Empty state, Create team wizard (public/private), and Discover/Join | `/app/teams` | Open `+` → `Create a team`, verify `Next` disabled when blank, create team; open `Join a team` | `POST /api/teams` creates team & opens `General`; `DiscoverTeams` lists & joins public teams | P0 | Automated |
| TC-TEAM-02 | Teams | Create public/private channel & duplicate channel 400 error | Existing team | Open team `•••` → `Add channel`, test empty disabled state, private toggle + member picker, 400 duplicate | `POST /api/teams/:id/channels` called; 400 error shows `.toast.error` | P0 | Automated |
| TC-TEAM-03 | Teams | Channel post with Subject + threaded reply & expand earlier replies | Active channel | Click `New conversation`, toggle `Subject`, post; click `Reply` on thread; expand `earlier replies` | Posts root message with `subject`; replies attach `parent_id`; earlier replies expand | P1 | Automated |
| TC-TEAM-04 | Teams | Channel `Members` tab & member profile modal + 404/500 error | Active channel | Switch to `Members` tab, click member card (200 and error case) | Loads `/api/teams/:tid/members/:uid` modal; error closes modal and shows error toast | P1 | Automated |
| TC-TEAM-05 | Teams | Edit channel, Mute, Archive, Manage team (roles/add/remove/settings/delete) | Team owner/admin | Edit channel, mute/unmute, open `Manage team` → switch tabs, save settings, archive/delete | Issues `PATCH`/`POST`/`DELETE` to team/channel endpoints and updates UI | P1 | Automated |
| TC-CAL-01 | Calendar | Day / Week / Month views & Today / Prev / Next navigation | `/app/calendar` | Switch between `Day`, `Week`, `Month`, click `Next`, `Previous`, `Today` | Queries `/api/meetings?from=...&to=...` for each range and updates header title & grid | P1 | Automated |
| TC-CAL-02 | Calendar | Create meeting validation, attendees, guest emails & 400/500 error | `ScheduleModal` open | Verify `Send invite` disabled without title; fill title, date/time, guest email, submit | `POST /api/meetings` sends payload and shows `Meeting scheduled. Invitations sent.` toast | P0 | Automated |
| TC-CAL-03 | Calendar | Meeting details, Copy link, RSVP (`Accept`/`Tentative`/`Decline`) & Organiser cancel | Meetings in calendar | Click event → `MeetingDetails`, RSVP as attendee; open organised event → `Cancel meeting` | `POST /api/meetings/:id/respond` updates response tag; `PATCH` `{ cancelled: true }` closes modal | P0 | Automated |
| TC-CAL-04 | Calendar | Mobile agenda view (`375x812`) | Viewport `375x812` | Visit `/app/calendar` at mobile width | Renders `.agenda` list instead of `.week` grid | P2 | Automated |
| TC-CALL-01 | Calls | People search, empty state, quick DM, audio/video call & instant meeting | `/app/calls` | Search by name/title, search non-existent name, click Audio call / Start meeting (200 & 500) | Filters list; `POST /api/calls` & `POST /api/meetings/instant` navigate to `/app/meet/:id` or show error toast | P1 | Automated |
| TC-FILE-01 | Files | Empty state, table listing, filter by filename & owner/admin delete | `/app/files` | View empty `[]`, then populated list, type in `Filter files`, click `Delete` (confirm & 403/500 error) | Shows `No files yet` when empty; filters rows; `DELETE /api/files/:id` removes row or shows error toast | P1 | Automated |
| TC-ASST-01 | Assistant | Starter ideas, prompt submission (`Enter`), loading state & 503 error | `/app/assistant` | Click idea chip / type prompt & press `Enter`; test 200 markdown reply and 503 unavailable | Disables send when empty; displays `Thinking…`; renders reply or `.ai-msg.error` | P1 | Automated |
| TC-ASST-02 | Assistant | In-channel/chat `AiPanel` modal modes & Copy | Inside Chat or Channel | Click Sparkles icon, switch `Summarise` / `Action items` / `Draft a reply`, handle 503 | Calls `POST /api/ai/summarize` with selected `mode` and displays result or `.form-error` | P2 | Automated |
| TC-SRCH-01 | Search | Query tabs (Messages, People, Teams, Files), result navigation & 500 fallback | `/app/search?q=ackord` | Switch all 4 tabs, click results, test empty results and 500 error | Tab counts match payload; clicking message/team navigates to target; 500 falls back cleanly | P1 | Automated |
| TC-ADMIN-01 | Admin | Overview stats & service indicators | Admin on `/app/admin` | Open `Overview` tab | Displays 6 stat cards and Meetings/AI/Email service connection statuses | P1 | Automated |
| TC-ADMIN-02 | Admin | People: search, Add person, Invite links, Revoke, Role change, Deactivate/Reset | Admin on `People` tab | Search user, `Add person`, `Invite by link`, `Revoke`, change role dropdown, deactivate | Issues `/api/admin/users` and `/api/admin/invites` calls; displays temp password modal only once | P0 | Automated |
| TC-ADMIN-03 | Admin | Teams archive/restore, Org policies, SMTP config/test & Audit log | Admin on `/app/admin` | Archive/restore team; toggle policies & save; save SMTP & send test email; view `Audit log` | Issues `PATCH /api/admin/teams/:id`, `/tenant`, `/smtp`, `POST /smtp/test`, `GET /audit` | P1 | Automated |
| TC-SET-01 | Settings & Saved | Update avatar color, profile fields, password validation/change, Notifications | Signed in | Open profile menu → `Settings and profile`, update fields, test password button disabled <8 chars, change password | `PATCH /api/auth/me` and `POST /api/auth/change-password` succeed; errors show `.toast.error` | P1 | Automated |
| TC-SET-02 | Settings & Saved | Saved messages modal empty, list & deep-link navigation | Signed in | Open profile menu → `Saved messages` (empty & populated), click saved item | Renders `Nothing saved yet` when empty; clicking saved item closes modal and navigates to chat/channel | P1 | Automated |
| TC-MEET-01 | Meeting & GuestJoin | Join error state (`Can't join`), PreJoin controls & InCallChat | `/app/meet/:id` | Test `POST /api/meetings/:id/join` 503 error (`Go back`); test 200 PreJoin form & `End call` leave | 503 renders `Can't join`; 200 shows `PreJoin` username/mic/cam controls and `End call` navigates back | P1 | Automated |
| TC-MEET-02 | Meeting & GuestJoin | Guest join `/join/:code`: disabled guests, lobby wait, admitted & denied | Unauthenticated on `/join/:code` | Test `guests_allowed: false`; submit guest name → poll lobby → `denied` & `admitted` | Shows restriction error when guests disabled; shows `Waiting to be let in…`; transitions on poll status | P1 | Automated |

---

## UC-04: December 2026 Release Acceptance

The source for this acceptance scope is `Ackord Whats New Dec 2026.pdf`. These tests check release promises against the implementation; pending provider scenarios and failed assertions are not counted as passes. See [`docs/DEC_2026_RELEASE_TEST_PLAN.md`](../docs/DEC_2026_RELEASE_TEST_PLAN.md) for per-topic gaps.

1. **Self-service password reset:** submit reset for known and unknown emails, confirm identical public responses, enforce password boundary, expire links after one hour, reject reuse, and verify only the new password works.
2. **Organization SMTP:** save connection details, keep the secret redacted, record changes in audit, and deliver reset/invite/account/meeting emails through a controlled SMTP sink.
3. **Chat updates:** show readers and reactors, remove own reaction, persist saved markers, enforce group creator/admin membership changes, and hide/restore chats.
4. **Team management:** open complete member profiles, edit team details, verify member-visible updates, archive without deleting history, and delete with confirmation plus audit record.
5. **Calendar and calls:** verify day/week/month range navigation, meeting invite delivery, and in-call chat send/receive while connected to a provisioned LiveKit room.
6. **Everyday improvements:** mark one/all read without badge double-counting, clear all, distinguish feed errors from empty state, search with Ctrl+E/Escape, refresh shared state, and visually inspect the refreshed layouts.

| Release test | Automated case | Outcome |
|---|---|---|
| Seen receipt, reaction identities and own-reaction removal | R01 | Passed |
| Hide a chat and restore it from Hidden chats | R02 | Passed |
| Edit team details and audit the change | R03 | Passed |
| Delete team and verify deletion audit | R04 | Passed |
| Password reset response non-enumeration | R05 | Passed |
| Save SMTP settings, redact secret and audit update | R06 | Passed |
| Group creator adds and removes a member | R07 | Passed |
| Live in-call chat and real SMTP message delivery | Provisioned-service follow-up | Blocked until LiveKit and SMTP test services are available |
