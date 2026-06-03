'use strict';
const DB   = require('better-sqlite3');
const path = require('path');
const db   = new DB(path.join(__dirname, 'database/diaas.db'));
db.pragma('journal_mode = WAL');

// Safe column migrations
try { db.prepare(`ALTER TABLE labs ADD COLUMN reference TEXT`).run(); console.log('  ✓ Added labs.reference column'); } catch {}
try { db.prepare(`ALTER TABLE soc_alerts ADD COLUMN is_true_positive INTEGER DEFAULT 1`).run(); } catch {}

// Rewrite ir-frameworks questions as real incident scenarios
const irQ = [
  {order_index:1, question:'3am. You receive a P1 page. FINANCE-SRV-01 is actively being encrypted — 11,000 files renamed to .locked in 6 minutes. You confirm ransomware. According to NIST SP 800-61, what phase are you entering RIGHT NOW and what is your immediate priority?',
   options:'["A) Preparation — update the IR plan","B) Containment, Eradication, and Recovery — immediate priority is containing the spread","C) Post-Incident Activity — write the lessons learned","D) Detection and Analysis — keep analysing before acting"]',
   correct_answer:'B', hint:'You have already detected and confirmed ransomware. NIST phases flow in order. What comes after Detection and Analysis?',
   explanation:'Phase 3: Containment, Eradication, and Recovery. Detection and Analysis is complete. Immediate priority: isolate FINANCE-SRV-01 (pull network cable or VLAN block). Do not skip to eradication without containment — the ransomware may still be spreading to other servers. NIST groups these three together because they flow rapidly in major incidents.'},
  {order_index:2, question:'Post-incident review. The attack chain: phishing email → PowerShell → Cobalt Strike → DNS C2 → lateral movement → 14,000 files encrypted. Map this to the Kill Chain. At which stage could your SOC have intervened EARLIEST to stop everything that followed?',
   options:'["A) Actions on Objectives — when files were encrypting","B) Delivery — blocking the phishing email at the gateway stops the entire chain before any code runs","C) Installation — when Cobalt Strike deployed","D) C2 — blocking DNS tunneling"]',
   correct_answer:'B', hint:'Kill Chain: Recon→Weaponization→Delivery→Exploitation→Installation→C2→Actions. Earlier intervention = less damage.',
   explanation:'Delivery is the earliest viable intervention. A better email gateway (DMARC, attachment sandboxing) stops the chain at the very first stage before anything reaches the network. Each later stage costs more to defend: EDR for PowerShell, network monitoring for C2, microsegmentation for lateral movement. The Kill Chain teaches defenders to find the cheapest, earliest intervention point.'},
  {order_index:3, question:'CTI briefing: APT group UNC3886 uses spearphishing, deploys custom implants via DLL sideloading, uses compromised ISP infrastructure for C2, targets finance directors. Map all four Diamond Model nodes and explain what specific defensive action each node suggests.',
   options:'["A) Diamond Model only applies after an incident","B) Adversary=UNC3886, Capability=DLL sideloading+implants, Infrastructure=ISP C2, Victim=finance directors — each node drives a specific targeted defence","C) Diamond Model only covers adversary and victim","D) Diamond Model and Kill Chain are the same"]',
   correct_answer:'B', hint:'4 Diamond nodes: who is attacking, what tools/techniques, what infrastructure, who they target. Each node = a defensive action.',
   explanation:'Adversary=UNC3886 → subscribe to threat intel feed. Capability=DLL sideloading → hunt T1574.002 in Sysmon. Infrastructure=ISP C2 → monitor for unusual ISP-range connections. Victim=finance directors → add to high-risk group, enforce MFA, extra monitoring. The Diamond Model makes threat intel actionable — each node becomes a specific SIEM rule, hunt hypothesis, or control improvement.'},
  {order_index:4, question:'Six weeks after the ransomware. CEO asks why you scheduled a 2-hour lessons-learned meeting when everything is working again. What do you tell them, and which NIST phase is this?',
   options:'["A) Optional — skip if operations restored","B) Post-Incident Activity (NIST Phase 4) — identifies what failed, what worked, and produces specific improvements to prevent recurrence","C) Legal and compliance only","D) Only required for data breaches"]',
   correct_answer:'B', hint:'NIST Phase 4 happens after recovery. What tangible outputs should it produce?',
   explanation:'Post-Incident Activity is not optional. Outputs must include: updated SIEM rules (why was C2 detection slow?), updated playbooks (was containment process slow?), control improvements (what would have stopped the phish?), and metrics vs baseline. Without this phase the same incident recurs. The 2-hour meeting is the cheapest part of incident response — the alternative is paying for the same ransomware cleanup twice.'},
  {order_index:5, question:'Junior analyst: "We have NIST SP 800-61. Why do we also use the Kill Chain and Diamond Model — aren\'t they all the same?" What is the precise answer?',
   options:'["A) They are the same — pick whichever","B) Different purposes: NIST = what you DO during response (lifecycle). Kill Chain = how attackers operate stage-by-stage (attacker perspective). Diamond Model = who/what/where/why of intrusions (threat intel). Together they give a complete picture.","C) Kill Chain and Diamond Model are outdated","D) Diamond Model replaces NIST in modern SOCs"]',
   correct_answer:'B', hint:'Three frameworks — three different lenses. One is a response process, one is an attack model, one is a relationship map.',
   explanation:'NIST SP 800-61 = your response playbook (what do I do next?). Kill Chain = attacker playbook (what stage are they at, where can I intercept?). Diamond Model = intelligence framework (who is this adversary and what do they always use?). Real example during an active incident: NIST says contain; Kill Chain says they are at C2 so other hosts may be beaconing; Diamond Model says this APT always uses DNS C2 so check DNS logs. Three questions, three answers, three frameworks.'},
];
try {
  const irLab = db.prepare(`SELECT id FROM labs WHERE slug='ir-frameworks'`).get();
  if (irLab) {
    for (const q of irQ) {
      db.prepare(`UPDATE questions SET question=?, options=?, correct_answer=?, hint=?, explanation=?, points=25 WHERE lab_id=? AND order_index=?`)
        .run(q.question, q.options, q.correct_answer, q.hint, q.explanation, irLab.id, q.order_index);
    }
    console.log('  ✓ ir-frameworks questions updated to real incident scenarios');
  }
} catch(e) { console.warn('  ir-frameworks update skipped:', e.message); }


