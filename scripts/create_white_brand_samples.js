const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const samplesDir = path.join(root, "samples");
const renderedDir = path.join(samplesDir, "rendered");
fs.mkdirSync(renderedDir, { recursive: true });

const C = {
  navy: "254482",
  orange: "F99602",
  white: "FFFFFF",
  lightGray: "F7F7F7",
  lineGray: "E2E2E2",
  text: "30343B",
  muted: "707070",
};

const logoPath = path.join(root, "public", "assets", "diaas-logo.png");
const logoData = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;

const pptx = new pptxgen();
pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
pptx.layout = "CUSTOM_WIDE";
pptx.author = "Codex";
pptx.title = "Diaas White Brand Samples";
pptx.subject = "White background curriculum branding samples";
pptx.theme = { headFontFace: "Georgia", bodyFontFace: "Aptos", lang: "en-US" };

function addLogo(slide) {
  slide.addImage({ path: logoPath, x: 11.35, y: 0.32, w: 1.28, h: 0.7 });
}

function addFrame(slide, color, variant = "full") {
  if (variant === "full") {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.38, y: 0.32, w: 12.58, h: 6.86, rectRadius: 0.04,
      fill: { color: C.white, transparency: 100 },
      line: { color, width: 1.4 },
    });
  } else {
    slide.addShape(pptx.ShapeType.line, { x: 0.62, y: 0.82, w: 0, h: 5.78, line: { color, width: 2.4 } });
    slide.addShape(pptx.ShapeType.line, { x: 0.62, y: 6.6, w: 11.8, h: 0, line: { color, width: 1.2 } });
  }
}

function pill(slide, text, x, y, color, textColor = C.white) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w: 1.42, h: 0.34, rectRadius: 0.04,
    fill: { color },
    line: { color },
  });
  slide.addText(text, {
    x, y: y + 0.08, w: 1.42, h: 0.12,
    fontFace: "Aptos", fontSize: 7.6, bold: true,
    color: textColor, align: "center", margin: 0,
  });
}

function card(slide, x, y, w, h, title, body, border, titleColor = C.navy) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.04,
    fill: { color: C.white },
    line: { color: border, width: 1.1 },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x, y, w: 0.07, h,
    fill: { color: border },
    line: { color: border },
  });
  slide.addText(title, {
    x: x + 0.24, y: y + 0.22, w: w - 0.42, h: 0.28,
    fontFace: "Georgia", fontSize: 15.5, bold: true,
    color: titleColor, margin: 0, fit: "shrink",
  });
  slide.addText(body, {
    x: x + 0.24, y: y + 0.6, w: w - 0.44, h: h - 0.7,
    fontFace: "Aptos", fontSize: 10.4, color: C.text,
    margin: 0, fit: "shrink", valign: "top",
  });
}

function sampleOne() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addFrame(slide, C.orange);
  addLogo(slide);
  pill(slide, "STYLE 1", 0.78, 0.74, C.orange);
  slide.addText("Orange Border, Blue Titles", {
    x: 0.78, y: 1.18, w: 7.3, h: 0.55,
    fontFace: "Georgia", fontSize: 31, bold: true,
    color: C.navy, margin: 0,
  });
  slide.addText("Clean, brand-safe curriculum pages with orange used as a light frame and progress cue.", {
    x: 0.8, y: 1.88, w: 7.3, h: 0.32,
    fontFace: "Aptos", fontSize: 12.2, color: C.text, margin: 0,
  });
  card(slide, 0.88, 2.72, 3.6, 1.36, "Learning Goal", "Understand how SOC analysts move from alert context to triage decisions.", C.orange);
  card(slide, 4.74, 2.72, 3.6, 1.36, "Key Concept", "Severity is a decision based on impact, evidence, and confidence.", C.orange);
  card(slide, 8.6, 2.72, 3.6, 1.36, "Checkpoint", "Given three alerts, identify which one should be escalated first.", C.orange);
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.88, y: 4.78, w: 11.32, h: 0.82, rectRadius: 0.04,
    fill: { color: C.lightGray },
    line: { color: C.lineGray },
  });
  slide.addText("Best use: main lesson slides, recap slides, and simple concept explanations.", {
    x: 1.14, y: 5.08, w: 10.6, h: 0.18,
    fontFace: "Aptos", fontSize: 11.2, bold: true,
    color: C.navy, margin: 0,
  });
}

