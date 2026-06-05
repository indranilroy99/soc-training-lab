<div align="center">

<br>

```
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
```

### Security Operations Training Platform

**A self-hosted SOC analyst training environment.**
Labs · Alerts · Scoring · Leaderboards · Graduation Capstone

<br>

[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_mode-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04-E95420?style=flat-square&logo=ubuntu&logoColor=white)](https://ubuntu.com)
[![ARM64](https://img.shields.io/badge/ARM64-supported-0091BD?style=flat-square)](https://www.arm.com)
[![License](https://img.shields.io/badge/License-MIT-6B7280?style=flat-square)](LICENSE)

<br>

| 🧪 **135 Labs** | ❓ **549 Questions** | 🚨 **229 SOC Alerts** | 📁 **37 Evidence Files** | 🏅 **45 Badges** |
|:---:|:---:|:---:|:---:|:---:|
| Stack 2 + Stack 3 | Auto-scored with hints | Live triage practice | PCAPs · EML · Samples | 7 badge categories |

<br>

</div>

---

## What is DIAAS-SEC?

DIAAS-SEC is a complete SOC analyst training lab that installs on a single Ubuntu server in under 5 minutes. Trainees connect from any browser on the same network — no cloud accounts, no VMs per trainee, no per-seat licences. Everything runs locally.

```
  Trainee browser → http://192.168.x.x
                          │
                    Apache :80 (reverse proxy)
                          │
                    Node.js :3000 (cluster)
                    ├── Primary: DB migrations + indexes
                    ├── Worker 1: HTTP server
                    └── Worker 2: HTTP server
                          │
                    SQLite database
                    /var/www/diaas-sec/database/diaas.db
```

---

## Curriculum

```
  Stack 2 — Technology Foundations  (Week 1, Days 1–5)
  ┌───────────────┬──────────────┬──────────────┬──────────────┬──────────────┐
  │  Day 1        │  Day 2       │  Day 3       │  Day 4       │  Day 5       │
  │  Networking   │  Windows OS  │  Linux OS    │  Cloud + VM  │  Scripting   │
  │  TCP/IP       │  Event IDs   │  Auth logs   │  AWS / IAM   │  Bash + Py   │
  │  Wireshark    │  Sysmon      │  Cron / SSH  │  CloudTrail  │  Assessment  │
  └───────────────┴──────────────┴──────────────┴──────────────┴──────────────┘

  Stack 3 — Core SOC Skills  (Week 2, Days 6–10)
  ┌───────────────┬──────────────┬──────────────┬──────────────┬──────────────┐
  │  Day 6        │  Day 7       │  Day 8       │  Day 9       │  Day 10      │
  │  SOC Ops      │  NSM         │  EDR         │  Phishing    │  SIEM        │
  │  Triage       │  Suricata    │  Sysmon      │  TI / MISP   │  Forensics   │
  │  TheHive      │  Zeek / C2   │  ATT&CK      │  OSINT       │  Capstone    │
  └───────────────┴──────────────┴──────────────┴──────────────┴──────────────┘
```

---

## Scoring

| Event | Points |
|---|---|
| Correct answer — first attempt, no hints | Full question points |
| Hint 1 used | −5 pts from max |
| Hint 2 used | −10 pts cumulative |
| Wrong attempt | −3 pts per retry (max 3 retries) |
| After 3 wrong attempts | Locked until a hint is used |
| Correct SOC alert triage, IR score 90–100% | 5 pts |
| Correct SOC alert triage, IR score 75–89% | 4 pts |
| Correct FP classification | 3 pts |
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

Runs fully unattended. When it finishes you will see:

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

Open `http://<server-ip>` in any browser on the same network. Log in with `admin` / `Admin@2024` and change the password immediately via Admin → Manage Users.

---

## How the Server Runs

The installer creates a **systemd service** called `diaas-sec` that:
- Starts automatically every time the machine boots
- Runs in the background — no terminal needs to stay open
- Restarts automatically if it crashes
- Runs Node on port 3000 with Apache on port 80 forwarding traffic to it

**You never need to run `node server.js` manually in normal use.**

---

## Day-to-Day Commands

### Check if the server is running

```bash
sudo systemctl status diaas-sec
```

Healthy output shows `Active: active (running)`. If you see `inactive` or `failed`:

```bash
sudo systemctl start diaas-sec
```

### Stop / Start / Restart

```bash
sudo systemctl stop diaas-sec
sudo systemctl start diaas-sec
sudo systemctl restart diaas-sec     # use this after every update
```

### Watch live logs

```bash
sudo journalctl -u diaas-sec -f      # live stream  (Ctrl+C to stop)
sudo journalctl -u diaas-sec -n 50   # last 50 lines
tail -f /var/www/diaas-sec/logs/server.log
```

### Run manually for debugging

You must **stop the service first** — both cannot use port 3000 at the same time.

```bash
# 1 — stop the service
sudo systemctl stop diaas-sec

# 2 — confirm port 3000 is free (no output = free)
ss -tlnp | grep 3000

# 3 — run manually — errors print directly to your terminal
cd /var/www/diaas-sec
node server.js

# 4 — Ctrl+C to stop, then start the service again
sudo systemctl start diaas-sec
```

> ⚠️ **Always `cd /var/www/diaas-sec` before running `node server.js`.**
> Running it from your home directory fails with:
> `Error: Cannot find module '/home/yourusername/server.js'`

### Error: Port 3000 is already in use

```
FATAL: Port 3000 is already in use.
Run: kill $(lsof -ti:3000) to free the port.
```

The systemd service is already running. Stop it first:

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

### Full update — new labs, questions, or database schema changes

```bash
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec
```

`update.sh` runs schema migrations and syncs lab content. It never touches analyst scores, progress, or completed labs. Safe to run on a live install.

> ⚠️ **Never run `node database/seed.js` on a live install.** It wipes all analyst data.
> ⚠️ **Never run `sudo bash update.sh`.** Root ownership breaks the database.
> Fix: `sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec`

---

## Complete Command Reference

```bash
# ── Service ────────────────────────────────────────────────────────────────
sudo systemctl status diaas-sec         # is it running?
sudo systemctl start diaas-sec          # start
sudo systemctl stop diaas-sec           # stop
sudo systemctl restart diaas-sec        # restart after update
sudo systemctl enable diaas-sec         # auto-start on boot (already enabled)
sudo systemctl disable diaas-sec        # disable auto-start

# ── Logs ───────────────────────────────────────────────────────────────────
sudo journalctl -u diaas-sec -f         # live stream
sudo journalctl -u diaas-sec -n 50      # last 50 lines
tail -f /var/www/diaas-sec/logs/server.log

# ── Manual run (stop service first) ───────────────────────────────────────
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec && node server.js
sudo systemctl start diaas-sec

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

## The sudo Rule — Read This Once

Most problems come from running the wrong commands with `sudo`. Here is the complete rule:

| Command | sudo? |
|---|---|
| `systemctl start/stop/restart/status diaas-sec` | ✅ Yes |
| `systemctl start/stop/restart apache2` | ✅ Yes |
| `git pull` | ❌ No |
| `git checkout` | ❌ No |
| `bash update.sh` | ❌ No |
| `node server.js` | ❌ No |
| `node database/seed.js` | ❌ No |
| `npm install` | ❌ No |

Running `git`, `node`, or `bash update.sh` with `sudo` makes all files owned by root. Then when you run those commands again without `sudo` you get `Permission denied` errors everywhere — on git, the database, and log files.

### Fix broken permissions (run this if anything breaks)

```bash
sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
```

Run it once and everything is back to normal.

### The correct update workflow

```bash
# Always do it this way
cd /var/www/diaas-sec
git pull                              # no sudo
bash update.sh                        # no sudo
sudo systemctl restart diaas-sec      # sudo here only
```

### "Permission denied" or "cannot open FETCH_HEAD" on git pull

Root owns the git directory. Fix:

```bash
sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
git pull
```

### "Your local changes would be overwritten" on git pull

A previous sudo command modified a tracked file. Discard it and pull:

```bash
git checkout -- update.sh    # or whichever file git named
git pull
```

To discard all local changes at once:

```bash
git checkout -- .
git pull
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Cannot find module '/home/.../server.js'` | `cd /var/www/diaas-sec` then `node server.js` |
| `FATAL: Port 3000 is already in use` | `sudo systemctl stop diaas-sec` first |
| Browser shows `503 Service Unavailable` | `sudo systemctl start diaas-sec` |
| Blank page or nothing loads | `sudo journalctl -u diaas-sec -n 50` |
| Login fails after update | `bash update.sh && sudo systemctl restart diaas-sec` |
| `git pull` fails with permission error | `sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec` |
| Node.js not found after install | `source ~/.bashrc` or open a new terminal |
| No labs or admin account | `cd /var/www/diaas-sec && node database/seed.js` |

### ARM64 / Apple Silicon

Fully supported. Ubuntu 24.04 and 25.04 ARM64 tested on VMware Fusion and Parallels. Install command is identical.

### Node.js not in PATH

```bash
source ~/.bashrc
# still missing — reinstall:
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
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

## Documentation

| File | Contents |
|------|----------|
| [`docs/SCORING.md`](docs/SCORING.md) | Points, hint penalties, wrong attempt penalties, DPS formula |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review |
| [`docs/API.md`](docs/API.md) | All API routes |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, DB schema |
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Full lab catalogue, Stack 2 and Stack 3 lab IDs |

---

<div align="center">
<br>
<b>DIAAS-SEC</b> &nbsp;·&nbsp; Built for the classroom &nbsp;·&nbsp; MIT Licence
<br><br>
</div>
