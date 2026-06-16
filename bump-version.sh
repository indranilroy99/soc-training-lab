#!/usr/bin/env bash
# ── DIAAS-SEC Version Bump ────────────────────────────────────────────────────
# Usage: bash bump-version.sh [patch|minor|major] "commit message"
#   patch  → 2.1.0 → 2.1.1  (bug fixes)
#   minor  → 2.1.0 → 2.2.0  (new features)
#   major  → 2.1.0 → 3.0.0  (breaking changes)
# Example: bash bump-version.sh patch "fix: answer bug in lab-s2-01"
# ─────────────────────────────────────────────────────────────────────────────
set -e

BUMP=${1:-patch}
MSG=${2:-"chore: version bump"}

if [ ! -f VERSION ]; then
  echo "ERROR: Run this from /var/www/diaas-sec" && exit 1
fi

CURRENT=$(cat VERSION | tr -d '[:space:]')
IFS='.' read -r MAJOR MINOR PATCH <<< "$CURRENT"

case "$BUMP" in
  major) MAJOR=$((MAJOR+1)); MINOR=0; PATCH=0 ;;
  minor) MINOR=$((MINOR+1)); PATCH=0 ;;
  patch) PATCH=$((PATCH+1)) ;;
  *) echo "Usage: bash bump-version.sh [patch|minor|major] 'message'" && exit 1 ;;
esac

NEW="$MAJOR.$MINOR.$PATCH"

if [ "$NEW" = "3.0.20" ]; then
  NEW="3.1.0"
fi

echo "$NEW" > VERSION

# Update package metadata
node -e "
const fs = require('fs');
for (const file of ['package.json', 'package-lock.json']) {
  if (!fs.existsSync(file)) continue;
  const pkg = JSON.parse(fs.readFileSync(file,'utf8'));
  pkg.version = '$NEW';
  if (pkg.packages && pkg.packages['']) pkg.packages[''].version = '$NEW';
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}
"

echo ""
echo "  Version bumped: $CURRENT → $NEW"
echo ""
echo "  Commit and push:"
echo "    git add VERSION package.json package-lock.json"
echo "    git commit -m \"$MSG\""
echo "    git push origin main"
echo ""
