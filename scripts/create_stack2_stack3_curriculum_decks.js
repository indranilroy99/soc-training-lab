const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "decks", "curriculum");
fs.mkdirSync(outDir, { recursive: true });

const logoPath = path.join(root, "public", "assets", "diaas-logo.png");
const logoData = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;

const C = {
  navy: "254482",
  navyDark: "17305F",
  orange: "F99602",
  white: "FFFFFF",
  light: "F7F7F7",
  gray: "DADDE3",
  text: "2F343B",
  muted: "6B7280",
  green: "1F8A5B",
  red: "B42318",
};

const approvedS2D1 = path.join(root, "decks", "S2D1_Networking_Fundamentals.pptx");
const curriculum = [
  {
    code: "S2D1",
    stack: "Stack 2",
    day: "Day 1",
    theme: "Networking fundamentals",
    goal: "Understand how data travels across a network and read basic network traffic.",
    approvedExisting: approvedS2D1,
    rows: [
      ["What is a network", "LAN vs WAN, post office analogy - what a network is and why it exists", "20 min", "Monitoring VM: run ip a and ping between all three VMs to observe live traffic", "S2-D1-L1 - What is a Network - LAN, WAN, and traffic patterns"],
      ["TCP/IP model", "4 layers, what happens at each layer, why L3 and L4 matter", "25 min", "Monitoring VM: tcpdump -i eth0 to watch traffic between Kali and Windows", "S2-D1-L2 - OSI and TCP/IP layer classification"],
      ["IP addresses & Subnets", "IPv4, subnets, NAT, public vs private address ranges", "20 min", "Kali VM: nmap -sn 192.168.x.0/24 and observe logs", "S2-D1-L3 - IP addressing, subnet calculation, NAT analysis"],
      ["Ports and protocols", "HTTP/80, HTTPS/443, SSH/22, RDP/3389, SMB/445, DNS/53, SMTP/25, LDAP/389", "30 min", "Kali VM: nmap -sV VICTIM-IP and match services to logs", "S2-D1-L4 - Port and protocol speed round"],
      ["DNS", "How resolution works and why attackers abuse DNS for command lookup, exfiltration, and tunneling", "20 min", "Kali VM: dig and nslookup; review Zeek dns.log", "S2-D1-L5 - DNS anomaly detection"],
      ["HTTP vs HTTPS", "Request/response cycle, methods, status codes, headers, and encryption visibility limits", "20 min", "Monitoring VM: curl -v http://VICTIM-IP and compare with HTTPS metadata", "S2-D1-L6 - HTTP request analysis; ADD-LAB-007 - HTTP log analysis"],
      ["Firewalls, Proxies, VPNs", "Stateful/stateless rules, inbound/outbound logic, proxies, VPN tunnels", "40 min", "Kali VM: blocked vs open scan comparison", "S2-D1-L7 - Firewall rule analysis"],
      ["Network attack types", "Port scanning, MITM, DNS spoofing, DDoS, ARP poisoning and their log patterns", "20 min", "Kali VM: SYN scan and alert review", "S2-D1-L8, S2-D1-L9, ADD-LAB-032"],
      ["Lab 1 - tcpdump live capture", "Filter by IP, port, and protocol in real time", "45 min", "Monitoring VM: tcpdump host VICTIM-IP and port 445", "S2-D1-L10 - Network traffic analysis"],
      ["Lab 2 - Wireshark PCAP analysis", "Load a PCAP, find the anomaly, and write an evidence note", "45 min", "Export tcpdump capture, open in Wireshark, follow stream safely", "NA"],
      ["Introduction to Threat Intelligence (basics)", "Pyramid of Pain, IOC types, and careful indicator enrichment", "20 min", "Web exercise: classify indicators on Pyramid of Pain", "ADD-LAB-002, ADD-LAB-035"],
    ],
  },
  {
    code: "S2D2",
    stack: "Stack 2",
    day: "Day 2",
    theme: "Windows operating system",
    goal: "Navigate Windows internals, read event logs, and identify normal versus suspicious process behavior.",
    rows: [
      ["Windows architecture", "Kernel vs userland, boot sequence, and why process context matters for malware analysis", "20 min", "Windows VM: Task Manager process review; identify kernel and user-mode processes", "S2-D2-L1 - Windows Architecture - Kernel vs Userland Process Classification"],
      ["Core processes", "Normal process set: System, smss.exe, csrss.exe, lsass.exe, svchost.exe, explorer.exe; expected parent, path, and count", "35 min", "Windows VM: Process Explorer baseline review; inspect parent, path, hash, and command line", "S2-D2-L9 - PowerShell Analyst Challenge - Suspicious Process Identification"],
      ["Services + scheduled tasks", "How services and scheduled tasks create persistence and operational automation", "20 min", "Windows VM: Atomic Red Team T1053.005; create scheduled task and observe Event 4698", "S2-D2-L4 - Windows Event 4698 - Scheduled Task Persistence Analysis"],
      ["Windows Registry", "HKLM, HKCU, Run keys, autorun locations, and registry persistence", "20 min", "Windows VM: Atomic Red Team T1547.001; add Run key and identify Sysmon Event 13", "S2-D2-L5 - Windows Registry Persistence - Run Key Analysis"],
      ["Windows Event IDs", "Core IDs: 4624, 4625, 4648, 4672, 4688, 4698, 4720, 4732, 7045, 1102", "40 min", "Windows VM: create local admin and correlate Events 4720 and 4732", "S2-D2-L2, S2-D2-L3, S2-D2-L6"],
      ["Autoruns + persistence", "Run keys, startup folder, DLLs, browser extensions, and before/after persistence review", "25 min", "Windows VM: baseline Autoruns, run persistence simulation, compare diff", "S2-D2-L7 - Autoruns Persistence - Before and After Snapshot Diff"],
      ["Windows networking", "netstat -ano, tasklist, net user, net localgroup; matching PID to network listener", "20 min", "Windows VM: netstat -ano after Kali connection; map PID to process name", "S2-D2-L8 - Netstat Analysis - Identifying Attacker Session"],
      ["PowerShell for analysts", "Get-Process, Get-Service, Get-ScheduledTask, Get-EventLog, filtering and pipelines", "15 min", "Windows VM: Get-EventLog Security newest 50 and filter 4625 events", "S2-D2-L9; ADD-LAB-024 - EncodedCommand and AMSI bypass recognition"],
      ["Lab 3 - Windows Server live", "Live investigation using Task Manager, Process Explorer, Event Viewer, and netstat", "60 min", "Windows VM: planted process and registry key; identify both with four tools", "NA"],
      ["Lab 4 - Windows incident scenario", "Account creation and registry persistence investigation", "60 min", "Windows VM: Atomic Red Team T1136.001 + T1547.001; trace alert sequence", "NA"],
    ],
  },
  {
    code: "S2D3",
    stack: "Stack 2",
    day: "Day 3",
    theme: "Linux operating system",
    goal: "Become comfortable in the Linux terminal, read system logs, and identify suspicious processes and users.",
    rows: [
      ["Why Linux matters", "Linux hosts run critical security tools and services; analysts must read Linux context confidently", "15 min", "Monitoring VM: systemctl list-units --type=service and identify security services", "S2-D3-L1 - Linux vs Windows Forensic Artefacts"],
      ["Linux filesystem", "/etc, /var/log, /tmp, /home, /proc, /bin, /sbin and what evidence lives where", "25 min", "Monitoring VM: inspect /tmp, /etc/cron.d, and /etc/passwd baseline", "S2-D3-L2 - Linux Filesystem Forensics"],
      ["Users + permissions", "rwx, sudo, /etc/passwd, /etc/shadow, backdoor users, UID 0 risk", "25 min", "Monitoring VM: create test user, observe Wazuh alert, remove user", "S2-D3-L3; S2-D3-L9 - Privilege Escalation"],
      ["Linux processes", "ps aux, top, PID/PPID relationships, parent-child behavior, kill command", "20 min", "Kali VM: start listener; Monitoring VM: ps aux and grep for process evidence", "S2-D3-L4 - Linux Process Tree - Reverse Shell Detection"],
      ["Linux logs", "auth.log, syslog, kern.log, access.log and log-line anatomy", "30 min", "Kali VM: Hydra SSH brute force; Monitoring VM: auth.log + Wazuh brute alert", "S2-D3-L5; S2-D3-L8 - SSH Brute Force Analysis"],
      ["Cron jobs", "Crontab syntax, /etc/cron.d, persistence through scheduled execution", "20 min", "Monitoring VM: add cron entry, check audit/Wazuh alert, remove and verify clean", "S2-D3-L6 - Cron Job Reverse Shell"],
      ["Essential commands", "ls, cd, find, cat, grep, awk, sort, uniq, netstat/ss, who, last, id", "45 min", "Monitoring VM: 10 guided tasks for files, users, logs, and processes", "S2-D3-L7 - Linux Command Challenge"],
      ["Lab 5 - Log analysis", "Analyse 5,000 auth.log lines to find brute-force source and count", "45 min", "Monitoring VM: grep, awk, sort, uniq pipeline on generated auth.log", "NA"],
      ["Lab 6 - Linux scenario", "SSH brute force, backdoor user creation, cron persistence; find all three", "60 min", "Monitoring VM: investigate brute-force, user, and cron sequence", "ADD-LAB-033 - Linux Server Compromise"],
    ],
  },
  {
    code: "S2D4",
    stack: "Stack 2",
    day: "Day 4",
    theme: "Cloud fundamentals + virtualisation",
    goal: "Understand cloud infrastructure, IAM, cloud logs, virtualisation, and containers.",
    rows: [
      ["What is the cloud", "IaaS, PaaS, SaaS, shared responsibility, cloud compute/storage/network basics", "20 min", "Monitoring VM: review Ubuntu as IaaS-style compute, storage, and network equivalent", "S2-D4-L1 - AWS Service Identification"],
      ["AWS core services", "EC2, S3, IAM, VPC, Lambda; what each service means in evidence", "30 min", "Monitoring VM: EC2-style metadata concept and SSRF risk review", "S2-D4-L4 - GuardDuty EC2 Malicious IP Communication"],
      ["IAM deep dive", "Users, roles, policies, access keys, least privilege, and privilege escalation paths", "30 min", "Web exercise: review IAM policy permissions and risk", "S2-D4-L2; ADD-LAB-011 - AWS Privilege Escalation"],
      ["Cloud logs", "CloudTrail, GuardDuty, VPC Flow Logs, Azure Activity Log and log anatomy", "35 min", "Monitoring VM: compare Wazuh audit log fields to CloudTrail-style who/what/when/where", "S2-D4-L3 - CloudTrail JSON Anatomy"],
      ["Cloud attack scenarios", "S3 exposure, IAM key leak, EC2 SSRF, cryptomining, data exfiltration patterns", "20 min", "Web exercises: CloudTrail evidence review", "S2-D4-L4, L5, L9; ADD-LAB-004, 012, 019"],
      ["Virtualisation", "Type 1 vs Type 2 hypervisors, VMware vs VirtualBox, snapshots, VM escape concept", "20 min", "Windows VM: take snapshot, run simulated activity, rollback, verify clean", "S2-D4-L6 - Virtualisation Security"],
      ["Containers", "VM vs container, container isolation, runtime risk, escape concept at recognition level", "20 min", "Monitoring VM: docker ps if available; inspect isolation and /proc filesystem", "S2-D4-L7 - Container Security"],
      ["Lab 7 - IAM attack trace", "Trace leaked key, IAM enumeration, admin creation, and evidence sequence", "45 min", "Web exercise: prebuilt CloudTrail JSON trace", "S2-D4-L8 - IAM User Creation Anomaly"],
      ["Lab 8 - Ubuntu as cloud server", "Audit Linux logs and build CloudTrail-style event review manually", "60 min", "Monitoring VM: ausearch -k audit and /var/log review", "NA"],
    ],
  },
  {
    code: "S2D5",
    stack: "Stack 2",
    day: "Day 5",
    theme: "Scripting basics + log formats + technical assessment",
    goal: "Parse logs with CLI tools, read Python scripts, understand major log formats, and complete the technical assessment.",
    rows: [
      ["Why analysts need scripting", "Read scripts, automate parsing, understand IOC extraction logic without needing full software engineering depth", "15 min", "Monitoring VM: run prebuilt Python IOC extraction script on auth.log and inspect output", "S2-D5-L1 - Python Script Reading"],
      ["Python basics", "Variables, strings, lists, if/else, loops, functions; reading a real extraction script", "30 min", "Monitoring VM: step through a 30-line script extracting failed-login IPs", "NA"],
      ["Bash pipelines for analysts", "Pipes, grep, awk, sed, sort, uniq, wc -l and repeatable log triage", "25 min", "Monitoring VM: grep failures | awk IP | sort | uniq -c | sort -rn | head", "S2-D5-L2 - Bash Pipeline Builder"],
      ["Log formats", "Syslog, Windows Event XML, JSON, CEF, CSV; field extraction and parser mindset", "20 min", "Monitoring VM: compare syslog, Wazuh JSON, and Windows Event XML", "S2-D5-L3 - Log Format Recognition"],
      ["Lab - Bash log parsing", "auth.log 5,000 lines: count failures, identify attacker IP, extract timestamps", "45 min", "Monitoring VM: real auth.log from Hydra attack; full bash pipeline", "S2-D3-L8 - SSH Brute Force Analysis"],
      ["Lab - Log format recognition", "Given 10 snippets, identify format and extract key fields", "150 min", "Monitoring VM: extract timestamp, source IP, action from 10 files", "S2-D5-L3 - Log Format Recognition"],
      ["Technical assessment - Reading the Evidence", "Read a PCAP, Windows events, Linux auth.log, and CloudTrail JSON", "150 min", "All VMs: multi-source technical evidence assessment", "S2-D5-L4 - Capstone 1 - Tech Assessment"],
    ],
  },
  {
    code: "S3D1",
    stack: "Stack 3",
    day: "Day 1",
    theme: "SOC foundations + lab setup + first live triage",
    goal: "Understand what a SOC does and triage the first real alert using Wazuh, TheHive, and Shuffle.",
    rows: [
      ["What is SOC and what it does", "Detection, triage, investigation, response cycle; L1/L2/L3 roles; in-house vs MSSP", "40 min", "All VMs: boot, verify NAT connectivity, confirm Wazuh dashboard loads", "S3-D1-L1 - SOC Fundamentals & Alert Workflow"],
      ["Full SOC tool ecosystem", "SIEM, EDR, NDR, TI, case management, SOAR and how data flows between them", "25 min", "Monitoring VM: Wazuh navigation, rule levels 0-15, severity colours, agent status", "S3-D1-L2 - SOC Tool Ecosystem"],
      ["SOC Metrics & Performance", "MTTD, MTTR, MTTA, MTTC, false positive rate, dwell time, alert fatigue", "20 min", "Calculation exercise: compute MTTD, MTTR, MTTC from incident timeline", "S3-D1-L3 - SOC Metrics"],
      ["IR Frameworks", "NIST SP 800-61, Kill Chain, Diamond Model, PICERL and structured response phases", "25 min", "Scenario exercise: place actions in correct IR framework phase", "S3-D1-L4 - Incident Response Frameworks"],
      ["Alert triage fundamentals", "TP/FP/TN/FN, priority levels, acknowledgement SLA, 5W+H documentation", "25 min", "Monitoring VM: first live triage of five alerts", "S3-D1-L5, L6, L7"],
      ["Lab 9 - TheHive + Shuffle orientation", "Cases, observables, tasks, templates; Shuffle workflow triggers and actions", "30 min", "TheHive walkthrough: create case, add observables, close with verdict", "NA"],
      ["Lab 10 - First full triage shift", "Eight mixed alerts across network, endpoint, and authentication", "90 min", "All VMs: triage eight alerts and open two TheHive cases", "NA"],
    ],
  },
  {
    code: "S3D2",
    stack: "Stack 3",
    day: "Day 2",
    theme: "Network security monitoring",
    goal: "Write rules, read network logs, and hunt command-and-control traffic using Suricata, Zeek, Wireshark, and tcpdump.",
    rows: [
      ["NSM fundamentals", "Alert-driven monitoring versus full PCAP; Suricata versus Zeek and why each matters", "20 min", "Monitoring VM: read /var/log/suricata/fast.log and compare format with Wazuh", "S3-D2-L1 - Reading Suricata Alerts"],
      ["Suricata rule anatomy + writing", "Action, protocol, source/destination, content, flow, metadata; write and test a rule", "45 min", "Monitoring VM: edit local.rules, add port 4444 rule, update, test with Kali", "NA"],
      ["Zeek log deep dive", "conn.log, dns.log, http.log, files.log, ssl.log and analyst use of each", "30 min", "Monitoring VM: zeek-cut dns.log; find top queried domains and suspicious one", "S3-D2-L2, L3, L9"],
      ["C2 and exfil patterns", "Beaconing, lateral movement, data exfiltration, DNS tunneling and mixed-traffic clues", "20 min", "Kali VM: Metasploit reverse shell; Suricata + Zeek evidence review", "S3-D2-L5, L7, L9; ADD-LAB-001, 021"],
      ["Web application attacks - SOC analyst view", "SQLi, brute force, path traversal, webshell uploads in Apache/Nginx/WAF logs", "30 min", "Monitoring VM: grep access.log for UNION SELECT, OR 1=1, 500 surge; identify attacker IP and endpoint", "S3-D2-L4; ADD-LAB-023, 031, 034"],
      ["Lab 11 - Wireshark C2 hunt", "Find C2 IP, calculate beacon interval, and extract exfil clues from PCAP", "60 min", "Monitoring VM: tcpdump capture of Kali to Windows traffic; Wireshark follow stream", "NA"],
      ["Lab 12 - Full NSM investigation", "Zeek conn, dns, http, ssl analysis; find longest connection, domain, user-agent anomaly", "45 min", "Monitoring VM: full Zeek analysis from today's attacks; find four anomalies", "ADD-LAB-032 - DDoS Detection and Response"],
    ],
  },
  {
    code: "S3D3",
    stack: "Stack 3",
    day: "Day 3",
    theme: "Endpoint security + EDR",
    goal: "Detect a full attack chain on Windows using Sysmon, Atomic Red Team, Process Hacker, Autoruns, and Wazuh.",
    rows: [
      ["EDR vs AV vs SIEM + Sysmon IDs", "What each layer detects; Sysmon Event 1, 3, 10, 11, 22", "55 min", "Windows VM: Atomic Red Team PowerShell; read Sysmon Event 1 parent/cmdline/hash", "S3-D3-L2 - Malware & Execution Techniques"],
      ["LOLBAS + credential theft", "PowerShell, certutil, mshta abuse; LSASS access; pass-the-hash logon patterns", "35 min", "Windows VM: certutil download simulation; find Event 1 certutil + URL", "S3-D3-L1, L3, L5, L7"],
      ["Lateral movement detection", "PsExec, WMI, remote services, ADMIN$ share and source/destination log evidence", "30 min", "Windows VM: PsExec-style simulation; trace artifacts across source and destination logs", "S3-D3-L8, L9, L12; ADD-LAB-013, 014, 025"],
      ["Defense evasion detection", "Event 1102, USN journal wipe, AMSI bypass, encoded PowerShell, timestomping", "25 min", "Windows VM: log clearing simulation; identify Event 1102 and supporting evidence", "S3-D3-L10, L11; ADD-LAB-017, 024"],
      ["Lab 13 - Process Hacker + Autoruns", "Find fake svchost.exe and persistence through autorun location", "60 min", "Windows VM: inspect wrong path, wrong parent, autorun key", "NA"],
      ["Lab 14 - multi-stage attack chain", "Phishing, dropper, scheduled task, LSASS dump; map evidence to MITRE", "90 min", "Windows VM: Atomic Red Team sequence; build full TheHive case", "NA"],
    ],
  },
  {
    code: "S3D4",
    stack: "Stack 3",
    day: "Day 4",
    theme: "Phishing analysis + threat intelligence",
    goal: "Analyse phishing end-to-end and enrich alerts with MISP, VirusTotal, OTX, URLScan, and Any.run.",
    rows: [
      ["Phishing types + email anatomy", "Spear phishing, whaling, BEC, smishing; From, Reply-To, SPF, DKIM, DMARC, Received chain", "50 min", "Kali VM: GoPhish campaign creation, send, and track clicks", "S3-D4-L1, L6, L7"],
      ["Analyst toolkit + attachments", "VirusTotal, URLScan, Any.run, MxToolbox; Office macros, PDF links, safe handling", "40 min", "Monitoring VM: extract URL and read URLScan report", "S3-D4-L2, L3, L4, L5"],
      ["Lab 15 - Full phishing analysis lab", "Headers, SPF check, URL scan, sandbox report, and complete evidence workflow", "75 min", "Monitoring VM: GoPhish email analysis from header to sandbox", "S3-D4-L8 to L16"],
      ["TI fundamentals + MISP", "Pyramid of Pain, IOCs vs TTPs, MISP events, OTX feed, actor enrichment", "45 min", "Monitoring VM: connect OTX feed, sync events, search C2 IP from Day 2", "S3-D4-L17; ADD-LAB-002, 009, 030, 035"],
      ["OSINT + TI enrichment workflow", "theHarvester, WHOIS, certificate transparency, enrichment chain, confidence limits", "40 min", "Kali VM: passive recon profile of attacker infrastructure", "ADD-LAB-005, 009, 022"],
    ],
  },
  {
    code: "S3D5",
    stack: "Stack 3",
    day: "Day 5",
    theme: "SIEM mastery + forensics basics + detection + capstone",
    goal: "Write rules, extract malware IOCs, triage sandbox and memory evidence, hunt threats, and complete Operation Nightfall.",
    rows: [
      ["Wazuh rule writing", "XML anatomy, if_sid chaining, frequency and timeframe rules; write and test detections", "45 min", "Monitoring VM: write mimikatz.exe detection rule and test with Atomic Red Team", "S3-D5-L9, L10, L11"],
      ["Malware static analysis - IOC extraction", "Hash, file type, strings, PE imports, entropy, PEStudio indicators", "35 min", "Kali VM: file, strings, md5sum, sha256sum on clean/trojan/packed samples", "S3-D5-L3, L4, L8"],
      ["Dynamic analysis + sandbox triage", "Any.run results, DNS queries, processes, files, registry changes; Volatility pslist, netscan, malfind", "45 min", "Kali VM: Volatility on memory dump; find injected process and C2 IP", "S3-D5-L6, L7; ADD-LAB-010, 016"],
      ["Threat hunting methodology", "Hypothesis-based hunting, MITRE ATT&CK, KQL/Kibana hunting when no alert fires", "30 min", "Windows VM: hunt for LOLBAS technique in raw logs without relying on alert", "S3-D5-L9; ADD-LAB-005, 024"],
      ["Compliance basics for SOC analysts", "PCI-DSS, GDPR breach notifications, NIS2, Log4Shell in compliance context", "20 min", "Case exercise: identify which events are potentially notifiable", "S3-D5-L2 - Compliance Violations"],
      ["Capstone - Operation Nightfall", "Three-hour solo investigation: phishing, C2, credential dump, lateral movement, exfiltration", "180 min", "All VMs: five-stage incident, written report, one detection rule, debrief", "S3-D5-L1, L5, L12, L13, L14, L15; ADD-LAB-003, 015, 018, 026, 027, 028, 029"],
    ],
  },
];

