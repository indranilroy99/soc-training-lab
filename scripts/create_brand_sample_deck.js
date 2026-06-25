const pptxgen = require("pptxgenjs");
const path = require("path");

const pptx = new pptxgen();
pptx.layout = "LAYOUT_WIDE";
pptx.author = "Codex";
pptx.company = "Diaas";
pptx.subject = "Diaas curriculum deck branding samples";
pptx.title = "Diaas Curriculum Brand Samples";
pptx.lang = "en-US";
pptx.theme = {
  headFontFace: "Georgia",
  bodyFontFace: "Aptos",
  lang: "en-US",
};
pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
pptx.layout = "CUSTOM_WIDE";

const C = {
  navy: "254482",
  orange: "F99602",
  white: "FFFFFF",
  black: "000000",
  lightGray: "F2F2F2",
  midGray: "D9D9D9",
  darkGray: "808080",
  ink: "30343B",
};

const OUT = path.resolve(__dirname, "../samples/diaas_curriculum_brand_samples.pptx");
const LOGO = path.resolve(__dirname, "../public/assets/diaas-logo.png");

function addLogo(slide, x = 11.42, y = 0.32, dark = false) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w: 1.34,
    h: 0.58,
    rectRadius: 0.04,
    fill: { color: C.white, transparency: dark ? 0 : 100 },
    line: { color: C.white, transparency: dark ? 0 : 100 },
  });
  slide.addImage({ path: LOGO, x: x + 0.08, y: y + 0.08, w: 1.16, h: 0.42 });
}

function addPageNum(slide, n, dark = false) {
  slide.addText(String(n).padStart(2, "0"), {
    x: 12.36,
    y: 6.92,
    w: 0.45,
    h: 0.22,
    fontFace: "Aptos",
    fontSize: 8,
    bold: true,
    color: dark ? "BFC8D9" : C.darkGray,
    margin: 0,
    align: "right",
  });
}

function sectionLabel(slide, text, x, y, dark = false) {
  slide.addShape(pptx.ShapeType.rect, {
    x,
    y: y + 0.08,
    w: 0.06,
    h: 0.38,
    fill: { color: C.orange },
    line: { color: C.orange },
  });
  slide.addText(text, {
    x: x + 0.18,
    y,
    w: 3,
    h: 0.35,
    fontFace: "Aptos",
    fontSize: 10,
    bold: true,
    color: dark ? C.white : C.navy,
    margin: 0,
    breakLine: false,
  });
}

function card(slide, { x, y, w, h, title, body, accent = C.orange, fill = C.white }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fill },
    line: { color: C.midGray, width: 1 },
    shadow: { type: "outer", color: "000000", opacity: 0.08, blur: 2, angle: 45, offset: 1 },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x,
    y,
    w: 0.08,
    h,
    fill: { color: accent },
    line: { color: accent },
  });
  slide.addText(title, {
    x: x + 0.28,
    y: y + 0.24,
    w: w - 0.5,
    h: 0.34,
    fontFace: "Georgia",
    fontSize: 16,
    bold: true,
    color: C.navy,
    margin: 0,
  });
  slide.addText(body, {
    x: x + 0.28,
    y: y + 0.72,
    w: w - 0.52,
    h: h - 0.92,
    fontFace: "Aptos",
    fontSize: 11,
    color: C.ink,
    breakLine: false,
    fit: "shrink",
    margin: 0,
    valign: "top",
  });
}

function addMiniIcon(slide, label, x, y, color = C.navy, textColor = C.white) {
  slide.addShape(pptx.ShapeType.ellipse, {
    x,
    y,
    w: 0.4,
    h: 0.4,
    fill: { color },
    line: { color },
  });
  slide.addText(label, {
    x,
    y: y + 0.06,
    w: 0.4,
    h: 0.18,
    fontFace: "Georgia",
    fontSize: 10,
    bold: true,
    align: "center",
    color: textColor,
    margin: 0,
  });
}

