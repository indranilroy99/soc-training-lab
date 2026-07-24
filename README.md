# DIAAS-SEC

```
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
```

Version: v3.2.0

DIAAS-SEC is a self-hosted Security Operations training platform for classroom SOC analyst labs. It includes analyst onboarding, hands-on labs, alert triage, evidence artifacts, scoring, achievements, leaderboards, admin visibility, CSV imports, account lockout controls, and capstone workflows.

The platform is designed for a local classroom LAN on Ubuntu, Debian, or macOS. Runtime assets are served locally, so students do not depend on external CDNs during live training.

## Current Build

| Area | Status |
|---|---|
| Version | `3.2.0` |
| Visible labs | 141 |
| Questions | 809 auto-scored questions |
| Alerts | 229 simulated SOC alerts |
| Evidence | 37 local artifacts |
| Achievements | 40 local badge assets with WebP and PNG fallback |
| Runtime | Node.js 20-26, SQLite (WAL by default, configurable), Apache reverse proxy |

## Requirements

| Item | Recommended |
|---|---|
| OS | Ubuntu 22.04/24.04/25.04, Debian 11/12, macOS 12+ |
| Node.js | 20.x-26.x |
| RAM | 1 GB minimum, 2 GB+ recommended for classroom use |
| Disk | 500 MB free, plus uploaded evidence storage |
| Network | Server and analysts on the same LAN |
| User | Regular sudo-capable user. Do not run app commands as root |

## Quick Install

Run on the classroom server as a regular sudo-capable user:

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

The installer creates `/var/www/diaas-sec`, installs dependencies, seeds the database, configures Apache as a reverse proxy, and installs the `diaas-sec` service.

Default first-login admin account:

| Field | Value |
|---|---|
| URL | `http://<server-ip>/admin` |
| Username | `admin` |
| Password | `Admin@2024` |

**You must set a new password at first login.** This is enforced by the
server, not just the UI: while the default password is still in place, the
admin can do nothing but change it — every other admin action is refused. Log
in with `admin` / `Admin@2024`, set your own password on the prompt, and the
default is gone for good.

To pick your own initial password instead of the default, seed with
`DIAAS_ADMIN_PASSWORD` set:

```bash
DIAAS_ADMIN_PASSWORD='YourStrong@Pass1' node database/seed.js
```

**Updating an existing install does not change your admin login.** The seed
only creates the admin when none exists; on an existing database it skips the
admin and leaves the current password untouched. The forced first-login change
applies to fresh installs only.

## Manual Install

Use this path when you want full control over each step.

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates build-essential python3 python3-dev libsqlite3-dev apache2

curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

sudo mkdir -p /var/www
sudo git clone https://github.com/indranilroy99/soc-training-lab.git /var/www/diaas-sec
sudo chown -R "$(whoami):$(whoami)" /var/www/diaas-sec

cd /var/www/diaas-sec
npm install --omit=dev
node database/seed.js
```

Create the service:

```bash
sudo tee /etc/systemd/system/diaas-sec.service > /dev/null <<EOF
[Unit]
Description=DIAAS-SEC Training Platform
After=network.target

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=/var/www/diaas-sec
ExecStart=$(which node) /var/www/diaas-sec/server.js
Restart=on-failure
RestartSec=5
Environment=PORT=3000
StandardOutput=append:/var/www/diaas-sec/logs/server.log
StandardError=append:/var/www/diaas-sec/logs/error.log

[Install]
WantedBy=multi-user.target
EOF

mkdir -p /var/www/diaas-sec/logs
sudo systemctl daemon-reload
sudo systemctl enable --now diaas-sec
```

Configure Apache:

```bash
sudo a2enmod proxy proxy_http headers
sudo tee /etc/apache2/sites-available/diaas-sec.conf > /dev/null <<EOF
<VirtualHost *:80>
  ServerName training.diaas.local
  ServerAlias diaas-sec

  ProxyPreserveHost On
  RequestHeader set X-Forwarded-Proto "http"
  ProxyPass / http://127.0.0.1:3000/
  ProxyPassReverse / http://127.0.0.1:3000/

  <LocationMatch "^/(assets|badges|evidence|css)/">
    Header set Cache-Control "public, max-age=604800, stale-while-revalidate=86400"
  </LocationMatch>

  ErrorLog ${APACHE_LOG_DIR}/diaas-sec-error.log
  CustomLog ${APACHE_LOG_DIR}/diaas-sec-access.log combined
</VirtualHost>
EOF

