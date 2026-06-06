'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// ── Invisible curriculum grouping ────────────────────────────────────────────
// Labs ordered: Stack 2 Day 1→5, then Stack 3 Day 6→10, then supplemental
// No visual separators — pure order_index grouping so students see a natural flow

const order = [
  // ── STACK 2 DAY 1 — Networking (1–10) ─────────────────────────────────────
  ['s2-d1-l9-what-is-a-network',           1],
  ['s2-d1-l1-network-concepts',            2],
  ['s2-d1-l3-ip-addressing',               3],
  ['s2-d1-l4-port-protocol-speed-round',   4],
  ['lab-s2-02',                            5],
  ['s2-d1-l6-http-request-analysis',       6],
  ['s2-d1-l7-firewall-rule-analysis',      7],
  ['s2-d1-l10-network-attack-types',       8],
  ['lab-s2-19',                            9],
  ['network-traffic-analysis',            10],
  // ── STACK 2 DAY 2 — Windows (11–18) ───────────────────────────────────────
  ['s2-d2-l1-windows-architecture',       11],
  ['lab-s2-04',                           12],
  ['lab-s2-05',                           13],
  ['lab-s2-06',                           14],
  ['s2-d2-l6-autoruns-persistence',       15],
  ['s2-d2-l7-netstat-analysis',           16],
  ['s2-d2-l8-powershell-analyst-challenge',17],
  ['windows-event-logs',                  18],
  // ── STACK 2 DAY 3 — Linux (19–27) ─────────────────────────────────────────
  ['s2-d3-l9-linux-vs-windows-artefacts', 19],
  ['s2-d3-l1-linux-filesystem-forensics', 20],
  ['lab-s2-08',                           21],
  ['s2-d3-l3-linux-process-tree',         22],
  ['s2-d3-l4-b-linux-log-anatomy',        23],
  ['lab-s2-09',                           24],
  ['s2-d3-l5-linux-command-challenge',    25],
  ['lab-s2-07',                           26],
  ['lab-s2-18',                           27],
  // ── STACK 2 DAY 4 — Cloud + Virtualisation (28–35) ────────────────────────
  ['s2-d4-l1-aws-service-identification', 28],
  ['s2-d4-l2-iam-policy-review',          29],
  ['s2-d4-l3-cloudtrail-json-anatomy',    30],
  ['lab-s2-10',                           31],
  ['s2-d4-l8-virtualisation-security',    32],
  ['s2-d4-l9-container-security',         33],
  ['lab-s3c-07',                          34],
  ['lab-s2-16',                           35],
  // ── STACK 2 DAY 5 — Scripting + Capstone (36–39) ──────────────────────────
  ['s2-d5-l1-python-script-reading',      36],
  ['s2-d5-l2-bash-pipeline-builder',      37],
  ['s2-d5-l3-log-format-recognition',     38],
  ['lab-s2-20',                           39],
  // ── STACK 3 DAY 6 — SOC Foundations (40–45) ───────────────────────────────
  ['soc-fundamentals',                    40],
  ['s3-d1-l7-soc-tool-ecosystem',         41],
  ['soc-metrics',                         42],
  ['ir-frameworks',                       43],
  ['alert-triage-basics',                 44],
  ['lab-s2-15',                           45],
  // ── STACK 3 DAY 7 — NSM (46–52) ───────────────────────────────────────────
  ['lab-s2-01',                           46],
  ['lab-s2-13',                           47],
  ['lab-s3c-04',                          48],
  ['web-application-attacks',             49],
  ['ev-network-c2-beacon',                50],
  ['network-forensics',                   51],
  ['ev-network-api-c2',                   52],
  // ── STACK 3 DAY 8 — Endpoint + EDR (53–61) ────────────────────────────────
  ['credential-attacks',                  53],
  ['lab-s3c-03',                          54],
  ['lab-s3c-05',                          55],
  ['lab-s3c-06',                          56],
  ['soc-active-ransomware',               57],
  ['soc-kerberoasting',                   58],
  ['lateral-movement',                    59],
  ['soc-printspoofer',                    60],
  ['lab-s3c-02',                          61],
  // ── STACK 3 DAY 9 — Phishing + TI (62–79) ────────────────────────────────
  ['lab-s2-14',                           62],
  ['ev-phishing-malware-invoice',         63],
  ['lab-s3c-12',                          64],
  ['lab-sp-10',                           65],
  ['soc-insider-exfil',                   66],
  ['ev-phishing-chase-spoof',             67],
  ['ev-phishing-cibc-spoof',              68],
  ['ev-phishing-namecheap-legit',         69],
  ['ev-phishing-cred-capture',            70],
  ['ev-phishing-coinbase-spf-pass',       71],
  ['ev-phishing-google-abuse',            72],
  ['ev-phishing-false-positive',          73],
  ['ev-phishing-mashreq-spoof',           74],
  ['ev-phishing-challenge-all-pass',      75],
  ['ev-phishing-challenge-unicode',       76],
  ['incident-response-playbooks',         77],
  ['soc-fp-cicd-bruteforce',              78],
  ['soc-fp-devops-ssh',                   79],
  // ── STACK 3 DAY 10 — SIEM + Forensics + Capstone (80–88) ─────────────────
  ['lab-s3c-08',                          80],
  ['lab-s3c-10',                          81],
  ['lab-s3c-09',                          82],
  ['ev-malware-pe-static',                83],
  ['malware-analysis',                    84],
  ['graduation-capstone',                 85],
  ['lab-sp-14',                           86],
  ['ev-malware-pdf-dropper',              87],
  ['lab-s3c-11',                          88],
  // ── SUPPLEMENTAL — Network (89–94) ────────────────────────────────────────
  ['ddos-response',                       89],
  ['lab-sp-17',                           90],
  ['lab-s2-03',                           91],
  ['ev-network-domain-compromise',        92],
  ['lab-sp-12',                           93],
  ['lab-sp-13',                           94],
  // ── SUPPLEMENTAL — Windows / Credential / Lateral (95–105) ───────────────
  ['lab-sp-01',                           95],
  ['lab-sp-21',                           96],
  ['lab-sp-11',                           97],
  ['lab-s3c-01',                          98],
  ['lab-sp-07',                           99],
  ['lab-s2-12',                          100],
  ['lab-sp-06',                          101],
  ['soc-lolbin-certutil',                102],
  ['lab-sp-20',                          103],
  ['lab-sp-03',                          104],
  ['lab-s2-17',                          105],
  // ── SUPPLEMENTAL — Linux (106) ────────────────────────────────────────────
  ['server-compromise',                  106],
  // ── SUPPLEMENTAL — Cloud (107–112) ────────────────────────────────────────
  ['lab-sp-04',                          107],
  ['lab-sp-16',                          108],
  ['lab-sp-15',                          109],
  ['cloud-security-incidents',           110],
  ['lab-sp-05',                          111],
  ['lab-s2-11',                          112],
  // ── SUPPLEMENTAL — Phishing / Malware (113–115) ───────────────────────────
  ['ev-malware-xlsm',                    113],
  ['ev-malware-pdf-uri',                 114],
  ['ev-malware-maldoc-word',             115],
  // ── SUPPLEMENTAL — Advanced / APT / IR (116–129) ─────────────────────────
  ['lab-s3c-14',                         116],
  ['cve-exploitation',                   117],
  ['soc-proxylogon',                     118],
  ['lab-sp-02',                          119],
  ['lab-s3c-13',                         120],
  ['operation-blackout-containment',     121],
  ['operation-blackout-eradication',     122],
  ['operation-blackout-recovery',        123],
  ['operation-blackout-rca',             124],
  ['lab-sp-08',                          125],
  ['lab-sp-18',                          126],
  ['soc-sunburst',                       127],
  ['supply-chain-attacks',               128],
  // ── SUPPLEMENTAL — SOC Ops (129–135) ─────────────────────────────────────
  ['lab-sp-22',                          129],
  ['lab-s3c-15',                         130],
  ['exfiltration-detection',             131],
  ['soc-fp-nessus-scan',                 132],
  ['incident-response',                  133],
  ['soc-theory-exam',                    134],
  ['lab-sp-19',                          135],
  // ── SUPPLEMENTAL — TI / Hunting (136–137) ────────────────────────────────
  ['threat-hunting',                     136],
  ['yara-rules',                         137],
  // ── SUPPLEMENTAL — Other (138–142) ────────────────────────────────────────
  ['advanced-persistent-threats',        138],
  ['malware-execution-techniques',       139],
  ['lab-sp-09',                          140],
  ['ransomware-ir',                      141],
  ['red-team-detection',                 142],
];

const stmt = db.prepare('UPDATE labs SET order_index = ? WHERE slug = ?');
let updated = 0;
const tx = db.transaction(() => {
  for (const [slug, pos] of order) {
    const r = stmt.run(pos, slug);
    if (r.changes > 0) updated++;
  }
});
tx();
console.log(`  ✓ Lab order updated: ${updated}/${order.length} labs reordered (stack/day/ascending)`);
db.close();
