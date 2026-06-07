# DIAAS-SEC

```
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
```

Security Operations Training Platform for classroom SOC analyst training.

DIAAS-SEC is a self-hosted local training platform with investigation labs, alert triage, evidence artifacts, scoring, achievements, leaderboards, admin visibility, CSV onboarding, account lockout controls, and capstone workflows. It is designed to run inside a classroom LAN on Ubuntu, Debian, or macOS without external CDNs at runtime.

## Current Build

| Area | Status |
|---|---|
| Version | `2.4.3` |
| Labs | 141 visible labs, 142 seeded total |
| Questions | 761 auto-scored questions |
| Alerts | 229 simulated SOC alerts |
| Evidence | 37 artifacts, loaded on demand |
| Achievements | 40 local badge assets with WebP and PNG fallbacks |
| Runtime | Node.js 20-26, SQLite WAL, Apache reverse proxy |

## Platform URLs

Use clean routes in production. Do not share raw static file paths such as `/analyst/index.html`.

| Purpose | URL |
|---|---|
| Login | `https://training.diaas.local/` |
| Analyst console | `https://training.diaas.local/analyst` |
| Alerts workspace | `https://training.diaas.local/analyst/alerts` |
| Labs list | `https://training.diaas.local/analyst/labs` |
| Lab runtime | `https://training.diaas.local/analyst/labs/<lab-slug>` |
| Achievements | `https://training.diaas.local/analyst/achievements` |
| Help and feedback | `https://training.diaas.local/analyst/help` |
| Admin console | `https://training.diaas.local/admin` |
| Admin classroom view | `https://training.diaas.local/admin/live-classroom` |
| Admin feedback report | `https://training.diaas.local/admin/reports` |

Route parameters are validated server-side. Invalid lab slugs, alert IDs, and numeric IDs are rejected before they reach handlers.

## Requirements

| Item | Minimum |
|---|---|
| OS | Ubuntu 22.04/24.04/25.04, Debian 11/12, macOS 12+ |
| CPU | x86_64 or ARM64 |
| Node.js | 20.x-26.x |
| RAM | 1 GB recommended for live classroom use |
| Disk | 500 MB free, plus room for uploaded evidence |
| Network | Students and server on the same LAN |
| User | Regular sudo-capable user. Do not run app commands as root |

## Installation

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

The installer creates `/var/www/diaas-sec`, installs dependencies, seeds the database, configures Apache, and creates the `diaas-sec` systemd service.

Default admin account:

| Field | Value |
|---|---|
| URL | `https://training.diaas.local/admin` or `http://<server-ip>/admin` before HTTPS is configured |
| Username | `admin` |
| Password | `Admin@2024` |

Change the admin password before students receive access.

## HTTPS And Hostname

Use a real classroom hostname and HTTPS whenever possible. Browsers should use the Apache hostname, not Node port `3000`.

Recommended `.env` values:

```bash
APP_BASE_URL=https://training.diaas.local
API_BASE_URL=https://training.diaas.local/api
PUBLIC_SITE_NAME=DIAAS-SEC
PUBLIC_SITE_TITLE=DIAAS-SEC Training Platform
ENFORCE_HTTPS=true
TRUSTED_HOSTNAMES=training.diaas.local,127.0.0.1
COOKIE_SECURE=true
SESSION_COOKIE_NAME=diaas_session
```

Apache HTTPS reverse proxy example:

```apache
<VirtualHost *:443>
  ServerName training.diaas.local

  SSLEngine on
  SSLCertificateFile /etc/ssl/certs/diaas-sec.crt
  SSLCertificateKeyFile /etc/ssl/private/diaas-sec.key

  ProxyPreserveHost On
  RequestHeader set X-Forwarded-Proto "https"
  ProxyPass / http://127.0.0.1:3000/
  ProxyPassReverse / http://127.0.0.1:3000/

  <LocationMatch "^/(assets|badges|evidence)/">
    Header set Cache-Control "public, max-age=604800, stale-while-revalidate=86400"
  </LocationMatch>
</VirtualHost>
```

Enable Apache modules:

```bash
sudo a2enmod proxy proxy_http headers ssl
sudo systemctl restart apache2
```

If the classroom cannot use HTTPS yet, keep `ENFORCE_HTTPS=false` and do not set `COOKIE_SECURE=true` until Apache terminates HTTPS correctly.

## Account Onboarding

Analysts cannot self-register. Create users from **Admin -> Manage Users** or import a CSV.

CSV format:

```csv
first_name,last_name,email,password,role,institution,username
John,Smith,john.smith@example.com,Welcome@123,analyst,DIAAS Institute,john.smith
```

Rules:

- `first_name`, `email`, and `password` are required.
- Username format is `firstname.lastname`.
- If username is blank, the platform generates a safe username.
- If last name is missing, a safe suffix is generated.
- Users must change the temporary password on first login.
- The new password cannot match the temporary password.
- Repeated failed logins lock the account.
- Admins can unlock accounts from **Manage Users**.

## Security Controls

The platform includes:

- Server-side authorization for every `/api/admin/*` route.
- Server-side authentication for analyst APIs.
- HttpOnly session cookie support with SameSite=Lax.
- Bearer token compatibility for existing static pages.
- Host allowlisting through `TRUSTED_HOSTNAMES`.
- Optional HTTPS enforcement and HSTS.
- Same-origin security headers and CSP.
- API `Cache-Control: no-store`.
- Static file allowlisting and blocking for `.env`, database files, source maps, backup files, and source-like files.
- Validated route parameters for lab slugs, alert IDs, and numeric IDs.
- Sanitized profile, feedback, draft, incident, and alert triage text inputs.
- Upload file type, magic-byte, count, and size limits.
- Large uploads stored on disk, not in SQLite.

Do not put secrets in URLs. Exports and downloads use authenticated requests, not query-string tokens.

## Classroom Performance

The app is optimized for local classroom use:

- Analyst and admin apps are separate static bundles.
- Badge images are local assets with WebP sources and PNG fallback.
- Badge images use lazy loading and fixed dimensions to avoid layout shift.
- Artifacts and evidence files are loaded only when opened or downloaded.
- Alert list API is paginated and bounded.
- Reports and feedback analytics run only when opened.
- Admin pages avoid aggressive polling.
- Student presence heartbeat uses a 30-60 second jittered schedule.
- Auth session touch writes are throttled.
- Progress dashboard data uses snapshot-style `user_progress` rows instead of raw event scans.
- SQLite indexes are added for sessions, users, progress, answers, questions, alerts, closures, feedback, and uploads.
- Static assets get cache headers from the Node server and can also be cached by Apache.

For a classroom with many students, keep admin dashboards open only when needed. Admin reporting must not be used as a live polling screen during high-volume lab work.

## Published Lab Safety

Published labs are treated as classroom content. Do not edit labs, questions, answers, hints, alert references, or evidence mappings during an active session.

Admin content APIs now block direct edits to labs that already have trainee progress. For content changes, create a new lab/version and publish between sessions. `update.sh` is for canonical sync and migrations; it preserves analyst progress, answers, badges, closures, and scores.

## Service Commands

```bash
sudo systemctl status diaas-sec
sudo systemctl start diaas-sec
sudo systemctl stop diaas-sec
sudo systemctl restart diaas-sec
sudo journalctl -u diaas-sec -f
sudo journalctl -u diaas-sec -n 50
```

Do not run `node server.js` for normal production use. The service owns port `3000`; Apache exposes the classroom URL.

## Safe Production Update

Run app and git commands as the normal site user, not with `sudo`.

```bash
cd /var/www/diaas-sec
git status --short
git pull --ff-only origin main
bash update.sh
sudo systemctl restart diaas-sec
curl -s http://127.0.0.1:3000/api/version
```

If local changes block the pull:

```bash
cd /var/www/diaas-sec
git status --short
git stash push --include-untracked -m pre-update-local-changes
git pull --ff-only origin main
bash update.sh
sudo systemctl restart diaas-sec
```

If only `package-lock.json` changed:

```bash
git stash push -m pre-update-package-lock package-lock.json
git pull --ff-only origin main
bash update.sh
sudo systemctl restart diaas-sec
```

Never run `node database/seed.js` against a live classroom database unless you intentionally want a clean reseed and have confirmed the data guard allows it.

## Manual Debug Run

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec
node server.js
# Ctrl+C when finished
sudo systemctl start diaas-sec
```

## The Sudo Rule

Only service management needs `sudo`.

| Command | Use sudo? |
|---|---|
| `sudo systemctl restart diaas-sec` | Yes |
| `git pull` | No |
| `bash update.sh` | No |
| `npm install` | No |
| `node server.js` | No |

If permissions were changed accidentally:

```bash
sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| 503 Service Unavailable | `sudo systemctl restart diaas-sec` and check `sudo journalctl -u diaas-sec -n 50` |
| Port 3000 in use | Stop the service before manual debug: `sudo systemctl stop diaas-sec` |
| Pull blocked by local files | Stash intentionally, then pull and run `bash update.sh` |
| Login fails after update | Restart service and verify `/api/version` |
| Account locked | Admin -> Manage Users -> Unlock |
| Labs or alerts missing | Run `bash update.sh`, then restart the service |
| Correct answers still mark wrong | Run `bash update.sh`, restart, and verify the lab slug/question mapping |
| Browser cannot reach hostname | Check DNS or `/etc/hosts`, Apache vhost, and firewall |
| HTTPS redirects fail | Confirm `X-Forwarded-Proto` and `APP_BASE_URL` are correct |

## Important Paths

```text
/var/www/diaas-sec/              Application root
/var/www/diaas-sec/database/     SQLite database and schema
/var/www/diaas-sec/uploads/      Uploaded capstone files
/var/www/diaas-sec/public/       Static analyst/admin/login assets
/var/www/diaas-sec/logs/         Server logs
/etc/systemd/system/diaas-sec.service
/etc/apache2/sites-available/diaas-sec.conf
```

## Development Checks

```bash
npm test
node --check server.js
```

Before pushing classroom changes, verify:

- `/api/version` responds.
- `/analyst`, `/analyst/alerts`, and `/analyst/labs/<slug>` load through Apache.
- `/admin`, `/admin/live-classroom`, and `/admin/reports` require admin auth.
- Evidence downloads require auth.
- Badge images load from `/badges/webp` with PNG fallback.
- Static database/source files cannot be fetched.

© 2026 Diaas. All rights reserved.