function slideA1() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.08, h: 7.5, fill: { color: C.navy }, line: { color: C.navy } });
  slide.addShape(pptx.ShapeType.line, { x: 0.58, y: 0.86, w: 0, h: 1.48, line: { color: C.white, width: 1.2 } });
  slide.addText("Sample A", { x: 0.92, y: 0.88, w: 2.4, h: 0.32, fontFace: "Aptos", fontSize: 10, bold: true, color: "DDE6F8", margin: 0 });
  slide.addText("Classic\\nCurriculum", { x: 0.92, y: 1.18, w: 2.88, h: 1.2, fontFace: "Georgia", fontSize: 28, bold: true, color: C.white, margin: 0, fit: "shrink" });
  slide.addText("Best for instructor-led modules, chapter openers, and polished classroom delivery.", {
    x: 0.92,
    y: 2.62,
    w: 2.65,
    h: 0.84,
    fontFace: "Georgia",
    fontSize: 12,
    bold: true,
    color: C.white,
    margin: 0,
    fit: "shrink",
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.92, y: 6.12, w: 2.1, h: 0.48, rectRadius: 0.05, fill: { color: C.orange }, line: { color: C.orange } });
  slide.addText("SOC 101", { x: 0.92, y: 6.22, w: 2.1, h: 0.24, fontFace: "Georgia", fontSize: 15, bold: true, align: "center", color: C.white, margin: 0 });

  addLogo(slide, 10.94, 0.42);
  sectionLabel(slide, "MODULE OPENER", 4.74, 0.86);
  slide.addText("Security Operations\\nFundamentals", {
    x: 4.72,
    y: 1.34,
    w: 5.7,
    h: 1.06,
    fontFace: "Georgia",
    fontSize: 29,
    bold: true,
    color: C.navy,
    margin: 0,
    fit: "shrink",
  });
  slide.addText("A calm, formal training style that closely follows the brand guideline layout: navy rail, orange accent, white content canvas, and restrained gray cards.", {
    x: 4.74,
    y: 2.56,
    w: 5.96,
    h: 0.58,
    fontFace: "Aptos",
    fontSize: 13,
    color: C.ink,
    margin: 0,
    fit: "shrink",
  });
  card(slide, { x: 4.75, y: 3.55, w: 2.25, h: 1.78, title: "Learn", body: "Core concepts, vocabulary, and mental models.", accent: C.orange, fill: "FAFAFA" });
  card(slide, { x: 7.24, y: 3.55, w: 2.25, h: 1.78, title: "Practice", body: "Guided examples and short checkpoints.", accent: C.navy, fill: "FAFAFA" });
  card(slide, { x: 9.74, y: 3.55, w: 2.25, h: 1.78, title: "Apply", body: "Hands-on triage, decision making, and review.", accent: C.orange, fill: "FAFAFA" });
  slide.addShape(pptx.ShapeType.roundRect, { x: 4.75, y: 5.85, w: 5.1, h: 0.64, rectRadius: 0.05, fill: { color: C.lightGray }, line: { color: C.lightGray } });
  slide.addText("Design signal: traditional, trustworthy, structured", { x: 5.08, y: 6.06, w: 4.5, h: 0.18, fontFace: "Aptos", fontSize: 10.5, bold: true, color: C.navy, margin: 0 });
  addPageNum(slide, 1);
}

function slideA2() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.68, fill: { color: C.navy }, line: { color: C.navy } });
  addLogo(slide, 11.25, 0.16, true);
  slide.addText("Sample A: Lesson Anatomy", { x: 0.62, y: 0.2, w: 5.8, h: 0.22, fontFace: "Georgia", fontSize: 17, bold: true, color: C.white, margin: 0 });
  slide.addText("From alert to incident: the SOC triage path", { x: 0.78, y: 1.06, w: 7.4, h: 0.5, fontFace: "Georgia", fontSize: 27, bold: true, color: C.navy, margin: 0 });
  slide.addText("A content slide style for curriculum units where every session has a clear learning arc.", { x: 0.82, y: 1.72, w: 5.6, h: 0.35, fontFace: "Aptos", fontSize: 12, color: C.ink, margin: 0 });
  const steps = [
    ["1", "Signal", "Alert arrives from SIEM, EDR, cloud, or identity tooling."],
    ["2", "Context", "Analyst gathers host, user, network, and process evidence."],
    ["3", "Decision", "Classify severity, document rationale, and choose next action."],
    ["4", "Escalation", "Hand off clear evidence and response recommendations."],
  ];
  steps.forEach(([num, title, body], idx) => {
    const x = 0.82 + idx * 3.0;
    slide.addShape(pptx.ShapeType.roundRect, { x, y: 2.42, w: 2.46, h: 2.18, rectRadius: 0.06, fill: { color: idx % 2 ? "FAFAFA" : C.lightGray }, line: { color: C.midGray, width: 1 } });
    addMiniIcon(slide, num, x + 0.22, 2.72, idx % 2 ? C.navy : C.orange);
    slide.addText(title, { x: x + 0.78, y: 2.74, w: 1.42, h: 0.25, fontFace: "Georgia", fontSize: 15, bold: true, color: C.navy, margin: 0 });
    slide.addText(body, { x: x + 0.28, y: 3.36, w: 1.92, h: 0.78, fontFace: "Aptos", fontSize: 10.5, color: C.ink, margin: 0, fit: "shrink" });
    if (idx < 3) slide.addShape(pptx.ShapeType.chevron, { x: x + 2.55, y: 3.22, w: 0.26, h: 0.34, fill: { color: C.orange }, line: { color: C.orange } });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.82, y: 5.22, w: 11.52, h: 0.86, rectRadius: 0.06, fill: { color: C.navy }, line: { color: C.navy } });
  slide.addText("Use this direction when you want the deck to feel closest to the official brand-guide screenshots.", {
    x: 1.14,
    y: 5.48,
    w: 9.8,
    h: 0.24,
    fontFace: "Georgia",
    fontSize: 14,
    bold: true,
    color: C.white,
    margin: 0,
  });
  slide.addShape(pptx.ShapeType.rect, { x: 11.26, y: 5.22, w: 0.08, h: 0.86, fill: { color: C.orange }, line: { color: C.orange } });
  addPageNum(slide, 2);
}

