# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)

---

## Install

### Ubuntu 25.04 / 24.04 LTS — one-liner (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

Tested on **Ubuntu 25.04**, **Ubuntu 24.04 LTS**, and **Ubuntu 22.04 LTS**. The installer automatically installs every dependency:

| Dependency | Purpose |
|---|---|
| Node.js 22 LTS | Runtime (via NodeSource) |
| `build-essential` | Compile native modules (better-sqlite3) |
| `python3` | Required by node-gyp (native module compiler) |
| `libsqlite3-dev` | SQLite development headers |
| `git`, `curl`, `ca-certificates` | Core tools |
| Apache2 | Reverse proxy (serves on port 80) |
| systemd service | Auto-starts on boot |

After install: clones repo to `/var/www/diaas-sec`, seeds the database, configures Apache reverse proxy on port 80, and registers a systemd service.

### Already installed? Check for missing deps

```bash
bash /var/www/diaas-sec/check-deps.sh
```

Checks all dependencies, shows what is missing, and offers to auto-fix.

### Manual install

```bash
git clone https://github.com/indranilroy99/soc-training-lab ~/diaas-sec
cd ~/diaas-sec
npm install
mkdir -p logs uploads/capstone
node database/seed.js
nohup node server.js >> logs/server.log 2>&1 &
```

Open `http://<server-ip>:3000` in a browser.

**Default admin credentials:** `admin` / `Admin@2024`  
Change this immediately after first login via Admin → Manage Users.

Analysts are created only through the admin panel or CSV import — the seed never creates dummy accounts.

---

## Requirements

| | |
|---|---|
| Node.js | 22 LTS (auto-installed by `install.sh`) |
| OS | **Ubuntu 25.04** (tested) · Ubuntu 24.04 LTS · Ubuntu 22.04 LTS · Debian 11/12 · macOS 12+ |
| RAM | 512 MB minimum, 1 GB recommended |
| Disk | 500 MB (code + database + evidence files) |

> **Ubuntu note:** Ubuntu 25.04 has been tested and confirmed working. The next Long-Term Support release is Ubuntu 26.04 LTS ("Resolute Raccoon"). For production classroom deployments, Ubuntu 24.04 LTS is recommended for its longer support window. Ubuntu 25.04 is an interim release supported for 9 months.

> The one-liner installer handles all system dependencies automatically — `build-essential`, `python3`, `libsqlite3-dev`, `curl`, `git`, Apache, and Node.js 22. Run on a fresh Ubuntu 24.04 LTS machine and it will work end to end.

---

## Update

```bash
cd /var/www/diaas-sec
git pull origin main
npm install
mkdir -p logs uploads/capstone
node database/seed.js
sudo systemctl restart diaas-sec
```

If not using systemd:

```bash
pkill -f "node server.js"; sleep 1
nohup node server.js >> logs/server.log 2>&1 &
```

---

## Docs

Full documentation is in [`docs/`](docs/):

| File | Contents |
|------|----------|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, request flow |
| [`docs/API.md`](docs/API.md) | All API routes with request/response shapes |
| [`docs/SCORING.md`](docs/SCORING.md) | Points system, DPS formula, IR rubric engine |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, batch operations |
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Lab catalogue, stack structure, evidence files |
| [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) | Adding labs, questions, routes, and rubrics |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Common errors and fixes |

---

## Uninstall / Full Cleanup

To completely remove the platform and return the machine to its original state:

```bash
# 1. Stop the server
pkill -f "node server.js" 2>/dev/null
sleep 1

# 2. Remove the application directory (code + database + evidence files + uploads)
sudo rm -rf /var/www/diaas-sec

# 3. Remove any systemd service (if configured)
sudo systemctl stop diaas-sec 2>/dev/null
sudo systemctl disable diaas-sec 2>/dev/null
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload

# 4. Remove Apache reverse proxy config (if configured by install.sh)
sudo rm -f /etc/apache2/sites-enabled/diaas-sec.conf
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo systemctl reload apache2 2>/dev/null

# 5. Remove Nginx config (if used instead)
sudo rm -f /etc/nginx/sites-enabled/diaas-sec
sudo rm -f /etc/nginx/sites-available/diaas-sec
sudo systemctl reload nginx 2>/dev/null

# 6. Remove log files
sudo rm -rf /var/log/diaas-sec

# 7. Verify nothing is left running on port 3000
lsof -i :3000
```

After these steps the machine is clean — no database, no uploaded files, no service, no web server config, no residuals.

> If you installed Node.js specifically for this platform and want to remove it too:
> ```bash
> # Remove Node.js (nvm install)
> rm -rf ~/.nvm
> # Or if installed via apt
> sudo apt remove nodejs npm
> ```
