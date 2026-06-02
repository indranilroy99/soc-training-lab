# DIAAS-SEC

A self-hosted SOC analyst training platform for classroom deployment. Built on Node.js and SQLite — no Docker, no cloud dependencies, runs on a single Ubuntu VM.

![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Ubuntu](https://img.shields.io/badge/Ubuntu-25.04_%2F_24.04_LTS-E95420?logo=ubuntu&logoColor=white)
![CSS](https://img.shields.io/badge/CSS-Component_System-1572B6?logo=css3&logoColor=white)

---

## Platform Stats

| | |
|---|---|
| Labs | 109 |
| Questions | 549 (auto-scored) |
| SOC Alerts | 219 (with full IR rubric engine) |
| Evidence Files | 37 (real PCAPs, phishing .eml, malware samples) |
| Capstone Projects | 5 (Stack 2, Stack 3 ×3, Graduation) |

---

## Install

### One-liner (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/indranilroy99/soc-training-lab/main/install.sh | bash
```

Tested on **Ubuntu 25.04**, **Ubuntu 24.04 LTS**, and **Ubuntu 22.04 LTS**.

The installer handles everything automatically:

| Dependency | Purpose |
|---|---|
| Node.js 22 LTS | Runtime (via NodeSource) |
| `build-essential` | Compile native modules (better-sqlite3) |
| `python3` | Required by node-gyp |
| `libsqlite3-dev` | SQLite development headers |
| `git`, `curl`, `ca-certificates` | Core tools |
| Apache2 | Reverse proxy on port 80 |
| systemd service | Auto-starts on boot |

After install, open `http://<server-ip>` in a browser.

**Default admin credentials:** `admin` / `Admin@2024`  
Change immediately via Admin → Manage Users.

### Check dependencies on an existing install

```bash
bash /var/www/diaas-sec/check-deps.sh
```

Checks every dependency, shows what is missing, and offers to auto-fix.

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

---

## Requirements

| | |
|---|---|
| Node.js | 22 LTS (auto-installed) |
| OS | **Ubuntu 25.04** (tested) · Ubuntu 24.04 LTS · Ubuntu 22.04 LTS · Debian 11/12 · macOS 12+ |
| RAM | 512 MB minimum, 1 GB recommended |
| Disk | 500 MB |

> **Ubuntu note:** Ubuntu 25.04 has been tested and confirmed working. The next LTS is Ubuntu 26.04 LTS ("Resolute Raccoon"). For production deployments, Ubuntu 24.04 LTS is recommended for its longer support window (5 years). Ubuntu 25.04 is an interim release supported for 9 months.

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

Without systemd:

```bash
pkill -f "node server.js"; sleep 1
nohup node server.js >> logs/server.log 2>&1 &
```

---

## Curriculum

| Stack | Focus | Days |
|---|---|---|
| Stack 2 | Technology Foundations — Networking, Windows, Linux, Cloud, Scripting | 5 |
| Stack 3 | Core SOC Skills — Wazuh, Suricata, Zeek, Phishing, TI, Malware, SIEM | 5 |
| Advanced Track | AD Attacks, Cloud IR, CVE Exploitation, Supply Chain, Forensics | — |
| Graduation | Final Assessment + Operation Nightfall Investigation | — |

**Evidence-based labs** — students download real files and analyse them:

| Tier | Type | What students analyse |
|---|---|---|
| Tier 1 (guided) | Phishing emails + PCAP | Chase, CIBC, Microsoft, Namecheap, C2 beacon |
| Tier 2 (semi-guided) | Phishing + PCAP | Coinbase, Google infra abuse, Mashreq, API C2 |
| Tier 3 (no hints) | Phishing + PCAP | All-auth-pass challenge, Unicode evasion, AD compromise |
| Malware analysis | Real samples | PE32 screensaver, Word MalDoc, PDF URI, PDF VBA dropper, Excel macro |

**Operation Nightfall** — graduation capstone spanning 5 evidence files: phishing email → C2 PCAP → Windows event log → Linux auth log → AWS CloudTrail. One consistent attacker IP ties all stages together.

---

## Key Features

- **Auto-scored labs** — choice and free-text questions with hints, explanations, and partial credit
- **SOC alert triage** — 219 alerts with a 5-step IR rubric engine that scores written responses
- **Performance scoring (DPS 0–100)** — weighted across lab accuracy, alert quality, efficiency, coverage
- **Achievements** — 25 emoji badges with category-specific designs, shine animations, earned/locked states
- **Artefacts page** — all 37 evidence files browsable with filter tabs and bulk download
- **Capstone submission** — analysts submit written IR reports + files (PDF, Word, images); admins review and mark pass/fail with feedback
- **Analyst profiles** — admins see per-analyst lab activity, stuck questions, alert history, DPS breakdown, and capstone submissions
- **URL-based navigation** — refreshing any page stays exactly where you are (including inside labs and analyst profiles)
- **Leaderboard** — real-time ranked by score
- **Streaks** — daily login streaks with bonus XP

---

## Frontend

Built with **vanilla HTML, CSS, and JavaScript** — no frameworks, no build step, no npm for the frontend.

### CSS Component System (`public/css/components.css`)

A shared stylesheet imported by both the analyst and admin dashboards:

| Category | Classes | Purpose |
|---|---|---|
| Typography | `.text-xs` → `.text-2xl`, `.font-bold`, `.label`, `.label-sm` | Consistent text scale |
| Layout | `.row`, `.row-between`, `.flex`, `.col-gap-*`, `.gap-*` | Flex/grid helpers |
| Colour | `.text-blue/green/red/yellow/dim/muted` | Semantic colour tokens |
| Spacing | `.mb-*`, `.mt-*`, `.p-*` | Margin/padding scale |
| Badges | `.badge`, `.badge-blue/green/red/…`, `.status-badge`, `.type-badge` | Pill labels |
| Components | `.panel`, `.card-plain`, `.list-row`, `.dl-link`, `.artefact-pill` | UI blocks |
| Tables | `.data-tbl`, `.th-left`, `.th-center`, `.td`, `.td-mono` | Table styles |
| Forms | `.form-input`, `.form-select` | Input fields with focus ring |
| States | `.state-empty`, `.state-error`, `.skeleton` | Loading/empty/error |
| Animation | `.anim-fade-up`, `.anim-scale-in`, `.stagger` | Entrance animations |
| Performance | `contain: layout style`, `will-change`, `content-visibility: hidden` | Rendering hints |

Inline styles reduced by **44%** since the CSS system was introduced (311 → 210 analyst, 328 → 177 admin). Remaining inline styles are either JS-toggled `display:none`, dynamic runtime values (`${pct}%`), or truly unique one-off dimensions.

---

## Docs

| File | Contents |
|------|----------|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Project structure, tech stack, request flow, DB schema, security |
| [`docs/API.md`](docs/API.md) | All API routes with method, path, and description |
| [`docs/SCORING.md`](docs/SCORING.md) | DPS formula, IR rubric engine, alert triage scoring |
| [`docs/ADMIN.md`](docs/ADMIN.md) | User management, CSV import, capstone review, report cards |
| [`docs/CURRICULUM.md`](docs/CURRICULUM.md) | Lab catalogue, evidence file descriptions, capstone breakdown |
| [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) | Adding labs, questions, evidence files, API routes |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Common errors and fixes |

---

## Uninstall / Full Cleanup

```bash
# Stop the server
pkill -f "node server.js" 2>/dev/null; sleep 1

# Remove application (code + database + uploads + evidence files)
sudo rm -rf /var/www/diaas-sec

# Remove systemd service
sudo systemctl stop diaas-sec 2>/dev/null
sudo systemctl disable diaas-sec 2>/dev/null
sudo rm -f /etc/systemd/system/diaas-sec.service
sudo systemctl daemon-reload

# Remove Apache reverse proxy config
sudo rm -f /etc/apache2/sites-enabled/diaas-sec.conf
sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
sudo systemctl reload apache2 2>/dev/null

# Remove log files
sudo rm -rf /var/log/diaas-sec

# Verify port 3000 is clear
lsof -i :3000
```

> To remove Node.js if installed specifically for this platform:
> ```bash
> # nvm install
> rm -rf ~/.nvm
> # apt install
> sudo apt remove nodejs npm
> ```
