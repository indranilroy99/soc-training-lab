<div align="center">

```
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
```

**Security Operations Training Platform**

A self-hosted SOC analyst training environment — labs, live alert triage, scoring, leaderboards, and a graduation capstone. One install. Runs on a single Ubuntu server.

[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_mode-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04-E95420?style=flat-square&logo=ubuntu&logoColor=white)](https://ubuntu.com)
[![ARM64](https://img.shields.io/badge/ARM64-supported-0091BD?style=flat-square)](https://www.arm.com)
[![License](https://img.shields.io/badge/License-MIT-6B7280?style=flat-square)](LICENSE)

</div>

---

## Overview

| | |
|---|---|
| Labs | 141 visible hands-on investigation labs, 142 seeded total |
| Questions | 761 auto-scored questions with progressive hints and retry penalties |
| SOC Alerts | 229 simulated SIEM alerts for live triage |
| Evidence Files | 37 artefacts — PCAPs, phishing EML, malware samples |
| Achievements | 40 badges across 7 categories |
| Admin Console | Live classroom visibility, account security, progress matrix, alert triage, CSV import |

Trainees connect from any browser. No cloud accounts, no per-seat licences, no VMs per trainee.

The analyst dashboard is live data, not a static landing page: current training, recommended next labs, completed labs, in-progress labs, triage completions, accuracy, level progress, rank, and evidence counts all hydrate from authenticated APIs. The Alerts workspace remains a dedicated practice area with canonical alert states `open`, `investigating`, `closed`, and `false_positive`, and searches alert IDs, titles, entities, IPs, process names, MITRE fields, and raw log content.

UI release `v2.4.3` uses the DIAAS palette with Dutch orange `#FF8C00`, navy `#254482`, white, black, light gray, and dark gray, plus semantic alert colors for critical/high/medium/low severity. The current release adds dark/light theme switching, a responsive analyst learning console, readable alert triage modals, first-login onboarding, professional error handling, lockout protection, and a classroom admin console with activity, streak, lockout, and triage visibility.

---

## Requirements

| | |
|---|---|
| OS | Ubuntu 25.04, 24.04 LTS, 22.04 LTS, Debian 11/12, macOS 12+ |
| Architecture | x86\_64 and ARM64 (Apple Silicon, Raspberry Pi 4+) |
| Node.js | 20.x–26.x supported. The installer uses Node.js 22 LTS if Node is not present |
| RAM | 512 MB minimum, 1 GB recommended for 10+ concurrent users |
| Disk | 500 MB free |
| Network | All trainees must be on the same local network as the server |
| User | Regular user with sudo access — do not run as root |

---

## Installation

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

The installer runs unattended. It detects your OS and architecture, installs Node.js 22 if needed, seeds the database, configures Apache2 as a reverse proxy on port 80, and installs a systemd service that starts on every boot.

When complete, the terminal prints your server IP, all URLs, default credentials, and a command reference.

Open `http://<server-ip>` in any browser on the same network.

### First login

The installer creates **one account only** — the admin account. Analyst accounts do not exist until the admin creates them.

| | |
|---|---|
| URL | `http://<server-ip>/admin` |
| Username | `admin` |
| Password | `Admin@2024` |

**Change this password immediately** before sharing the server with anyone.

### Creating analyst accounts

Analysts cannot self-register. The admin must create every analyst account.

1. Log in to the admin panel at `http://<server-ip>/admin`
2. Go to **Manage Users**
3. Click **Add User**
4. Enter first name, last name, email, institution, username, temporary password, and role
5. Use the username format `firstname.lastname`
6. Share the credentials with the trainee

Analysts must change the temporary password and complete required profile details on first login. They cannot continue using the admin-issued temporary password.

To create multiple accounts at once, use the CSV import in Manage Users.

CSV imports use this header:

```csv
first_name,last_name,email,password,role,institution,username
John,Smith,john.smith@example.com,Welcome@123,analyst,DIAAS Institute,john.smith
```

`first_name`, `email`, and `password` are required. If `username` is blank, the platform generates `firstname.lastname`; if no last name is available, it creates a safe generated suffix so account creation does not break.

Analysts log in at `http://<server-ip>/analyst` (or the root URL `http://<server-ip>`).

### Classroom security controls

- Failed login attempts are recorded.
- Accounts lock automatically after repeated failed sign-ins in a short window.
- Admins can unlock accounts from **Manage Users**.
- The admin console shows online/offline state, active hours, streak, labs completed, alerts triaged, failed login count, lockout state, escalations, and recent alert closure notes.
- Login errors are intentionally professional and limited; password resets must go through the training administrator.

---

## How the Server Runs

The installer creates a systemd service called `diaas-sec`. It starts automatically on boot, runs in the background without a terminal, and restarts if it crashes. Apache on port 80 forwards traffic to Node on port 3000. You never interact with port 3000 directly.

Do not run `node server.js` in normal use. The service handles everything.

---

## Service Commands

```bash
sudo systemctl status diaas-sec      # check if running
sudo systemctl start diaas-sec       # start
sudo systemctl stop diaas-sec        # stop
sudo systemctl restart diaas-sec     # restart — use this after every update
sudo journalctl -u diaas-sec -f      # live log stream
sudo journalctl -u diaas-sec -n 50   # last 50 lines
```

---

## Versioning

The platform uses semantic versioning — `MAJOR.MINOR.PATCH`.

| Type | When to use | Example |
|---|---|---|
| `patch` | Bug fixes, content corrections | 2.1.0 → 2.1.1 |
| `minor` | New labs, features, UI changes | 2.1.0 → 2.2.0 |
| `major` | Breaking changes, full reseeds | 2.1.0 → 3.0.0 |

The current version is shown in the top-left corner of the platform next to the DIAAS-SEC wordmark.

### Bump the version before each push

```bash
cd /var/www/diaas-sec
bash bump-version.sh patch "fix: description of change"
git add VERSION package.json package-lock.json
git commit -m "fix: description of change"
git push origin main
```

The `VERSION` file is the source of truth. The platform reads it at runtime and displays it in the UI via `/api/version`.

---

## Updating

Normal production update:

```bash
cd /var/www/diaas-sec
bash update.sh
sudo systemctl restart diaas-sec
curl -s http://127.0.0.1/api/version
```

`update.sh` pulls the latest code from GitHub, installs production dependencies, runs schema migrations, and syncs SOC alert, lab, and question content from the canonical seed definitions. Labs are matched by slug and questions by lab slug plus question order. It never modifies analyst scores, progress, completed labs, user answers, or earned badges. Safe to run on a live server with active trainees.

If a lab shows the right title but the wrong questions, correct answers are being marked wrong after a deployment, or a referenced SOC alert such as `ALT-002` is missing from the dashboard, run the normal update flow again:

```bash
cd /var/www/diaas-sec
bash update.sh
sudo systemctl restart diaas-sec
```

That repair path updates canonical alert/lab/question rows in place without running `node database/seed.js`. Existing analyst scores, progress, closures, and answer history are preserved.

If the update says local changes would be overwritten, check what changed:

```bash
git status --short
```

If the only changed file is `package-lock.json`, it is usually from a previous `npm install`. Stash it and rerun the update:

```bash
git stash push -m pre-update-package-lock package-lock.json
bash update.sh
sudo systemctl restart diaas-sec
```

If other files are listed, do not overwrite them blindly. Review them first or stash all local changes intentionally:

```bash
git stash push --include-untracked -m pre-update-local-changes
bash update.sh
sudo systemctl restart diaas-sec
```

Do not run `node database/seed.js` against a live database. The seed script is protected by a user-data guard and is intended for first install, local test databases, and clean development reseeds.

---

## Running Manually for Debugging

The service occupies port 3000. Stop it before running manually or you will get a port conflict error.

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec
node server.js
# Press Ctrl+C to stop
sudo systemctl start diaas-sec
```

Always `cd /var/www/diaas-sec` first. Running `node server.js` from your home directory fails immediately because `server.js` is not there.

---

## The sudo Rule

Running `git`, `node`, or `bash update.sh` with `sudo` causes all files to be owned by root. This breaks subsequent git operations and database access.

| Command | sudo required |
|---|---|
| `systemctl start/stop/restart/status` | Yes |
| `git pull`, `git checkout` | No |
| `bash update.sh` | No |
| `node server.js` | No |
| `npm install` | No |

**If you ran something with sudo and broke permissions:**

```bash
sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
```

**If the update says "Your local changes would be overwritten":**

```bash
git status
git stash push --include-untracked -m pre-pull-local-changes
bash update.sh
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Cannot find module '/home/.../server.js'` | `cd /var/www/diaas-sec` then `node server.js` |
| `FATAL: Port 3000 is already in use` | `sudo systemctl stop diaas-sec` first |
| Browser shows 503 Service Unavailable | `sudo systemctl start diaas-sec` |
| Blank page or nothing loads | `sudo journalctl -u diaas-sec -n 50` |
| `git pull` — Permission denied | `sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec` |
| Update blocked by `package-lock.json` | `git stash push -m pre-update-package-lock package-lock.json && bash update.sh` |
| Update blocked by other local changes | `git stash push --include-untracked -m pre-update-local-changes && bash update.sh` |
| Login fails after update | `bash update.sh && sudo systemctl restart diaas-sec` |
| Account locked after failed logins | Admin → Manage Users → Unlock |
| No labs or admin account on a fresh install | `cd /var/www/diaas-sec && node database/seed.js` |
| Labs missing after an update | `bash update.sh && sudo systemctl restart diaas-sec` |
| Lab title and questions do not match | `bash update.sh && sudo systemctl restart diaas-sec` |
| Correct lab answers still mark incorrect after update | `bash update.sh && sudo systemctl restart diaas-sec` |
| Node.js not found after install | `source ~/.bashrc` or open a new terminal |

ARM64 and Apple Silicon are fully supported. Ubuntu 24.04 and 25.04 ARM64 are tested on VMware Fusion and Parallels. The install command is identical.

---

## Uninstall

```bash
sudo systemctl stop diaas-sec && sudo systemctl disable diaas-sec
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload
sudo a2dissite diaas-sec.conf
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo a2ensite 000-default.conf && sudo systemctl restart apache2
sudo rm -rf /var/www/diaas-sec
```

---

## File Locations

```
/var/www/diaas-sec/              Application root
/var/www/diaas-sec/database/     SQLite database
/var/www/diaas-sec/logs/         Server and error logs
/etc/systemd/system/diaas-sec.service
/etc/apache2/sites-available/diaas-sec.conf
```

---

<div align="center">
© 2026 Diaas. All rights reserved.
</div>