const socMetricsQ = [
  {order_index:1, points:20, difficulty:'beginner', answer_type:'choice',
   question:'You are the L1 analyst on morning shift. Your SIEM shows a brute-force alert fired at 08:47 for a server first compromised at 08:30. You acknowledge at 08:52 and the server is fully cleaned by 10:30. What is the MTTD?',
   options:'["A) 17 minutes — compromise (08:30) to first detection (08:47)","B) 5 minutes — alert fire to acknowledgement","C) 105 minutes — compromise to containment","D) 22 minutes — compromise to acknowledgement"]',
   correct_answer:'A',
   hint:'MTTD starts when the attacker first got in, ends when the SOC first detected the threat.',
   explanation:'MTTD = compromise (08:30) to detection (08:47) = 17 minutes. MTTA = 5 min (08:47 alert to 08:52 ack). MTTR = 120 min (08:30 to 10:30). Each metric measures a different phase. 17-minute MTTD is excellent for brute force.'},
  {order_index:2, points:20, difficulty:'beginner', answer_type:'choice',
   question:'Same incident. Alert fired at 08:47. You acknowledged at 08:52. Server cleaned by 10:30. What is the MTTA?',
   options:'["A) 17 minutes","B) 5 minutes — alert fire (08:47) to acknowledgement (08:52)","C) 103 minutes","D) 22 minutes"]',
   correct_answer:'B',
   hint:'MTTA starts when the alert fires in your SIEM — not when the attacker first got in.',
   explanation:'MTTA = alert fires (08:47) to analyst acknowledges (08:52) = 5 minutes. SLA targets for P1 alerts are typically 15 minutes. High MTTA usually means alert fatigue, understaffing, or poor shift handover.'},
  {order_index:3, points:20, difficulty:'beginner', answer_type:'choice',
   question:'Weekly report: 620 alerts fired. 93 confirmed real attacks. A junior analyst asks "Why bother tuning if we catch every real attack?" What is the correct answer?',
   options:'["A) We don\'t need to tune — 100% detection is all that matters","B) 85% false positive rate means analysts spend 85% of their time on noise — fatigue causes them to miss or rush the 15% that are real","C) False positives keep analysts sharp","D) Management only cares about detection rate"]',
   correct_answer:'B',
   hint:'620 - 93 = 527 false positives. 527/620 = 85% FP rate. What happens to an analyst who investigates 6 fake alerts for every real one?',
   explanation:'85% FP rate means analysts spend most of their shift on noise. Alert fatigue is real — analysts start auto-closing without proper investigation. This is how real attacks get missed. Tuning rules to reduce FP is one of the highest-value SOC activities because analyst attention is finite.'},
  {order_index:4, points:20, difficulty:'beginner', answer_type:'choice',
   question:'Reviewing last month\'s ransomware incident: attacker phishing initial access at 14:00 Tuesday. First Wazuh alert at 18:30. Contained at 22:00. Fully eradicated at 02:00 Wednesday. What was the dwell time?',
   options:'["A) 4.5 hours — first alert to containment","B) 12 hours — initial access (14:00 Tue) to full eradication (02:00 Wed)","C) 3.5 hours — containment to eradication","D) 8 hours — first alert to eradication"]',
   correct_answer:'B',
   hint:'Dwell time = total time attacker was inside your environment. Start from first access, end when completely gone.',
   explanation:'Dwell time = initial access (14:00 Tue) to full eradication (02:00 Wed) = 12 hours. MTTD = 4.5h. MTTR = 7.5h. Dwell time = MTTD + MTTR. Industry average dwell time is measured in days — 12 hours is actually good.'},
  {order_index:5, points:20, difficulty:'beginner', answer_type:'choice',
   question:'SLA: P1 alerts must be acknowledged within 15 minutes and resolved within 4 hours. Last month: average MTTA for P1s = 23 minutes, average MTTR = 3.5 hours. What do you report to management?',
   options:'["A) SLA fully met — MTTR is under 4 hours","B) SLA partially breached — MTTA exceeds the 15-minute target (23 min avg) even though MTTR meets the 4-hour target","C) Both SLAs missed","D) SLA irrelevant — only detection matters"]',
   correct_answer:'B',
   hint:'Check each metric against its specific SLA target independently.',
   explanation:'MTTA (23 min) breaches the 15-minute SLA. MTTR (3.5 hrs) meets the 4-hour target. Long MTTA usually indicates: analyst-to-alert ratio too high, shift coverage gaps, or alert fatigue on overnight P1s. Fix: auto-paging for P1s, better on-call escalation, or additional analyst coverage.'},
];
try {
  const smLab = db.prepare(`SELECT id FROM labs WHERE slug='soc-metrics'`).get();
  if (smLab) {
    for (const q of socMetricsQ) {
      db.prepare(`UPDATE questions SET question=?, options=?, correct_answer=?, hint=?, explanation=? WHERE lab_id=? AND order_index=?`)
        .run(q.question, q.options, q.correct_answer, q.hint, q.explanation, smLab.id, q.order_index);
    }
    console.log('  ✓ soc-metrics questions updated to real SOC shift scenarios');
  }
} catch(e) { console.warn('  soc-metrics update skipped:', e.message); }



