const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const samplesDir = path.join(root, "samples");
const renderedDir = path.join(samplesDir, "rendered", "stack2-day1-sample");
fs.mkdirSync(renderedDir, { recursive: true });

const C = {
  navy: "254482",
  navyDark: "17305F",
  orange: "F99602",
  white: "FFFFFF",
  light: "F7F7F7",
  gray: "E3E3E3",
  text: "2F343B",
  muted: "6B7280",
  green: "1F8A5B",
  red: "B42318",
};

const logoPath = path.join(root, "public", "assets", "diaas-logo.png");
const logoData = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
const outPptx = path.join(samplesDir, "stack2_day1_networking_fundamentals_sample.pptx");

const pptx = new pptxgen();
pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
pptx.layout = "CUSTOM_WIDE";
pptx.author = "Codex";
pptx.company = "Diaas";
pptx.title = "Stack 2 Day 1 - Networking Fundamentals Sample";
pptx.subject = "SOC Bootcamp sample session slides";
pptx.theme = { headFontFace: "Georgia", bodyFontFace: "Aptos", lang: "en-US" };
pptx.margin = 0;

const slides = [
  {
    title: "A breach is just packets becoming evidence.",
    kicker: "S2D1 / NETWORKING",
    subtitle: "Networking fundamentals for SOC analysts",
    note: "Open with a challenge: the students do not need to become network engineers today. They need to become people who can convert raw traffic into defensible evidence.",
    type: "hook",
  },
  {
    title: "In the first 5 minutes, earn the room.",
    subtitle: "This session is not about memorising layers. It is about seeing intent inside traffic.",
    type: "promise",
    note: "Set the expectation that the lecture will constantly answer: what happened, where did it happen, why does it matter, and what evidence proves it.",
  },
  {
    title: "How data actually travels",
    subtitle: "From a user action to a packet trail a SOC can investigate.",
    type: "journey",
    note: "Use this to replace abstract networking with a story. Every click creates a chain of observations across endpoint, DNS, proxy, firewall, Zeek, Suricata, and SIEM.",
  },
  {
    title: "TCP/IP: the analyst view",
    subtitle: "Each layer answers a different investigation question.",
    type: "stack",
    note: "Keep OSI light. Students should leave knowing which layer helps answer which question, not reciting seven layers.",
  },
  {
    title: "IP addresses: identity, neighbourhood, translation",
    subtitle: "A SOC analyst reads IPs to understand scope, ownership, and movement.",
    type: "ip",
    note: "Emphasize private versus public ranges, NAT ambiguity, and why subnet awareness prevents bad conclusions during triage.",
  },
  {
    title: "Ports reveal intent before payload does",
    subtitle: "A port is not proof, but it is a powerful hypothesis generator.",
    type: "ports",
    note: "Make this feel like pattern recognition. Port 445 plus lateral source plus odd time is a story. Port 443 alone is not enough.",
  },
  {
    title: "DNS and HTTP leave early clues",
    subtitle: "Two log sources can often expose command, control, staging, and exfiltration.",
    type: "dnshttp",
    note: "Teach the habit of asking structured questions: who asked, what name, how often, what method, what status, what user-agent, what volume.",
  },
  {
    title: "Four traffic patterns every analyst must recognise",
    subtitle: "Scanning, beaconing, tunneling, and flood patterns look different in evidence.",
    type: "patterns",
    note: "This slide is the bridge from fundamentals to security monitoring. Avoid exploit detail; focus on observable behavior.",
  },
  {
    title: "Live Lab: tcpdump as a truth serum",
    subtitle: "Capture only the traffic that answers your question.",
    type: "tcpdump",
    note: "This lab should feel disciplined. Students define the question before the filter, then capture evidence, then explain what they saw.",
  },
  {
    title: "PCAP investigation: turn packets into 5W+H",
    subtitle: "The goal is not to find packets. The goal is to write a clear analyst conclusion.",
    type: "pcap",
    note: "Close by previewing the actual deliverable. The output is a short, evidence-backed incident narrative, not screenshots.",
  },
];

function hex(c) {
  return c.startsWith("#") ? c : `#${c}`;
}

function addText(slide, text, opts) {
  slide.addText(text, {
    fontFace: opts.fontFace || "Aptos",
    fontSize: opts.fontSize || 12,
    color: opts.color || C.text,
    margin: opts.margin ?? 0,
    fit: opts.fit || "shrink",
    breakLine: false,
    ...opts,
  });
}

