# Curriculum

## Overview

| Stack | Focus | Days |
|---|---|---|
| Stack 2 | Technology Foundations — Networking, Windows, Linux, Cloud, Scripting | 5 |
| Stack 3 | Core SOC Skills — Wazuh, Suricata, Zeek, Phishing, TI, Malware, SIEM | 5 |
| Advanced Track | AD Attacks, Cloud IR, CVE Exploitation, Supply Chain, Forensics | — |
| Graduation | Final Assessment + Operation Nightfall Investigation | — |

**Total: 134 labs · 549 questions · 219 SOC alerts**

---

## Stack 2 — Baseline Technology Skills (Week 1)

| Day | Topic | Labs |
|---|---|---|
| Day 1 | Networking Fundamentals | S2-D1-L1 → L8 |
| Day 2 | Windows Operating System | S2-D2-L1 → L10 |
| Day 3 | Linux Operating System | S2-D3-L1 → L8 |
| Day 4 | Cloud Fundamentals + Virtualisation | S2-D4-L1 → L7 |
| Day 5 | Scripting + Log Formats + Technology Assessment | S2-D5-L1 → L4 |

**Day 5 assessment (S2-D5-L4):** Tech Assessment — Reading the Evidence. 150-minute solo assessment across 5 evidence sources (PCAP, Windows event log, Linux auth.log, CloudTrail JSON). Pure technology reading — no SOC knowledge required.

---

## Stack 3 — Core SOC Skills (Week 2)

| Day | Topic | Labs |
|---|---|---|
| Day 6 | SOC Foundations + IR Frameworks + SOC Metrics + First Live Triage | S3-D1-L1 → L6 |
| Day 7 | Network Security Monitoring (Suricata, Zeek, Wireshark) | S3-D2-L1 → L9 |
| Day 8 | Endpoint Security + EDR (Sysmon, LOLBAS, Lateral Movement, Evasion) | S3-D3-L1 → L12 |
| Day 9 | Phishing Analysis + Threat Intelligence (MISP, OTX, VirusTotal) | S3-D4-L1 → L21 |
| Day 10 | SIEM Mastery + Malware Forensics + Threat Hunting + Capstone | S3-D5-L1 → L15 |

**Day 10 capstone (S3-D5-L15):** Operation Nightfall — 3-hour solo APT investigation. 5-stage attack chain: phishing → C2 → credential dump → lateral movement → exfiltration. One consistent attacker IP ties all stages together.

---

## Lab ID Format

Every curriculum lab carries a session tag:

| ID | Meaning |
|---|---|
| `S2-D1-L1` | Stack 2 · Day 1 · Lab 1 (Networking Fundamentals) |
| `S2-D3-L5` | Stack 2 · Day 3 · Lab 5 (Linux OS) |
| `S3-D2-L7` | Stack 3 · Day 7 · Lab 7 (Network Security Monitoring) |
| `S3-D4-L14` | Stack 3 · Day 9 · Lab 14 (Phishing + Threat Intelligence) |

100 of the 134 labs are mapped to the core curriculum. The remaining 34 (Advanced Track, extension scenarios) carry no tag.

---

## Evidence-Based Labs

Students download real files and analyse them offline (Wireshark, text editor, email client, PEStudio).

| Tier | Type | Labs |
|---|---|---|
| Tier 1 — Guided | Phishing emails | Chase bank spoof, CIBC spoof, Namecheap FP, Microsoft credential capture, Coinbase SPF-pass |
| Tier 2 — Semi-guided | Phishing + PCAP | Google platform abuse, Mashreq spoof, C2 beacon PCAP, API-based C2 PCAP |
| Tier 3 — No hints | Phishing + PCAP | All-auth-pass challenge, Unicode visual deception, AD domain compromise PCAP |
| Malware analysis | Real samples | PE32 screensaver, Word MalDoc, PDF with malicious URI, PDF VBA dropper, Excel macro (.xlsm) |
| CloudTrail | JSON evidence | IAM user creation anomaly, S3 exposure, GuardDuty EC2 finding, cloud attack paths |

---

## Key Features

- **Auto-scored labs** — multiple choice and free-text questions with hints, explanations, and partial credit
- **SOC alert triage** — 219 alerts with a 5-step IR rubric engine that scores written responses
- **Performance scoring (DPS 0–100)** — weighted across lab accuracy, alert quality, efficiency, and coverage
- **Achievements** — 25 badges with category designs, shine animations, earned/locked states
- **Artefacts page** — all 37 evidence files browsable with filter tabs and bulk download
- **Capstone submission** — analysts submit written IR reports + files; admins review and mark pass/fail with feedback
- **Analyst profiles** — admins see per-analyst lab activity, stuck questions, alert history, DPS breakdown, and capstone submissions
- **Leaderboard** — real-time ranked by score
- **Streaks** — daily login streaks with bonus XP
- **URL-based navigation** — refreshing any page stays exactly where you are

---

## Frontend Architecture

Built with **vanilla HTML, CSS, and JavaScript** — no frameworks, no build step.

A shared CSS component system (`public/css/components.css`) is imported by both analyst and admin dashboards:

| Category | Purpose |
|---|---|
| Typography | Consistent text scale (`.text-xs` → `.text-2xl`) |
| Layout | Flex/grid helpers (`.row`, `.row-between`, `.col-gap-*`) |
| Colour | Semantic tokens (`.text-blue/green/red/dim/muted`) |
| Badges | Pill labels (`.badge`, `.badge-blue/green/red/…`) |
| Components | UI blocks (`.panel`, `.card-plain`, `.list-row`) |
| Tables | Table styles (`.data-tbl`, `.th-left`, `.td-mono`) |
| Forms | Input fields with focus ring (`.form-input`, `.form-select`) |
| States | Loading/empty/error (`.skeleton`, `.state-empty`) |
| Animation | Entrance animations (`.anim-fade-up`, `.anim-scale-in`) |
