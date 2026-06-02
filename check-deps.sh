#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════
#  DIAAS-SEC — Dependency Check & Auto-Fix
#  Run this on any Ubuntu/Debian machine to verify and
#  install all missing dependencies without reinstalling
#  the full platform.
#
#  Usage: bash check-deps.sh
# ══════════════════════════════════════════════════════════
set -e

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; RESET='\033[0m'

ok()   { echo -e "  ${GREEN}✓${RESET}  $*"; }
miss() { echo -e "  ${RED}✗${RESET}  $*"; }
info() { echo -e "  ${CYAN}→${RESET}  $*"; }

echo ""
echo -e "${BOLD}DIAAS-SEC — Dependency Check${RESET}"
echo "────────────────────────────────────────────"

MISSING=()
NEEDS_FIX=()

# ── OS ─────────────────────────────────────────────────────
if [ -f /etc/lsb-release ]; then
  . /etc/lsb-release
  echo -e "\n  OS: ${BOLD}${DISTRIB_DESCRIPTION}${RESET}"
  MAJOR=$(echo "$DISTRIB_RELEASE" | cut -d. -f1)
  if [ "$DISTRIB_ID" = "Ubuntu" ] && [ "$MAJOR" -ge 22 ]; then
    ok "Ubuntu $DISTRIB_RELEASE — supported ✓"
  elif [ "$DISTRIB_ID" = "Ubuntu" ]; then
    miss "Ubuntu $DISTRIB_RELEASE — upgrade to 22.04 or 24.04 LTS recommended"
  fi
elif [ -f /etc/debian_version ]; then
  echo -e "\n  OS: Debian $(cat /etc/debian_version)"
fi
echo ""

# ── Check each dependency ──────────────────────────────────

# git
if command -v git &>/dev/null; then
  ok "git $(git --version | awk '{print $3}')"
else
  miss "git — not installed"; MISSING+=("git")
fi

# curl
if command -v curl &>/dev/null; then
  ok "curl $(curl --version | head -1 | awk '{print $2}')"
else
  miss "curl — not installed"; MISSING+=("curl")
fi

# Node.js
if command -v node &>/dev/null; then
  NODE_VER=$(node -e "process.stdout.write(process.versions.node.split('.')[0])")
  if [ "$NODE_VER" -ge 18 ]; then
    ok "Node.js $(node --version)"
  else
    miss "Node.js $(node --version) — too old, need 18+"; NEEDS_FIX+=("nodejs")
  fi
else
  miss "Node.js — not installed"; MISSING+=("nodejs")
fi

# npm
if command -v npm &>/dev/null; then
  ok "npm $(npm --version)"
else
  miss "npm — not installed"; MISSING+=("npm")
fi

# build-essential (gcc, make, g++)
if command -v gcc &>/dev/null && command -v make &>/dev/null; then
  ok "build-essential (gcc $(gcc --version | head -1 | grep -oE '[0-9]+\.[0-9]+' | head -1))"
else
  miss "build-essential — not installed (required to compile better-sqlite3)"; MISSING+=("build-essential")
fi

# python3 (required by node-gyp to compile native modules)
if command -v python3 &>/dev/null; then
  ok "python3 $(python3 --version | awk '{print $2}')"
else
  miss "python3 — not installed (required by node-gyp)"; MISSING+=("python3")
fi

# SQLite dev headers
if dpkg -s libsqlite3-dev &>/dev/null 2>&1; then
  ok "libsqlite3-dev (SQLite development headers)"
elif rpm -q sqlite-devel &>/dev/null 2>&1; then
  ok "sqlite-devel (SQLite development headers)"
else
  miss "libsqlite3-dev — not installed (may be needed by better-sqlite3)"; MISSING+=("libsqlite3-dev")
fi

# apache2
if command -v apache2 &>/dev/null || command -v httpd &>/dev/null; then
  ok "Apache web server"
else
  miss "Apache2 — not installed (optional, for reverse proxy on port 80)"; MISSING+=("apache2")
fi

# sqlite3 CLI (for manual DB inspection)
if command -v sqlite3 &>/dev/null; then
  ok "sqlite3 CLI"
else
  miss "sqlite3 — not installed (optional, for manual DB inspection)"; MISSING+=("sqlite3")
fi

# DIAAS-SEC platform files
INSTALL_DIR="/var/www/diaas-sec"
echo ""
echo "  Platform:"
if [ -d "$INSTALL_DIR" ]; then
  ok "Platform directory: $INSTALL_DIR"
else
  miss "Platform not installed at $INSTALL_DIR"
fi
if [ -f "$INSTALL_DIR/database/diaas.db" ]; then
  DB_SIZE=$(du -sh "$INSTALL_DIR/database/diaas.db" 2>/dev/null | cut -f1)
  ok "Database exists ($DB_SIZE)"
else
  miss "Database not found — run: node $INSTALL_DIR/database/seed.js"
fi
if [ -d "$INSTALL_DIR/node_modules" ]; then
  ok "node_modules installed"
else
  miss "node_modules missing — run: cd $INSTALL_DIR && npm install"
fi
if systemctl is-active --quiet diaas-sec 2>/dev/null; then
  ok "systemd service: running"
elif systemctl is-enabled --quiet diaas-sec 2>/dev/null; then
  miss "systemd service: enabled but not running — run: sudo systemctl start diaas-sec"
else
  miss "systemd service: not configured (manual start only)"
fi

# ── Summary & auto-fix ─────────────────────────────────────
echo ""
echo "────────────────────────────────────────────"
TOTAL_ISSUES=$(( ${#MISSING[@]} + ${#NEEDS_FIX[@]} ))

if [ "$TOTAL_ISSUES" -eq 0 ]; then
  echo -e "\n${GREEN}${BOLD}  ✓ All dependencies satisfied — platform is ready.${RESET}\n"
  exit 0
fi

echo -e "\n${YELLOW}  Found $TOTAL_ISSUES issue(s).${RESET}"

if [ ${#MISSING[@]} -gt 0 ]; then
  echo -e "\n  Missing: ${MISSING[*]}"
fi
if [ ${#NEEDS_FIX[@]} -gt 0 ]; then
  echo -e "  Needs update: ${NEEDS_FIX[*]}"
fi

echo ""
read -p "  Auto-fix all issues? [Y/n]: " FIX
if [[ "${FIX:-Y}" =~ ^[Yy]$ ]]; then
  echo ""

  # Install apt packages
  APT_PKGS=()
  for pkg in "${MISSING[@]}"; do
    case "$pkg" in
      nodejs)
        info "Installing Node.js 22 LTS via NodeSource..."
        sudo apt-get update -qq
        sudo apt-get install -y -qq ca-certificates curl gnupg
        curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
        sudo apt-get install -y -qq nodejs
        ;;
      *)
        APT_PKGS+=("$pkg")
        ;;
    esac
  done

  if [ ${#APT_PKGS[@]} -gt 0 ]; then
    info "Installing: ${APT_PKGS[*]}"
    sudo apt-get update -qq
    sudo apt-get install -y -qq "${APT_PKGS[@]}"
  fi

  # Upgrade Node.js if too old
  for pkg in "${NEEDS_FIX[@]}"; do
    if [ "$pkg" = "nodejs" ]; then
      info "Upgrading Node.js to 22 LTS..."
      curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
      sudo apt-get install -y -qq nodejs
    fi
  done

  echo ""
  echo -e "${GREEN}  ✓ Fix complete. Re-run this script to verify.${RESET}"
  echo ""
else
  echo ""
  info "Skipped. Fix manually then re-run this script."
  echo ""
fi