function cleanVisible(text, stack) {
  let s = String(text || "")
    .replace(/\bInstructor\b/gi, "Scenario")
    .replace(/\binstructor\b/gi, "scenario")
    .replace(/\bTrainees?\b/gi, "Analysts")
    .replace(/\btrainees?\b/gi, "analysts")
    .replace(/\bStudents?\b/gi, "Analysts")
    .replace(/\bstudents?\b/gi, "analysts")
    .replace(/5W\+H/g, stack === "Stack 2" ? "structured evidence note" : "5W+H")
    .replace(/\bSOC\b/g, stack === "Stack 2" ? "security operations" : "SOC");
  return s.replace(/\s+/g, " ").trim();
}

function splitLabs(lab) {
  return String(lab || "NA")
    .split(/\n|;/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function topicDetails(row) {
  const topic = row[0].toLowerCase();
  if (topic.includes("tcp") && topic.includes("model")) return ["Layered view", "Application explains the service, transport explains the port and session, internet explains addressing, network access explains local delivery."];
  if (topic.includes("handshake")) return ["Connection state", "A completed SYN, SYN-ACK, ACK sequence confirms a TCP session opened; resets and repeated SYNs change the interpretation."];
  if (topic.includes("windows event")) return ["Event reading", "Always connect event ID, timestamp, user, host, process, parent process, and command line before forming a conclusion."];
  if (topic.includes("registry")) return ["Persistence location", "Run keys and service paths are valuable because they show how execution survives reboot or user login."];
  if (topic.includes("linux logs")) return ["Log-line anatomy", "Read timestamp, user, source, action, result, process, and host; then count repetition and compare against normal baseline."];
  if (topic.includes("iam")) return ["Identity control", "Cloud identity risk usually comes from excessive permissions, exposed keys, role abuse, and missing least-privilege boundaries."];
  if (topic.includes("cloud logs")) return ["Cloud audit trail", "CloudTrail-style logs answer who called which API, from where, against which resource, and with what result."];
  if (topic.includes("suricata")) return ["Rule logic", "A rule is useful only when action, protocol, direction, flow, content, and metadata describe the evidence precisely."];
  if (topic.includes("zeek")) return ["Network metadata", "Zeek turns conversations into structured logs, making timing, DNS, HTTP, TLS, and connection patterns easier to compare."];
  if (topic.includes("phishing")) return ["Email evidence", "Headers, authentication results, URLs, attachments, sender infrastructure, and user action must be evaluated together."];
  if (topic.includes("malware")) return ["Static triage", "Hash, strings, imports, entropy, file type, and reputation provide clues before any detonation is considered."];
  if (topic.includes("capstone")) return ["Integrated investigation", "The goal is to combine evidence sources, explain the timeline, make defensible decisions, and document the final outcome."];
  return ["Analyst lens", "Understand the concept, identify the evidence it creates, and explain the practical decision it supports."];
}

function filenameFor(session) {
  const safe = session.theme.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return path.join(outDir, `${session.code}_${safe}.pptx`);
}

function createDeck(session) {
  if (session.approvedExisting) {
    const dest = filenameFor(session);
    fs.copyFileSync(session.approvedExisting, dest);
    return dest;
  }

  const pptx = new pptxgen();
  pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
  pptx.layout = "CUSTOM_WIDE";
  pptx.author = "Diaas";
  pptx.company = "Diaas";
  pptx.title = `${session.code} ${session.theme}`;
  pptx.subject = `${session.stack} ${session.day}`;
  pptx.theme = { headFontFace: "Georgia", bodyFontFace: "Aptos", lang: "en-US" };

  function addText(slide, text, opts = {}) {
    slide.addText(cleanVisible(text, session.stack), {
      fontFace: opts.fontFace || "Aptos",
      fontSize: opts.fontSize || 11,
      color: opts.color || C.text,
      margin: opts.margin ?? 0,
      fit: opts.fit || "shrink",
      breakLine: false,
      ...opts,
    });
  }

  function brand(slide, page, module, accent) {
    slide.background = { color: C.white };
    slide.addShape(pptx.ShapeType.line, { x: 0.56, y: 0.86, w: 0, h: 5.92, line: { color: accent, width: 1.8 } });
    slide.addShape(pptx.ShapeType.line, { x: 0.56, y: 6.78, w: 11.98, h: 0, line: { color: accent, width: 0.8 } });
    slide.addImage({ data: logoData, x: 11.33, y: 0.33, w: 1.22, h: 0.67 });
    addText(slide, `${session.code} | ${session.theme}`, { x: 0.92, y: 0.42, w: 3.2, h: 0.12, fontSize: 7.2, bold: true, color: C.muted });
    addText(slide, `Module: ${module}`, { x: 0.92, y: 0.62, w: 5.0, h: 0.14, fontSize: 8.4, bold: true, color: accent });
    addText(slide, String(page).padStart(2, "0"), { x: 12.16, y: 6.9, w: 0.38, h: 0.12, fontSize: 7.6, bold: true, color: C.muted, align: "right" });
  }

  function title(slide, text, subtitle) {
    const size = text.length > 64 ? 23 : text.length > 50 ? 25 : 27.5;
    addText(slide, text, { x: 0.92, y: 1.08, w: 9.95, h: 0.68, fontFace: "Georgia", fontSize: size, bold: true, color: C.navy });
    addText(slide, subtitle, { x: 0.94, y: 1.86, w: 9.9, h: 0.24, fontSize: 10.8, color: C.text });
  }

  function card(slide, x, y, w, h, head, body, accent, opts = {}) {
    slide.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.04, fill: { color: opts.fill || C.white }, line: { color: accent, width: 1 } });
    slide.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h, fill: { color: accent }, line: { color: accent } });
    addText(slide, head, { x: x + 0.22, y: y + 0.16, w: w - 0.35, h: 0.22, fontFace: "Georgia", fontSize: opts.headSize || 13, bold: true, color: C.navy });
    addText(slide, body, { x: x + 0.22, y: y + 0.52, w: w - 0.36, h: h - 0.58, fontSize: opts.bodySize || 8.8, color: C.text });
  }

  function table(slide, x, y, headers, rows, widths, accent = C.navy, rowH = 0.48) {
    let cx = x;
    headers.forEach((h, i) => {
      slide.addShape(pptx.ShapeType.rect, { x: cx, y, w: widths[i], h: 0.38, fill: { color: accent }, line: { color: accent } });
      addText(slide, h, { x: cx + 0.1, y: y + 0.12, w: widths[i] - 0.18, h: 0.09, fontSize: 7.4, bold: true, color: C.white });
      cx += widths[i];
    });
    rows.forEach((row, r) => {
      cx = x;
      row.forEach((cell, c) => {
        slide.addShape(pptx.ShapeType.rect, { x: cx, y: y + 0.38 + r * rowH, w: widths[c], h: rowH, fill: { color: r % 2 ? C.white : C.light }, line: { color: C.gray, width: 0.35 } });
        addText(slide, cell, { x: cx + 0.1, y: y + 0.55 + r * rowH, w: widths[c] - 0.18, h: 0.1, fontSize: c === 0 ? 7.6 : 7.1, bold: c === 0, color: c === 0 ? C.navy : C.text });
        cx += widths[c];
      });
    });
  }

  function bulletList(slide, x, y, items, opts = {}) {
    items.forEach((item, i) => {
      const yy = y + i * (opts.gap || 0.42);
      slide.addShape(pptx.ShapeType.ellipse, { x, y: yy + 0.04, w: 0.12, h: 0.12, fill: { color: opts.accent || C.orange }, line: { color: opts.accent || C.orange } });
      addText(slide, item, { x: x + 0.26, y: yy, w: opts.w || 8.8, h: 0.22, fontSize: opts.fontSize || 9.8, color: opts.color || C.text });
    });
  }

  function addSlide(module, t, sub, draw) {
    const slide = pptx.addSlide();
    const idx = pptx._slides.length;
    const accent = idx % 2 ? C.orange : C.navy;
    brand(slide, idx, module, accent);
    title(slide, t, sub);
    draw(slide, accent);
  }

  addSlide("Session agenda", `${session.code} agenda: ${session.theme}`, session.goal, (slide, accent) => {
    const rows = session.rows.slice(0, 8).map((r) => [r[0], r[1], r[4]]);
    table(slide, 0.98, 2.32, ["Module", "Concept focus", "Mapped lab"], rows, [2.5, 5.0, 3.25], C.navy, rows.length > 7 ? 0.38 : 0.44);
    card(slide, 0.98, 6.05, 10.8, 0.62, "Session outcome", `By the end of this session, analysts can explain ${session.theme.toLowerCase()} concepts, identify their evidence sources, and complete the mapped practicals.`, accent, { bodySize: 8.5 });
  });

  addSlide("Opening scenario", `Opening scenario: ${session.theme}`, `Start with an analyst question that makes the session practical from minute one.`, (slide) => {
    card(slide, 0.98, 2.45, 3.35, 1.2, "Observe", `A realistic alert or artifact appears from the ${session.theme.toLowerCase()} domain.`, C.orange);
    card(slide, 4.65, 2.45, 3.35, 1.2, "Interpret", "The analyst separates observable evidence from assumptions and tool labels.", C.navy);
    card(slide, 8.32, 2.45, 3.35, 1.2, "Act", "The analyst chooses the next evidence source and documents a defensible conclusion.", C.orange);
    bulletList(slide, 1.05, 4.65, ["Use the curriculum row as the source of truth.", "Connect every concept to a VM task, log source, or simulated lab.", "Prefer precise evidence language over dramatic labels."], { w: 9.6, gap: 0.45, accent: C.navy });
  });

  session.rows.forEach((row) => {
    const [topic, theory, duration, vm, lab] = row.map((x) => cleanVisible(x, session.stack));
    const [detailHead, detailBody] = topicDetails(row);
    addSlide(topic, topic, `${duration} | ${theory}`, (slide) => {
      card(slide, 0.98, 2.42, 3.45, 1.2, "Core idea", theory, C.orange);
      card(slide, 4.76, 2.42, 3.25, 1.2, detailHead, detailBody, C.navy);
      card(slide, 8.34, 2.42, 3.25, 1.2, "Evidence source", vm, C.orange);
      const labs = splitLabs(lab);
      table(slide, 0.98, 4.35, ["Mapped lab / challenge", "Why it matters"], labs.length ? labs.map((x) => [x, `Reinforces ${topic} through practical evidence review.`]) : [["NA", "Concept or live practical without separate simulated lab ID."]], [5.15, 5.65], C.navy, 0.42);
    });

    addSlide(topic, `Practice map: ${topic}`, `Use the lab to convert the concept into observable evidence.`, (slide, accent) => {
      card(slide, 0.98, 2.38, 5.0, 1.25, "VM / tool activity", vm, accent);
      card(slide, 6.25, 2.38, 5.0, 1.25, "Mapped simulated lab", lab, C.navy);
      card(slide, 0.98, 4.18, 10.25, 0.9, "Expected analyst output", `A concise evidence note: what was observed, which field or artifact supports it, and what should be checked next.`, C.orange, { bodySize: 9.0 });
      bulletList(slide, 1.05, 5.48, [`Concept: ${topic}`, `Timebox: ${duration}`, "Decision: explain normal, suspicious, or inconclusive based on evidence."], { w: 9.8, gap: 0.34, fontSize: 8.8, accent: C.navy });
    });
  });

  addSlide("Lab index", `${session.code} mapped labs and practicals`, `All curriculum lab references for this session in one reviewable index.`, (slide) => {
    const rows = session.rows.map((r) => [r[0], r[3], r[4]]).slice(0, 10);
    table(slide, 0.98, 2.28, ["Module", "VM practical", "Simulated / mapped lab"], rows, [2.05, 4.1, 4.75], C.navy, rows.length > 8 ? 0.38 : 0.43);
  });

  addSlide("Quick recap / appendix", `Quick recap / appendix: ${session.theme}`, `The session is complete when analysts can explain the concept and the evidence it creates.`, (slide) => {
    const bullets = session.rows.slice(0, 7).map((r) => `${r[0]}: ${r[1]}`);
    bulletList(slide, 1.05, 2.55, bullets, { w: 10.0, gap: bullets.length > 6 ? 0.42 : 0.48, fontSize: 9.2, accent: C.orange });
  });

  const dest = filenameFor(session);
  return pptx.writeFile({ fileName: dest }).then(() => dest);
}

(async () => {
  const outputs = [];
  for (const session of curriculum) outputs.push(await createDeck(session));
  console.log(outputs.join("\n"));
})();