function slideB1() {
  const slide = pptx.addSlide();
  slide.background = { color: C.navy };
  addLogo(slide, 11.25, 0.36, true);
  sectionLabel(slide, "SAMPLE B", 0.74, 0.62, true);
  slide.addText("Analyst\\nCommand View", { x: 0.74, y: 1.1, w: 4.8, h: 1.15, fontFace: "Georgia", fontSize: 32, bold: true, color: C.white, margin: 0 });
  slide.addText("A sharper, more operational style for SOC workflows, metrics, dashboards, and analyst decision points.", { x: 0.76, y: 2.58, w: 3.65, h: 0.72, fontFace: "Aptos", fontSize: 12, color: "DDE6F8", margin: 0, fit: "shrink" });
  const kpis = [["12", "Alerts"], ["4", "True positives"], ["18m", "Median triage"]];
  kpis.forEach(([num, label], i) => {
    const x = 5.1 + i * 2.28;
    slide.addShape(pptx.ShapeType.roundRect, { x, y: 1.02, w: 1.9, h: 1.12, rectRadius: 0.05, fill: { color: "FFFFFF", transparency: 6 }, line: { color: "6A7DA6", transparency: 30 } });
    slide.addText(num, { x: x + 0.2, y: 1.22, w: 1.2, h: 0.36, fontFace: "Georgia", fontSize: 27, bold: true, color: i === 1 ? C.orange : C.white, margin: 0 });
    slide.addText(label, { x: x + 0.22, y: 1.72, w: 1.4, h: 0.18, fontFace: "Aptos", fontSize: 8.5, bold: true, color: "DDE6F8", margin: 0 });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 5.1, y: 2.58, w: 6.72, h: 3.66, rectRadius: 0.05, fill: { color: C.white }, line: { color: "6A7DA6", transparency: 60 } });
  slide.addText("Triage Workflow", { x: 5.44, y: 2.9, w: 2.6, h: 0.32, fontFace: "Georgia", fontSize: 18, bold: true, color: C.navy, margin: 0 });
  const rows = [
    ["Collect", "Host timeline, user activity, source IP"],
    ["Correlate", "Match indicators across SIEM and EDR"],
    ["Classify", "Benign, suspicious, confirmed incident"],
    ["Respond", "Contain, escalate, or close with evidence"],
  ];
  rows.forEach(([title, body], i) => {
    const y = 3.42 + i * 0.55;
    addMiniIcon(slide, String(i + 1), 5.48, y - 0.04, i === 2 ? C.orange : C.navy);
    slide.addText(title, { x: 6.02, y, w: 1.24, h: 0.18, fontFace: "Aptos", fontSize: 10.5, bold: true, color: C.navy, margin: 0 });
    slide.addText(body, { x: 7.34, y, w: 3.75, h: 0.18, fontFace: "Aptos", fontSize: 10, color: C.ink, margin: 0 });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.74, y: 5.42, w: 3.65, h: 0.58, rectRadius: 0.04, fill: { color: C.orange }, line: { color: C.orange } });
  slide.addText("Design signal: operational, modern, high contrast", { x: 0.98, y: 5.62, w: 3.15, h: 0.14, fontFace: "Aptos", fontSize: 8.7, bold: true, color: C.white, margin: 0 });
  addPageNum(slide, 3, true);
}

