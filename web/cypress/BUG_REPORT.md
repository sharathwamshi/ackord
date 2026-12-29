# Ackord Web UI — Bug, Error & UI Change Detection Report

**Inspection Scope:** `web/src/` (React 18 + Vite 5 + React Router 6)  
**Date:** 2026-12-17  

---

## Summary of Findings

| ID | Severity | Module / File | Summary |
|---|---|---|---|
| BUG-01 | **Fixed** *(verified 2026-12-29)* | `Shell.jsx` | Stale closure in `Escape` keydown listener — `[location.pathname, nav]` is now in `useEffect` deps |
| BUG-02 | **High** | `Calls.jsx`, `Search.jsx` | Unhandled promise rejections when starting a DM (`POST /api/conversations`) fails |
| BUG-03 | **High** | `Teams.jsx`, `Calendar.jsx`, `Chat.jsx`, `Admin.jsx` | Multiple `async`/`await` handlers and `.then()` loaders omit `catch` / `try-catch`, causing unhandled rejections or infinite spinners |
| BUG-04 | **Medium (Partial)** *(verified 2026-12-29)* | `Chat.jsx`, `Files.jsx`, `Teams.jsx` | Fixed in `Search.jsx` and `Saved.jsx`; still masks 5xx errors as empty states in `Chat.jsx`, `Files.jsx`, and `Teams.jsx` |
| BUG-05 | **Medium** | `Auth.jsx` | `ResetPassword` passes `state: { passwordReset: true }` to `/login`, but `Login` never reads or displays it |
| BUG-06 | **Medium** | `Teams.jsx`, `Chat.jsx`, `Admin.jsx`, `messages.jsx` | Missing client-side blank/whitespace validation on Rename Group, Edit Channel, Edit Message, Org Name, and Add Channel Members |
| BUG-07 | **Medium** | `Calendar.jsx` | Missing `end > start` time validation in `ScheduleModal` and non-reactive `window.innerWidth < 760` mobile check |
| BUG-08 | **Medium** | `Files.jsx` | Filtering files to zero matches renders an empty `<table>` header with no "No matching files" empty state |
| BUG-09 | **Medium** | `Admin.jsx` | Case-sensitive email filtering in `People` (`u.email.includes(q.toLowerCase())`) |
| BUG-10 | **Medium** | `Meeting.jsx` | `GuestJoin` does not clear prior `error` on resubmit and polls `/api/public/lobby/:id` forever if polling returns 404/500 |
| BUG-11 | **Low** | `Chat.jsx` / Channel Init | Intermittent `POST /api/read` 500 noted in prior runtime validation (`channel_reads` race / duplicate call on init + focus) |
| BUG-12 | **Low** | Across `web/src/` | Missing `data-testid` selectors, missing `aria-label` on icon-only menu buttons, and reliance on blocking `window.confirm()` dialogs |

---

## Detailed Bug Reports