function addBrand(slide, n, opts = {}) {
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.line, { x: 0.58, y: 0.72, w: 0, h: 6.02, line: { color: opts.rail || C.orange, width: 2.2 } });
  slide.addShape(pptx.ShapeType.line, { x: 0.58, y: 6.74, w: 11.92, h: 0, line: { color: opts.rail || C.orange, width: 1.0 } });
  slide.addImage({ path: logoPath, x: 11.35, y: 0.34, w: 1.24, h: 0.68 });
  addText(slide, String(n).padStart(2, "0"), {
    x: 12.18, y: 6.88, w: 0.36, h: 0.14, fontSize: 7.8, bold: true, color: C.muted, align: "right",
  });
}

function label(slide, text, x, y, color = C.orange) {
  const w = text.length > 12 ? 1.75 : 0.72;
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h: 0.34, rectRadius: 0.04, fill: { color }, line: { color },
  });
  addText(slide, text, { x, y: y + 0.09, w, h: 0.1, fontSize: 7.2, bold: true, color: C.white, align: "center" });
}

function sessionTags(slide, x, y, color = C.orange) {
  label(slide, "S2D1", x, y, color);
  slide.addShape(pptx.ShapeType.roundRect, {
    x: x + 0.84, y, w: 1.22, h: 0.34, rectRadius: 0.04,
    fill: { color: C.white },
    line: { color, width: 1 },
  });
  addText(slide, "Networking", {
    x: x + 0.84, y: y + 0.09, w: 1.22, h: 0.1,
    fontSize: 7.2, bold: true, color, align: "center",
  });
}

function title(slide, t, sub) {
  addText(slide, t, { x: 0.92, y: 1.22, w: 9.25, h: 0.78, fontFace: "Georgia", fontSize: 27.5, bold: true, color: C.navy });
  if (sub) addText(slide, sub, { x: 0.94, y: 2.08, w: 8.9, h: 0.28, fontSize: 11.6, color: C.text });
}

function addNotes(slide, text) {
  if (typeof slide.addNotes === "function") slide.addNotes(text);
}

function card(slide, x, y, w, h, head, body, accent = C.orange) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.04, fill: { color: C.white }, line: { color: accent, width: 1.1 },
  });
  slide.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h, fill: { color: accent }, line: { color: accent } });
  addText(slide, head, { x: x + 0.24, y: y + 0.22, w: w - 0.42, h: 0.22, fontFace: "Georgia", fontSize: 14.4, bold: true, color: C.navy });
  addText(slide, body, { x: x + 0.24, y: y + 0.62, w: w - 0.44, h: h - 0.72, fontSize: 9.3, color: C.text, fit: "shrink" });
}

function codeBlock(slide, x, y, w, h, lines) {
  slide.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.05, fill: { color: C.navyDark }, line: { color: C.navyDark } });
  lines.forEach((line, i) => {
    addText(slide, line, { x: x + 0.22, y: y + 0.26 + i * 0.34, w: w - 0.4, h: 0.16, fontFace: "Courier New", fontSize: 8.5, color: line.startsWith("#") ? "B7C3D8" : C.white });
  });
}

