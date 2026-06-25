const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "samples", "rendered");
fs.mkdirSync(outDir, { recursive: true });

const logo = fs.readFileSync(path.join(root, "public", "assets", "diaas-logo.png")).toString("base64");
const logoData = `data:image/png;base64,${logo}`;

const C = {
  navy: "#254482",
  orange: "#F99602",
  white: "#FFFFFF",
  black: "#000000",
  lightGray: "#F2F2F2",
  midGray: "#D9D9D9",
  darkGray: "#808080",
  ink: "#30343B",
  ice: "#DDE6F8",
};

function base(content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000000" flood-opacity="0.14"/>
    </filter>
    <style>
      .h { font-family: Georgia, serif; font-weight: 700; }
      .b { font-family: Aptos, Calibri, Arial, sans-serif; }
      .small { font-size: 18px; font-weight: 700; }
      .body { font-size: 25px; }
    </style>
  </defs>
  ${content}
</svg>`;
}

function logoImg(x = 1350, y = 42, w = 160, h = 87) {
  return `<image href="${logoData}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
}

function logoPill(x = 1330, y = 34, w = 200, h = 88) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${C.white}"/>${logoImg(x + 20, y + 1, 160, 87)}`;
}

async function write(name, svg) {
  const file = path.join(outDir, name);
  await sharp(Buffer.from(svg)).png().toFile(file);
}

function previewA() {
  return base(`
  <rect width="1600" height="900" fill="${C.white}"/>
  <rect x="0" y="0" width="490" height="900" fill="${C.navy}"/>
  <line x1="70" y1="95" x2="70" y2="275" stroke="${C.white}" stroke-width="4"/>
  <text x="105" y="135" class="b small" fill="${C.ice}">SAMPLE A</text>
  <text x="105" y="195" class="h" font-size="58" fill="${C.white}">Classic</text>
  <text x="105" y="258" class="h" font-size="58" fill="${C.white}">Curriculum</text>
  <text x="105" y="348" class="h" font-size="27" fill="${C.white}">Best for formal</text>
  <text x="105" y="383" class="h" font-size="27" fill="${C.white}">instructor-led SOC</text>
  <text x="105" y="418" class="h" font-size="27" fill="${C.white}">training modules.</text>
  <rect x="105" y="735" rx="12" width="250" height="58" fill="${C.orange}"/>
  <text x="230" y="773" class="h" text-anchor="middle" font-size="30" fill="${C.white}">SOC 101</text>

  ${logoImg()}
  <rect x="570" y="108" width="7" height="44" fill="${C.orange}"/>
  <text x="595" y="139" class="b small" fill="${C.navy}">MODULE OPENER</text>
  <text x="570" y="225" class="h" font-size="58" fill="${C.navy}">Security Operations</text>
  <text x="570" y="290" class="h" font-size="58" fill="${C.navy}">Fundamentals</text>
  <text x="570" y="358" class="b body" fill="${C.ink}">Calm, formal, close to the supplied brand-guide layout.</text>

  <g filter="url(#shadow)">
    <rect x="570" y="430" rx="12" width="270" height="210" fill="#FAFAFA" stroke="${C.midGray}"/>
    <rect x="570" y="430" width="10" height="210" fill="${C.orange}"/>
    <text x="610" y="492" class="h" font-size="31" fill="${C.navy}">Learn</text>
    <text x="610" y="548" class="b" font-size="20" fill="${C.ink}">Core concepts and</text>
    <text x="610" y="578" class="b" font-size="20" fill="${C.ink}">analyst mental models.</text>
  </g>
  <g filter="url(#shadow)">
    <rect x="870" y="430" rx="12" width="270" height="210" fill="#FAFAFA" stroke="${C.midGray}"/>
    <rect x="870" y="430" width="10" height="210" fill="${C.navy}"/>
    <text x="910" y="492" class="h" font-size="31" fill="${C.navy}">Practice</text>
    <text x="910" y="548" class="b" font-size="22" fill="${C.ink}">Guided examples and</text>
    <text x="910" y="580" class="b" font-size="22" fill="${C.ink}">short checkpoints.</text>
  </g>
  <g filter="url(#shadow)">
    <rect x="1170" y="430" rx="12" width="270" height="210" fill="#FAFAFA" stroke="${C.midGray}"/>
    <rect x="1170" y="430" width="10" height="210" fill="${C.orange}"/>
    <text x="1210" y="492" class="h" font-size="31" fill="${C.navy}">Apply</text>
    <text x="1210" y="548" class="b" font-size="22" fill="${C.ink}">Hands-on triage and</text>
    <text x="1210" y="580" class="b" font-size="22" fill="${C.ink}">decision making.</text>
  </g>
  <rect x="570" y="705" rx="12" width="610" height="70" fill="${C.lightGray}"/>
  <text x="610" y="749" class="b" font-size="24" font-weight="700" fill="${C.navy}">Design signal: traditional, trustworthy, structured</text>
  `);
}

