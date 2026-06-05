# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment. Built on Node.js and SQLite — no Docker, no cloud dependencies, runs on a single Ubuntu server or VM.

![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04_LTS-E95420?logo=ubuntu&logoColor=white)

---

## Platform Contents

| | |
|---|---|
| Labs | 135 |
| Questions | 549 (auto-scored) |
| SOC Alerts | 229 |
| Evidence Files | 37 (PCAPs, phishing .eml, malware samples) |
| Capstone Projects | 5 |

---

## Requirements

| | |
|---|---|
| OS | Ubuntu 25.04 · Ubuntu 24.04 LTS · Ubuntu 22.04 LTS · Debian 11/12 · macOS 12+ |
| Architecture | x86_64 and ARM64 (Apple Silicon, Raspberry Pi) both supported |
| Node.js | 22 LTS (installed automatically if not present) |
| RAM | 512 MB minimum · 1 GB recommended |
| Disk | 500 MB free |
| User | Regular user with `sudo` access — do **not** run as root |

---

## Installation

### Step 1 — Run the one-line installer

Open a terminal on your Ubuntu machine and run:

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

The installer will:
- Detect your OS and architecture (x86_64 or ARM64)
- Install Node.js 22 if not already present
- Clone the repo to `/var/www/diaas-sec`
- Install all Node.js dependencies
- Seed the database (admin account, labs, questions, alerts)
- Configure Apache2 as a reverse proxy on port 80
- Install and start a systemd service that auto-starts on every boot

The install takes **3 to 5 minutes** depending on your internet speed.

---

### Step 2 — Verify the install finished

When the installer finishes successfully you will see a banner at the bottom with the server IP, URLs, login credentials, and a list of commands. If you do not see this, the install did not complete — re-run the installer.

---

### Step 3 — Open the platform

Open a browser on any machine on the same network and go to `http://<server-ip>`. Log in with `admin` / `Admin@2024`. **Change this password immediately** via Admin → Manage Users.

---

## How the server runs — read this first

The installer creates a **systemd service** called `diaas-sec`. This service:
- Starts automatically every time the machine boots
- Keeps the app running in the background — you do not need to keep a terminal open
- Restarts the app automatically if it crashes
- Runs Node on port 3000, with Apache on port 80 forwarding traffic to it

**You never need to run `node server.js` manually in normal use.** The service handles everything. Only use the manual run for debugging.

---

## Day-to-Day Commands

### Check if the service is running

```bash
sudo systemctl status diaas-sec
```

Look for `Active: active (running)` in the output. If you see `inactive` or `failed`, the server is not running.

Example of a healthy output:
```
● diaas-sec.service - DIAAS-SEC Training Platform
     Active: active (running) since Fri 2026-06-05 03:20:46 IST; 2h ago
   Main PID: 323675 (node)
```

---

### Stop the server

```bash
sudo systemctl stop diaas-sec
```

Use this before running the server manually, or when you need to free port 3000.

---

### Start the server

```bash
sudo systemctl start diaas-sec
```

---

### Restart the server (after a code update)

```bash
sudo systemctl restart diaas-sec
```

This is the command you will use most often. It stops and starts the service in one step.

---

### Watch live logs

```bash
sudo journalctl -u diaas-sec -f
```

Press `Ctrl+C` to stop watching. The `-f` flag means follow — it streams new log lines as they appear, exactly like `tail -f`.

To see the last 50 lines without following:
```bash
sudo journalctl -u diaas-sec -n 50
```

You can also read the log file directly:
```bash
tail -f /var/www/diaas-sec/logs/server.log
```

---

### Run manually for debugging

Sometimes you need to run the server yourself to see errors printed directly in your terminal. Before doing this, you **must stop the systemd service first** — otherwise both will try to use port 3000 and the manual run will fail.

**Step 1 — Stop the service:**
```bash
sudo systemctl stop diaas-sec
```

**Step 2 — Verify port 3000 is free:**
```bash
ss -tlnp | grep 3000
```
If nothing is returned, the port is free. If something shows up, kill it:
```bash
kill $(lsof -ti:3000)
```

**Step 3 — Run manually:**
```bash
cd /var/www/diaas-sec
node server.js
```

You will see the startup output directly in your terminal. Press `Ctrl+C` to stop.

**Step 4 — Start the service again when done:**
```bash
sudo systemctl start diaas-sec
```