function drawDeckSlide(s, i) {
  const slide = pptx.addSlide();
  if (s.type === "hook") {
    addBrand(slide, i + 1);
    sessionTags(slide, 0.92, 0.74);
    addText(slide, s.title, { x: 0.92, y: 1.35, w: 8.25, h: 1.18, fontFace: "Georgia", fontSize: 36, bold: true, color: C.navy });
    addText(slide, s.subtitle, { x: 0.96, y: 2.74, w: 5.9, h: 0.32, fontSize: 13.5, bold: true, color: C.text });
    slide.addShape(pptx.ShapeType.roundRect, { x: 0.96, y: 3.56, w: 5.34, h: 1.84, rectRadius: 0.05, fill: { color: C.light }, line: { color: C.gray } });
    addText(slide, "10:02  DNS lookup to a rare domain\n10:03  HTTPS POST to unknown ASN\n10:04  SMB connection from the same host\n10:06  Wazuh alert: suspicious lateral movement", {
      x: 1.28, y: 3.9, w: 4.65, h: 0.96, fontFace: "Courier New", fontSize: 10.5, color: C.text,
    });
    slide.addShape(pptx.ShapeType.roundRect, { x: 7.2, y: 2.98, w: 4.42, h: 2.42, rectRadius: 0.05, fill: { color: C.navy }, line: { color: C.navy } });
    addText(slide, "The analyst advantage", { x: 7.55, y: 3.42, w: 2.7, h: 0.24, fontFace: "Georgia", fontSize: 18, bold: true, color: C.white });
    addText(slide, "If you can read network evidence, every alert becomes less mysterious.", { x: 7.58, y: 4.0, w: 3.55, h: 0.5, fontSize: 12, bold: true, color: "DDE6F8" });
    slide.addShape(pptx.ShapeType.roundRect, { x: 7.58, y: 4.78, w: 2.5, h: 0.34, rectRadius: 0.04, fill: { color: C.orange }, line: { color: C.orange } });
    addText(slide, "Today: traffic → evidence", { x: 7.58, y: 4.89, w: 2.5, h: 0.08, fontSize: 7.8, bold: true, color: C.white, align: "center" });
  } else {
    addBrand(slide, i + 1);
    sessionTags(slide, 0.92, 0.74, i % 2 ? C.navy : C.orange);
    title(slide, s.title, s.subtitle);
    if (s.type === "promise") {
      card(slide, 0.96, 2.7, 3.18, 1.28, "You will not memorise jargon", "You will learn what each network clue tells an analyst.", C.orange);
      card(slide, 4.42, 2.7, 3.18, 1.28, "You will build hypotheses", "Ports, DNS, HTTP, and flows become investigation leads.", C.navy);
      card(slide, 7.88, 2.7, 3.18, 1.28, "You will prove conclusions", "tcpdump and Wireshark become evidence collection tools.", C.orange);
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.96, y: 4.72, w: 10.1, h: 0.84, rectRadius: 0.04, fill: { color: C.light }, line: { color: C.gray } });
      addText(slide, "Opening question for the room: If all you know is src IP, dst IP, dst port, protocol, bytes, and time, what can you already infer?", {
        x: 1.24, y: 5.02, w: 9.4, h: 0.18, fontSize: 11, bold: true, color: C.navy,
      });
    }
    if (s.type === "journey") {
      const nodes = [["User click", 1.05, 3.08], ["DNS", 3.0, 3.08], ["NAT / Router", 4.88, 3.08], ["Web server", 7.12, 3.08], ["SOC tools", 9.48, 3.08]];
      nodes.forEach(([t, x, y], idx) => {
        slide.addShape(pptx.ShapeType.roundRect, { x, y, w: 1.34, h: 0.76, rectRadius: 0.04, fill: { color: idx === 4 ? C.navy : C.white }, line: { color: idx === 4 ? C.navy : C.orange, width: 1.2 } });
        addText(slide, t, { x: x + 0.1, y: y + 0.28, w: 1.14, h: 0.12, fontSize: 8.8, bold: true, color: idx === 4 ? C.white : C.navy, align: "center" });
        if (idx < nodes.length - 1) slide.addShape(pptx.ShapeType.chevron, { x: x + 1.48, y: y + 0.2, w: 0.32, h: 0.36, fill: { color: C.orange }, line: { color: C.orange } });
      });
      card(slide, 1.05, 4.7, 2.68, 0.82, "Question", "Who talked to whom?", C.navy);
      card(slide, 4.05, 4.7, 2.68, 0.82, "Evidence", "DNS, flow, proxy, packet, alert.", C.orange);
      card(slide, 7.05, 4.7, 2.68, 0.82, "Conclusion", "Normal, suspicious, or incident.", C.navy);
    }
    if (s.type === "stack") {
      const rows = [
        ["Application", "What did the user/app request?", "HTTP method, DNS query, user-agent, URL"],
        ["Transport", "Which service conversation?", "TCP/UDP, ports, flags, session pattern"],
        ["Internet", "Who talked to whom?", "Source/destination IP, subnet, route, NAT"],
        ["Network access", "How did frames move locally?", "MAC, VLAN, ARP, interface"],
      ];
      rows.forEach(([layer, q, ev], r) => {
        const y = 2.48 + r * 0.86;
        slide.addShape(pptx.ShapeType.roundRect, { x: 1.0, y, w: 10.4, h: 0.62, rectRadius: 0.04, fill: { color: r % 2 ? C.white : C.light }, line: { color: r === 1 ? C.orange : C.gray, width: 1 } });
        addText(slide, layer, { x: 1.26, y: y + 0.19, w: 1.45, h: 0.12, fontFace: "Georgia", fontSize: 12.5, bold: true, color: C.navy });
        addText(slide, q, { x: 3.0, y: y + 0.2, w: 2.85, h: 0.1, fontSize: 9.5, bold: true, color: C.text });
        addText(slide, ev, { x: 6.2, y: y + 0.2, w: 4.65, h: 0.1, fontSize: 9.3, color: C.muted });
      });
      addText(slide, "Teaching point: layers are not theory here. They are a way to ask better questions under alert pressure.", { x: 1.02, y: 6.0, w: 9.8, h: 0.16, fontSize: 10.3, bold: true, color: C.navy });
    }
    if (s.type === "ip") {
      card(slide, 0.96, 2.54, 3.28, 1.34, "Private address", "Usually internal scope. Ask: which subnet, which asset, which owner?", C.navy);
      card(slide, 4.48, 2.54, 3.28, 1.34, "Public address", "Usually internet-facing. Ask: ASN, geography, reputation, history.", C.orange);
      card(slide, 8.0, 2.54, 3.28, 1.34, "NAT", "Many hosts may share one public IP. Do not over-attribute without logs.", C.navy);
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.98, y: 4.52, w: 10.28, h: 1.0, rectRadius: 0.04, fill: { color: C.light }, line: { color: C.gray } });
      addText(slide, "Analyst mistake to avoid", { x: 1.25, y: 4.8, w: 2.4, h: 0.14, fontFace: "Georgia", fontSize: 13.5, bold: true, color: C.red });
      addText(slide, "Treating an IP as a person. IPs identify network location, not intent. Correlate with user, host, time, and logs.", { x: 3.72, y: 4.84, w: 6.85, h: 0.12, fontSize: 9.6, color: C.text });
    }
    if (s.type === "ports") {
      const groups = [
        ["Web", "80, 443", "Normal at scale; inspect methods, domains, volume."],
        ["Remote access", "22, 3389", "High-value for brute force and unauthorized admin."],
        ["Identity", "53, 389, 88", "DNS, LDAP, Kerberos: useful for attack-path clues."],
        ["File sharing", "445", "Common lateral movement and ransomware path."],
        ["Email", "25, 587, 993", "Phishing, relay abuse, suspicious attachments."],
      ];
      groups.forEach(([g, p, clue], r) => {
        const y = 2.42 + r * 0.63;
        slide.addShape(pptx.ShapeType.rect, { x: 0.98, y, w: 10.2, h: 0.5, fill: { color: r % 2 ? C.white : C.light }, line: { color: C.gray, width: 0.6 } });
        addText(slide, g, { x: 1.2, y: y + 0.16, w: 1.38, h: 0.1, fontFace: "Georgia", fontSize: 10.5, bold: true, color: C.navy });
        addText(slide, p, { x: 3.0, y: y + 0.15, w: 1.15, h: 0.1, fontSize: 9.4, bold: true, color: C.orange });
        addText(slide, clue, { x: 4.45, y: y + 0.15, w: 6.2, h: 0.1, fontSize: 9.2, color: C.text });
      });
      addText(slide, "Better framing: port + direction + volume + time + asset criticality = triage signal.", { x: 1.0, y: 5.96, w: 9.4, h: 0.16, fontSize: 10.8, bold: true, color: C.navy });
    }
    if (s.type === "dnshttp") {
      codeBlock(slide, 0.98, 2.42, 4.9, 2.32, [
        "# dns.log",
        "10:02:14 hostA → resolver query x7k2.example-cdn.net",
        "10:02:19 hostA → resolver query x7k3.example-cdn.net",
        "10:02:24 hostA → resolver query x7k4.example-cdn.net",
        "ask: rare domain? high entropy? repeated pattern?",
      ]);
      codeBlock(slide, 6.24, 2.42, 4.9, 2.32, [
        "# http.log",
        "POST /api/upload 200 4.8MB UA=python-requests",
        "GET /login 403 UA=Mozilla/5.0",
        "POST /admin 500 UA=sqlmap",
        "ask: method? status? volume? user-agent?",
      ]);
      card(slide, 0.98, 5.34, 4.9, 0.74, "DNS tells you intent before connection.", "Names often reveal staging, C2, tunneling, or malware infrastructure.", C.orange);
      card(slide, 6.24, 5.34, 4.9, 0.74, "HTTP tells you behavior after connection.", "Methods, status codes, paths, user-agents, and bytes tell the story.", C.navy);
    }
    if (s.type === "patterns") {
      const p = [
        ["Port scan", "many ports, one/few hosts", C.orange],
        ["Beaconing", "same interval, same destination", C.navy],
        ["DNS tunnel", "long/high-entropy subdomains", C.orange],
        ["DDoS", "many sources, extreme volume", C.navy],
      ];
      p.forEach(([h, b, color], idx) => {
        const x = 0.98 + (idx % 2) * 5.15;
        const y = 2.58 + Math.floor(idx / 2) * 1.48;
        card(slide, x, y, 4.62, 1.02, h, b, color);
      });
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.98, y: 5.76, w: 9.78, h: 0.5, rectRadius: 0.04, fill: { color: C.light }, line: { color: C.gray } });
      addText(slide, "World-class habit: describe the pattern first, then name the possible attack. Evidence before label.", { x: 1.22, y: 5.94, w: 9.1, h: 0.1, fontSize: 9.6, bold: true, color: C.navy });
    }
    if (s.type === "tcpdump") {
      codeBlock(slide, 0.98, 2.5, 5.4, 1.8, [
        "# question: is Kali probing SMB on Windows?",
        "sudo tcpdump -i eth0 host VICTIM-IP and port 445 -nn",
        "sudo tcpdump -i eth0 'tcp[tcpflags] & tcp-syn != 0'",
      ]);
      card(slide, 6.74, 2.5, 4.5, 0.92, "Before capture", "Write the question. Choose host, port, protocol, and time window.", C.navy);
      card(slide, 6.74, 3.74, 4.5, 0.92, "During capture", "Watch source, destination, flags, retransmits, and bursts.", C.orange);
      card(slide, 6.74, 4.98, 4.5, 0.92, "After capture", "Summarize evidence in one sentence with timestamp and scope.", C.navy);
    }
    if (s.type === "pcap") {
      const qs = [["Who", "source host / user"], ["What", "protocol / action"], ["When", "timeline"], ["Where", "src/dst / subnet"], ["Why", "hypothesis"], ["How", "method / path"]];
      qs.forEach(([q, a], idx) => {
        const x = 0.98 + (idx % 3) * 3.2;
        const y = 2.54 + Math.floor(idx / 3) * 1.02;
        card(slide, x, y, 2.75, 0.88, q, a, idx % 2 ? C.navy : C.orange);
      });
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.98, y: 5.18, w: 9.58, h: 0.78, rectRadius: 0.04, fill: { color: C.navy }, line: { color: C.navy } });
      addText(slide, "Final output: “Host X made repeated outbound HTTPS sessions after rare DNS lookups. Possible C2; escalate with PCAP, DNS, and HTTP evidence.”", {
        x: 1.26, y: 5.42, w: 8.98, h: 0.22, fontSize: 9.2, color: C.white, bold: true,
      });
    }
  }
  addNotes(slide, s.note);
}

