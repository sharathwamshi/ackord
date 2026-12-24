# Ackord E2E coverage plan

## Application map

- Frontend: React 18, Vite, React Router 6 (`web/src/main.jsx`); Vite serves on
  port 5173 and proxies `/api` and `/socket.io` to Flask on port 5000.
- API: Flask + Flask-SocketIO + SQLAlchemy (`backend/app`); MySQL is the
  deployment database. Local development defaults to SQLite.
- Authentication: organisation signup, email/password login, invitation lookup
  and acceptance, bearer token stored as `ackord.token` in local storage.
- Optional integrations: LiveKit meetings/calls, Anthropic assistant, SMTP
  email, Redis, and mobile push. Tests must not require external credentials.
- State: React context in `web/src/store.jsx`; authenticated API calls attach a
  bearer token; realtime changes use Socket.IO.

## Routes and coverage

| Route / surface | Journeys and assertions |
|---|---|
| `/login` | Successful login, invalid credentials, required/email validation, signed-in redirect, token/session restore, sign-out and protected-route redirect |
| `/signup` | Create organisation/admin, required fields, email format, 8-character password minimum, duplicate email handling |
| `/invite/:token` | Valid invite lookup and acceptance; invalid, expired, duplicate-account and short-password errors |
| `/join/:code` | Public meeting details, guest name required, guest-disabled state, lobby waiting/admitted/denied; authenticated member redirect |
| `/app/activity` | Feed, empty state, all/unread/type filters, mark one/all read, notification deep links |
| `/app/chat`, `/app/chat/:id` | Empty list, filter, create DM/group, send/read message, edit/delete, reactions, pin/save, files, add member, rename, mute/hide/leave, error/loading states |
| `/app/teams`, `/app/teams/c/:cid` | List/discover/join/create team, name required, visibility, members/roles, channels/private members, duplicate/empty channel, edit/mute/archive, posts/replies/files, search and meeting actions |
| `/app/calendar` | Week navigation/today, meeting create and required title/valid time, event details, RSVP, organiser cancellation, invitee and guest emails |
| `/app/calls` | People search/empty state, DM, audio/video call and instant meeting request/error handling |
| `/app/files` | Empty/list/filter/download, owner/admin delete and confirmation/cancel |
| `/app/assistant` and channel/chat assistant panel | Prompt/idea submission, empty prompt, response rendering, unavailable/error response |
| `/app/search?q=...` | Message/people/team-channel/file tabs, result navigation, query encoding and empty results |
| `/app/admin` (admin only) | Overview, people search/add/role/deactivate/reactivate/password reset, invite/revoke/duplicate/invalid email, team archive/restore, tenant policies, audit log; member denied/redirected |
| `/app/meet/:id` | Join success/error, pre-join controls, leave navigation; LiveKit itself is mocked unless configured |
| Shared Settings / Saved | Profile/status/avatar update, password validation/change, notifications, saved message list/deep link |
| Global shell | All authenticated navigation, search shortcut/query, responsive navigation, offline indicator, toasts, no uncaught page errors |

## Test approach and data

- Use Cypress browser E2E against the real Vite frontend and local Flask API
  with an isolated SQLite database and temporary upload directory.
- Create an organisation and uniquely named users/data per run; assert writes
  by reading them back through the UI/API, and avoid production accounts.
- Use `cy.intercept()` only for optional external integrations and deterministic
  network failure/loading cases; assert method, URL, payload and response.
- Use accessible labels/roles and visible text; add stable `data-testid`
  attributes only where the current UI has no reliable accessible selector.
- Cache authenticated sessions for non-auth journeys; keep signup/login/logout
  and access-control checks as real UI flows.

## Environment and known limits

- Requires Node.js, Python 3, backend requirements, and a working browser.
- Cypress starts the isolated Flask and Vite services automatically when they
  are not already running. Use `npm run cy:open` for interactive testing or
  `npm run cy:run -- --spec "cypress/e2e/activity.cy.js"` for headless testing.
  Direct `npx cypress open` and `npx cypress run` also start the services.
- The E2E runner prefers ports 5000/5173, selects available ports when those
  are occupied, and passes the selected frontend URL to Cypress. Vite uses
  strict port binding so Cypress cannot silently target a different server.
- No Docker is required: isolated SQLite is used instead of MySQL, so MySQL
  dialect/concurrency behavior is not covered.
- LiveKit, Anthropic, SMTP, Redis, push delivery, and real guest email delivery
  are external and are stubbed or tested through their configured-off states.
- The production application has no repository-provided seed account; tests
  provision their own isolated organisation through signup.

## Runtime findings

- The prior concurrent `POST /api/read` unique-constraint failure is addressed
  by the idempotent read-marker upsert. The latest full Cypress run logged no
  `POST /api/read` 500 responses; see
  [runtime-validation-report.md](./runtime-validation-report.md).