> ⚠️ **Always `cd /var/www/diaas-sec` before running `node server.js`.** If you run it from your home directory (`/home/yourusername`) it will fail immediately with `Cannot find module '/home/yourusername/server.js'` because `server.js` is not there.

---

### Error: Port 3000 is already in use

If you run `node server.js` and see:

```
FATAL: Port 3000 is already in use.
Run: kill $(lsof -ti:3000) to free the port.
```

It means the systemd service is already running. Stop it first:

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec
node server.js
```

---

## Updating

### Quick update — bug fixes and UI changes

```bash
cd /var/www/diaas-sec && git pull && sudo systemctl restart diaas-sec
```

### Full update — new labs, questions, or database changes

```bash
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec
```

> ⚠️ **Never run `node database/seed.js` on a live install.** It wipes all analyst scores, progress, and completed labs. Only run seed.js on a completely fresh install with no analyst data.

> ⚠️ **Never run `sudo bash update.sh`.** Running update.sh as root causes the database files to be owned by root, which breaks everything. If you accidentally did this:
> ```bash
> sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
> ```

---

## Full Reference — All Commands

```bash
# ── Service control ────────────────────────────────────────────────────────
sudo systemctl status diaas-sec       # check if running
sudo systemctl start diaas-sec        # start the service
sudo systemctl stop diaas-sec         # stop the service
sudo systemctl restart diaas-sec      # restart (use after every update)
sudo systemctl enable diaas-sec       # make it auto-start on boot (already enabled)
sudo systemctl disable diaas-sec      # stop it auto-starting on boot

# ── Logs ───────────────────────────────────────────────────────────────────
sudo journalctl -u diaas-sec -f       # live log stream
sudo journalctl -u diaas-sec -n 50    # last 50 lines
tail -f /var/www/diaas-sec/logs/server.log   # log file directly

# ── Manual run (debugging only — stop service first!) ─────────────────────
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec && node server.js      # Ctrl+C to stop
sudo systemctl start diaas-sec               # start service again when done

# ── Updates ────────────────────────────────────────────────────────────────
cd /var/www/diaas-sec && git pull && sudo systemctl restart diaas-sec          # quick
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec  # full

# ── Apache (port 80 proxy) ─────────────────────────────────────────────────
sudo systemctl status apache2         # check Apache
sudo systemctl restart apache2        # restart Apache
sudo journalctl -u apache2 -n 20      # Apache logs

# ── Files ──────────────────────────────────────────────────────────────────
# App code:    /var/www/diaas-sec/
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

### `Cannot find module '/home/yourusername/server.js'`

You ran `node server.js` from your home directory. The app lives at `/var/www/diaas-sec`.

```bash
cd /var/www/diaas-sec
node server.js
```

---

### `FATAL: Port 3000 is already in use`

The systemd service is running. Stop it first:

```bash
sudo systemctl stop diaas-sec
cd /var/www/diaas-sec && node server.js
```

---

### Browser shows 503 Service Unavailable

Apache is running but Node is not. Check the service:

```bash
sudo systemctl status diaas-sec
sudo journalctl -u diaas-sec -n 30
```

Start it if it is stopped:

```bash
sudo systemctl start diaas-sec
```

---

### Platform loads but shows a blank page or nothing

Check the server log for JS errors or crash output:

```bash
sudo journalctl -u diaas-sec -n 50
cat /var/www/diaas-sec/logs/server.log
```

---

### Install did not finish

Re-run the installer — it is safe to run again on an existing install:

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

---

### Database not seeded (no labs, no admin account)

```bash
cd /var/www/diaas-sec
node database/seed.js
sudo systemctl restart diaas-sec
```

Only run this on a fresh install with no analyst data.

---

### Port 80 works but login fails after update

The database may need migrations. Run the full update:

```bash
cd /var/www/diaas-sec && git pull && bash update.sh && sudo systemctl restart diaas-sec
```

---

### ARM64 / Apple Silicon

Fully supported. Ubuntu 24.04 and 25.04 ARM64 are tested. Install command is identical.

---

### Node.js not found

```bash
source ~/.bashrc
# or open a new terminal
```

If still missing:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version
```

---

## Documentation

| File | Contents |
|------|----------|
| [`docs/SCORING.md`](docs/SCORING.md) | Points, hint penalties, wrong attempt penalties, DPS formula |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review |
| [`docs/API.md`](docs/API.md) | All API routes |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, DB schema |