slides.forEach(drawDeckSlide);

function svgBase(content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs>
    <style>.h{font-family:Georgia,serif;font-weight:700}.b{font-family:Aptos,Calibri,Arial,sans-serif}.m{font-family:'Courier New',monospace}</style>
    <filter id="shadow"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".12"/></filter>
  </defs>${content}</svg>`;
}

function svgBrand(n, rail = C.orange) {
  return `<rect width="1600" height="900" fill="white"/>
  <line x1="70" y1="86" x2="70" y2="808" stroke="${hex(rail)}" stroke-width="5"/>
  <line x1="70" y1="808" x2="1500" y2="808" stroke="${hex(rail)}" stroke-width="2"/>
  <image href="${logoData}" x="1362" y="40" width="150" height="82" preserveAspectRatio="xMidYMid meet"/>
  <text x="1500" y="838" text-anchor="end" class="b" font-size="14" font-weight="700" fill="#${C.muted}">${String(n).padStart(2, "0")}</text>`;
}

function svgLabel(text, x, y, color = C.orange) {
  const w = text.length > 6 ? 150 : 86;
  return `<rect x="${x}" y="${y}" rx="8" width="${w}" height="42" fill="${hex(color)}"/><text x="${x + w / 2}" y="${y + 27}" text-anchor="middle" class="b" font-size="14" font-weight="700" fill="white">${text}</text>`;
}

function svgSessionTags(x, y, color = C.orange) {
  return `${svgLabel("S2D1", x, y, color)}
  <rect x="${x + 102}" y="${y}" rx="8" width="146" height="42" fill="white" stroke="${hex(color)}" stroke-width="2"/>
  <text x="${x + 175}" y="${y + 27}" text-anchor="middle" class="b" font-size="14" font-weight="700" fill="${hex(color)}">Networking</text>`;
}

function svgTitle(t, sub) {
  return `<text x="110" y="222" class="h" font-size="51" fill="#${C.navy}">${t}</text>${sub ? `<text x="112" y="286" class="b" font-size="25" fill="#${C.text}">${sub}</text>` : ""}`;
}

function svgCard(x, y, w, h, head, body, accent = C.orange) {
  const lines = Array.isArray(body) ? body : [body];
  return `<rect x="${x}" y="${y}" rx="10" width="${w}" height="${h}" fill="white" stroke="${hex(accent)}" stroke-width="2" filter="url(#shadow)"/>
  <rect x="${x}" y="${y}" width="10" height="${h}" fill="${hex(accent)}"/>
  <text x="${x + 34}" y="${y + 46}" class="h" font-size="28" fill="#${C.navy}">${head}</text>
  ${lines.map((l, i) => `<text x="${x + 34}" y="${y + 84 + i * 30}" class="b" font-size="21" fill="#${C.text}">${l}</text>`).join("")}`;
}

function preview(s, idx) {
  const n = idx + 1;
  let c = svgBrand(n, idx % 2 ? C.navy : C.orange);
  if (s.type === "hook") {
    c += svgSessionTags(110, 90);
    c += `<text x="110" y="214" class="h" font-size="66" fill="#${C.navy}">A breach is just packets</text>
    <text x="110" y="290" class="h" font-size="66" fill="#${C.navy}">becoming evidence.</text>
    <text x="114" y="360" class="b" font-size="28" font-weight="700" fill="#${C.text}">Networking fundamentals for SOC analysts</text>
    <rect x="116" y="428" rx="10" width="640" height="220" fill="#${C.light}" stroke="#${C.gray}"/>
    <text x="154" y="484" class="m" font-size="24" fill="#${C.text}">10:02  DNS lookup to a rare domain</text>
    <text x="154" y="524" class="m" font-size="24" fill="#${C.text}">10:03  HTTPS POST to unknown ASN</text>
    <text x="154" y="564" class="m" font-size="24" fill="#${C.text}">10:04  SMB connection from same host</text>
    <text x="154" y="604" class="m" font-size="24" fill="#${C.text}">10:06  Alert: suspicious lateral movement</text>
    <rect x="864" y="358" rx="12" width="530" height="290" fill="#${C.navy}"/>
    <text x="904" y="430" class="h" font-size="36" fill="white">The analyst advantage</text>
    <text x="906" y="505" class="b" font-size="27" font-weight="700" fill="#DDE6F8">If you can read network evidence,</text>
    <text x="906" y="542" class="b" font-size="27" font-weight="700" fill="#DDE6F8">every alert becomes less mysterious.</text>
    <rect x="906" y="590" rx="8" width="300" height="44" fill="#${C.orange}"/><text x="1056" y="618" text-anchor="middle" class="b" font-size="17" font-weight="700" fill="white">traffic → evidence</text>`;
  } else {
    c += svgSessionTags(110, 90, idx % 2 ? C.navy : C.orange);
    c += svgTitle(s.title, s.subtitle);
    if (s.type === "promise") {
      c += svgCard(116, 324, 382, 154, "No jargon worship", ["Each concept must answer", "an analyst question."], C.orange);
      c += svgCard(530, 324, 382, 154, "Build hypotheses", ["Ports, DNS, HTTP, flows", "become investigation leads."], C.navy);
      c += svgCard(944, 324, 382, 154, "Prove conclusions", ["tcpdump and Wireshark", "become evidence tools."], C.orange);
      c += `<rect x="116" y="566" rx="10" width="1210" height="100" fill="#${C.light}" stroke="#${C.gray}"/>
      <text x="150" y="625" class="b" font-size="25" font-weight="700" fill="#${C.navy}">Opening question: with src IP, dst IP, dst port, protocol, bytes, and time, what can you infer?</text>`;
    }
    if (s.type === "journey") {
      const nodes = [["User click", 128], ["DNS", 360], ["NAT / Router", 586], ["Web server", 854], ["SOC tools", 1136]];
      nodes.forEach(([t, x], i) => {
        c += `<rect x="${x}" y="372" rx="10" width="160" height="92" fill="${i === 4 ? `#${C.navy}` : "white"}" stroke="${i === 4 ? `#${C.navy}` : `#${C.orange}`}" stroke-width="3"/>
        <text x="${x + 80}" y="427" text-anchor="middle" class="b" font-size="20" font-weight="700" fill="${i === 4 ? "white" : `#${C.navy}`}">${t}</text>`;
        if (i < 4) c += `<path d="M${x + 178} 405 L${x + 222} 418 L${x + 178} 431 Z" fill="#${C.orange}"/>`;
      });
      c += svgCard(126, 568, 320, 98, "Question", ["Who talked to whom?"], C.navy);
      c += svgCard(486, 568, 320, 98, "Evidence", ["DNS, flow, proxy, packet."], C.orange);
      c += svgCard(846, 568, 320, 98, "Conclusion", ["Normal, suspicious, incident."], C.navy);
    }
    if (s.type === "stack") {
      [["Application","What did the user/app request?","HTTP, DNS, URL, user-agent"],["Transport","Which service conversation?","TCP/UDP, ports, flags"],["Internet","Who talked to whom?","src/dst IP, subnet, NAT"],["Network access","How did frames move locally?","MAC, VLAN, ARP"]].forEach((r, i) => {
        const y = 300 + i * 104;
        c += `<rect x="120" y="${y}" rx="8" width="1248" height="76" fill="${i % 2 ? "white" : `#${C.light}`}" stroke="#${i === 1 ? C.orange : C.gray}" stroke-width="2"/>
        <text x="152" y="${y + 47}" class="h" font-size="27" fill="#${C.navy}">${r[0]}</text>
        <text x="360" y="${y + 47}" class="b" font-size="22" font-weight="700" fill="#${C.text}">${r[1]}</text>
        <text x="750" y="${y + 47}" class="b" font-size="22" fill="#${C.muted}">${r[2]}</text>`;
      });
    }
    if (s.type === "ip") {
      c += svgCard(116, 312, 392, 160, "Private address", ["Internal scope: subnet,", "asset owner, blast radius."], C.navy);
      c += svgCard(538, 312, 392, 160, "Public address", ["Internet scope: ASN,", "reputation, geography."], C.orange);
      c += svgCard(960, 312, 392, 160, "NAT", ["Shared public IP:", "correlate before attribution."], C.navy);
      c += `<rect x="116" y="542" rx="10" width="1230" height="110" fill="#${C.light}" stroke="#${C.gray}"/>
      <text x="150" y="604" class="h" font-size="30" fill="#${C.red}">Mistake to avoid</text>
      <text x="445" y="604" class="b" font-size="24" fill="#${C.text}">Treating an IP as a person. Correlate with user, host, time, and logs.</text>`;
    }
    if (s.type === "ports") {
      [["Web","80, 443","Inspect methods, domains, volume."],["Remote access","22, 3389","Watch for brute force and admin misuse."],["Identity","53, 389, 88","DNS, LDAP, Kerberos attack-path clues."],["File sharing","445","Common lateral movement path."],["Email","25, 587, 993","Phishing and relay abuse signals."]].forEach((r, i) => {
        const y = 300 + i * 72;
        c += `<rect x="118" y="${y}" width="1220" height="58" fill="${i % 2 ? "white" : `#${C.light}`}" stroke="#${C.gray}"/>
        <text x="150" y="${y + 38}" class="h" font-size="24" fill="#${C.navy}">${r[0]}</text>
        <text x="360" y="${y + 38}" class="b" font-size="23" font-weight="700" fill="#${C.orange}">${r[1]}</text>
        <text x="550" y="${y + 38}" class="b" font-size="22" fill="#${C.text}">${r[2]}</text>`;
      });
    }
    if (s.type === "dnshttp") {
      c += `<rect x="116" y="300" rx="10" width="588" height="280" fill="#${C.navyDark}"/>
      <text x="150" y="350" class="m" font-size="22" fill="#B7C3D8"># dns.log</text><text x="150" y="390" class="m" font-size="22" fill="white">10:02 hostA query x7k2.example-cdn.net</text><text x="150" y="430" class="m" font-size="22" fill="white">10:02 hostA query x7k3.example-cdn.net</text><text x="150" y="470" class="m" font-size="22" fill="white">10:02 hostA query x7k4.example-cdn.net</text><text x="150" y="525" class="m" font-size="20" fill="#DDE6F8">ask: rare? high entropy? repeated?</text>
      <rect x="746" y="300" rx="10" width="588" height="280" fill="#${C.navyDark}"/>
      <text x="780" y="350" class="m" font-size="22" fill="#B7C3D8"># http.log</text><text x="780" y="390" class="m" font-size="22" fill="white">POST /api/upload 200 4.8MB</text><text x="780" y="430" class="m" font-size="22" fill="white">GET /login 403 UA=Mozilla</text><text x="780" y="470" class="m" font-size="22" fill="white">POST /admin 500 UA=sqlmap</text><text x="780" y="525" class="m" font-size="20" fill="#DDE6F8">ask: method? status? UA? bytes?</text>`;
    }
    if (s.type === "patterns") {
      c += svgCard(116, 310, 554, 122, "Port scan", ["many ports, one/few hosts"], C.orange);
      c += svgCard(734, 310, 554, 122, "Beaconing", ["same interval, same destination"], C.navy);
      c += svgCard(116, 488, 554, 122, "DNS tunnel", ["long/high-entropy subdomains"], C.orange);
      c += svgCard(734, 488, 554, 122, "DDoS", ["many sources, extreme volume"], C.navy);
      c += `<text x="120" y="700" class="b" font-size="24" font-weight="700" fill="#${C.navy}">Evidence before label: describe the pattern first, then name the possible attack.</text>`;
    }
    if (s.type === "tcpdump") {
      c += `<rect x="116" y="302" rx="10" width="648" height="216" fill="#${C.navyDark}"/>
      <text x="150" y="354" class="m" font-size="21" fill="#B7C3D8"># question: is Kali probing SMB?</text><text x="150" y="400" class="m" font-size="20" fill="white">sudo tcpdump -i eth0 host VICTIM-IP and port 445 -nn</text><text x="150" y="446" class="m" font-size="20" fill="white">sudo tcpdump -i eth0 'tcp[tcpflags] &amp; tcp-syn != 0'</text>`;
      c += svgCard(808, 302, 540, 94, "Before capture", ["Write the question and filter."], C.navy);
      c += svgCard(808, 432, 540, 94, "During capture", ["Watch source, dest, flags, bursts."], C.orange);
      c += svgCard(808, 562, 540, 94, "After capture", ["Summarize evidence in one sentence."], C.navy);
    }
    if (s.type === "pcap") {
      [["Who","source host / user"],["What","protocol / action"],["When","timeline"],["Where","src/dst / subnet"],["Why","hypothesis"],["How","method / path"]].forEach((r, i) => {
        const x = 116 + (i % 3) * 384; const y = 304 + Math.floor(i / 3) * 138;
        c += svgCard(x, y, 326, 104, r[0], [r[1]], i % 2 ? C.navy : C.orange);
      });
      c += `<rect x="116" y="612" rx="10" width="1150" height="94" fill="#${C.navy}"/>
      <text x="150" y="653" class="b" font-size="21" font-weight="700" fill="white">Final output: a concise evidence-backed conclusion, not screenshots.</text>
      <text x="150" y="686" class="b" font-size="19" fill="#DDE6F8">“Host X made repeated HTTPS sessions after rare DNS lookups. Possible C2; escalate with PCAP, DNS, and HTTP evidence.”</text>`;
    }
  }
  return svgBase(c);
}

async function renderPreviews() {
  const files = [];
  for (let i = 0; i < slides.length; i += 1) {
    const file = path.join(renderedDir, `slide-${String(i + 1).padStart(2, "0")}.png`);
    await sharp(Buffer.from(preview(slides[i], i))).png().toFile(file);
    files.push(file);
  }
  const thumbs = await Promise.all(files.map((f) => sharp(f).resize(400, 225).png().toBuffer()));
  const contact = sharp({
    create: { width: 1200, height: 1125, channels: 4, background: "#FFFFFF" },
  });
  const composites = thumbs.map((input, i) => ({
    input,
    left: (i % 3) * 400,
    top: Math.floor(i / 3) * 275,
  }));
  await contact.composite(composites).png().toFile(path.join(renderedDir, "contact-sheet.png"));
}

Promise.all([pptx.writeFile({ fileName: outPptx }), renderPreviews()]).catch((err) => {
  console.error(err);
  process.exit(1);
});
