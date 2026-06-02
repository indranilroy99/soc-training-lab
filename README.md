# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)

---

## Install

**One-liner:**

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

Detects your OS (Ubuntu, Debian, RHEL, macOS), installs Node.js if needed, clones the repo to `/var/www/diaas-sec`, seeds the database, configures an Apache reverse proxy, and registers a systemd/launchd service so it starts automatically on boot.

**Or manually:**

```bash
git clone https://github.com/indranilroy99/soc-training-lab ~/diaas-sec
cd ~/diaas-sec
npm install
mkdir -p logs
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
| Node.js | 18 or higher |
| OS | Ubuntu 20.04+, Debian 11+, macOS 12+ |
| RAM | 512 MB minimum |
| Disk | 500 MB (includes evidence files) |

---

## Update

```bash
cd ~/diaas-sec
git pull origin main
npm install
node database/seed.js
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
