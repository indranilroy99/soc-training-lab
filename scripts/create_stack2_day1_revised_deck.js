const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");

const root = path.resolve(__dirname, "..");
const outPptx = path.join(root, "decks", "S2D1_Networking_Fundamentals.pptx");
const logoPath = path.join(root, "public", "assets", "diaas-logo.png");
const logoData = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;

const pptx = new pptxgen();
pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
pptx.layout = "CUSTOM_WIDE";
pptx.author = "Diaas";
pptx.company = "Diaas";
pptx.subject = "Stack 2 Day 1 Networking Fundamentals";
pptx.title = "S2D1 Networking Fundamentals";
pptx.theme = { headFontFace: "Georgia", bodyFontFace: "Aptos", lang: "en-US" };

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

function addText(slide, text, opts = {}) {
  slide.addText(String(text), {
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
  slide.addShape(pptx.ShapeType.line, {
    x: 0.56, y: 0.86, w: 0, h: 5.92,
    line: { color: accent, width: 1.8 },
  });
  slide.addShape(pptx.ShapeType.line, {
    x: 0.56, y: 6.78, w: 11.98, h: 0,
    line: { color: accent, width: 0.8 },
  });
  slide.addImage({ data: logoData, x: 11.33, y: 0.33, w: 1.22, h: 0.67 });
  addText(slide, "S2D1 | Networking", {
    x: 0.92, y: 0.42, w: 1.85, h: 0.12,
    fontSize: 7.2, bold: true, color: C.muted,
  });
  addText(slide, `Module: ${module}`, {
    x: 0.92, y: 0.62, w: 4.8, h: 0.14,
    fontSize: 8.4, bold: true, color: accent,
  });
  addText(slide, String(page).padStart(2, "0"), {
    x: 12.16, y: 6.9, w: 0.38, h: 0.12,
    fontSize: 7.6, bold: true, color: C.muted, align: "right",
  });
}

function title(slide, text, subtitle) {
  const size = text.length > 60 ? 24.5 : text.length > 48 ? 26 : 28;
  addText(slide, text, {
    x: 0.92, y: 1.08, w: 9.95, h: 0.68,
    fontFace: "Georgia", fontSize: size, bold: true, color: C.navy,
  });
  if (subtitle) {
    addText(slide, subtitle, {
      x: 0.94, y: 1.86, w: 9.9, h: 0.24,
      fontSize: 11.2, color: C.text,
    });
  }
}

function card(slide, x, y, w, h, head, body, accent, opts = {}) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.04,
    fill: { color: opts.fill || C.white },
    line: { color: accent, width: 1.0 },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x, y, w: 0.07, h,
    fill: { color: accent }, line: { color: accent },
  });
  if (h < 0.85 && w > 6) {
    addText(slide, head, {
      x: x + 0.22, y: y + 0.22, w: 1.75, h: 0.16,
      fontFace: "Georgia", fontSize: opts.headSize || 12.6,
      bold: true, color: C.navy,
    });
    addText(slide, body, {
      x: x + 2.08, y: y + 0.25, w: w - 2.35, h: 0.14,
      fontSize: opts.bodySize || 8.6, color: C.text,
    });
    return;
  }
  addText(slide, head, {
    x: x + 0.22, y: y + 0.16, w: w - 0.35, h: 0.22,
    fontFace: "Georgia", fontSize: opts.headSize || 13.2,
    bold: true, color: C.navy,
  });
  addText(slide, body, {
    x: x + 0.22, y: y + 0.52, w: w - 0.36, h: h - 0.6,
    fontSize: opts.bodySize || 8.9, color: C.text,
  });
}

function pill(slide, x, y, text, accent) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w: 0.48, h: 0.28, rectRadius: 0.04,
    fill: { color: accent }, line: { color: accent },
  });
  addText(slide, text, {
    x, y: y + 0.08, w: 0.48, h: 0.08,
    fontSize: 7.6, bold: true, color: C.white, align: "center",
  });
}

function bulletList(slide, x, y, items, opts = {}) {
  items.forEach((item, i) => {
    const yy = y + i * (opts.gap || 0.42);
    slide.addShape(pptx.ShapeType.ellipse, {
      x, y: yy + 0.04, w: 0.12, h: 0.12,
      fill: { color: opts.accent || C.orange },
      line: { color: opts.accent || C.orange },
    });
    addText(slide, item, {
      x: x + 0.26, y: yy, w: opts.w || 8.8, h: opts.h || 0.24,
      fontSize: opts.fontSize || 10.2, color: opts.color || C.text,
    });
  });
}

function codeBlock(slide, x, y, w, h, lines) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.05,
    fill: { color: C.navyDark }, line: { color: C.navyDark },
  });
  lines.forEach((line, i) => {
    addText(slide, line, {
      x: x + 0.22, y: y + 0.22 + i * 0.28, w: w - 0.42, h: 0.12,
      fontFace: "Courier New", fontSize: 7.4,
      color: line.startsWith("#") ? "B7C3D8" : C.white,
    });
  });
}

