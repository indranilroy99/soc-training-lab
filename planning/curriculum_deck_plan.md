# SOC Bootcamp Curriculum PPT Plan

Working assumption: create one PPT deck per course day/session. Each deck should use the approved white-background brand style, with blue titles and orange borders/section markers.

Recommended visual direction: use the "Balanced White Courseware" style as the default, with white background, blue hierarchy, orange section markers, light gray panels, and thin orange/blue borders.

## Deck Format Standard

Each deck should follow this structure:

1. Stack agenda: stack goal, day-by-day path, what learners will be able to do by the end, and total labs/assessments across the stack.
2. Day agenda: today's goal, topics, tools, labs/exercises, deliverables, and how the day fits the stack.
3. Session opener: title, goal, tools, expected outcome.
4. Mental model: one simple diagram or workflow before details.
5. Core concepts: only what the learner needs for SOC analysis.
6. Analyst evidence view: what this looks like in logs, alerts, dashboards, PCAPs, or cases.
7. Demo or guided lab: commands, screenshots/placeholders, expected observations.
8. Learner exercise: scenario prompt, questions, and deliverable.
9. Curriculum mapping: explicit references to the curriculum labs/exercises covered in the deck.
10. Recap: 5-8 takeaways plus "ready for next session".
11. Appendix: optional deep dives, extra labs, references, port/event cheat sheets.

Global rules:

- Include analyst relevance on every topic: "why SOC cares", "what evidence proves it", "what mistake to avoid".
- Do not include long raw command dumps in main slides. Put command references in lab slides or appendix.
- Do not include every simulated/additional lab in the core deck. Pick 1-2 primary labs per day and move extras to appendix.
- Do not teach red-team execution in depth. Keep attack techniques at "recognize evidence and investigate safely".
- Use screenshots/placeholders for Wazuh, TheHive, Zeek, Suricata, Windows Event Viewer, Process Explorer, Wireshark, MISP, URLScan, etc.
- Every exercise/lab slide should map back to the provided curriculum item or simulated lab title where available.

## Stack 2: Baseline Technology Skills

### Session 1 / Stack 2 Day 1: Networking Fundamentals

Goal: understand how data travels and how to read basic traffic.

Include:

- Network basics: LAN/WAN, client/server, IP, MAC, packets, traffic flow.
- TCP/IP model focused on analyst use: L3 IP and L4 ports.
- IP addressing: public/private, NAT, subnet basics only.
- Ports and protocols grouped by function: web, remote access, identity, file sharing, email, DNS.
- DNS and HTTP/HTTPS as evidence sources.
- Firewalls, proxies, VPNs: what logs/alerts might show.
- Network attack patterns: scanning, DNS anomalies, MITM concept, DDoS concept.
- tcpdump and Wireshark workflow: filter, follow stream, answer 5W+H.
- Short TI bridge: Pyramid of Pain and IOC types, only as intro.

Do not include:

- Deep subnet math beyond practical reading.
- Full OSI layer theory; mention only as comparison if needed.
- Every one of the additional DDoS/masscan/supply chain labs in the main deck.
- Detailed DNS tunneling implementation.

Primary labs:

- tcpdump live capture.
- Wireshark PCAP analysis.
- Optional appendix: DNS anomaly, HTTP malicious user-agent, DDoS.

Estimated core deck: 35-45 slides.

### Session 2 / Stack 2 Day 2: Windows Operating System

Goal: navigate Windows internals, event logs, and suspicious process evidence.

Include:

- Windows architecture: userland vs kernel, boot flow at high level.
- Normal core processes: names, parent process, path, count, why fake names matter.
- Services, scheduled tasks, registry Run keys as persistence evidence.
- Windows Event IDs: focus on the 10 most important first, then cheat sheet for 20.
- Autoruns baseline vs changed state.
- Windows networking commands: netstat, tasklist, net user, net localgroup.
- PowerShell for analysts: read and filter, not advanced scripting.
- Investigation workflow: process -> persistence -> event logs -> network connections.

Do not include:

- Deep Windows kernel internals.
- All possible Event IDs in main teaching flow.
- Full PowerShell language tutorial.
- Advanced AMSI bypass detail except as recognition appendix.

Primary labs:

- Windows Server live investigation.
- Windows incident scenario: admin creation plus registry persistence.
- Optional appendix: scheduled task, registry Run key, netstat C2.

Estimated core deck: 40-50 slides.

### Session 3 / Stack 2 Day 3: Linux Operating System

Goal: use Linux terminal, read logs, and identify suspicious users/processes.

Include:

- Why Linux matters in SOC tools and servers.
- Filesystem map: /etc, /var/log, /tmp, /home, /proc, /bin, /sbin.
- Users and permissions: rwx, sudo, passwd/shadow, UID 0.
- Process inspection: ps, top, PID/PPID, kill.
- Linux log anatomy: auth.log, syslog, kern.log, apache access logs.
- Cron persistence and how it appears in files/logs.
- Essential command patterns: grep, awk, sort, uniq, find, ss/netstat, who/last/id.
- Practical log investigation workflow.

