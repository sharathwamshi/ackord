# Ackord — by AcknowledgerFirst

Chat, teams and channels, video meetings and calls, files, calendar, an AI assistant and an admin console, on web, desktop (Windows, macOS, Linux) and mobile (Android, iOS).

Production address: **https://ackord.acknowledgerfirst.com**

| Folder | What it is | Tech |
| --- | --- | --- |
| `backend/` | API, real-time server, database schema (`ackord_schema.sql`) | Flask, Flask-SocketIO, SQLAlchemy, MySQL 8 |
| `web/` | Web app — already built in `web/dist` | React 18 + Vite |
| `desktop/` | Desktop app | Electron |
| `mobile/` | Android and iOS app | React Native, Expo SDK 58 |
| `deploy/` | Ubuntu installer, nginx site, update and backup scripts | nginx, Gunicorn, LiveKit, Certbot |

---

## 1. Install on the Ubuntu server (one command)

**Server:** Ubuntu 22.04 or 24.04, 4 vCPU / 8 GB RAM recommended for ~100 active users, public IP.

1. **DNS:** create an **A record** `ackord.acknowledgerfirst.com` → your server's public IP. Wait until `ping ackord.acknowledgerfirst.com` shows that IP.
2. **Cloud firewall** (AWS security group / Azure NSG / Hostinger panel): allow **22, 80, 443/tcp**, **7881/tcp** and **50000–60000/udp**. (The installer opens the same ports in the Ubuntu firewall.)
3. **Upload** the zip to the server and unzip it:
   ```
   scp Ackord.zip ubuntu@<server-ip>:~
   ssh ubuntu@<server-ip>
   sudo apt install -y unzip && unzip Ackord.zip && cd ackord
   ```
4. **Create the database and user** in your existing MySQL (`sudo mysql -u root -p`), using a password from `openssl rand -hex 16`:
   ```sql
   CREATE DATABASE IF NOT EXISTS ackord CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'ackord'@'localhost' IDENTIFIED BY 'PASTE-PASSWORD-HERE';
   GRANT ALL PRIVILEGES ON ackord.* TO 'ackord'@'localhost';
   FLUSH PRIVILEGES;
   ```
5. **Install:**
   ```
   sudo bash deploy/install.sh admin@acknowledgerfirst.com
   ```
   It asks for the database name, user and password from step 4, checks them, and creates the tables. It also installs nginx, Redis, Python, the meeting server and the HTTPS certificate, and starts everything as system services. It never touches the MySQL root account, other nginx sites or other apps. Takes 5–10 minutes.
6. Open **https://ackord.acknowledgerfirst.com** → **Create your organisation**. You become the admin.

### How it runs

| Part | Where |
| --- | --- |
| nginx (HTTPS, port 443) | `/etc/nginx/sites-available/ackord` — routes `/` and `/socket.io/` to Ackord, `/livekit/` to the meeting server |
| Ackord (Gunicorn, 127.0.0.1:5000 or the next free port) | service `ackord`, code in `/opt/ackord`, settings in `/opt/ackord/backend/.env` |
| Meeting server (LiveKit) | service `livekit`, settings in `/etc/livekit.yaml` |
| Database | your MySQL database (default `ackord`); app login saved in `/etc/ackord/mysql.cnf` |
| Uploaded files | `/var/lib/ackord/uploads` |
| Backups | `/var/backups/ackord`, daily at 02:00, kept 30 days |

### Everyday commands

| Task | Command |
| --- | --- |
| Status | `sudo systemctl status ackord livekit nginx` |
| Live logs | `sudo journalctl -u ackord -f` |
| Restart after editing `.env` | `sudo systemctl restart ackord` |
| Back up now | `sudo /opt/ackord/deploy/backup.sh` |
| Update to a new version | unzip the new version to e.g. `~/ackord-new`, then `sudo bash /opt/ackord/deploy/update.sh ~/ackord-new` |

