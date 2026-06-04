# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment. Built on Node.js and SQLite — no Docker, no cloud dependencies, runs on a single Ubuntu server or VM.

![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04_LTS-E95420?logo=ubuntu&logoColor=white)

---

## Platform Contents

| | |
|---|---|
| Labs | 134 |
| Questions | 549 (auto-scored) |
| SOC Alerts | 219 |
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

When the installer finishes successfully you will see this at the bottom:

```
══════════════════════════════════════════
  DIAAS-SEC is running!
══════════════════════════════════════════

  Platform URL:   http://<your-server-ip>
  Admin Panel:    http://<your-server-ip>/admin
  Analyst View:   http://<your-server-ip>/analyst

  Default Credentials
  Admin  →  admin  /  Admin@2024
```

If you do not see this message, the install did not finish. Check the section [Install did not finish](#install-did-not-finish) below.

---

### Step 3 — Open the platform

Open a browser on any machine on the same network and go to:

```
http://<server-ip>
```

Log in with `admin` / `Admin@2024`. **Change this password immediately** via Admin → Manage Users.

---

### ⚠️ Important — do not run `node server.js` from your home directory

The app is installed at `/var/www/diaas-sec`. The `server.js` file lives there, not in your home directory.

**This will always fail:**
```bash
# ❌ Wrong — you are in /home/yourusername, there is no server.js here
node server.js
```

**This is correct if you need to start it manually:**
```bash
# ✅ Correct — cd to the install directory first
cd /var/www/diaas-sec
node server.js
```

In normal use you do not need to run `node server.js` manually at all. The systemd service starts the app automatically and keeps it running.

---

## After Installation — Common Commands

### Check if the platform is running

```bash
sudo systemctl status diaas-sec
```

You should see `active (running)` in green. If you see `inactive` or `failed`, start it:

```bash
sudo systemctl start diaas-sec
```

### Check the logs

```bash
# Live logs:
sudo journalctl -u diaas-sec -f

# Or read the log file directly:
tail -f /var/www/diaas-sec/logs/server.log
```

### Restart the platform

```bash
sudo systemctl restart diaas-sec
```

### Start manually (for debugging)

```bash
cd /var/www/diaas-sec
node server.js
```

Press `Ctrl+C` to stop. Use this only for debugging — the systemd service is the correct way to run the platform.

---

## Updating an Existing Install

> ⚠️ **Never run `node database/seed.js` to update.** It wipes all analyst progress, scores, and completed labs.

```bash
cd /var/www/diaas-sec
git pull origin main
bash update.sh
```

> ⚠️ **Do not run `sudo bash update.sh`.** Running update.sh with sudo causes root to own the database and `.git` files, which breaks future `git pull` commands and causes a `SQLITE_READONLY` error on restart.
>
> If you accidentally ran it with sudo, fix it with:
> ```bash
> sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
> ```

Then restart:

```bash
sudo systemctl restart diaas-sec
```

---

## Manual Install (without the installer script)

Only use this if the one-line installer does not work on your system.

> ⚠️ `node database/seed.js` creates the database from scratch. Only run it once on a fresh install with no analyst data.

```bash
git clone https://github.com/indranilroy99/soc-training-lab /var/www/diaas-sec
cd /var/www/diaas-sec
npm install
mkdir -p logs uploads/capstone
node database/seed.js
node server.js
```

Open `http://<server-ip>:3000` in a browser.

---

## Uninstall

```bash
sudo systemctl stop diaas-sec 2>/dev/null
sudo systemctl disable diaas-sec 2>/dev/null
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload
sudo a2dissite diaas-sec.conf 2>/dev/null
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo systemctl reload apache2 2>/dev/null
sudo rm -rf /var/www/diaas-sec
```

---

## Troubleshooting

### Error: Cannot find module '/home/yourusername/server.js'

```
Error: Cannot find module '/home/tyrell/server.js'
    at Function._resolveFilename ...
  code: 'MODULE_NOT_FOUND'
```

**Cause:** You ran `node server.js` from your home directory. The app is not installed there.

**Fix:**
```bash
# Check the service is running (normal way):
sudo systemctl status diaas-sec

# If you want to run manually, cd to the correct directory first:
cd /var/www/diaas-sec
node server.js
```

---

### Install did not finish

If the installer output stops mid-way or you do not see the success banner, check whether the files are there:

```bash
ls /var/www/diaas-sec
```

If the directory is missing or empty, re-run the installer:

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

---

### Database not seeded (no labs, no admin account)

If the platform loads but you cannot log in or labs are missing, the seed step may have been skipped. Run it manually:

```bash
cd /var/www/diaas-sec
node database/seed.js
sudo systemctl restart diaas-sec
```

---

### Platform loads but shows a blank page

The server is running but something went wrong rendering the page. Check the logs:

```bash
sudo journalctl -u diaas-sec -n 50
```

---

### Port 3000 works but port 80 does not

Apache2 reverse proxy may not have been configured. Run:

```bash
sudo systemctl status apache2
```

If Apache2 is not running:
```bash
sudo systemctl start apache2
```

If the proxy config is missing:
```bash
sudo a2enmod proxy proxy_http
sudo tee /etc/apache2/sites-available/diaas-sec.conf > /dev/null << 'EOF'
<VirtualHost *:80>
    ProxyPreserveHost On
    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
</VirtualHost>
EOF
sudo a2dissite 000-default.conf
sudo a2ensite diaas-sec.conf
sudo systemctl restart apache2
```

---

### ARM64 / Apple Silicon machines

The installer fully supports ARM64. Ubuntu 24.04 and 25.04 ARM64 are tested and working. If you are running Ubuntu on an Apple Silicon Mac via VMware Fusion or Parallels, the install command is identical — no changes needed.

---

### Node.js not found after install

If `node` is not in your PATH after the installer runs, reload your shell:

```bash
source ~/.bashrc
# or open a new terminal
```

If it is still missing, install Node.js manually:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version
```

---

## Documentation

| File | Contents |
|------|----------|
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Lab catalogue, curriculum structure, lab IDs, evidence files |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, request flow, DB schema |
| [`docs/API.md`](docs/API.md) | All API routes |
| [`docs/SCORING.md`](docs/SCORING.md) | DPS formula, IR rubric engine, alert triage scoring |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review |
| [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) | Adding labs, questions, evidence files |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Extended troubleshooting guide |
