# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment. Built on Node.js and SQLite — no Docker, no cloud dependencies, runs on a single Ubuntu VM.

![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04_LTS-E95420?logo=ubuntu&logoColor=white)

---

## Platform Stats

| | |
|---|---|
| Labs | 134 |
| Questions | 549 (auto-scored) |
| SOC Alerts | 219 |
| Evidence Files | 37 (PCAPs, phishing .eml, malware samples) |
| Capstone Projects | 5 |

---

## Install

### One-liner (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

Tested on **Ubuntu 25.04**, **Ubuntu 24.04 LTS**, and **Ubuntu 22.04 LTS**. After install, open `http://<server-ip>` in a browser.

**Default admin credentials:** `admin` / `Admin@2024` — change immediately via Admin → Manage Users.

### Manual install (fresh server only)

> ⚠️ `node database/seed.js` creates the database from scratch and **wipes all existing data**. Only run this on a fresh server with no analyst progress.

```bash
git clone https://github.com/indranilroy99/soc-training-lab /var/www/diaas-sec
cd /var/www/diaas-sec
npm install
mkdir -p logs uploads/capstone
node database/seed.js
nohup node server.js >> logs/server.log 2>&1 &
```

Open `http://<server-ip>:3000` in a browser.

### Existing install — update safely

> ⚠️ Never run `node database/seed.js` to update. It wipes all analyst progress, scores, and completed labs.

**If the repo is public** (default), `git pull` works with no authentication:

```bash
cd /var/www/diaas-sec
git pull origin main
bash update.sh
```

> ⚠️ **Do not run `sudo bash update.sh`.** Running update.sh with sudo causes root to own the database and `.git` files, which breaks all future `git pull` commands and causes a `SQLITE_READONLY` error when the server restarts.
>
> If you accidentally ran it with sudo, fix it with:
> ```bash
> sudo chown -R $(whoami):$(whoami) /var/www/diaas-sec
> ```
> Then pull and restart normally.

**If the repo is private**, set up a Personal Access Token (PAT) once on the server:

```bash
# On GitHub: Settings → Developer settings → Personal access tokens → Generate new token
# Give it: repo → Contents (read)
# Then store it on the server (enter once, git remembers it):
git config credential.helper store
git pull origin main   # enter username + PAT when prompted — stored after this
```

After that, `git pull` works without prompting every time.

Then restart:

```bash
# With systemd:
sudo systemctl restart diaas-sec

# Without systemd:
pkill -f "node server.js"; sleep 1
nohup node server.js >> logs/server.log 2>&1 &
```

---

## Requirements

| | |
|---|---|
| Node.js | 22 LTS |
| OS | Ubuntu 25.04 / 24.04 LTS / 22.04 LTS · Debian 11/12 · macOS 12+ |
| RAM | 512 MB minimum, 1 GB recommended |
| Disk | 500 MB |

---

## Docs

| File | Contents |
|------|----------|
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Lab catalogue, curriculum structure, lab ID format, evidence files |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, request flow, DB schema |
| [`docs/API.md`](docs/API.md) | All API routes |
| [`docs/SCORING.md`](docs/SCORING.md) | DPS formula, IR rubric engine, alert triage scoring |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review |
| [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) | Adding labs, questions, evidence files |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Common errors and fixes |

---

## Uninstall

```bash
pkill -f "node server.js" 2>/dev/null
sudo systemctl stop diaas-sec 2>/dev/null
sudo systemctl disable diaas-sec 2>/dev/null
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload
sudo rm -f /etc/apache2/sites-enabled/diaas-sec.conf
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo systemctl reload apache2 2>/dev/null
sudo rm -rf /var/www/diaas-sec
```