function sampleTwo() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addFrame(slide, C.navy);
  addLogo(slide);
  pill(slide, "STYLE 2", 0.78, 0.74, C.navy);
  slide.addText("Blue Border, Orange Titles", {
    x: 0.78, y: 1.18, w: 7.25, h: 0.55,
    fontFace: "Georgia", fontSize: 31, bold: true,
    color: C.orange, margin: 0,
  });
  slide.addText("A stronger accent treatment. Good when the slide needs energy but should still remain white and readable.", {
    x: 0.8, y: 1.88, w: 7.7, h: 0.32,
    fontFace: "Aptos", fontSize: 12.2, color: C.text, margin: 0,
  });
  const steps = [
    ["01", "Collect", "Gather host, user, and network context."],
    ["02", "Correlate", "Compare findings across tools and logs."],
    ["03", "Decide", "Classify severity and next action."],
    ["04", "Document", "Write concise notes with evidence."],
  ];
  steps.forEach(([num, title, body], i) => {
    const y = 2.72 + i * 0.82;
    slide.addShape(pptx.ShapeType.ellipse, { x: 0.96, y, w: 0.44, h: 0.44, fill: { color: C.orange }, line: { color: C.orange } });
    slide.addText(num, { x: 0.96, y: y + 0.13, w: 0.44, h: 0.1, fontFace: "Georgia", fontSize: 8.2, bold: true, color: C.white, align: "center", margin: 0 });
    slide.addText(title, { x: 1.68, y: y + 0.05, w: 1.42, h: 0.18, fontFace: "Georgia", fontSize: 14.8, bold: true, color: C.orange, margin: 0 });
    slide.addText(body, { x: 3.24, y: y + 0.08, w: 5.2, h: 0.16, fontFace: "Aptos", fontSize: 10.8, color: C.text, margin: 0 });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 9.2, y: 2.68, w: 2.58, h: 2.85, rectRadius: 0.04, fill: { color: C.lightGray }, line: { color: C.navy, width: 1.1 } });
  slide.addText("Best use", { x: 9.52, y: 3.0, w: 1.6, h: 0.24, fontFace: "Georgia", fontSize: 16, bold: true, color: C.orange, margin: 0 });
  slide.addText("Process slides, activity instructions, and slides that need a little more visual emphasis.", { x: 9.52, y: 3.56, w: 1.95, h: 1.0, fontFace: "Aptos", fontSize: 10.2, color: C.text, margin: 0, fit: "shrink" });
}

function sampleThree() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addFrame(slide, C.orange, "rail");
  addLogo(slide);
  pill(slide, "STYLE 3", 0.92, 0.76, C.orange);
  slide.addText("Balanced White Courseware", {
    x: 0.92, y: 1.18, w: 7.25, h: 0.55,
    fontFace: "Georgia", fontSize: 31, bold: true,
    color: C.navy, margin: 0,
  });
  slide.addText("Blue owns hierarchy. Orange marks sections, borders, and learner actions.", {
    x: 0.94, y: 1.88, w: 6.8, h: 0.32,
    fontFace: "Aptos", fontSize: 12.2, color: C.text, margin: 0,
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.94, y: 2.6, w: 5.34, h: 2.84, rectRadius: 0.04, fill: { color: C.lightGray }, line: { color: C.lineGray } });
  slide.addText("Mini Case", { x: 1.24, y: 2.94, w: 1.7, h: 0.22, fontFace: "Georgia", fontSize: 16, bold: true, color: C.navy, margin: 0 });
  slide.addText("A user logs in from two countries within ten minutes. The alert is medium severity, but the affected account has admin privileges.", {
    x: 1.24, y: 3.46, w: 4.74, h: 0.68, fontFace: "Aptos", fontSize: 11.2, color: C.text, margin: 0, fit: "shrink",
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 1.24, y: 4.56, w: 2.0, h: 0.42, rectRadius: 0.04, fill: { color: C.orange }, line: { color: C.orange } });
  slide.addText("Learner task", { x: 1.24, y: 4.7, w: 2.0, h: 0.1, fontFace: "Aptos", fontSize: 8, bold: true, color: C.white, align: "center", margin: 0 });
  const items = [
    ["Evidence", "What fields prove or disprove impossible travel?"],
    ["Decision", "Would you escalate? Why or why not?"],
    ["Notes", "Write a two-line analyst summary."],
  ];
  items.forEach(([title, body], i) => card(slide, 6.72, 2.56 + i * 1.22, 4.96, 1.04, title, body, i === 1 ? C.orange : C.navy, C.navy));
  slide.addText("Best use: mixed lecture + exercise slides where content needs to feel organized but not heavy.", {
    x: 0.92, y: 6.72, w: 8.8, h: 0.16,
    fontFace: "Aptos", fontSize: 9.6, bold: true,
    color: C.navy, margin: 0,
  });
}