function slideB2() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.48, fill: { color: C.navy }, line: { color: C.navy } });
  addLogo(slide, 11.26, 0.76);
  sectionLabel(slide, "SAMPLE B", 0.74, 0.82);
  slide.addText("Detection lifecycle matrix", { x: 0.74, y: 1.22, w: 6.4, h: 0.45, fontFace: "Georgia", fontSize: 26, bold: true, color: C.navy, margin: 0 });
  slide.addText("For dense technical slides where learners compare artifacts, owners, and expected outcomes.", { x: 0.76, y: 1.84, w: 6.35, h: 0.3, fontFace: "Aptos", fontSize: 11.5, color: C.ink, margin: 0 });
  const headers = ["Stage", "Analyst action", "Evidence", "Outcome"];
  const widths = [1.65, 3.34, 3.12, 2.95];
  let x = 0.76;
  headers.forEach((h, i) => {
    slide.addShape(pptx.ShapeType.rect, { x, y: 2.48, w: widths[i], h: 0.5, fill: { color: C.navy }, line: { color: C.navy } });
    slide.addText(h, { x: x + 0.14, y: 2.64, w: widths[i] - 0.2, h: 0.12, fontFace: "Aptos", fontSize: 8.5, bold: true, color: C.white, margin: 0 });
    x += widths[i];
  });
  const data = [
    ["Prepare", "Define use case and hypothesis", "Threat intel, log map", "Review-ready rule plan"],
    ["Build", "Write detection and test logic", "Sample events, fields", "Candidate analytic"],
    ["Validate", "Tune false positives", "Historical alerts", "Accepted signal quality"],
    ["Operate", "Monitor performance", "Cases, feedback", "Improvement backlog"],
  ];
  data.forEach((row, r) => {
    let cx = 0.76;
    const y = 2.98 + r * 0.66;
    row.forEach((cell, c) => {
      slide.addShape(pptx.ShapeType.rect, { x: cx, y, w: widths[c], h: 0.66, fill: { color: r % 2 ? C.white : C.lightGray }, line: { color: "E4E4E4", width: 0.5 } });
      slide.addText(cell, { x: cx + 0.14, y: y + 0.17, w: widths[c] - 0.24, h: 0.2, fontFace: c === 0 ? "Georgia" : "Aptos", fontSize: c === 0 ? 10.5 : 9.4, bold: c === 0, color: c === 0 ? C.navy : C.ink, margin: 0, fit: "shrink" });
      cx += widths[c];
    });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.76, y: 6.06, w: 11.06, h: 0.38, rectRadius: 0.03, fill: { color: C.orange }, line: { color: C.orange } });
  slide.addText("Use this direction when the curriculum includes many tools, detections, case data, and review tables.", { x: 1.02, y: 6.18, w: 10.2, h: 0.12, fontFace: "Aptos", fontSize: 8.8, bold: true, color: C.white, margin: 0 });
  addPageNum(slide, 4);
}

function slideC1() {
  const slide = pptx.addSlide();
  slide.background = { color: C.lightGray };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 7.5, fill: { color: C.lightGray }, line: { color: C.lightGray } });
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 1.0, fill: { color: C.white }, line: { color: C.white } });
  addLogo(slide, 11.24, 0.22);
  sectionLabel(slide, "SAMPLE C", 0.72, 0.34);
  slide.addText("Workshop Lab Style", { x: 0.72, y: 1.36, w: 5.6, h: 0.52, fontFace: "Georgia", fontSize: 29, bold: true, color: C.navy, margin: 0 });
  slide.addText("A more hands-on style for labs, exercises, worksheets, and guided analyst practice.", { x: 0.74, y: 2.04, w: 5.3, h: 0.35, fontFace: "Aptos", fontSize: 12, color: C.ink, margin: 0 });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.78, y: 2.72, w: 5.32, h: 2.9, rectRadius: 0.05, fill: { color: C.navy }, line: { color: C.navy } });
  slide.addShape(pptx.ShapeType.rect, { x: 0.78, y: 2.72, w: 5.32, h: 0.42, fill: { color: "1D3566" }, line: { color: "1D3566" } });
  ["", "", ""].forEach((_, i) => slide.addShape(pptx.ShapeType.ellipse, { x: 1.02 + i * 0.22, y: 2.87, w: 0.08, h: 0.08, fill: { color: i === 0 ? C.orange : "BFC8D9" }, line: { color: i === 0 ? C.orange : "BFC8D9" } }));
  slide.addText("lab-01: inspect suspicious login", { x: 1.0, y: 3.38, w: 4.6, h: 0.22, fontFace: "Courier New", fontSize: 11, color: C.white, margin: 0 });
  slide.addText("> query identity events\\n> identify impossible travel\\n> document evidence\\n> decide: close or escalate", {
    x: 1.0,
    y: 3.82,
    w: 4.58,
    h: 1.05,
    fontFace: "Courier New",
    fontSize: 10,
    color: "DDE6F8",
    margin: 0,
    breakLine: false,
  });
  const tasks = [["01", "Read the alert"], ["02", "Collect context"], ["03", "Write analyst notes"], ["04", "Compare with answer key"]];
  tasks.forEach(([num, label], i) => {
    const x = 6.7 + (i % 2) * 2.72;
    const y = 2.72 + Math.floor(i / 2) * 1.24;
    slide.addShape(pptx.ShapeType.roundRect, { x, y, w: 2.34, h: 0.86, rectRadius: 0.05, fill: { color: C.white }, line: { color: C.midGray } });
    addMiniIcon(slide, num, x + 0.18, y + 0.22, i === 0 ? C.orange : C.navy);
    slide.addText(label, { x: x + 0.74, y: y + 0.33, w: 1.38, h: 0.16, fontFace: "Aptos", fontSize: 9.2, bold: true, color: C.ink, margin: 0, fit: "shrink" });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 6.7, y: 5.16, w: 5.06, h: 0.58, rectRadius: 0.05, fill: { color: C.orange }, line: { color: C.orange } });
  slide.addText("Design signal: practical, guided, interactive", { x: 7.02, y: 5.36, w: 4.2, h: 0.14, fontFace: "Aptos", fontSize: 9, bold: true, color: C.white, margin: 0 });
  addPageNum(slide, 5);
}