Updates keep `.env`, the database and uploads, take a backup first, and only ever **add** database tables.

### Optional services (edit `/opt/ackord/backend/.env`, then restart)

| Feature | Setting |
| --- | --- |
| AI assistant | `ANTHROPIC_API_KEY` |
| Email invites and meeting invitations | Configure SMTP in Admin → Settings; server `SMTP_*` values remain as the fallback |

Organization SMTP passwords are encrypted with the server `SECRET_KEY`. Keep that key stable; changing it makes saved SMTP passwords unreadable. To migrate an existing database manually, apply `backend/migrations/2026_12_17_add_smtp_configurations.sql`.

---

## 2. Desktop app

The desktop app opens `https://ackord.acknowledgerfirst.com` by default (set in `desktop/package.json` → `ackordServer`).

* **Windows:** on a Windows PC with Node.js 20+: `cd desktop`, `npm install`, `npm run dist:win` → `desktop\dist\Ackord Setup 1.0.0.exe`
* **macOS / Linux:** `npm run dist:mac` on a Mac, `npm run dist:linux` on Linux
* **Or on GitHub:** push the repo → **Actions → Build desktop apps → Run workflow** → download from Artifacts
* **Auto-update:** copy the built files (`*.exe`, `latest.yml`, …) to `/opt/ackord/downloads/desktop/` on the server.

## 3. Mobile apps (Expo SDK 58)

The app signs in to `https://ackord.acknowledgerfirst.com` by default (`mobile/app.json` → `extra.defaultServer`). Needs Node.js 22.13+ (or 24.3+).

* **Try it:** `cd mobile`, `npm install`, `npx expo start -c`, scan the QR code with Expo Go (SDK 58) or a development build.
* **Build:** `npm i -g eas-cli`, `eas login`, `eas init`, then `npm run build:apk` (shareable Android APK), `npm run build:android` (Play Store) or `npm run build:ios` (App Store, needs an Apple Developer account).

## 4. Local test on a Windows PC

1. XAMPP: start MySQL, import `backend/ackord_schema.sql` in phpMyAdmin. For an existing database, apply `backend/migrations/2026_12_17_add_smtp_configurations.sql`.
2. `cd backend`, `pip install -r requirements.txt`, `copy .env.example .env`, set `DATABASE_URL=mysql+pymysql://root:@localhost:3306/ackord?charset=utf8mb4` and `PUBLIC_WEB_URL=http://localhost:5000`.
3. `python run.py` → open http://localhost:5000. For the frontend dev server, run `npm run dev` in `web` and open http://localhost:5173; the API remains on port 5000. Port 8080 is Jenkins's usual default, not the app's default. To serve the built app on that port from PowerShell, set `$env:PORT='8080'` before running `python run.py`.

## 5. GitHub Actions CI

`.github/workflows/ci.yml` runs on pushes to any branch and on pull requests.
It installs the backend and web dependencies, builds the web app, and runs the
full Cypress E2E suite in headless Chrome. Cypress reports, screenshots, and
videos are uploaded as workflow artifacts.

## 6. Jenkins CI

The root `Jenkinsfile` checks Node.js, npm, Python, and pip on `PATH`, installs
the backend Python requirements and web npm dependencies, builds the web app,
then runs the isolated Cypress E2E suite with the selected headless browser.
The Jenkins agent needs Node.js/npm, Python/pip, and the selected browser's
system dependencies. Screenshots and videos are archived in `post { always { ... } }`.

Create a Jenkins Multibranch Pipeline pointed at this GitHub repository and
configure branch discovery to include `test/cypress-coverage`. Enable the
GitHub webhook endpoint (`<JENKINS_URL>/github-webhook/`) or a supported
Multibranch Scan Webhook Trigger endpoint, then verify branch scans and build
artifacts in Jenkins. The pipeline is CI-only; the commented deploy placeholder
must remain disabled until the staging/production target and Jenkins credential
IDs are agreed.