sampleOne();
sampleTwo();
sampleThree();

async function writePreview(name, content) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs>
    <style>
      .h{font-family:Georgia,serif;font-weight:700}.b{font-family:Aptos,Calibri,Arial,sans-serif}
    </style>
    <filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".12"/></filter>
  </defs>${content}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(renderedDir, name));
}

function svgLogo(x = 1360, y = 42) {
  return `<image href="${logoData}" x="${x}" y="${y}" width="150" height="82" preserveAspectRatio="xMidYMid meet"/>`;
}

function svgCard(x, y, w, h, title, body, border, titleColor = `#${C.navy}`) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="white" stroke="#${border}" stroke-width="2"/>
  <rect x="${x}" y="${y}" width="9" height="${h}" fill="#${border}"/>
  <text x="${x + 34}" y="${y + 46}" class="h" font-size="29" fill="${titleColor}">${title}</text>
  <text x="${x + 34}" y="${y + 82}" class="b" font-size="19" fill="#${C.text}">${body[0]}</text>
  <text x="${x + 34}" y="${y + 108}" class="b" font-size="19" fill="#${C.text}">${body[1] || ""}</text>`;
}

Promise.all([
  writePreview("white-style-1-orange-border-blue-title.png", `
    <rect width="1600" height="900" fill="white"/>
    <rect x="46" y="38" width="1508" height="824" rx="10" fill="none" stroke="#${C.orange}" stroke-width="3"/>
    ${svgLogo()}
    <rect x="94" y="90" width="170" height="42" rx="8" fill="#${C.orange}"/><text x="179" y="117" text-anchor="middle" class="b" font-size="18" font-weight="700" fill="white">STYLE 1</text>
    <text x="94" y="207" class="h" font-size="61" fill="#${C.navy}">Orange Border, Blue Titles</text>
    <text x="96" y="265" class="b" font-size="26" fill="#${C.text}">Clean, brand-safe curriculum pages with orange used as a light frame and progress cue.</text>
    ${svgCard(106, 326, 432, 164, "Learning Goal", ["Understand the path from alert", "context to triage decision."], C.orange)}
    ${svgCard(568, 326, 432, 164, "Key Concept", ["Severity depends on impact,", "evidence, and confidence."], C.orange)}
    ${svgCard(1030, 326, 432, 164, "Checkpoint", ["Pick which alert should be", "escalated first."], C.orange)}
    <rect x="106" y="574" width="1358" height="98" rx="10" fill="#${C.lightGray}" stroke="#${C.lineGray}"/>
    <text x="136" y="633" class="b" font-size="26" font-weight="700" fill="#${C.navy}">Best use: main lessons, recap slides, and simple concept explanations.</text>
  `),
  writePreview("white-style-2-blue-border-orange-title.png", `
    <rect width="1600" height="900" fill="white"/>
    <rect x="46" y="38" width="1508" height="824" rx="10" fill="none" stroke="#${C.navy}" stroke-width="3"/>
    ${svgLogo()}
    <rect x="94" y="90" width="170" height="42" rx="8" fill="#${C.navy}"/><text x="179" y="117" text-anchor="middle" class="b" font-size="18" font-weight="700" fill="white">STYLE 2</text>
    <text x="94" y="207" class="h" font-size="61" fill="#${C.orange}">Blue Border, Orange Titles</text>
    <text x="96" y="265" class="b" font-size="26" fill="#${C.text}">More energetic while still keeping the slide white, readable, and brand-aligned.</text>
    ${["Collect|Gather host, user, and network context.","Correlate|Compare findings across tools and logs.","Decide|Classify severity and next action.","Document|Write concise notes with evidence."].map((row, i) => {
      const [t, b] = row.split("|"); const y = 348 + i * 98;
      return `<circle cx="140" cy="${y}" r="28" fill="#${C.orange}"/><text x="140" y="${y + 8}" class="h" text-anchor="middle" font-size="19" fill="white">0${i + 1}</text>
      <text x="200" y="${y + 8}" class="h" font-size="31" fill="#${C.orange}">${t}</text><text x="390" y="${y + 8}" class="b" font-size="25" fill="#${C.text}">${b}</text>`;
    }).join("")}
    <rect x="1088" y="322" width="310" height="342" rx="10" fill="#${C.lightGray}" stroke="#${C.navy}" stroke-width="2"/>
    <text x="1128" y="386" class="h" font-size="34" fill="#${C.orange}">Best use</text>
    <text x="1128" y="456" class="b" font-size="23" fill="#${C.text}">Process slides, activity</text><text x="1128" y="487" class="b" font-size="23" fill="#${C.text}">instructions, and content</text><text x="1128" y="518" class="b" font-size="23" fill="#${C.text}">that needs emphasis.</text>
  `),
  writePreview("white-style-3-balanced-courseware.png", `
    <rect width="1600" height="900" fill="white"/>
    <line x1="74" y1="98" x2="74" y2="792" stroke="#${C.orange}" stroke-width="5"/><line x1="74" y1="792" x2="1490" y2="792" stroke="#${C.orange}" stroke-width="2"/>
    ${svgLogo()}
    <rect x="110" y="90" width="170" height="42" rx="8" fill="#${C.orange}"/><text x="195" y="117" text-anchor="middle" class="b" font-size="18" font-weight="700" fill="white">STYLE 3</text>
    <text x="110" y="207" class="h" font-size="61" fill="#${C.navy}">Balanced White Courseware</text>
    <text x="112" y="265" class="b" font-size="26" fill="#${C.text}">Blue owns hierarchy. Orange marks sections, borders, and learner actions.</text>
    <rect x="112" y="318" width="640" height="342" rx="10" fill="#${C.lightGray}" stroke="#${C.lineGray}"/>
    <text x="150" y="386" class="h" font-size="34" fill="#${C.navy}">Mini Case</text>
    <text x="150" y="462" class="b" font-size="25" fill="#${C.text}">A user logs in from two countries within</text><text x="150" y="496" class="b" font-size="25" fill="#${C.text}">ten minutes. The account has admin</text><text x="150" y="530" class="b" font-size="25" fill="#${C.text}">privileges and the alert is medium severity.</text>
    <rect x="150" y="584" width="240" height="50" rx="8" fill="#${C.orange}"/><text x="270" y="616" text-anchor="middle" class="b" font-size="19" font-weight="700" fill="white">Learner task</text>
    ${svgCard(806, 318, 594, 126, "Evidence", ["What fields prove or disprove", "impossible travel?"], C.navy)}
    ${svgCard(806, 474, 594, 126, "Decision", ["Would you escalate?", "Why or why not?"], C.orange)}
    ${svgCard(806, 630, 594, 126, "Notes", ["Write a two-line", "analyst summary."], C.navy)}
  `),
]).then(() => pptx.writeFile({ fileName: path.join(samplesDir, "diaas_white_brand_samples.pptx") }));