sudo a2dissite 000-default.conf
sudo a2ensite diaas-sec.conf
sudo systemctl restart apache2
```

## HTTPS And Hostname

Use a stable classroom hostname such as `training.diaas.local`. Analysts should access Apache on port 80/443, not Node port `3000`.

Recommended `.env` values after HTTPS is configured:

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

If HTTPS is not ready yet, keep `ENFORCE_HTTPS=false` and `COOKIE_SECURE=false`.

## Database Storage

The database is a single SQLite file at `database/diaas.db` (git-ignored). By
default it runs in WAL journal mode, which is fastest on local disk.

**Important:** WAL is unsafe on network or shared filesystems (NFS, SMB, and
VMware/VirtualBox shared folders). If the app directory is a shared folder —
for example an Ubuntu VM reading the project from a macOS/Windows host — WAL
causes recurring "malformed database schema" corruption. In that case, use a
rollback journal, which is safe on any filesystem:

```bash
DB_JOURNAL_MODE=TRUNCATE
```

To check whether the DB directory is a shared filesystem:

```bash
df -T database
# fuse.vmhgfs / vboxsf / nfs / cifs  -> shared, set DB_JOURNAL_MODE=TRUNCATE
# ext4 / xfs / apfs                  -> local disk, WAL is fine
```

Alternatively, point `DB_PATH` at native local storage on the VM. The server
checkpoints and closes the database cleanly on shutdown; always stop it with
`systemctl stop diaas-sec` (or Ctrl+C), not `kill -9`.

## Analyst Onboarding

Analysts cannot self-register. Create accounts from **Admin -> Manage Users** or import a CSV.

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
- Analysts must change temporary passwords on first login.
- New passwords cannot match temporary passwords.
- Repeated failed logins lock the account.
- Admins can unlock accounts from **Manage Users**.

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

`update.sh` preserves analyst progress, answers, badges, alert decisions, uploads, and scores.

## Full Cleanup / Uninstall

Use this only when you want to remove the platform from the machine.

```bash
cd /var/www/diaas-sec
bash install.sh --uninstall
```

The cleanup command removes:

- `diaas-sec` systemd service or macOS launch agent
- Apache `diaas-sec.conf` site
- `/var/www/diaas-sec`

It does not remove system packages such as Node.js, Git, SQLite headers, or Apache because those may be used by other applications.

## Service Commands

```bash
sudo systemctl status diaas-sec
sudo systemctl start diaas-sec
sudo systemctl stop diaas-sec
sudo systemctl restart diaas-sec
sudo journalctl -u diaas-sec -f
sudo journalctl -u diaas-sec -n 50
```

For manual debugging:

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec
node server.js
# Ctrl+C when finished
sudo systemctl start diaas-sec
```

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

## Security And Performance

- Admin APIs require server-side authorization.
- Analyst APIs require authentication.
- Sessions use HttpOnly cookie support with SameSite=Lax.
- Route parameters are validated server-side.
- Uploaded evidence has file type, count, and size limits.
- Large uploads are stored on disk, not in SQLite.
- Badge images and static assets are local and cacheable.
- Artifacts load on demand.
- Admin reports run on demand and should not be used as high-frequency live polling screens.
- Published labs should not be edited during active classroom sessions.

## Verification

```bash
npm test
node --check server.js
curl -s http://127.0.0.1:3000/api/version
```

Before a live class, verify:

- `/` shows the login page.
- `/analyst`, `/analyst/alerts`, and `/analyst/labs` require analyst login.
- `/admin` requires admin login.
- Evidence downloads require authentication.
- Badge images load from `/badges/webp` with PNG fallback.
- Static database, environment, backup, and source-like files cannot be fetched.

## Troubleshooting

| Symptom | Fix |
|---|---|
| 503 Service Unavailable | Restart service and check `sudo journalctl -u diaas-sec -n 50` |
| Port 3000 in use | Stop the service before manual debug |
| Pull blocked by local files | Stash or commit intentionally, then pull with `--ff-only` |
| Login fails after update | Restart service and verify `/api/version` |
| Account locked | Admin -> Manage Users -> Unlock |
| Labs or alerts missing | Run `bash update.sh`, then restart |
| Correct answers mark wrong | Run `bash update.sh`, restart, and verify lab/question mapping |
| Browser cannot reach hostname | Check DNS or `/etc/hosts`, Apache vhost, and firewall |
| HTTPS redirects fail | Confirm `X-Forwarded-Proto`, `APP_BASE_URL`, and cookie settings |

© 2026 Diaas. All rights reserved.
