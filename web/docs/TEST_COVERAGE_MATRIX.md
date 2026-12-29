# Ackord Web Test Coverage Matrix

**Last Verified:** 2026-12-29  
**Branch:** `test/cypress-coverage`  
**Browser:** Chrome 159 (headless) via Cypress 16.6.0  
**Backend / DB:** Flask + isolated temporary SQLite (WAL mode, `busy_timeout=30000`)  
**Reports:** JUnit XML (`web/cypress/reports/junit/`) + Mochawesome HTML/JSON (`web/cypress/reports/html/`)

> [!NOTE]
> This matrix documents **only what the current Cypress specs actually execute and assert** against real modules in `web/src/`. Ackord has no standalone Dashboard home route (`/` → `/app/activity`); User Management (`People`), Organization & SMTP (`Settings`), Metrics (`Overview`), and Audit Log live as tabs inside `/app/admin`.

---

## 1. Suite Inventory

| Spec File | Tests | Pending | Focus |
|---|---:|---:|---|
| `activity.cy.js` | 3 | 0 | Activity load error/retry, failed mark-all-read, failed single-read |
| `admin-audit-log.cy.js` *(new)* | 3 | 0 | Admin Audit log UI tab columns/labels, real team-create audit entry, empty state |
| `auth.cy.js` | 7 | 0 | Signup/login/logout/session persist, invalid creds, mobile login, HTML5 constraints, duplicate signup, forgot/reset validation, protected route & invalid invite |
| `calendar-admin.cy.js` | 4 | 0 | Schedule meeting, create/revoke invite, add person, profile save/reload |
| `coverage-activity-chat.cy.js` | 12 | 0 | `N12`–`N23` (incl. empty Activity filter in `N12`, reload delete check in `N19`, saved indicator in `N20`) |
| `coverage-assistant-admin.cy.js` | 11 | 1 (`N49`) | `N48`–`N58` (`N49` live Anthropic pending; `N52` role value, `N55` deactivated tag, `N56` real reload verified) |
| `coverage-auth-shell.cy.js` | 11 | 0 | `N01`–`N11` (`N01` stubs `/api/notifications`, `N09` toast/clear/masked password verified) |
| `coverage-calls-files-search.cy.js` | 12 | 1 (`N40`) | `N37`–`N47` + instant meeting link (`N40` LiveKit pending; `N43` row removal, `N44` exact `[441, 442]` IDs verified) |
| `coverage-release-dec-2026.cy.js` | 7 | 0 | `R01`–`R07` (`R01` reload count, `R02` hide/unhide DOM, `R04` confirm order, `R06` SMTP cleanup & masking, `R07` member add/remove UI) |
| `coverage-saved-shell.cy.js` | 4 | 0 | `N59`–`N62` (Saved links/error, badge refresh, keyboard/menu/dialog Escape) |
| `coverage-teams-calendar.cy.js` | 14 | 0 | Concurrent read markers + `N24`–`N36` (`N30` confirm order, `N32` date spans, `N33` error toast verified) |
| `integrations.cy.js` | 3 | 0 | AI off (`503`), search server error (`500`), LiveKit off (`503`) |
| `navigation.cy.js` | 10 | 0 | 9 authenticated route heading checks + member `/app/admin` redirect |
| `teams-chat.cy.js` | 4 | 0 | Team/default channel create, empty team/duplicate channel, DM send/persist, file upload & Files listing |
| **Total** | **105** | **2** | **103 active tests + 2 external-service pending (`N40`, `N49`)** |

---

## 2. Module-by-Module Coverage Matrix

