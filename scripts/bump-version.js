#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const nextVersion = process.argv[2];
const semverPattern = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const changed = new Set();

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!nextVersion || !semverPattern.test(nextVersion)) {
  fail("Usage: node scripts/bump-version.js <semver>\nExample: node scripts/bump-version.js 3.0.1");
}

if (nextVersion === "3.0.20") {
  fail("DIAAS-SEC skips 3.0.20; use 3.1.0 after 3.0.19.");
}

function filePath(relativePath) {
  return path.join(root, relativePath);
}

function exists(relativePath) {
  return fs.existsSync(filePath(relativePath));
}

function read(relativePath) {
  return fs.readFileSync(filePath(relativePath), "utf8");
}

function writeIfChanged(relativePath, content) {
  const absolute = filePath(relativePath);
  const previous = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
  if (previous !== content) {
    fs.writeFileSync(absolute, content);
    changed.add(relativePath);
  }
}

function updateJson(relativePath, updater) {
  if (!exists(relativePath)) return;
  const data = JSON.parse(read(relativePath));
  updater(data);
  writeIfChanged(relativePath, `${JSON.stringify(data, null, 2)}\n`);
}

function updateReadme() {
  if (!exists("README.md")) return;

  let content = read("README.md");
  const versionLine = `Version: v${nextVersion}`;

  if (/^Version:\s*v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/m.test(content)) {
    content = content.replace(
      /^Version:\s*v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/m,
      versionLine
    );
  } else {
    content = content.replace(/(```[\s\S]*?```\n)/, `$1\n${versionLine}\n`);
  }

  content = content.replace(
    /(\|\s*Version\s*\|\s*)`?[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?`?(\s*\|)/,
    `$1\`${nextVersion}\`$2`
  );

  writeIfChanged("README.md", content);
}

function updateInstaller(relativePath) {
  if (!exists(relativePath)) return;
  let content = read(relativePath);
  content = content.replace(
    /APP_VERSION=(["'])[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\1/,
    `APP_VERSION="${nextVersion}"`
  );
  writeIfChanged(relativePath, content);
}

function updateVisibleUi(relativePath) {
  if (!exists(relativePath)) return;
  let content = read(relativePath);
  content = content.replace(
    /(<span class="sidebar-logo-ver" id="app-version-badge">)v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?(<\/span>)/g,
    `$1v${nextVersion}$2`
  );
  content = content.replace(
    /(app-version-badge['"]\);\s*if\s*\(el\)\s*el\.textContent\s*=\s*['"])v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?(['"])/g,
    `$1v${nextVersion}$2`
  );
  writeIfChanged(relativePath, content);
}

writeIfChanged("VERSION", `${nextVersion}\n`);

updateJson("package.json", (data) => {
  if (Object.prototype.hasOwnProperty.call(data, "version")) {
    data.version = nextVersion;
  }
});

updateJson("package-lock.json", (data) => {
  if (Object.prototype.hasOwnProperty.call(data, "version")) {
    data.version = nextVersion;
  }
  if (data.packages && data.packages[""] && Object.prototype.hasOwnProperty.call(data.packages[""], "version")) {
    data.packages[""].version = nextVersion;
  }
});

updateReadme();
updateInstaller("install.sh");
updateInstaller("update.sh");
updateVisibleUi("public/admin/index.html");
updateVisibleUi("public/analyst/index.html");

if (changed.size === 0) {
  console.log(`Version already set to ${nextVersion}; no files changed.`);
} else {
  console.log(`Updated version to ${nextVersion}. Files changed:`);
  for (const relativePath of [...changed].sort()) {
    console.log(`- ${relativePath}`);
  }
}