const insertAlert = db.prepare(`INSERT OR REPLACE INTO soc_alerts
  (id,severity,category,title,source,host,src_ip,dst_ip,username,process,
   event_id,mitre_tactic,mitre_technique,status,timestamp,description,
   raw_log,iocs,timeline,recommendations)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
const tx = db.transaction(() => {
  for (const a of newAlerts) {
    insertAlert.run(a.id,a.severity,a.category,a.title,a.source,a.host,
      a.src_ip,a.dst_ip,a.username||null,a.process||null,a.event_id||null,
      a.mitre_tactic,a.mitre_technique,a.status||'open',a.timestamp,
      a.description,a.raw_log,a.iocs,a.timeline,a.recommendations);
  }
});
tx();
console.log(`  ✓ Synced ${newAlerts.length} new SOC alerts (ALT-221 to ALT-230)`);

// Leaderboard — ensure rows exist for all analysts (INSERT OR IGNORE = safe)
db.prepare(`INSERT OR IGNORE INTO leaderboard (user_id, total_score, rank, labs_completed, accuracy)
  SELECT id, 0, 0, 0, 0.0 FROM users WHERE role = 'analyst' AND is_active = 1`).run();

// Pin graduation capstone to end of lab list
db.prepare(`UPDATE labs SET order_index = 999 WHERE slug = 'graduation-capstone'`).run();

// Correct title for graduation capstone
db.prepare(`UPDATE labs SET title = 'Final Operation — Operation Nightfall · FinCorp Breach Investigation' WHERE slug = 'graduation-capstone'`).run();

// Rename regular malware lab to avoid confusion
db.prepare(`UPDATE labs SET title = 'FinCorp Breach — Multi-Stage Incident Investigation' WHERE slug = 'malware-analysis'`).run();

// Add reference column if missing, then populate for knowledge-only labs
try { db.prepare(`ALTER TABLE labs ADD COLUMN reference TEXT`).run(); } catch {}
db.prepare(`UPDATE labs SET reference = ? WHERE slug = 'soc-metrics'`).run(
  'MTTD (Mean Time to Detect): Time from when the attack starts to when the SOC first detects it.\n\nMTTA (Mean Time to Acknowledge): Time from alert firing to an analyst acknowledging it.\n\nMTTR (Mean Time to Respond): Time from detection to full containment.\n\nDwell Time = MTTD in most contexts.\n\nFalse Positive Rate = (False Positives / Total Alerts) x 100\n\nExample: Attack 01:00, Detected 05:00, Contained 09:00\n  MTTD = 4h  |  MTTR = 8h  |  Time to contain after detection = 4h\n\nAlert Fatigue: Too many alerts (especially false positives) cause analysts to miss real threats.'
);
db.prepare(`UPDATE labs SET reference = ? WHERE slug = 'ir-frameworks'`).run(
  'NIST SP 800-61 IR Lifecycle (6 Phases):\n1. Preparation\n2. Detection & Analysis — triage here\n3. Containment (short + long term)\n4. Eradication\n5. Recovery\n6. Post-Incident Activity (lessons learned)\n\nCyber Kill Chain (7 Stages):\nReconnaissance > Weaponisation > Delivery > Exploitation > Installation > C2 > Actions on Objectives\n\nDiamond Model (4 nodes):\nAdversary <-> Capability <-> Infrastructure <-> Victim\nMaps relationships between who attacked, how, from where, and who was targeted.'
);

const newSocLabs = [
  {slug:'soc-kerberoasting',title:'Kerberoasting Detection \u2014 Analysing TGS Ticket Volume Anomaly',lab_id:'ADV-SOC-01',session_tag:'Advanced Track \u00b7 Credential Attacks',description:'Analyse a domain controller alert showing 847 Kerberos TGS ticket requests in 90 seconds.',difficulty:'intermediate',category:'Credential Security',points:120,alert_refs:'["ALT-221"]',order_index:123,is_visible:1},
  {slug:'soc-lolbin-certutil',title:'LOLBin Abuse \u2014 certutil.exe Payload Download Detection',lab_id:'ADV-SOC-02',session_tag:'Advanced Track \u00b7 Defense Evasion',description:'Sysmon captured certutil.exe downloading a Cobalt Strike stager from an external IP.',difficulty:'intermediate',category:'Defense Evasion',points:120,alert_refs:'["ALT-222"]',order_index:124,is_visible:1},
  {slug:'soc-fp-nessus-scan',title:'False Positive Triage \u2014 Authorised Vulnerability Scanner',lab_id:'ADV-SOC-03',session_tag:'Advanced Track \u00b7 Alert Triage',description:'Suricata fired a port scan detection. Determine if this is an attack or authorised scanning.',difficulty:'beginner',category:'SOC Operations',points:100,alert_refs:'["ALT-223"]',order_index:125,is_visible:1},
  {slug:'soc-active-ransomware',title:'Active Ransomware Response \u2014 Mass File Encryption in Progress',lab_id:'ADV-SOC-04',session_tag:'Advanced Track \u00b7 Incident Response',description:'14,000 files are being encrypted right now. Analyse and contain the active ransomware.',difficulty:'advanced',category:'Incident Response',points:150,alert_refs:'["ALT-224"]',order_index:126,is_visible:1},
  {slug:'soc-proxylogon',title:'CVE-2021-26855 ProxyLogon \u2014 Exchange Server Exploitation',lab_id:'ADV-SOC-05',session_tag:'Advanced Track \u00b7 CVE Exploitation',description:'IIS logs show ProxyLogon exploitation. Determine if exploitation succeeded.',difficulty:'advanced',category:'CVE Exploitation',points:140,alert_refs:'["ALT-225"]',order_index:127,is_visible:1},
  {slug:'soc-fp-cicd-bruteforce',title:'False Positive \u2014 CI/CD Service Account After Password Rotation',lab_id:'ADV-SOC-06',session_tag:'Advanced Track \u00b7 Alert Triage',description:'140 failed logons for a service account. Real brute force or configuration error?',difficulty:'intermediate',category:'SOC Operations',points:110,alert_refs:'["ALT-226"]',order_index:128,is_visible:1},
  {slug:'soc-printspoofer',title:'PrintSpoofer Privilege Escalation \u2014 IIS AppPool to SYSTEM',lab_id:'ADV-SOC-07',session_tag:'Advanced Track \u00b7 Privilege Escalation',description:'PrintSpoofer escalated IIS AppPool to SYSTEM and dumped lsass credentials.',difficulty:'advanced',category:'Privilege Escalation',points:140,alert_refs:'["ALT-227"]',order_index:129,is_visible:1},
  {slug:'soc-insider-exfil',title:'Insider Threat \u2014 Mass SharePoint Exfiltration After Resignation',lab_id:'ADV-SOC-08',session_tag:'Advanced Track \u00b7 Insider Threat',description:'4.2 GB downloaded from SharePoint on the day an employee resigned.',difficulty:'intermediate',category:'Exfiltration',points:130,alert_refs:'["ALT-228"]',order_index:130,is_visible:1},
  {slug:'soc-sunburst',title:'Supply Chain Attack \u2014 SUNBURST SolarWinds Backdoor',lab_id:'ADV-SOC-09',session_tag:'Advanced Track \u00b7 Supply Chain',description:'SolarWinds Orion beaconing to a nation-state C2 domain since 2020.',difficulty:'advanced',category:'Supply Chain',points:150,alert_refs:'["ALT-229"]',order_index:131,is_visible:1},
  {slug:'soc-fp-devops-ssh',title:'False Positive \u2014 DevOps SSH to Authorised AWS EC2 Instance',lab_id:'ADV-SOC-10',session_tag:'Advanced Track \u00b7 Alert Triage',description:'Firewall SSH alert for a DevOps engineer connecting to a cloud server.',difficulty:'beginner',category:'SOC Operations',points:100,alert_refs:'["ALT-230"]',order_index:132,is_visible:1},
];
const insertLab = db.prepare(`INSERT OR IGNORE INTO labs (slug,title,lab_id,session_tag,description,difficulty,category,points,alert_refs,order_index,is_visible) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
for (const l of newSocLabs) {
  insertLab.run(l.slug,l.title,l.lab_id,l.session_tag,l.description,l.difficulty,l.category,l.points,l.alert_refs,l.order_index,l.is_visible);
}
console.log(`  ✓ Synced ${newSocLabs.length} new SOC labs`);

// Sync questions for new SOC labs
const newSocQuestions = require('./database/new-soc-questions.js');
const insertQ = db.prepare(`INSERT OR REPLACE INTO questions (lab_id,order_index,question,answer_type,options,correct_answer,points,hint,explanation,difficulty) VALUES (?,?,?,?,?,?,?,?,?,?)`);
let qSynced = 0;
for (const q of newSocQuestions) {
  const lab = db.prepare(`SELECT id FROM labs WHERE slug=?`).get(q.lab_slug);
  if (!lab) continue;
  insertQ.run(lab.id,q.order_index,q.question,q.answer_type,q.options||null,q.correct_answer,q.points,q.hint,q.explanation,q.difficulty);
  qSynced++;
}
console.log(`  ✓ Synced ${qSynced} questions for new SOC labs`);

const lab = db.prepare(`SELECT slug, title, order_index FROM labs WHERE slug = 'graduation-capstone'`).get();

db.prepare(`UPDATE labs SET reference = ? WHERE slug = 'yara-rules'`).run(
  'YARA = Yet Another Recursive Acronym. Created by Victor Alvarez at VirusTotal.\n\nBasic rule structure:\nrule RuleName {\n  strings:\n    $a = "powershell" nocase\n    $b = "DownloadString" nocase\n  condition:\n    all of them\n}\n\nKey string modifiers:\n  nocase    — case-insensitive match (POWERSHELL = powershell)\n  wide      — matches Unicode/UTF-16 strings\n  fullword  — only matches complete words\n\nKey conditions:\n  all of them     — every string must match\n  any of them     — at least 1 string must match\n  2 of them       — at least 2 strings must match\n  #a > 5          — string $a appears more than 5 times\n\nYARA integrates with: Wazuh, ClamAV, VirusTotal, CrowdStrike, SentinelOne, MISP'
);

console.log('  ✓ Leaderboard entries verified (existing scores preserved)');
console.log('  ✓ Graduation capstone pinned last:', lab ? lab.order_index : 'not found');
db.close();