function previewB() {
  return base(`
  <rect width="1600" height="900" fill="${C.navy}"/>
  ${logoPill(1326, 30, 210, 96)}
  <rect x="90" y="75" width="7" height="44" fill="${C.orange}"/>
  <text x="118" y="106" class="b small" fill="${C.white}">SAMPLE B</text>
  <text x="90" y="190" class="h" font-size="62" fill="${C.white}">Analyst</text>
  <text x="90" y="260" class="h" font-size="62" fill="${C.white}">Command View</text>
  <text x="92" y="345" class="b" font-size="26" fill="${C.ice}">Sharper, more operational, and better for</text>
  <text x="92" y="382" class="b" font-size="26" fill="${C.ice}">SOC workflows, dashboards, and metrics.</text>

  <g>
    <rect x="610" y="122" rx="12" width="230" height="132" fill="#ffffff18" stroke="#8190B0"/>
    <text x="635" y="190" class="h" font-size="58" fill="${C.white}">12</text>
    <text x="638" y="226" class="b small" fill="${C.ice}">ALERTS</text>
    <rect x="884" y="122" rx="12" width="230" height="132" fill="#ffffff18" stroke="#8190B0"/>
    <text x="910" y="190" class="h" font-size="58" fill="${C.orange}">4</text>
    <text x="913" y="226" class="b small" fill="${C.ice}">TRUE POSITIVES</text>
    <rect x="1158" y="122" rx="12" width="230" height="132" fill="#ffffff18" stroke="#8190B0"/>
    <text x="1184" y="190" class="h" font-size="58" fill="${C.white}">18m</text>
    <text x="1187" y="226" class="b small" fill="${C.ice}">MEDIAN TRIAGE</text>
  </g>

  <rect x="610" y="310" rx="12" width="805" height="440" fill="${C.white}" filter="url(#shadow)"/>
  <text x="650" y="375" class="h" font-size="39" fill="${C.navy}">Triage Workflow</text>
  ${["Collect","Correlate","Classify","Respond"].map((t, i) => {
    const y = 455 + i * 66;
    const colors = [C.navy, C.navy, C.orange, C.navy];
    return `<circle cx="680" cy="${y}" r="24" fill="${colors[i]}"/>
    <text x="680" y="${y + 8}" class="h" text-anchor="middle" font-size="22" fill="${C.white}">${i + 1}</text>
    <text x="725" y="${y + 7}" class="b" font-size="26" font-weight="700" fill="${C.navy}">${t}</text>
    <text x="885" y="${y + 7}" class="b" font-size="23" fill="${C.ink}">${["Gather host, user, network evidence","Match indicators across SIEM and EDR","Decide benign, suspicious, or incident","Contain, escalate, or close with evidence"][i]}</text>`;
  }).join("")}
  <rect x="90" y="650" rx="10" width="540" height="70" fill="${C.orange}"/>
  <text x="360" y="694" class="b" text-anchor="middle" font-size="20" font-weight="700" fill="${C.white}">Design signal: operational, modern, high contrast</text>
  `);
}

function previewC() {
  return base(`
  <rect width="1600" height="900" fill="${C.lightGray}"/>
  <rect width="1600" height="120" fill="${C.white}"/>
  ${logoImg()}
  <rect x="86" y="43" width="7" height="44" fill="${C.orange}"/>
  <text x="114" y="74" class="b small" fill="${C.navy}">SAMPLE C</text>
  <text x="88" y="225" class="h" font-size="62" fill="${C.navy}">Workshop Lab Style</text>
  <text x="90" y="292" class="b body" fill="${C.ink}">Hands-on slides for exercises, worksheets, and guided analyst practice.</text>

  <rect x="94" y="345" rx="12" width="638" height="348" fill="${C.navy}" filter="url(#shadow)"/>
  <rect x="94" y="345" rx="12" width="638" height="50" fill="#1D3566"/>
  <circle cx="125" cy="370" r="6" fill="${C.orange}"/><circle cx="152" cy="370" r="6" fill="#BFC8D9"/><circle cx="179" cy="370" r="6" fill="#BFC8D9"/>
  <text x="123" y="456" font-family="'Courier New', monospace" font-size="28" fill="${C.white}">lab-01: inspect suspicious login</text>
  <text x="123" y="522" font-family="'Courier New', monospace" font-size="25" fill="${C.ice}">&gt; query identity events</text>
  <text x="123" y="560" font-family="'Courier New', monospace" font-size="25" fill="${C.ice}">&gt; identify impossible travel</text>
  <text x="123" y="598" font-family="'Courier New', monospace" font-size="25" fill="${C.ice}">&gt; document evidence</text>
  <text x="123" y="636" font-family="'Courier New', monospace" font-size="25" fill="${C.ice}">&gt; decide: close or escalate</text>

  ${["Read the alert","Collect context","Write analyst notes","Compare with answer key"].map((t, i) => {
    const x = 805 + (i % 2) * 330;
    const y = 345 + Math.floor(i / 2) * 150;
    return `<rect x="${x}" y="${y}" rx="12" width="280" height="104" fill="${C.white}" stroke="${C.midGray}" filter="url(#shadow)"/>
    <circle cx="${x + 48}" cy="${y + 52}" r="24" fill="${i === 0 ? C.orange : C.navy}"/>
    <text x="${x + 48}" y="${y + 60}" class="h" text-anchor="middle" font-size="20" fill="${C.white}">${String(i + 1).padStart(2, "0")}</text>
    <text x="${x + 92}" y="${y + 60}" class="b" font-size="21" font-weight="700" fill="${C.ink}">${t}</text>`;
  }).join("")}
  <rect x="805" y="636" rx="12" width="610" height="70" fill="${C.orange}"/>
  <text x="1110" y="680" class="b" text-anchor="middle" font-size="24" font-weight="700" fill="${C.white}">Design signal: practical, guided, interactive</text>
  `);
}

Promise.all([
  write("sample-a-classic-curriculum.png", previewA()),
  write("sample-b-analyst-command-view.png", previewB()),
  write("sample-c-workshop-lab-style.png", previewC()),
]).catch((err) => {
  console.error(err);
  process.exit(1);
});