function table(slide, x, y, headers, rows, widths, accent = C.navy, rowH = 0.5) {
  let cx = x;
  headers.forEach((h, i) => {
    slide.addShape(pptx.ShapeType.rect, {
      x: cx, y, w: widths[i], h: 0.38,
      fill: { color: accent }, line: { color: accent },
    });
    addText(slide, h, {
      x: cx + 0.1, y: y + 0.12, w: widths[i] - 0.18, h: 0.09,
      fontSize: 7.4, bold: true, color: C.white,
    });
    cx += widths[i];
  });
  rows.forEach((row, r) => {
    cx = x;
    row.forEach((cell, c) => {
      slide.addShape(pptx.ShapeType.rect, {
        x: cx, y: y + 0.38 + r * rowH, w: widths[c], h: rowH,
        fill: { color: r % 2 ? C.white : C.light },
        line: { color: C.gray, width: 0.35 },
      });
      addText(slide, cell, {
        x: cx + 0.1, y: y + 0.55 + r * rowH, w: widths[c] - 0.18, h: 0.11,
        fontSize: c === 0 ? 7.9 : 7.4,
        bold: c === 0, color: c === 0 ? C.navy : C.text,
      });
      cx += widths[c];
    });
  });
}

function flow(slide, items, y, accent = C.orange) {
  const x0 = 0.98;
  const w = 1.55;
  const gap = 0.35;
  items.forEach((item, i) => {
    const x = x0 + i * (w + gap);
    slide.addShape(pptx.ShapeType.roundRect, {
      x, y, w, h: 0.72, rectRadius: 0.04,
      fill: { color: i % 2 ? C.white : C.light },
      line: { color: i % 2 ? C.navy : accent, width: 1 },
    });
    addText(slide, item, {
      x: x + 0.08, y: y + 0.28, w: w - 0.16, h: 0.12,
      fontSize: 8.3, bold: true, color: i % 2 ? C.navy : accent, align: "center",
    });
    if (i < items.length - 1) {
      addText(slide, ">", {
        x: x + w + 0.1, y: y + 0.27, w: 0.16, h: 0.14,
        fontSize: 15, bold: true, color: accent, align: "center",
      });
    }
  });
}

function drawPractice(slide, slideDef, accent) {
  card(slide, 0.98, 2.35, 4.95, 1.2, "VM practical", slideDef.vm, accent);
  card(slide, 6.28, 2.35, 4.95, 1.2, "Mapped lab", slideDef.lab, C.navy);
  if (slideDef.extra) {
    card(slide, 0.98, 4.05, 10.25, 1.18, "Related real-world challenge", slideDef.extra, C.orange);
  }
  addText(slide, "Expected output", {
    x: 0.98, y: 5.77, w: 1.6, h: 0.18,
    fontFace: "Georgia", fontSize: 13.2, bold: true, color: C.navy,
  });
  addText(slide, slideDef.output, {
    x: 2.65, y: 5.79, w: 8.5, h: 0.18,
    fontSize: 9.2, color: C.text,
  });
}

