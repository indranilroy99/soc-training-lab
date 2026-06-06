'use strict';
const path = require('path');
const DB   = require('better-sqlite3');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// ── Invisible curriculum grouping ────────────────────────────────────────────
// Stack 2 Day 1→5 (positions 1–39), Stack 3 Day 6→10 (positions 40–94),
// then supplemental grouped by topic (95–142)

const order = [
  // ── STACK 2 DAY 1 — Networking (1–10) ─────────────────────────────────────
  ['s2-d1-l9-what-is-a-network',            1],
  ['s2-d1-l1-network-concepts',             2],
  ['s2-d1-l3-ip-addressing',                3],
  ['s2-d1-l4-port-protocol-speed-round',    4],
  ['lab-s2-02',                             5],
  ['s2-d1-l6-http-request-analysis',        6],
  ['s2-d1-l7-firewall-rule-analysis',       7],
  ['s2-d1-l10-network-attack-types',        8],
  ['lab-s2-19',                             9],
  ['network-traffic-analysis',             10],
  // ── STACK 2 DAY 2 — Windows (11–18) ───────────────────────────────────────
  ['s2-d2-l1-windows-architecture',        11],
  ['lab-s2-04',                            12],
  ['lab-s2-05',                            13],
  ['lab-s2-06',                            14],
  ['s2-d2-l6-autoruns-persistence',        15],
  ['s2-d2-l7-netstat-analysis',            16],
  ['s2-d2-l8-powershell-analyst-challenge',17],
  ['windows-event-logs',                   18],
  // ── STACK 2 DAY 3 — Linux (19–27) ─────────────────────────────────────────
  ['s2-d3-l9-linux-vs-windows-artefacts',  19],
  ['s2-d3-l1-linux-filesystem-forensics',  20],
  ['lab-s2-08',                            21],
  ['s2-d3-l3-linux-process-tree',          22],
  ['s2-d3-l4-b-linux-log-anatomy',         23],
  ['lab-s2-09',                            24],
  ['s2-d3-l5-linux-command-challenge',     25],
  ['lab-s2-07',                            26],
  ['lab-s2-18',                            27],
  // ── STACK 2 DAY 4 — Cloud + Virtualisation (28–35) ────────────────────────
  ['s2-d4-l1-aws-service-identification',  28],
  ['s2-d4-l2-iam-policy-review',           29],
  ['s2-d4-l3-cloudtrail-json-anatomy',     30],
  ['lab-s2-10',                            31],
  ['s2-d4-l8-virtualisation-security',     32],
  ['s2-d4-l9-container-security',          33],
  ['lab-s3c-07',                           34],
  ['lab-s2-16',                            35],
  // ── STACK 2 DAY 5 — Scripting + Capstone (36–39) ──────────────────────────
  ['s2-d5-l1-python-script-reading',       36],
  ['s2-d5-l2-bash-pipeline-builder',       37],
  ['s2-d5-l3-log-format-recognition',      38],
  ['lab-s2-20',                            39],
  // ── STACK 3 DAY 6 — SOC Foundations (40–45) ───────────────────────────────
  ['soc-fundamentals',                     40],
  ['s3-d1-l7-soc-tool-ecosystem',          41],
  ['soc-metrics',                          42],
  ['ir-frameworks',                        43],
  ['alert-triage-basics',                  44],
  ['lab-s2-15',                            45],
  // ── STACK 3 DAY 7 — NSM (46–52) ───────────────────────────────────────────
  ['lab-s2-01',                            46],
  ['lab-s2-13',                            47],
  ['lab-s3c-04',                           48],
  ['web-application-attacks',              49],
  ['ev-network-c2-beacon',                 50],
  ['network-forensics',                    51],
  ['ev-network-api-c2',                    52],
  // ── STACK 3 DAY 8 — Endpoint + EDR (53–64) ────────────────────────────────
  ['credential-attacks',                   53],
  ['malware-execution-techniques',         54],
  ['lab-s3c-03',                           55],
  ['lab-s3c-01',                           56],
  ['soc-lolbin-certutil',                  57],
  ['soc-kerberoasting',                    58],
  ['lab-s3c-05',                           59],
  ['lateral-movement',                     60],
  ['lab-s3c-06',                           61],
  ['soc-printspoofer',                     62],
  ['lab-s3c-02',                           63],
  ['soc-active-ransomware',                64],
  // ── STACK 3 DAY 9 — Phishing + TI (65–85) ────────────────────────────────
  ['lab-s2-14',                            65],
  ['ev-phishing-malware-invoice',          66],
  ['ev-malware-maldoc-word',               67],
  ['ev-malware-pdf-uri',                   68],
  ['ev-malware-xlsm',                      69],
  ['lab-s3c-12',                           70],
  ['ev-phishing-chase-spoof',              71],
  ['ev-phishing-cibc-spoof',               72],
  ['ev-phishing-namecheap-legit',          73],
  ['ev-phishing-cred-capture',             74],
  ['ev-phishing-coinbase-spf-pass',        75],
  ['ev-phishing-google-abuse',             76],
  ['ev-phishing-false-positive',           77],
  ['ev-phishing-mashreq-spoof',            78],
  ['ev-phishing-challenge-all-pass',       79],
  ['ev-phishing-challenge-unicode',        80],
  ['lab-sp-10',                            81],
  ['incident-response-playbooks',          82],
  ['soc-insider-exfil',                    83],
  ['soc-fp-cicd-bruteforce',               84],
  ['soc-fp-devops-ssh',                    85],
  // ── STACK 3 DAY 10 — SIEM + Forensics + Capstone (86–100) ────────────────
  ['lab-s3c-08',                           86],
  ['lab-s3c-13',                           87],
  ['lab-s3c-10',                           88],
  ['ev-malware-pe-static',                 89],
  ['malware-analysis',                     90],
  ['lab-s3c-09',                           91],
  ['lab-sp-14',                            92],
  ['ev-malware-pdf-dropper',               93],
  ['lab-s3c-11',                           94],
  ['threat-hunting',                       95],
  ['yara-rules',                           96],
  ['lab-s3c-14',                           97],
  ['lab-s3c-15',                           98],
  ['lab-sp-22',                            99],
  ['graduation-capstone',                 100],
  // ── SUPPLEMENTAL — Network (101–106) ─────────────────────────────────────
  ['ddos-response',                       101],
  ['lab-sp-17',                           102],
  ['lab-s2-03',                           103],
  ['ev-network-domain-compromise',        104],
  ['lab-sp-12',                           105],
  ['lab-sp-13',                           106],
  // ── SUPPLEMENTAL — Windows / Credential (107–117) ────────────────────────
  ['lab-sp-01',                           107],
  ['lab-sp-21',                           108],
  ['lab-sp-11',                           109],
  ['lab-s3c-01',                          110],
  ['lab-sp-07',                           111],
  ['lab-s2-12',                           112],
  ['lab-sp-06',                           113],
  ['soc-lolbin-certutil',                 114],
  ['lab-sp-20',                           115],
  ['lab-sp-03',                           116],
  ['lab-s2-17',                           117],
  // ── SUPPLEMENTAL — Linux (118) ────────────────────────────────────────────
  ['server-compromise',                   118],
  // ── SUPPLEMENTAL — Cloud (119–124) ────────────────────────────────────────
  ['lab-sp-04',                           119],
  ['lab-sp-16',                           120],
  ['lab-sp-15',                           121],
  ['cloud-security-incidents',            122],
  ['lab-sp-05',                           123],
  ['lab-s2-11',                           124],
  // ── SUPPLEMENTAL — Phishing / Malware (125–127) ───────────────────────────
  ['ev-malware-xlsm',                     125],
  ['ev-malware-pdf-uri',                  126],
  ['ev-malware-maldoc-word',              127],
  // ── SUPPLEMENTAL — Advanced / APT (128–140) ──────────────────────────────
  ['lab-s3c-14',                          128],
  ['cve-exploitation',                    129],
  ['soc-proxylogon',                      130],
  ['lab-sp-02',                           131],
  ['lab-s3c-13',                          132],
  ['operation-blackout-containment',      133],
  ['operation-blackout-eradication',      134],
  ['operation-blackout-recovery',         135],
  ['operation-blackout-rca',              136],
  ['lab-sp-08',                           137],
  ['lab-sp-18',                           138],
  ['soc-sunburst',                        139],
  ['supply-chain-attacks',                140],
  // ── SUPPLEMENTAL — SOC Ops (141–147) ─────────────────────────────────────
  ['lab-sp-22',                           141],
  ['lab-s3c-15',                          142],
  ['exfiltration-detection',              143],
  ['soc-fp-nessus-scan',                  144],
  ['incident-response',                   145],
  ['soc-theory-exam',                     146],
  ['lab-sp-19',                           147],
  // ── SUPPLEMENTAL — TI / Hunting (148–149) ────────────────────────────────
  ['threat-hunting',                      148],
  ['yara-rules',                          149],
  // ── SUPPLEMENTAL — Other (150–154) ────────────────────────────────────────
  ['advanced-persistent-threats',         150],
  ['malware-execution-techniques',        151],
  ['lab-sp-09',                           152],
  ['ransomware-ir',                       153],
  ['red-team-detection',                  154],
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
console.log(`  \u2713 Lab order updated: ${updated} labs reordered (stack/day/ascending)`);
db.close();