### BUG-01: Stale Closure in Global Search `Escape` Shortcut
* **Severity:** High
* **Module:** Shell ([web/src/components/Shell.jsx](file:///C:/Users/Ravina/ackord/web/src/components/Shell.jsx#L119-L133))
* **Steps to Reproduce:**
  1. Sign in on `/app/activity`.
  2. Focus `#global-search` (`Ctrl+E`), type `budget`, and press `Enter` to navigate to `/app/search?q=budget`.
  3. Focus `#global-search`, type anything, and press `Escape`.
* **Actual Result:** The `keydown` effect runs with `[]` dependencies and captures the initial `clearSearch` closure where `location.pathname` was `/app/activity`. Pressing `Escape` clears the input text `q`, but `if (location.pathname === '/app/search') nav('/app/search')` evaluates to `false`, leaving `?q=budget` active.
* **Expected Result:** Pressing `Escape` inside `#global-search` while on `/app/search` should reset the route to `/app/search` just like clicking the `Clear search` (`X`) button does.
* **Suggested Fix:** Track `location.pathname` via a ref or include `clearSearch` (wrapped in `useCallback` depending on `location.pathname` and `nav`) in the `useEffect` dependency array.

---

### BUG-02: Unhandled Promise Rejections When Starting DM from Calls or Search
* **Severity:** High
* **Module:** Calls ([web/src/pages/Calls.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Calls.jsx#L17)) & Search ([web/src/pages/Search.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Search.jsx#L17))
* **Steps to Reproduce:**
  1. Navigate to `/app/calls` or `/app/search?q=alex` (People tab).
  2. Stub `POST /api/conversations` to return HTTP `500` or `403`.
  3. Click the `Chat` button on a person row or a person search hit.
* **Actual Result:** `const chat = async (id) => { const c = await post('/api/conversations', { user_ids: [id] }); nav(...) }` has no `try/catch`. The rejected promise triggers a global `unhandledrejection` and displays no feedback to the user.
* **Expected Result:** Catch the `ApiError` and surface `toast(e.message, 'error')`, matching `meetNow` in `Calls.jsx`.
* **Suggested Fix:** Wrap `post('/api/conversations', ...)` in `try { ... } catch (e) { toast(e.message, 'error') }`.

---

### BUG-03: Unhandled Promise Rejections & Infinite Spinners Across Teams, Calendar, Chat & Admin
* **Severity:** High
* **Modules & Lines:**
  * `Teams.jsx`: `mute` ([L166](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L166)), `Archive channel` ([L190](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L190)), `ChannelMembers` `Add` ([L266](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L266)), `DiscoverTeams` loader ([L327](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L327)), `ManageTeam` loader ([L385](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L385)).
  * `Calendar.jsx`: `MeetingDetails.respond` ([L64](file:///C:/Users/Ravina/ackord/web/src/pages/Calendar.jsx#L64)) and `MeetingDetails.cancel` ([L65](file:///C:/Users/Ravina/ackord/web/src/pages/Calendar.jsx#L65)).
  * `Chat.jsx`: `Leave` group button ([L216](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L216)), `Hide chat` menu item ([L215](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L215) does not `await update(...)` before navigating).
  * `Admin.jsx`: `Overview` ([L14](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L14)), `People` ([L48](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L48)), `Revoke` invite ([L71](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L71)), `TeamsAdmin` ([L178](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L178), [L189](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L189)), `AuditLog` ([L273](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L273)).
* **Actual Result:** On 4xx/5xx responses, modals/tabs stay stuck on `<Spinner />` indefinitely or emit `unhandledrejection` errors with no toast/alert.
* **Expected Result:** Every API call should catch failures, stop loading indicators, and show an inline error or `toast(e.message, 'error')`.
* **Suggested Fix:** Add `.catch()` / `try-catch` blocks with error state or `toast(e.message, 'error')` consistently across all data loaders and mutation handlers.

---

### BUG-04: API Server Errors Masked as Empty States
* **Severity:** Medium
* **Modules & Lines:**
  * `Search.jsx` ([L15](file:///C:/Users/Ravina/ackord/web/src/pages/Search.jsx#L15))
  * `Chat.jsx` ([L62](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L62), [L117](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L117))
  * `Files.jsx` ([L12](file:///C:/Users/Ravina/ackord/web/src/pages/Files.jsx#L12))
  * `Saved.jsx` ([L12](file:///C:/Users/Ravina/ackord/web/src/pages/Saved.jsx#L12))
* **Steps to Reproduce:** Stub `GET /api/search`, `GET /api/conversations`, `GET /api/files`, or `GET /api/saved` with HTTP `500` and open the respective view.
* **Actual Result:** `.catch(() => setState([]))` converts server errors into `"No messages found"`, `"No chats yet"`, `"No files yet"`, or `"Nothing saved yet"`.
* **Expected Result:** Display an `[role="alert"]` error banner with a `Try again` action (matching `Activity.jsx`).
* **Suggested Fix:** Track `[error, setError]` alongside list state and render a retryable error message on failure.

---

### BUG-05: Password Reset Confirmation State Ignored on `/login`
* **Severity:** Medium
* **Module:** Auth ([web/src/pages/Auth.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Auth.jsx#L37-L59), [L110](file:///C:/Users/Ravina/ackord/web/src/pages/Auth.jsx#L110))
* **Steps to Reproduce:** Complete password reset on `/reset-password/:token`.
* **Actual Result:** `ResetPassword` navigates via `nav('/login', { replace: true, state: { passwordReset: true } })`, but `Login` never reads `useLocation().state`, so no confirmation message is displayed.
* **Expected Result:** `/login` should display a `.form-success` banner (`"Your password has been reset. Please sign in."`) when `state?.passwordReset` is `true`.
* **Suggested Fix:** Read `useLocation().state?.passwordReset` in `Login` and render a success banner above the form.

---

### BUG-06: Missing Empty/Whitespace Input Validation in Edit/Rename/Settings Modals
* **Severity:** Medium
* **Modules & Lines:**
  * `Chat.jsx` `RenameGroup` ([L278-L285](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L278-L285)) — `Save` enabled when `t.trim() === ''`.
  * `Teams.jsx` `EditChannel` ([L364-L376](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L364-L376)), `ManageTeam` Settings ([L415-L431](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L415-L431)), `ChannelMembers` Add ([L266](file:///C:/Users/Ravina/ackord/web/src/pages/Teams.jsx#L266) — `Add` enabled with `sel.length === 0`).
  * `Admin.jsx` `OrgSettings` ([L232-L240](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L232-L240)) — `Save settings` enabled when `f.name.trim() === ''`.
  * `messages.jsx` `MessageItem` inline edit ([L122-L124](file:///C:/Users/Ravina/ackord/web/src/components/messages.jsx#L122-L124)) — allows saving blank message text.
* **Suggested Fix:** Disable submit buttons when trimmed required text is empty (or `sel.length === 0`).

---

### BUG-07: Calendar Time Range Validation & Non-Reactive Mobile Breakpoint
* **Severity:** Medium
* **Module:** Calendar ([web/src/pages/Calendar.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Calendar.jsx#L25-L46), [L118](file:///C:/Users/Ravina/ackord/web/src/pages/Calendar.jsx#L118))
* **Actual Result:**
  1. `ScheduleModal` allows selecting an `Ends` time earlier than `Starts` without disabling submit or showing an inline validation error.
  2. `const mobile = window.innerWidth < 760` is evaluated during render without a `resize` listener, so resizing a browser window across `760px` does not switch between week grid and agenda layout until another state change triggers re-render.
* **Suggested Fix:** Validate `end > start` before submitting `ScheduleModal`, and use `window.matchMedia('(max-width: 759px)')` inside a `useEffect` hook.

---

### BUG-08: Files Filter Zero-Match State Shows Empty Table Header
* **Severity:** Medium
* **Module:** Files ([web/src/pages/Files.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Files.jsx#L16-L41))
* **Steps to Reproduce:** Open `/app/files` with existing files, then type `nonexistent-xyz` into `Filter files`.
* **Actual Result:** `shown` is `[]`, but `<table><thead>...</thead><tbody></tbody></table>` still renders with zero rows and no empty-state message.
* **Expected Result:** Render a clear `"No matching files"` message while keeping the search filter input visible.

---

### BUG-09: Case-Sensitive Email Search in Admin People Table
* **Severity:** Medium
* **Module:** Admin ([web/src/pages/Admin.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Admin.jsx#L54))
* **Actual Result:** `u.email.includes(q.toLowerCase())` fails to match emails containing uppercase letters if any exist in the directory.
* **Suggested Fix:** Change to `u.email.toLowerCase().includes(q.toLowerCase())`.

---

### BUG-10: Guest Join Form Retains Stale Error & Polls Lobby Without Failure Exit
* **Severity:** Medium
* **Module:** Meeting ([web/src/pages/Meeting.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Meeting.jsx#L140-L153))
* **Actual Result:** `ask()` does not call `setError('')` before posting, and the `setInterval` lobby poll catches all errors (`catch { /* keep waiting */ }`), spinning forever if the lobby request expires or returns `404`/`500`.
* **Suggested Fix:** Clear `error` on submit and stop polling / display an error after consecutive `404`/`5xx` lobby poll failures.

---

### BUG-11: Duplicate/Intermittent `POST /api/read` 500 During Channel Init (Observed in Prior Runtime Validation)
* **Severity:** Low
* **Module:** `useMessageStream` ([web/src/pages/Chat.jsx](file:///C:/Users/Ravina/ackord/web/src/pages/Chat.jsx#L118-L135)) & `store.jsx` ([L153-L155](file:///C:/Users/Ravina/ackord/web/src/store.jsx#L153-L155))
* **Details:** Documented in `web/cypress/runtime-validation-report.md`: rapid channel transitions/focus events fire concurrent `POST /api/read` calls. Frontend swallows errors via `catch { /* ignore */ }`.

---

### BUG-12: Missing Accessibility Attributes, `data-testid` Selectors, and Native `window.confirm` Dialogs
* **Severity:** Low
* **Modules:** Multiple (`Teams.jsx` L65, `Admin.jsx` L87, `messages.jsx` L329–L341, `Shell.jsx` L169, `ui.jsx` L85)
* **Details:**
  * Icon-only menu triggers (`MoreHorizontal` in `Teams.jsx` L65 and `Admin.jsx` L87, `More` in `Shell.jsx` L169) have no `aria-label` or `title`.
  * `Menu` (`ui.jsx` L85) attaches `onClick` to a non-interactive `<span>` wrapper around the trigger instead of managing `aria-expanded` / keyboard navigation.
  * Zero `data-testid` attributes exist across `web/src/` components, forcing tests to rely on text labels, `title`, or CSS classes.
  * Destructive actions (`Clear all`, `Delete chat`, `Leave team`, `Delete team`, `Archive channel`, `Cancel meeting`, `Delete file`, `Delete message`, `Deactivate`, `Reset password`) rely on `window.confirm()`.
* **Suggested Fix:** Add descriptive `aria-label` and `data-testid` attributes to key controls, and replace `window.confirm()` with an accessible `<Modal>` confirmation dialog.