const slides = [
  {
    type: "stackOverview",
    module: "Stack 2 baseline",
    title: "Stack 2 agenda: foundational technology competencies",
    subtitle: "Stack 2 establishes the technical foundation required for advanced investigation workflows in Stack 3.",
  },
  {
    type: "dayAgenda",
    module: "Day 1 route",
    title: "Day 1 agenda: networking fundamentals",
    subtitle: "Understand how data travels across a network and read basic network traffic.",
  },
  {
    type: "hook",
    module: "Networking fundamentals",
    title: "Every click becomes traffic before it becomes evidence",
    subtitle: "The first skill is to see the path: name, address, port, protocol, packet, log.",
  },
  {
    type: "vmFlow",
    module: "Lab environment",
    title: "Three VMs, one observable traffic path",
    subtitle: "Kali creates activity, Windows receives it, the monitoring VM captures and records what happened.",
  },
  {
    type: "cards",
    module: "What is a network",
    title: "What is a network?",
    subtitle: "A network exists so systems can find each other, choose a path, and exchange data.",
    cards: [
      ["Address", "Where is the destination? IP, subnet, gateway, and route."],
      ["Service", "What is being requested? Port, protocol, and application behavior."],
      ["Conversation", "Did both sides actually talk? Timing, flags, bytes, and responses."],
    ],
  },
  {
    type: "lanWan",
    module: "What is a network",
    title: "LAN, WAN, and Internet: scope changes meaning",
    subtitle: "The same connection can be normal or suspicious depending on where it happens.",
  },
  {
    type: "practice",
    module: "What is a network",
    title: "Practice map: network basics",
    subtitle: "Use the VM lab to turn LAN/WAN concepts into visible traffic.",
    vm: "Monitoring VM: run 'ip a' and 'ping' between all three VMs to observe live traffic.",
    lab: "S2-D1-L1 - What is a Network: LAN, WAN, and traffic patterns.",
    output: "A short note identifying source, destination, subnet, and whether the traffic is local or routed.",
  },
  {
    type: "layers",
    module: "TCP/IP model",
    title: "TCP/IP model: four layers, four questions",
    subtitle: "Use the model as an investigation map, not as memorised theory.",
  },
  {
    type: "handshake",
    module: "TCP/IP model",
    title: "TCP three-way handshake: how a connection starts",
    subtitle: "A completed handshake means both endpoints agreed to open a TCP conversation.",
  },
  {
    type: "packet",
    module: "TCP/IP model",
    title: "Packet anatomy: where the evidence lives",
    subtitle: "A packet carries addressing, service choice, connection state, and sometimes payload.",
  },
  {
    type: "practice",
    module: "TCP/IP model",
    title: "Practice map: TCP/IP layers",
    subtitle: "Watch packets live, then classify what each field tells you.",
    vm: "Monitoring VM: run 'tcpdump -i eth0' and watch traffic between Kali and Windows in real time.",
    lab: "S2-D1-L2 - Network Concepts: OSI and TCP/IP layer classification.",
    output: "Classify sample observations into network access, internet, transport, or application layers.",
  },
  {
    type: "cards",
    module: "IP addresses & subnets",
    title: "IP addresses: identity, location, and limits",
    subtitle: "An IP address is a technical location clue, not proof of a person or intent.",
    cards: [
      ["Private", "Internal ranges such as 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16."],
      ["Public", "Internet-routable addresses that often need ISP, cloud, or owner context."],
      ["NAT", "Many internal systems can share one public address from the outside."],
    ],
  },
  {
    type: "cards",
    module: "IP addresses & subnets",
    title: "Subnets turn one event into a scope question",
    subtitle: "A subnet tells you what is nearby, reachable, and potentially affected.",
    cards: [
      ["Single host", "One machine has one observation. Start narrow."],
      ["Same subnet", "More hosts in the same range may share exposure or movement path."],
      ["Route boundary", "Different subnet means gateway, firewall, or route evidence may matter."],
    ],
  },
  {
    type: "practice",
    module: "IP addresses & subnets",
    title: "Practice map: addressing and NAT",
    subtitle: "Discover hosts, then explain the subnet and address type.",
    vm: "Kali VM: run 'nmap -sn 192.168.x.0/24' to discover VMs; watch logs on the monitoring VM.",
    lab: "S2-D1-L3 - IP Addressing: subnet calculation and NAT analysis.",
    output: "List discovered hosts, subnet range, likely gateway, and whether each address is private or public.",
  },
  {
    type: "portGroups",
    module: "Ports and protocols",
    title: "Ports and protocols: service clues before payload",
    subtitle: "Ports help form a hypothesis about what service is being accessed.",
  },
  {
    type: "portsTable",
    module: "Ports and protocols",
    title: "Core ports every baseline analyst should recognise",
    subtitle: "Know these cold enough to read logs without stopping every minute.",
  },
  {
    type: "practice",
    module: "Ports and protocols",
    title: "Practice map: service version scan",
    subtitle: "Match open ports to actual services and log evidence.",
    vm: "Kali VM: run 'nmap -sV VICTIM-IP' and match open ports to protocol evidence in Wazuh.",
    lab: "S2-D1-L4 - Port and Protocol Speed Round: 20 ports every analyst must know.",
    output: "For each open port: protocol, likely service, expected use, and one log field that confirms it.",
  },
  {
    type: "dnsFlow",
    module: "DNS",
    title: "DNS resolution: the lookup before the connection",
    subtitle: "DNS often appears before the traffic that matters, making it a powerful timeline clue.",
  },
  {
    type: "dnsAbuse",
    module: "DNS",
    title: "DNS abuse patterns: suspicious shapes",
    subtitle: "Do not name an attack from one query. Look for pattern, volume, and correlation.",
  },
  {
    type: "practice",
    module: "DNS",
    title: "Practice map: DNS anomaly indicators",
    subtitle: "Use DNS tools, then read the generated query evidence.",
    vm: "Kali VM: run 'dig' and 'nslookup' against the monitoring VM DNS; review Zeek dns.log.",
    lab: "S2-D1-L5 - DNS anomaly detection: tunneling indicators.",
    output: "Identify query name, record type, answer, source host, and why the pattern deserves review.",
  },
  {
    type: "httpCycle",
    module: "HTTP vs HTTPS",
    title: "HTTP request cycle: method, path, status, bytes",
    subtitle: "HTTP turns a web action into fields you can inspect and reason about.",
  },
  {
    type: "httpsVisibility",
    module: "HTTP vs HTTPS",
    title: "HTTPS encrypts payload, but metadata remains useful",
    subtitle: "Encryption changes visibility; it does not erase timing, destination, volume, or certificate clues.",
  },
  {
    type: "practice",
    module: "HTTP vs HTTPS",
    title: "Practice map: HTTP and HTTPS evidence",
    subtitle: "Compare clear request headers with encrypted-session metadata.",
    vm: "Monitoring VM: run 'curl -v http://VICTIM-IP' and compare visible HTTP fields with HTTPS certificate warnings.",
    lab: "S2-D1-L6 - HTTP request analysis; ADD-LAB-007 - HTTP log analysis with malicious user-agents.",
    output: "Separate visible fields, hidden fields, status code, method, user-agent, and one anomaly candidate.",
  },
  {
    type: "controls",
    module: "Firewalls, Proxies, VPNs",
    title: "Firewalls, proxies, and VPNs: control points become evidence points",
    subtitle: "These systems explain what was allowed, denied, routed, authenticated, or tunneled.",
  },
  {
    type: "firewallFields",
    module: "Firewalls, Proxies, VPNs",
    title: "Firewall log anatomy: permitted versus blocked traffic",
    subtitle: "A blocked event matters; an allowed unexpected event may matter more.",
  },
  {
    type: "practice",
    module: "Firewalls, Proxies, VPNs",
    title: "Practice map: rule and tunnel evidence",
    subtitle: "Compare blocked and permitted traffic, then explain what changed.",
    vm: "Kali VM: run a blocked-port scan and compare it with an open-port scan in firewall and alert logs.",
    lab: "S2-D1-L7 - Firewall rule analysis: permitted versus blocked traffic.",
    output: "Document source, destination, port, rule/action, and whether the path is direct, proxied, or tunneled.",
  },
  {
    type: "attackPattern",
    module: "Network attack types",
    title: "Network attack types: recognise evidence patterns",
    subtitle: "Start from observable behaviour: many ports, changed names, strange replies, or extreme volume.",
  },
  {
    type: "scanEvidence",
    module: "Network attack types",
    title: "Port scanning evidence: what changes in logs",
    subtitle: "Scanning is visible because the conversation pattern is unnatural.",
  },
  {
    type: "localAttacks",
    module: "Network attack types",
    title: "MITM, ARP poisoning, and DNS spoofing: local evidence",
    subtitle: "Some attacks change trust relationships before the application traffic is visible.",
  },
  {
    type: "ddosEvidence",
    module: "Network attack types",
    title: "DDoS evidence: volume, distribution, service impact",
    subtitle: "Separate flood volume, application pressure, and amplification behaviour.",
  },
  {
    type: "practice",
    module: "Network attack types",
    title: "Practice map: attack-pattern labs",
    subtitle: "Use scan output and logs to classify the pattern, not just the tool name.",
    vm: "Kali VM: run an SYN scan against the victim host; review alert and traffic logs for pattern evidence.",
    lab: "S2-D1-L8 - Attack identification; S2-D1-L9 - masscan vs nmap signatures; ADD-LAB-032 - DDoS detection.",
    output: "Classify the pattern, list supporting evidence, and state what extra data would confirm the hypothesis.",
  },
  {
    type: "labOne",
    module: "Lab 1 - tcpdump live capture",
    title: "Lab 1: tcpdump live capture",
    subtitle: "Capture only the traffic needed to answer the question.",
  },
  {
    type: "answerQuality",
    module: "Lab 1 - tcpdump live capture",
    title: "Lab 1 answer quality: from command output to evidence note",
    subtitle: "The deliverable is a precise observation, not a terminal screenshot.",
    weak: "I ran tcpdump and saw packets.",
    good: "Kali sent TCP traffic to Windows on port 445 during the capture window.",
    strong: "During the scan window, Kali initiated repeated TCP/445 connections to Windows; packet timing and destination port support SMB service probing.",
  },
  {
    type: "wiresharkLab",
    module: "Lab 2 - Wireshark PCAP analysis",
    title: "Lab 2: Wireshark PCAP analysis",
    subtitle: "Move from packet list to conversation, then from conversation to conclusion.",
  },
  {
    type: "answerQuality",
    module: "Lab 2 - Wireshark PCAP analysis",
    title: "Lab 2 answer quality: PCAP evidence note",
    subtitle: "A good answer separates observation, hypothesis, and confidence.",
    weak: "There is suspicious traffic in the PCAP.",
    good: "One host repeatedly connects to a file-sharing port and receives resets.",
    strong: "The PCAP shows repeated connection attempts from one source to TCP/445 on the victim host, with failed handshakes and narrow timing; this supports service probing with medium confidence.",
  },
  {
    type: "tiBasics",
    module: "Introduction to Threat Intelligence (basics)",
    title: "Threat intelligence basics: enrich evidence carefully",
    subtitle: "Threat intelligence helps explain what an indicator may mean, but it cannot replace evidence.",
  },
  {
    type: "pyramid",
    module: "Introduction to Threat Intelligence (basics)",
    title: "Pyramid of Pain: which indicators survive change?",
    subtitle: "The higher the indicator, the harder it is for an adversary to change without altering behaviour.",
  },
  {
    type: "practice",
    module: "Introduction to Threat Intelligence (basics)",
    title: "Practice map: indicator classification",
    subtitle: "Classify the indicator before using it in a conclusion.",
    vm: "Web exercise: classify IPs, domains, hashes, and behaviours using the Pyramid of Pain.",
    lab: "ADD-LAB-002 - Advanced persistent threat scenario; ADD-LAB-035 - Supply chain attack scenario.",
    output: "For each indicator: type, reliability, limitation, and what local evidence should confirm it.",
  },
  {
    type: "labIndex",
    module: "S2D1 lab index",
    title: "Day 1 VM practicals and simulated labs",
    subtitle: "The Day 1 lab set is mapped to every curriculum module and consolidated into one hands-on flow.",
  },
  {
    type: "recap",
    module: "Quick recap / appendix",
    title: "Quick recap / appendix: networking fundamentals",
    subtitle: "Network fundamentals become useful when they help explain real evidence.",
  },
];