function slideChooser() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.62, fill: { color: C.navy }, line: { color: C.navy } });
  addLogo(slide, 11.25, 0.14, true);
  slide.addText("Choose a direction", { x: 0.74, y: 1.02, w: 4.6, h: 0.5, fontFace: "Georgia", fontSize: 29, bold: true, color: C.navy, margin: 0 });
  slide.addText("All three use the same Diaas colors. The choice is mostly about teaching style and density.", { x: 0.76, y: 1.72, w: 6.2, h: 0.28, fontFace: "Aptos", fontSize: 11.5, color: C.ink, margin: 0 });
  const choices = [
    ["A", "Classic Curriculum", "Closest to your guideline screenshots. Best for polished instructor-led training."],
    ["B", "Analyst Command View", "Darker, sharper, and better for SOC workflows, metrics, and dashboards."],
    ["C", "Workshop Lab Style", "Most hands-on. Best for exercises, labs, answer keys, and learner activities."],
  ];
  choices.forEach(([letter, title, body], i) => {
    const x = 0.82 + i * 4.05;
    slide.addShape(pptx.ShapeType.roundRect, { x, y: 2.55, w: 3.46, h: 2.95, rectRadius: 0.06, fill: { color: i === 1 ? C.navy : "FAFAFA" }, line: { color: i === 1 ? C.navy : C.midGray, width: 1 } });
    slide.addShape(pptx.ShapeType.roundRect, { x: x + 0.3, y: 2.93, w: 0.72, h: 0.54, rectRadius: 0.04, fill: { color: C.orange }, line: { color: C.orange } });
    slide.addText(letter, { x: x + 0.3, y: 3.08, w: 0.72, h: 0.16, fontFace: "Georgia", fontSize: 14, bold: true, align: "center", color: C.white, margin: 0 });
    slide.addText(title, { x: x + 0.3, y: 3.82, w: 2.6, h: 0.42, fontFace: "Georgia", fontSize: 16, bold: true, color: i === 1 ? C.white : C.navy, margin: 0, fit: "shrink" });
    slide.addText(body, { x: x + 0.3, y: 4.52, w: 2.7, h: 0.62, fontFace: "Aptos", fontSize: 9.8, color: i === 1 ? "DDE6F8" : C.ink, margin: 0, fit: "shrink" });
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.82, y: 6.2, w: 11.56, h: 0.42, rectRadius: 0.04, fill: { color: C.lightGray }, line: { color: C.lightGray } });
  slide.addText("Recommendation: choose A for formal courseware, B for advanced SOC modules, or C for lab-heavy curriculum.", { x: 1.1, y: 6.34, w: 10.8, h: 0.12, fontFace: "Aptos", fontSize: 9, bold: true, color: C.navy, margin: 0 });
  addPageNum(slide, 6);
}

slideA1();
slideA2();
slideB1();
slideB2();
slideC1();
slideChooser();

pptx.writeFile({ fileName: OUT });