| Module | Existing Tests | Positive Scenarios | Negative Scenarios | Remaining Gaps | Status |
|---|---|---|---|---|---|
| **Authentication & Onboarding** | `auth.cy.js` (7), `N01`–`N04` (4) | Org signup, login/logout/reload, mobile login viewport, invite accept (stub), forgot/reset (stub) | Invalid creds (`401`), malformed email, minLength check, duplicate signup (stub `400`), invalid invite (`404`), reset mismatch/expired (stub `400`) | Real invite accept & password reset login, `BUG-05` login reset banner, deactivated login denial | **Partially Tested** |
| **Global Shell, Navigation & Routing** | `navigation.cy.js` (9), `N06`, `N07`, `N11`, `N61`, `N62` | 9 route headings, `Ctrl+E` global search, refresh updates people/badges, Escape dismissal | Refresh failure toast (`N11`) | Wildcard unknown route, offline pill, realtime badge push without refresh | **Partially Tested** |
| **Activity & Notifications** | `activity.cy.js` (3), `N12`–`N15` (4) | 7 kind filters + **empty filter** (`N12`), single read + channel deep link (`N13`), mark all / clear all (`N14`), refresh (`N15`) | Feed `500` retry, mark-all `500`, single-read `500` | Real notification generation, `conv:`/`meeting:`/`team:`/`call:` deep links, clear-all `500` | **Partially Tested** |
| **Chat & Messaging** | `teams-chat.cy.js` (2), `N16`–`N23` (8), `R01`, `R02`, `R07` (3) | Real DM & file upload, filter/unpin/hide/unhide, group create, send & block empty, delete + reload check, save indicator, paginate, reaction remove + reload, group add/remove UI | Empty selection/send guards, add member `403`, send `500` | Actual message **edit** flow, adding reactions, emoji/mentions/`@Everyone`/important, group rename/leave, chat list `500` (`BUG-04`) | **Partially Tested** |
| **Teams & Channels** | `teams-chat.cy.js` (2), `N24`–`N31` + concurrent read (9), `R03`, `R04` (2) | Real team create/update/delete, private team (stub), discover/join (stub), subject+important post (stub), member profile (stub), role promote (stub), mute & cancel archive (stub), channel Files tab (stub) | Empty team Next disabled, duplicate channel (`400`) | Thread replies/expand, edit/rename channel, confirm archive/restore, leave team, member/guest create-policy denial, teams list `500` (`BUG-04`) | **Partially Tested** |
| **Calendar & Meetings** | `calendar-admin.cy.js` (1), `N32`–`N36` (5) | Real meeting create + API readback, Day/Week/Month distinct day spans (`N32`), RSVP Tentative (stub), `?m=` deep link, ICS href & cancel (stub) | Required title disabled, `end < start` `400` error toast (`N33`), calendar `500` alert & retry (`N36`) | Visual event render on grid, client-side `end > start` (`BUG-07`), Accept/Decline RSVP, invalid guest email, mobile agenda (`BUG-07`) | **Partially Tested** |
| **Calls, LiveKit & Guest Lobby** | `integrations.cy.js` (1), `N37`–`N41` + instant meeting (6; `N40` skipped) | Directory filter, audio/video/instant meeting (stub), real instant link + PreJoin, incoming call decline (Socket.IO), guest lobby waiting (stub) | LiveKit off `503`, no matches, guest disabled & required name | LiveKit room connect (`N40` blocked), accept incoming call, guest admitted/denied/poll error (`BUG-10`), DM failure (`BUG-02`) | **Partially Tested** |
| **Files** | `teams-chat.cy.js` (1), `N42`–`N44` (3) | Real upload & list, filter case-insensitive (`N42`), preview/download links & delete row removal (`N43`), 2-file upload exact IDs `[441, 442]` (`N44`) | Zero table rows on non-match (`N42`) | Zero-match empty message (`BUG-08`), files `500` (`BUG-04`), non-owner delete denial, upload error/size limit | **Partially Tested** |
| **Global Search** | `integrations.cy.js` (1), `N45`–`N47` (3) | 4 tabs + counts + nav (stub), reserved/Unicode/empty encoding (stub) | Search `500` alert & Retry recovery (`N47`) | Real-backend search against live DB, empty states per tab, DM error (`BUG-02`) | **Partially Tested** |
| **AI Assistant** | `integrations.cy.js` (1), `N48`–`N50` (3; `N49` skipped) | Multi-turn prompt + `Shift+Enter` (stub), Chat modal summary/actions/reply (stub) | AI off `503`, empty submit ignored | Live Anthropic response (`N49` blocked), idea chips, channel AI panel, Copy action, modal error state | **Partially Tested** |
| **Saved Messages** | `N59`, `N60` (2) | Open saved channel & DM deep links (stub) | Saved `500` alert instead of empty state | Real save → modal → navigate → unsave loop, empty state UI | **Partially Tested** |
| **User Settings, Profile & Presence** | `calendar-admin.cy.js` (1), `N08`–`N10` (3) | Real job title reload, presence update (stub), profile save & password change toast/clear (`N09`, stub), permission state (`N10`) | Presence `500` toast, disabled Change password | Avatar color, phone/status message persist, wrong current password, cross-user presence sync | **Partially Tested** |
| **Admin — Overview** | `navigation.cy.js` (1), `N51` (1) | Metrics + 3 integration health rows (stub) | Overview `500` alert (stub) | Real-backend metric assertions | **Partially Tested** |
| **Admin — People** | `calendar-admin.cy.js` (2), `N52`–`N55` (4) | Real invite create/revoke & add person, search/role change + `<select>` assert (`N52`), multi-email invites (`N53`), deactivate + `Deactivated` tag (`N55`) | Duplicate email keeps modal open (`N54`), reset password `403` (`N55`) | Reactivate user, copy invite link, confirm cancel, `BUG-09` uppercase email filter | **Partially Tested** |
| **Admin — Teams** | `N56` (1) | Archive, **real page reload**, Restore (stub) | None | Real backend persistence, `500` error handling (`BUG-03`), hidden from `/app/teams` | **Partially Tested** |
| **Admin — Settings (Org & SMTP)** | `N57`, `N58` (2), `R06` (1) | Save tenant name/toggle (stub), SMTP save + test email (stub), real SMTP save + cleanup & secret masked (`R06`) | None | Brand colour CSS var, clear password toggle, invalid port/`502` test email, empty org name (`BUG-06`) | **Partially Tested** |
| **Admin — Audit Log** | `admin-audit-log.cy.js` (3) *(new)* | Headers & formatted labels (stub), **real team-create entry in UI**, empty table state | None | `500` error handling (`BUG-03`), pagination/filtering if added | **Partially Tested** *(new UI coverage)* |
| **RBAC & Session** | `auth.cy.js` (1), `navigation.cy.js` (1), `N05` (1) | Unauthenticated → `/login`, member `/app/admin` → `/app/activity`, `401` clears token | Expired session redirect | Guest restrictions, non-owner team/channel/file UI denials, mid-session deactivation | **Partially Tested** |
| **Responsive UI** | `auth.cy.js` (1), `N06` (1) | Mobile login `375×812`, bottom nav vs rail (`375px`/`800px`/`1200px`) | None | Split-view back nav, Calendar mobile agenda (`BUG-07`), modal/table overflow | **Partially Tested** |

---

## 3. Known Limitations & External Blockers

- **Blocked tests (`2`):** `N40` (LiveKit room connection) and `N49` (live Anthropic provider response) require provisioned external credentials/services.
- **Pure API tests (`2`):** `R05` (forgot-password enumeration parity) and the unnamed concurrent `POST /api/read` test in `coverage-teams-calendar.cy.js` do not drive browser UI and remain candidates for a backend pytest suite.
- **Open product bugs verified in `web/src/`:** See [BUG_REPORT.md](../cypress/BUG_REPORT.md) (`BUG-01` fixed; `BUG-04` partially fixed; `BUG-02`–`BUG-03`, `BUG-05`–`BUG-10` still open).
- **Latest single-pass Chrome run:** Updated after the verification run triggered alongside this document update.