function draw(slideDef, idx) {
  const slide = pptx.addSlide();
  const accent = idx % 2 ? C.navy : C.orange;
  brand(slide, idx + 1, slideDef.module, accent);
  title(slide, slideDef.title, slideDef.subtitle);

  switch (slideDef.type) {
    case "stackOverview":
      card(slide, 0.98, 2.48, 3.4, 1.3, "Foundation scope", "Network, Windows, Linux, cloud, virtualisation, scripting, and log-format fundamentals.", C.orange);
      card(slide, 4.75, 2.48, 3.4, 1.3, "Progression", "Stack 3 builds on these systems with deeper investigation scenarios and faster practical work.", C.navy);
      card(slide, 8.52, 2.48, 3.4, 1.3, "Lab density", "51 mapped simulated and real-world lab challenges across Stack 2, plus live VM practicals.", C.orange);
      card(slide, 0.98, 4.38, 10.95, 1.14, "Stack 2 outcome", "By the end of Stack 2, analysts should be able to read technical evidence from network traffic, endpoints, cloud activity, and logs before using advanced tooling.", C.navy, { bodySize: 9.5 });
      break;
    case "dayAgenda":
      table(slide, 0.98, 2.38, ["Module", "Core skill", "Practice"], [
        ["Network basics", "LAN/WAN, addressing, subnet scope", "S2-D1-L1, L3"],
        ["Traffic model", "TCP/IP layers, handshake, packet fields", "S2-D1-L2"],
        ["Services", "Ports, protocols, DNS, HTTP/S", "S2-D1-L4 to L6, ADD-LAB-007"],
        ["Controls + attacks", "Firewalls, proxies, VPNs, scan and flood patterns", "S2-D1-L7 to L9, ADD-LAB-032"],
        ["Hands-on + TI", "tcpdump, Wireshark, indicator basics", "S2-D1-L10, ADD-LAB-002, ADD-LAB-035"],
      ], [2.2, 4.4, 4.3], C.navy, 0.47);
      card(slide, 0.98, 5.78, 10.9, 0.62, "Day 1 lab count", "14 mapped simulated / real-world lab challenges plus live VM tasks across Kali, Windows, and the monitoring VM.", C.orange);
      break;
    case "hook":
      flow(slide, ["User action", "DNS", "TCP", "HTTP/S", "Log", "Evidence"], 2.65, C.orange);
      card(slide, 0.98, 4.2, 5.15, 1.25, "Ask first", "What can be inferred before naming an attack? Source, destination, service, timing, and volume.", C.navy);
      card(slide, 6.48, 4.2, 5.15, 1.25, "Then prove", "Which packet fields or logs support that inference? If evidence is missing, state what must be checked next.", C.orange);
      break;
    case "vmFlow":
      card(slide, 1.05, 2.65, 2.5, 1.02, "Kali VM", "Generates scans, DNS queries, web requests, and probes.", C.orange);
      addText(slide, ">", { x: 3.85, y: 3.06, w: 0.2, h: 0.14, fontSize: 18, bold: true, color: C.orange });
      card(slide, 4.25, 2.65, 2.5, 1.02, "Windows VM", "Acts as the target service host for controlled traffic.", C.navy);
      addText(slide, ">", { x: 7.05, y: 3.06, w: 0.2, h: 0.14, fontSize: 18, bold: true, color: C.orange });
      card(slide, 7.45, 2.65, 2.9, 1.02, "Monitoring VM", "Captures packets and stores logs for review.", C.orange);
      card(slide, 1.05, 4.7, 9.3, 0.78, "Baseline habit", "Every practical should answer: where was the traffic generated, where did it go, which service was touched, and which evidence source observed it?", C.navy);
      break;
    case "cards":
      slideDef.cards.forEach((c, i) => card(slide, 0.98 + i * 3.55, 2.62, 3.15, 1.34, c[0], c[1], i % 2 ? C.navy : C.orange));
      break;
    case "lanWan":
      table(slide, 0.98, 2.5, ["Scope", "Plain meaning", "Evidence question"], [
        ["LAN", "Same local environment", "Is this east-west movement or normal local service use?"],
        ["WAN", "Site-to-site or branch path", "Which route, VPN, or gateway carried it?"],
        ["Internet", "External destination or exposure", "Is the destination expected, trusted, and reachable?"],
      ], [1.55, 3.3, 5.95], C.orange, 0.62);
      card(slide, 0.98, 5.15, 10.8, 0.74, "Analogy", "A post office can move letters locally, between cities, or internationally. The address format matters, but the route and delivery records matter too.", C.navy);
      break;
    case "layers":
      table(slide, 0.98, 2.42, ["TCP/IP layer", "What it explains", "Evidence examples"], [
        ["Application", "What service or user action happened", "HTTP method, DNS query, SMB path"],
        ["Transport", "Which conversation and port", "TCP/UDP, source port, destination port, flags"],
        ["Internet", "Who talked to whom across networks", "Source IP, destination IP, TTL"],
        ["Network access", "Local delivery on the link", "MAC address, ARP, interface"],
      ], [2.25, 4.1, 4.45], C.navy, 0.58);
      break;
    case "handshake":
      flow(slide, ["Client SYN", "Server SYN-ACK", "Client ACK", "Session open"], 2.55, C.navy);
      card(slide, 0.98, 4.2, 3.25, 1.1, "Normal open", "SYN, SYN-ACK, ACK completes and data can begin.", C.green);
      card(slide, 4.48, 4.2, 3.25, 1.1, "Refused", "RST or no response can mean closed port, firewall, or unavailable service.", C.orange);
      card(slide, 7.98, 4.2, 3.25, 1.1, "Scan clue", "Many SYNs across ports or hosts with few completions is a pattern to investigate.", C.navy);
      break;
    case "packet":
      flow(slide, ["Ethernet", "IP", "TCP / UDP", "Application data"], 2.62, C.orange);
      table(slide, 0.98, 4.25, ["Field", "What it helps answer"], [
        ["Source / destination IP", "Which systems are communicating?"],
        ["Source / destination port", "Which service is involved?"],
        ["Flags", "Did the connection start, fail, reset, or close?"],
      ], [3.0, 7.0], C.navy, 0.46);
      break;
    case "portGroups":
      card(slide, 0.98, 2.48, 2.55, 1.08, "Web", "80, 443: browsing, APIs, admin panels.", C.orange);
      card(slide, 3.85, 2.48, 2.55, 1.08, "Remote access", "22, 3389: SSH, RDP, administration.", C.navy);
      card(slide, 6.72, 2.48, 2.55, 1.08, "Identity", "88, 389, 636: Kerberos and directory services.", C.orange);
      card(slide, 9.59, 2.48, 2.55, 1.08, "File sharing", "445, 139: SMB and Windows file access.", C.navy);
      card(slide, 0.98, 4.42, 10.8, 0.84, "Key idea", "A port does not prove intent. It tells you which service hypothesis to test next.", C.orange);
      break;
    case "portsTable":
      table(slide, 0.98, 2.34, ["Group", "Ports", "Baseline interpretation"], [
        ["Web", "80, 443, 8080, 8443", "Web apps, APIs, proxies, admin portals"],
        ["Remote access", "22, 3389, 5985", "SSH, RDP, Windows remote management"],
        ["Identity", "53, 88, 389, 636", "DNS, Kerberos, LDAP"],
        ["File sharing", "139, 445, 2049", "SMB, NetBIOS, NFS"],
        ["Mail / database", "25, 110, 143, 3306, 5432", "Mail flow and database services"],
      ], [2.0, 3.5, 5.3], C.orange, 0.46);
      break;
    case "dnsFlow":
      flow(slide, ["Client", "Resolver", "Root/TLD", "Authoritative", "Answer"], 2.6, C.orange);
      card(slide, 0.98, 4.18, 3.2, 1.0, "Query", "Name requested, type, source, and timestamp.", C.navy);
      card(slide, 4.45, 4.18, 3.2, 1.0, "Answer", "Resolved IP, TTL, status, and response size.", C.orange);
      card(slide, 7.92, 4.18, 3.2, 1.0, "Pattern", "Frequency, name shape, domain age, and repetition.", C.navy);
      break;
    case "dnsAbuse":
      card(slide, 0.98, 2.55, 2.65, 1.08, "Command lookup", "Rare domain contacted before suspicious traffic.", C.orange);
      card(slide, 3.94, 2.55, 2.65, 1.08, "Staging", "Many related domains or changing answers.", C.navy);
      card(slide, 6.9, 2.55, 2.65, 1.08, "Data movement", "Long labels, high volume, repeated pattern.", C.orange);
      card(slide, 0.98, 4.5, 8.9, 0.82, "Correlation rule", "Check endpoint process, proxy/firewall volume, and timing before deciding what the DNS pattern means.", C.navy);
      break;
    case "httpCycle":
      flow(slide, ["Client", "Method", "Path", "Server", "Status"], 2.55, C.orange);
      table(slide, 0.98, 4.1, ["Field", "Example", "Meaning"], [
        ["Method", "GET / POST / PUT", "Action requested"],
        ["Status", "200 / 301 / 403 / 500", "Outcome"],
        ["Bytes", "request and response size", "Volume clue"],
      ], [2.1, 3.5, 4.7], C.navy, 0.46);
      break;
    case "httpsVisibility":
      card(slide, 0.98, 2.55, 3.15, 1.16, "Still visible", "Destination IP, port, timing, volume, DNS, and certificate metadata.", C.navy);
      card(slide, 4.48, 2.55, 3.15, 1.16, "Sometimes visible", "SNI, proxy category, user identity, and approved inspection metadata.", C.orange);
      card(slide, 7.98, 2.55, 3.15, 1.16, "Usually hidden", "Full payload and exact page content without approved decryption.", C.navy);
      card(slide, 0.98, 4.7, 10.2, 0.76, "Practical habit", "When payload is hidden, lean on DNS, destination reputation, certificate, timing, byte volume, and endpoint context.", C.orange);
      break;
    case "controls":
      table(slide, 0.98, 2.46, ["Control", "Baseline purpose", "Evidence created"], [
        ["Firewall", "Permit or deny connections", "Action, rule, source, destination, port"],
        ["Proxy", "Mediate web requests", "URL, method, user, category, user-agent"],
        ["VPN", "Create remote tunnel", "User, source IP, login time, assigned IP"],
        ["Reverse proxy", "Protect inbound apps", "Client IP, host, path, response code"],
      ], [1.8, 3.6, 5.2], C.orange, 0.54);
      break;
    case "firewallFields":
      codeBlock(slide, 0.98, 2.55, 5.6, 1.65, [
        "time=10:04:33 action=allow src=10.0.2.15",
        "dst=10.0.2.22 dport=445 proto=tcp",
        "rule=internal_smb bytes_out=1120 bytes_in=904",
      ]);
      bulletList(slide, 7.0, 2.65, [
        "Direction: inbound, outbound, or internal?",
        "Action: allow, deny, reset, or drop?",
        "Rule: expected policy or exception?",
        "Volume: tiny probe or meaningful transfer?",
      ], { gap: 0.48, w: 4.1, accent: C.orange });
      break;
    case "attackPattern":
      card(slide, 0.98, 2.5, 2.5, 1.04, "Port scan", "Many ports or hosts touched quickly.", C.orange);
      card(slide, 3.78, 2.5, 2.5, 1.04, "MITM", "Traffic path or certificate trust changes.", C.navy);
      card(slide, 6.58, 2.5, 2.5, 1.04, "DNS spoofing", "Name resolves to an unexpected answer.", C.orange);
      card(slide, 9.38, 2.5, 2.5, 1.04, "DDoS", "Many sources or requests overwhelm service.", C.navy);
      card(slide, 0.98, 4.58, 10.8, 0.72, "Baseline habit", "Describe the traffic pattern first. Only then decide which attack type best fits the evidence.", C.orange);
      break;
    case "scanEvidence":
      table(slide, 0.98, 2.52, ["Evidence", "Scan-like", "Normal-like"], [
        ["Destination ports", "Many ports in a short window", "Few expected service ports"],
        ["Destination hosts", "Many hosts in the same range", "Known business endpoints"],
        ["Handshake", "Many SYNs, few completions", "Completed sessions"],
        ["Timing", "Burst pattern", "Human or application rhythm"],
      ], [2.35, 3.8, 3.8], C.navy, 0.52);
      break;
    case "localAttacks":
      card(slide, 0.98, 2.55, 3.2, 1.1, "MITM clue", "Traffic appears to pass through an unexpected host.", C.orange);
      card(slide, 4.48, 2.55, 3.2, 1.1, "ARP clue", "Gateway IP maps to a different MAC address.", C.navy);
      card(slide, 7.98, 2.55, 3.2, 1.1, "DNS clue", "Known name resolves to an unexpected IP.", C.orange);
      card(slide, 0.98, 4.6, 10.2, 0.78, "Verification", "Use endpoint network settings, packet capture, DNS logs, and gateway observations before making a conclusion.", C.navy);
      break;
    case "ddosEvidence":
      card(slide, 0.98, 2.55, 3.15, 1.1, "Volumetric", "Huge traffic volume overwhelms bandwidth or network controls.", C.orange);
      card(slide, 4.48, 2.55, 3.15, 1.1, "Application flood", "Requests target expensive paths or operations.", C.navy);
      card(slide, 7.98, 2.55, 3.15, 1.1, "Amplification", "Reflected traffic increases impact from small requests.", C.orange);
      bulletList(slide, 1.1, 4.72, [
        "Evidence: request rate, byte volume, source distribution, blocked/allowed actions.",
        "Impact: availability change, error rate, latency, or resource exhaustion.",
      ], { gap: 0.5, w: 9.8, accent: C.navy });
      break;
    case "labOne":
      codeBlock(slide, 0.98, 2.5, 5.9, 1.72, [
        "# Monitoring VM",
        "ip a",
        "ping WINDOWS-IP",
        "sudo tcpdump -i eth0 host WINDOWS-IP and port 445 -nn",
      ]);
      bulletList(slide, 7.18, 2.6, [
        "Goal: capture SMB probe traffic from Kali to Windows.",
        "Observe: source, destination, port, flags, timestamp.",
        "Deliver: one evidence note with packet reference.",
      ], { gap: 0.52, w: 4.1, accent: C.orange });
      card(slide, 0.98, 5.05, 10.2, 0.74, "Mapped lab", "S2-D1-L10 - Network Traffic Analysis.", C.navy);
      break;
    case "answerQuality":
      card(slide, 0.98, 2.5, 10.25, 0.82, "Weak", slideDef.weak, C.red);
      card(slide, 0.98, 3.72, 10.25, 0.82, "Good", slideDef.good, C.orange);
      card(slide, 0.98, 4.94, 10.25, 0.92, "Strong", slideDef.strong, C.green);
      break;
    case "wiresharkLab":
      card(slide, 0.98, 2.48, 2.35, 1.0, "1. Filter", "ip.addr, tcp.port, dns, http, frame.time.", C.orange);
      card(slide, 3.62, 2.48, 2.35, 1.0, "2. Sort", "Find unusual talkers, ports, bytes, times.", C.navy);
      card(slide, 6.26, 2.48, 2.35, 1.0, "3. Follow", "Follow TCP stream only when safe and relevant.", C.orange);
      card(slide, 8.9, 2.48, 2.35, 1.0, "4. Conclude", "Write source, destination, protocol, timing, clue, and confidence.", C.navy);
      codeBlock(slide, 1, 4.72, 10.2, 0.8, ["Useful display filters: ip.addr == 10.0.2.15 | tcp.port == 445 | dns.qry.name contains \"example\" | http.request.method == POST"]);
      break;
    case "tiBasics":
      card(slide, 0.98, 2.52, 3.2, 1.12, "Indicator", "A technical clue: IP, domain, hash, URL, certificate, or behaviour.", C.orange);
      card(slide, 4.48, 2.52, 3.2, 1.12, "Context", "Why the clue matters: source, campaign, prevalence, age, and confidence.", C.navy);
      card(slide, 7.98, 2.52, 3.2, 1.12, "Limitation", "Indicators can be reused, shared, stale, or misleading without local evidence.", C.orange);
      table(slide, 0.98, 4.35, ["IOC type", "Value", "Caution"], [
        ["IP", "Fast enrichment", "Can be NATed, shared, or reused"],
        ["Domain", "Infrastructure clue", "Can be parked or compromised"],
        ["Hash", "Strong file identity", "Small file change alters hash"],
      ], [1.8, 3.4, 5.2], C.navy, 0.42);
      break;
    case "pyramid":
      flow(slide, ["Hash", "IP", "Domain", "Network artifact", "Behaviour"], 2.6, C.orange);
      card(slide, 0.98, 4.25, 4.7, 0.9, "Lower levels", "Fast to block and enrich, but often easy for an adversary to change.", C.navy);
      card(slide, 6.1, 4.25, 4.7, 0.9, "Higher levels", "Harder to change because they describe behaviour and technique.", C.orange);
      break;
    case "labIndex":
      table(slide, 0.98, 2.25, ["Module", "VM practical", "Simulated / real-world lab titles"], [
        ["Network basics", "ip a, ping between VMs", "S2-D1-L1"],
        ["TCP/IP", "tcpdump live traffic", "S2-D1-L2"],
        ["Addressing", "nmap subnet discovery", "S2-D1-L3"],
        ["Ports", "nmap service scan", "S2-D1-L4"],
        ["DNS", "dig, nslookup, dns.log", "S2-D1-L5"],
        ["HTTP/S", "curl headers and cert warning", "S2-D1-L6, ADD-LAB-007"],
        ["Controls", "blocked/open scan comparison", "S2-D1-L7"],
        ["Attacks + TI", "scan, PCAP, indicator exercises", "S2-D1-L8, L9, L10, ADD-LAB-032, ADD-LAB-002, ADD-LAB-035"],
      ], [1.75, 3.2, 5.85], C.navy, 0.38);
      break;
    case "recap":
      bulletList(slide, 1.05, 2.56, [
        "Networks move data by address, route, port, protocol, and conversation state.",
        "TCP handshakes and packet fields explain whether a connection started, failed, or reset.",
        "DNS and HTTP/S create high-value timeline clues.",
        "Firewalls, proxies, and VPNs are both controls and evidence sources.",
        "Day 1 practicals convert raw traffic into short, defensible evidence notes.",
      ], { gap: 0.48, w: 9.9, accent: C.orange });
      break;
    case "practice":
      drawPractice(slide, slideDef, accent);
      break;
    default:
      card(slide, 0.98, 2.55, 10.2, 1.0, "Content", "Slide content pending.", C.orange);
  }
}

slides.forEach(draw);

pptx.writeFile({ fileName: outPptx }).catch((err) => {
  console.error(err);
  process.exit(1);
});
