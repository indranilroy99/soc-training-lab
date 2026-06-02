# Curriculum

## Lab Stacks

| Stack | Focus | Labs |
|-------|-------|------|
| Stack 2 | Baseline Technology Skills — Networking, Windows, Linux, Cloud, Scripting | ~45 |
| Stack 3 | Core SOC Skills — Wazuh, Suricata, Zeek, Phishing Analysis, TI, Malware, SIEM | ~35 |
| Advanced Track | AD attacks, cloud IR, Operation Blackout, supply chain, CVE exploitation | ~15 |
| Graduation | Final assessment and capstone investigation | 2 |

Total: **101 labs, 503 questions, 219 SOC alerts**

---

## Evidence-Based Labs

Labs marked with the 📁 badge include downloadable evidence files. Students download the files, analyse them externally (Wireshark, text editor, email client), and answer questions based on what they find.

### Tier 1 — Guided (Stack 3 Day 4 + Day 2)

| Lab | Evidence File | Key Skill |
|-----|---------------|-----------|
| Chase Bank Header Analysis | `chase-bank-spoof.eml` | SPF pass + Reply-To mismatch |
| CIBC Bank Domain Spoof | `cibc-bank-spoof.eml` | Typosquatting, SPF fail |
| Namecheap Legit (False Positive) | `namecheap-legit.eml` | Correct FP identification |
| Microsoft Credential Capture | `microsoft-cred-capture.eml` | Display name spoofing, T1566.002 |
| Malware Invoice (.iso) | `malware-invoice.eml` | BEC pretext, attachment analysis |
| C2 Beaconing PCAP | `c2-beacon-2021.pcap` | Wireshark, C2 IP, beacon URI |

### Tier 2 — Semi-Guided (Stack 3 Day 4 + Day 2)

| Lab | Evidence File | Key Skill |
|-----|---------------|-----------|
| Coinbase SPF-Pass Spoof | `coinbase-spoof.eml` | SPF pass ≠ legitimate |
| Google Service Abuse | `google-service-abuse.eml` | Legitimate infrastructure abused |
| False Positive Exercise | `false-positive-exercise.eml` | True negative identification |
| Mashreq Bank Complete Fail | `mashreq-bank-spoof.eml` | SPF=none, DKIM=fail, DMARC=fail |
| API-Based C2 with Telegram | `api-c2-2024.pcap` | Modern C2, task polling, ipify |

### Tier 3 — Unguided Challenges (Advanced Track)

| Lab | Evidence File | Key Skill |
|-----|---------------|-----------|
| All-Auth-Pass Challenge | `ftx-insurance-fraud.eml` | ESP abuse, no hints |
| Unicode Visual Deception | `unicode-visual-deception.eml` | U+0336 strikethrough evasion |
| Domain Compromise PCAP | `domain-compromise-2023.pcap` | AD recon, 31MB PCAP, no hints |

---

## Capstone Labs

### Stack 3 Final Assessment (`graduation-capstone`)

A multi-stage APT investigation. Students receive a case brief and answer 25 questions spanning all five Stack 3 domains. Auto-scored.

### Operation Nightfall — FinCorp Breach Investigation

A 5-stage end-to-end incident investigation using real evidence files:

| Stage | File | What happened |
|-------|------|---------------|
| 1 | `nightfall-phishing.eml` | Microsoft spoof phishing email targeting emily.watson |
| 2 | `api-c2-2024.pcap` | C2 beaconing to 85.239.53.219 after phish clicked |
| 3 | `nightfall-windows-events.json` | PowerShell dropper, scheduled task persistence, LSASS access |
| 4 | `nightfall-auth-log.txt` | SSH lateral movement from WORKSTATION-FC23 to FILE-SERVER-FC01 |
| 5 | `nightfall-cloudtrail.json` | 487 MB S3 exfil, IAM backdoor creation, CloudTrail deleted |

---

## Evidence File Catalogue

All files are in `public/evidence/`. The Artefacts page (sidebar) lists all 32 files with descriptions, type badges, and download buttons.

| Type | Count | Location |
|------|-------|----------|
| Phishing emails (.eml) | 25 | `public/evidence/phishing/` |
| Network captures (.pcap) | 3 | `public/evidence/network/` |
| Capstone files (.eml, .json, .txt) | 4 | `public/evidence/capstone/` |