Do not include:

- Linux administration beyond analyst use.
- Deep SUID exploitation mechanics.
- Rootkit/cryptominer depth in main deck; keep as appendix scenario.
- Too many command variants; teach one clear path first.

Primary labs:

- auth.log parsing challenge.
- Linux compromise scenario: SSH brute force, backdoor user, cron.
- Optional appendix: process tree reverse shell, SUID abuse, cryptominer.

Estimated core deck: 35-45 slides.

### Session 4 / Stack 2 Day 4: Cloud Fundamentals and Virtualisation

Goal: understand cloud infrastructure, IAM, and cloud logs for future cloud alerts.

Include:

- Cloud service models: IaaS, PaaS, SaaS.
- AWS core services for analysts: EC2, S3, IAM, VPC, Lambda.
- IAM: users, roles, policies, access keys, least privilege.
- CloudTrail log anatomy: who, what, when, where, source IP, user agent.
- GuardDuty, VPC Flow Logs, Azure Activity Log at recognition level.
- Common cloud attack patterns: public S3, key leak, SSRF, cryptomining.
- Virtualization: hypervisors, snapshots, lab rollback, SOC relevance.
- Containers: VM vs container, attack surface concept only.

Do not include:

- Cloud architecture deep dive or certification-style service coverage.
- Full IAM policy language beyond common risky permissions.
- Container escape technical exploitation.
- Every cloud add-lab in the main deck.

Primary labs:

- IAM attack trace from CloudTrail.
- Ubuntu as cloud server log audit.
- Optional appendix: S3 exposure, GuardDuty malicious IP, IAM escalation.

Estimated core deck: 35-45 slides.

### Session 5 / Stack 2 Day 5: Scripting, Log Formats, and Tech Assessment

Goal: parse logs, recognize formats, and complete a multi-source technical assessment.

Include:

- Why analysts need scripting: read, modify lightly, and automate parsing.
- Python basics only enough to understand IOC extraction scripts.
- Bash pipelines: grep, awk, sed, sort, uniq, wc, head.
- Log formats: syslog, Windows XML, JSON, CEF, CSV.
- Field extraction: timestamp, source, destination, action, status, user.
- Assessment preparation: PCAP, Windows events, Linux auth.log, CloudTrail JSON.
- Clear assessment instructions and scoring rubric.

Do not include:

- Full Python programming course.
- Complex regex beyond one or two practical examples.
- 150-minute lab details as lecture slides; convert to worksheet/activity slides.
- New attack concepts not already covered in Days 1-4.

Primary labs:

- Bash auth.log parsing.
- Log format recognition.
- Tech assessment: Reading the Evidence.

Estimated core deck: 30-40 teaching slides plus assessment/lab slides.

## Stack 3: Niche Cybersecurity Skills for SOC

### Session 6 / Stack 3 Day 1: SOC Foundations, Lab Setup, and First Live Triage

Goal: understand SOC workflow and triage the first real alert.

Include:

- SOC purpose and workflow: detection, triage, investigation, response.
- SOC tiers and L1 responsibilities.
- Tool ecosystem: SIEM, EDR, NDR, TI, case management, SOAR.
- Wazuh orientation: severity, rules, agents, alerts.
- SOC metrics: MTTD, MTTR, MTTA, MTTC, false positives, alert fatigue.
- IR frameworks: NIST, Kill Chain, Diamond Model, PICERL at comparison level.
- Alert triage fundamentals: TP/FP/TN/FN, priority, SLA, 5W+H.
- TheHive and Shuffle orientation.

Do not include:

- Too much framework theory before the first alert.
- Management reporting depth.
- Shuffle automation internals beyond simple orientation.
- All 8 live alerts as full lecture slides; use as lab pack.

Primary labs:

- TheHive and Shuffle orientation.
- First full triage shift with mixed alerts.
- Optional appendix: alert noise, authorized scanner triage.

Estimated core deck: 40-50 slides.

### Session 7 / Stack 3 Day 2: Network Security Monitoring

Goal: write basic rules, read network logs, and hunt C2 traffic.

Include:

- NSM mental model: alert-driven vs full PCAP.
- Suricata vs Zeek: what each captures and when to use it.
- Suricata rule anatomy and one simple custom rule.
- Zeek logs: conn, dns, http, files, ssl.
- C2 patterns: beaconing, lateral movement, exfil, DNS tunneling.
- Web application attacks from SOC view: SQLi, path traversal, webshell upload, brute force.
- PCAP investigation workflow: identify C2 IP, beacon interval, payload/exfil evidence.

Do not include:

- Advanced rule engineering beyond one readable rule.
- Web exploitation steps; focus on logs and evidence.
- All C2/exfil/DDoS add-labs in the main deck.
- JA3 depth unless appendix.

Primary labs:

- Wireshark C2 hunt.
- Full NSM investigation with Zeek logs.
- Optional appendix: DNS exfil, Telegram C2, DDoS.

Estimated core deck: 40-50 slides.

### Session 8 / Stack 3 Day 3: Endpoint Security and EDR

Goal: detect a Windows attack chain using Sysmon, ART, Autoruns, and Wazuh.

Include:

- EDR vs AV vs SIEM and where Sysmon fits.
- Sysmon IDs: 1, 3, 10, 11, 22.
- LOLBAS: PowerShell, certutil, mshta, regsvr32 as evidence patterns.
- Credential theft indicators: LSASS access, Mimikatz, pass-the-hash logon type 9.
- Lateral movement evidence: PsExec, WMI, remote services, ADMIN$.
- Defense evasion: log clearing, encoded PowerShell, AMSI bypass recognition.
- MITRE mapping for execution, persistence, credential access, lateral movement, evasion.

Do not include:

- Tool-by-tool malware execution instructions.
- Deep Active Directory/Kerberos attack suite in main deck.
- Too many Sysmon events beyond the core five.
- PrintSpoofer and DCSync details unless appendix/advanced module.

Primary labs:

- Process Hacker and Autoruns planted persistence.
- Multi-stage attack chain: phishing, dropper, scheduled task, LSASS dump.
- Optional appendix: Kerberos, DCSync, advanced persistence.

Estimated core deck: 45-55 slides.

### Session 9 / Stack 3 Day 4: Phishing Analysis and Threat Intelligence

Goal: analyze phishing end-to-end and enrich alerts with threat intelligence.

Include:

- Phishing types and user-report triage.
- Email anatomy: From, Reply-To, Received chain, SPF, DKIM, DMARC.
- Header analysis workflow.
- URL and attachment toolkit: VirusTotal, URLScan, Any.run, MxToolbox.
- Safe handling rules: never execute attachments locally.
- Full phishing workflow: headers -> auth checks -> URL scan -> sandbox -> verdict.
- TI fundamentals: Pyramid of Pain, IOCs vs TTPs.
- MISP and OTX workflow: search IOC, enrich, attribution caveats.
- OSINT enrichment: WHOIS, certificates, passive recon.

Do not include:

- Creating phishing campaigns as a main teaching objective; use GoPhish only as controlled lab context.
- Malware reverse engineering detail.
- Every clean/phish challenge in lecture; use as practice bank.
- Overconfident attribution language.

Primary labs:

- Full phishing analysis lab.
- MISP/OTX enrichment workflow.
- Optional appendix: clean email challenge set, Unicode deception, supply chain cases.

Estimated core deck: 40-50 slides.

### Session 10 / Stack 3 Day 5: SIEM Mastery, Forensics Basics, Detection, and Capstone

Goal: write simple detections, perform basic forensic triage, hunt, and complete final operation.

Include:

- Wazuh rule writing: XML anatomy, if_sid, frequency, timeframe.
- Detection thinking: what behavior, what fields, what threshold, what false positives.
- Static malware analysis: hash, file type, strings, imports, entropy, PEStudio indicators.
- Dynamic/sandbox triage: processes, DNS, files, registry, network.
- Memory forensics basics: pslist, netscan, malfind.
- Threat hunting methodology: hypothesis, MITRE, raw logs, no-alert scenario.
- Compliance basics: PCI-DSS, GDPR, NIS2, breach-notification thinking.
- Capstone briefing: Operation Nightfall stages, evidence requirements, deliverables, scoring.

Do not include:

- Full malware reverse engineering.
- Advanced YARA/Sigma engineering in main flow.
- Deep memory forensics extraction.
- All ransomware/Operation Blackout labs in main deck; keep as capstone/appendix bank.

Primary labs:

- Wazuh rule writing and test.
- Malware static/dynamic triage.
- Threat hunt with no alert.
- Final capstone: Operation Nightfall.

Estimated core deck: 45-60 slides plus capstone briefing pack.

## Proposed Build Order

1. Approve this session plan.
2. Build one sample deck for Stack 2 Day 1 using the white courseware style.
3. Review and lock slide patterns: opener, concept, command/lab, table, workflow, recap.
4. Create remaining decks one by one in course order.
5. Create final shared assets: port cheat sheet, Windows Event ID cheat sheet, Linux command cheat sheet, 5W+H template, alert triage worksheet, capstone rubric.

## Recommended First Sample Deck

Start with Stack 2 Day 1: Networking Fundamentals.

Why:

- It sets the visual language for theory, workflows, commands, and labs.
- It needs diagrams, tables, and hands-on slides, so it tests the template well.
- Once approved, the same patterns can be reused across Windows, Linux, cloud, and SOC modules.

Suggested sample scope:

- 8-10 slides only.
- Include opener, network mental model, TCP/IP analyst view, ports/protocols table, DNS/HTTP evidence slide, attack pattern slide, tcpdump lab slide, recap.
- Do not create the full Day 1 deck until the sample is approved.
