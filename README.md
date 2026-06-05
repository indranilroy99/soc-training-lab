<div align="center">

```
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
```

### Security Operations Training Platform

**A self-hosted, production-grade SOC analyst training environment.**  
Labs · Alerts · Scoring · Leaderboards · Graduation Capstone — all in one install.

[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_mode-003B57?logo=sqlite&logoColor=white)](https://sqlite.org)
[![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04-E95420?logo=ubuntu&logoColor=white)](https://ubuntu.com)
[![ARM64](https://img.shields.io/badge/ARM64-supported-0091BD?logo=arm&logoColor=white)](https://www.arm.com)
[![License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

</div>

---

## What is DIAAS-SEC?

DIAAS-SEC is a complete SOC analyst training lab you install on a single Ubuntu server. Trainees connect from any browser on the same network — no VMs, no cloud accounts, no per-seat licences. Everything runs locally.

```
  Trainee laptop  ──────────────────────────────────────────────────────────────
  Browser → http://192.168.x.x        ┌─────────────────────────────────────┐
                                       │         DIAAS-SEC Server            │
  ┌──────────────────┐                 │                                     │
  │  SOC Dashboard   │  alerts         │  Apache :80  →  Node.js :3000       │
  │  135 Labs        │  ◄──────────────│  SQLite DB   ·  Scoring Engine      │
  │  Leaderboard     │  lab progress   │  Auth JWT    ·  Achievement Engine  │
  │  Achievements    │  ──────────────►│  Cluster     ·  Rate Limiter        │
  └──────────────────┘                 └─────────────────────────────────────┘
```

---

## Platform Contents

| | |
|---|---|
| 🧪 **Labs** | 135 hands-on investigation labs across Stack 2 and Stack 3 |
| ❓ **Questions** | 549 auto-scored questions with hint system and penalty engine |
| 🚨 **SOC Alerts** | 229 simulated SIEM alerts for live triage practice |
| 📁 **Evidence Files** | 37 real artefacts — PCAPs, phishing `.eml` files, malware samples |
| 🎓 **Capstone** | Operation Nightfall — 5-stage APT investigation, graduation exam |
| 🏅 **Achievements** | 45 badges across 7 categories |
| 📊 **Admin Panel** | Real-time scores, progress matrix, graduation results, CSV import |

---

## Curriculum Coverage

```
  Stack 2 — Technology Foundations (Days 1–5)
  ┌─────────────────┬──────────────┬──────────────┬───────────────┬───────────────┐
  │   Day 1         │   Day 2      │   Day 3      │   Day 4       │   Day 5       │
  │   Networking    │   Windows OS │   Linux OS   │   Cloud + VM  │   Scripting   │
  │   TCP/IP        │   Event IDs  │   Logs       │   AWS / IAM   │   Bash / Py   │
  │   Wireshark     │   Sysmon     │   Auth logs  │   CloudTrail  │   Assessment  │
  └─────────────────┴──────────────┴──────────────┴───────────────┴───────────────┘

  Stack 3 — Core SOC Skills (Days 6–10)
  ┌─────────────────┬──────────────┬──────────────┬───────────────┬───────────────┐
  │   Day 6         │   Day 7      │   Day 8      │   Day 9       │   Day 10      │
  │   SOC Ops       │   NSM        │   EDR        │   Phishing    │   SIEM        │
  │   Triage        │   Suricata   │   Sysmon     │   TI / MISP   │   Forensics   │
  │   TheHive       │   Zeek / C2  │   ATT&CK     │   OSINT       │   Capstone    │
  └─────────────────┴──────────────┴──────────────┴───────────────┴───────────────┘
```

---

## Scoring System

| Event | Points |
|---|---|
| Correct answer — no hints, first attempt | Full question points |
| Hint 1 used | −5 pts from max |
| Hint 2 used | −10 pts cumulative |
| Wrong attempt | −3 pts per retry (max 3 retries) |
| After 3 wrong attempts | Locked until a hint is used |
| Correct SOC alert triage (with IR report 90–100%) | 5 pts |
| Correct SOC alert triage (IR report 75–89%) | 4 pts |
| Daily attendance streak bonus | +5 pts |

Every analyst also receives a **DPS score (0–100)** — a weighted performance index across Lab Accuracy (40%), Alert Quality (30%), Efficiency (20%), and Coverage (10%).

---

## Requirements

| | |
|---|---|
| **OS** | Ubuntu 25.04 · Ubuntu 24.04 LTS · Ubuntu 22.04 LTS · Debian 11/12 · macOS 12+ |
| **Architecture** | x86_64 and ARM64 (Apple Silicon, Raspberry Pi 4+) |
| **Node.js** | 22 LTS — installed automatically if not present |
| **RAM** | 512 MB minimum · 1 GB recommended for 10+ concurrent analysts |
| **Disk** | 500 MB free |
| **Network** | All trainees must be on the same local network as the server |
| **User** | Regular user with `sudo` access — do **not** run as root |

---

## Installation

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

The installer runs fully unattended. It detects your OS and architecture, installs Node.js 22 if needed, seeds the database, configures Apache2 as a reverse proxy on port 80, and installs a systemd service that starts automatically on every boot.

**Takes 3–5 minutes. When it finishes you will see:**

```
╔══════════════════════════════════════════════════════╗
  ✓  DIAAS-SEC installed and running!
╚══════════════════════════════════════════════════════╝

  ➜  Open in browser:  http://192.168.x.x

   Platform  http://192.168.x.x
   Admin     http://192.168.x.x/admin
   Analyst   http://192.168.x.x/analyst

  Admin login  (change before sharing with trainees)
   Username  admin     Password  Admin@2024

  Admin panel lets you:
   • Create and manage trainee accounts   (Admin → Manage Users)
   • Import trainees in bulk via CSV       (Admin → Manage Users → Import)
   • Watch live scores and progress        (Admin → Progress Matrix)
   • Review capstone submissions           (Admin → Graduation Exam)

  Quick commands
   status   sudo systemctl status diaas-sec
   stop     sudo systemctl stop diaas-sec
   start    sudo systemctl start diaas-sec
   restart  sudo systemctl restart diaas-sec
   update   cd /var/www/diaas-sec && git pull && bash update.sh
   logs     sudo journalctl -u diaas-sec -f
   manual   cd /var/www/diaas-sec && node server.js  (debug only)
```

---

## How the Server Works

The installer creates a **systemd service** called `diaas-sec` that runs in the background. You do not need to keep a terminal open. The service starts automatically on every boot and restarts itself if it crashes.

```
Boot
 └─► systemd starts diaas-sec.service
      └─► node server.js (primary process)
           ├─► runMigrations() — creates all DB tables
           ├─► ensureIndexes() — creates performance indexes
           └─► cluster.fork() × 2 workers
                ├─► Worker 1: HTTP server on :3000
                └─► Worker 2: HTTP server on :3000
                                    ▲
Apache :80  ──  ProxyPass  ─────────┘
```

Port 80 is what trainees connect to. Apache receives the request and forwards it to Node on port 3000. You never need to tell trainees about port 3000.

---

## Day-to-Day Commands

### Check if the server is running

```bash
sudo systemctl status diaas-sec
```

Healthy output shows `Active: active (running)`. If it shows `inactive` or `failed`, start it:

```bash
sudo systemctl start diaas-sec
```

### Stop the server

```bash
sudo systemctl stop diaas-sec
```

### Restart after an update

```bash
sudo systemctl restart diaas-sec
```

### Watch live logs

```bash
sudo journalctl -u diaas-sec -f
```

Press `Ctrl+C` to stop. Or read the log file directly:

```bash
tail -f /var/www/diaas-sec/logs/server.log
```

### Run manually for debugging

You must **stop the service first** — both cannot use port 3000 at the same time.

```bash
# Step 1 — stop the service
sudo systemctl stop diaas-sec

# Step 2 — confirm port 3000 is free
ss -tlnp | grep 3000
# (no output = port is free)

# Step 3 — run manually, errors print directly to your terminal
cd /var/www/diaas-sec
node server.js

# Step 4 — press Ctrl+C to stop, then restart the service
sudo systemctl start diaas-sec
```

> ⚠️ **Always `cd /var/www/diaas-sec` before running `node server.js`.**  
> Running it from your home directory fails immediately:  
> `Error: Cannot find module '/home/yourusername/server.js'`

### Error: Port 3000 is already in use

```
FATAL: Port 3000 is already in use.
Run: kill $(lsof -ti:3000) to free the port.
```

This means the systemd service is already running. Stop it first:

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec && node server.js
```

---

## Updating

### Quick update — bug fixes, UI changes

```bash
cd /var/www/diaas-sec && git pull && sudo systemctl restart diaas-sec
```

### Full update — new labs, questions, or DB schema changes

```bash
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec
```

`update.sh` runs schema migrations and syncs lab content without touching any analyst scores, progress, or completed labs. It is safe to run on a live install with active trainees.

> ⚠️ **Never run `node database/seed.js` on a live install.** It wipes all analyst data.  
> ⚠️ **Never run `sudo bash update.sh`.** Root ownership breaks the database. Fix with:  
> `sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec`

---

## Complete Command Reference

```bash
# ── Service control ────────────────────────────────────────────────────────
sudo systemctl status diaas-sec         # is it running?
sudo systemctl start diaas-sec          # start
sudo systemctl stop diaas-sec           # stop
sudo systemctl restart diaas-sec        # restart (use after every update)
sudo systemctl enable diaas-sec         # auto-start on boot (already enabled)
sudo systemctl disable diaas-sec        # disable auto-start

# ── Logs ───────────────────────────────────────────────────────────────────
sudo journalctl -u diaas-sec -f         # live stream
sudo journalctl -u diaas-sec -n 50      # last 50 lines
tail -f /var/www/diaas-sec/logs/server.log

# ── Manual run (stop service first!) ──────────────────────────────────────
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec && node server.js     # Ctrl+C to stop
sudo systemctl start diaas-sec              # restart service when done

# ── Updates ────────────────────────────────────────────────────────────────
cd /var/www/diaas-sec && git pull && sudo systemctl restart diaas-sec
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec

# ── Apache ─────────────────────────────────────────────────────────────────
sudo systemctl status apache2
sudo systemctl restart apache2

# ── File locations ─────────────────────────────────────────────────────────
# App:         /var/www/diaas-sec/
# Database:    /var/www/diaas-sec/database/diaas.db
# Server log:  /var/www/diaas-sec/logs/server.log
# Error log:   /var/www/diaas-sec/logs/error.log
# Service:     /etc/systemd/system/diaas-sec.service
# Apache conf: /etc/apache2/sites-available/diaas-sec.conf
```

---

## Uninstall

```bash
sudo systemctl stop diaas-sec 2>/dev/null
sudo systemctl disable diaas-sec 2>/dev/null
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload
sudo a2dissite diaas-sec.conf 2>/dev/null
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo a2ensite 000-default.conf 2>/dev/null
sudo systemctl restart apache2
sudo rm -rf /var/www/diaas-sec
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Cannot find module '/home/.../server.js'` | `cd /var/www/diaas-sec` then run `node server.js` |
| `FATAL: Port 3000 is already in use` | `sudo systemctl stop diaas-sec` first |
| Browser shows `503 Service Unavailable` | `sudo systemctl start diaas-sec` |
| Browser shows blank / nothing loads | `sudo journalctl -u diaas-sec -n 50` |
| Login fails after update | `bash update.sh && sudo systemctl restart diaas-sec` |
| `git pull` fails with permission error | `sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec` |
| Node.js not found after install | `source ~/.bashrc` or open a new terminal |
| No labs or admin account after install | `cd /var/www/diaas-sec && node database/seed.js` |

### ARM64 / Apple Silicon

Fully supported. Ubuntu 24.04 and 25.04 ARM64 are tested on VMware Fusion and Parallels. Install command is identical.

### Node.js not in PATH

```bash
source ~/.bashrc
# or
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

---

## Documentation

| File | Contents |
|------|----------|
| [`docs/SCORING.md`](docs/SCORING.md) | Points system, hint penalties, DPS formula, IR rubric engine |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review workflow |
| [`docs/API.md`](docs/API.md) | All API routes with request/response formats |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, cluster model, DB schema |
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Full lab catalogue, Stack 2 and Stack 3 lab IDs |

---

<div align="center">

**DIAAS-SEC** · Built for the classroom · MIT Licence

</div>
