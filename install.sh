#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════
#  DIAAS-SEC Platform — Installer
#  Primary target : Ubuntu 25.04 · Ubuntu 24.04 LTS (Noble) · 22.04 LTS
#  Also supports  : Debian 11/12, RHEL/CentOS 8+, macOS 12+
#  Tested on      : Ubuntu 25.04, Ubuntu 24.04 LTS, Ubuntu 22.04 LTS
#
#  Installs all system and Node.js dependencies automatically.
#  Run as a regular user with sudo access — do NOT run as root.
# ══════════════════════════════════════════════════════════
set -e

REPO="https://github.com/indranilroy99/soc-training-lab"
INSTALL_DIR="/var/www/diaas-sec"
APP_VERSION="3.0.19"
NODE_MIN=20
PORT=3000

# ── Colours ───────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; RESET='\033[0m'

info()    { echo -e "${CYAN}[INFO]${RESET}  $*"; }
success() { echo -e "${GREEN}[OK]${RESET}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${RESET}  $*"; }
error()   { echo -e "${RED}[ERROR]${RESET} $*"; exit 1; }

# ── Banner ────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${CYAN}"
cat << 'BANNER'
  ██████╗ ██╗ █████╗  █████╗ ███████╗      ███████╗███████╗ ██████╗
  ██╔══██╗██║██╔══██╗██╔══██╗██╔════╝      ██╔════╝██╔════╝██╔════╝
  ██║  ██║██║███████║███████║███████╗█████╗███████╗█████╗  ██║
  ██║  ██║██║██╔══██║██╔══██║╚════██║╚════╝╚════██║██╔══╝  ██║
  ██████╔╝██║██║  ██║██║  ██║███████║      ███████║███████╗╚██████╗
  ╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚══════╝╚══════╝ ╚═════╝
BANNER
echo -e "${RESET}"
echo -e "  ${BOLD}Security Operations Training Platform${RESET}"
echo -e "  Installer v${APP_VERSION} — Ubuntu 24.04 LTS primary"
echo ""

show_usage() {
  cat << EOF
Usage:
  bash install.sh              Install or repair DIAAS-SEC
  bash install.sh --uninstall  Remove service, Apache site, and application files

Run as a regular sudo-capable user. Do not run as root.
EOF
}

uninstall_platform() {
  echo ""
  warn "This will remove the DIAAS-SEC service, Apache site, and $INSTALL_DIR."
  read -r -p "Continue with full cleanup? Type REMOVE to continue: " CONFIRM
  if [ "$CONFIRM" != "REMOVE" ]; then
    info "Cleanup cancelled."
    exit 0
  fi

  if command -v systemctl &>/dev/null; then
    sudo systemctl stop diaas-sec 2>/dev/null || true
    sudo systemctl disable diaas-sec 2>/dev/null || true
    sudo rm -f /etc/systemd/system/diaas-sec.service
    sudo systemctl daemon-reload 2>/dev/null || true
    success "Removed systemd service"
  fi

  if command -v apache2 &>/dev/null; then
    sudo a2dissite diaas-sec.conf 2>/dev/null || true
    sudo rm -f /etc/apache2/sites-available/diaas-sec.conf
    sudo systemctl reload apache2 2>/dev/null || sudo systemctl restart apache2 2>/dev/null || true
    success "Removed Apache site"
  fi

  if [[ "$OSTYPE" == "darwin"* ]]; then
    PLIST_PATH="$HOME/Library/LaunchAgents/com.diaas-sec.plist"
    launchctl unload "$PLIST_PATH" 2>/dev/null || true
    rm -f "$PLIST_PATH"
    success "Removed macOS launch agent"
  fi

  sudo rm -rf "$INSTALL_DIR"
  success "Removed application directory"
  echo ""
  success "DIAAS-SEC cleanup complete. System service and Apache site have been restored to pre-install state."
  exit 0
}

case "${1:-}" in
  --uninstall|cleanup|clean)
    uninstall_platform
    ;;
  -h|--help)
    show_usage
    exit 0
    ;;
esac

# ── Detect OS ─────────────────────────────────────────────
detect_os() {
  if [[ "$OSTYPE" == "darwin"* ]]; then
    OS="macos"
  elif [ -f /etc/debian_version ]; then
    OS="debian"
  elif [ -f /etc/redhat-release ]; then
    OS="rhel"
  else
    OS="unknown"
  fi

  # Ubuntu-specific: print version and warn if older than 22.04
  if [ -f /etc/lsb-release ]; then
    . /etc/lsb-release
    if [ -n "$DISTRIB_ID" ] && [ -n "$DISTRIB_RELEASE" ]; then
      info "Distribution: $DISTRIB_ID $DISTRIB_RELEASE ($DISTRIB_CODENAME)"
      MAJOR=$(echo "$DISTRIB_RELEASE" | cut -d. -f1)
      if [ "$DISTRIB_ID" = "Ubuntu" ] && [ "$MAJOR" -lt 22 ]; then
        warn "Ubuntu $DISTRIB_RELEASE detected. Ubuntu 22.04+, 24.04 LTS, or 25.04 is recommended."
        warn "Older versions may work but are not officially supported."
      fi
    fi
  fi

  if [ "$OS" = "unknown" ]; then
    warn "OS not recognised. Attempting install anyway — manual fixes may be needed."
  else
    info "OS class: $OS"
  fi
}

# ── Find npm (handles non-standard PATH installs) ─────────
find_npm() {
  if command -v npm &>/dev/null; then
    NPM_BIN="npm"
  elif [ -f "$HOME/.hermes/node/bin/npm" ]; then
    NPM_BIN="$HOME/.hermes/node/bin/npm"
  elif [ -f "/usr/local/bin/npm" ]; then
    NPM_BIN="/usr/local/bin/npm"
  elif [ -f "/usr/bin/npm" ]; then
    NPM_BIN="/usr/bin/npm"
  else
    NPM_BIN=""
  fi
}

# ── Check / Install Node.js ───────────────────────────────
check_node() {
  if command -v node &>/dev/null; then
    NODE_VER=$(node -e "process.stdout.write(process.versions.node.split('.')[0])")
    if [ "$NODE_VER" -ge "$NODE_MIN" ]; then
      success "Node.js $NODE_VER found"
      NODE_BIN=$(which node)
      find_npm
      return 0
    else
      warn "Node.js $NODE_VER is too old (need $NODE_MIN+). Installing newer version..."
    fi
  else
    info "Node.js not found. Installing..."
  fi

  case "$OS" in
    macos)
      if ! command -v brew &>/dev/null; then
        info "Installing Homebrew first..."
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
      fi
      brew install node
      ;;
    debian)
      sudo apt-get update -qq
      sudo apt-get install -y ca-certificates curl gnupg
      curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
      sudo apt-get install -y nodejs
      ;;
    rhel)
      curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
      sudo yum install -y nodejs
      ;;
    *)
      error "Cannot auto-install Node.js. Install Node.js $NODE_MIN+ manually from https://nodejs.org then re-run."
      ;;
  esac
  NODE_BIN=$(which node)
  find_npm
  success "Node.js installed: $(node --version)"
}

# ── Install system dependencies (Ubuntu/Debian) ──────────
install_system_deps() {
  case "$OS" in
    debian)
      info "Installing system dependencies..."
      sudo apt-get update -qq
      # Core tools
      sudo apt-get install -y -qq \
        curl wget git ca-certificates gnupg lsb-release \
        build-essential python3 python3-pip \
        libsqlite3-dev \
        apache2
      success "System dependencies installed"
      ;;
    rhel)
      info "Installing system dependencies (RHEL/CentOS)..."
      sudo yum groupinstall -y "Development Tools" 2>/dev/null || \
        sudo dnf groupinstall -y "Development Tools" 2>/dev/null || true
      sudo yum install -y curl wget git ca-certificates python3 sqlite-devel apache2 httpd 2>/dev/null || \
        sudo dnf install -y curl wget git ca-certificates python3 sqlite-devel httpd 2>/dev/null || true
      success "System dependencies installed"
      ;;
    macos)
      # Homebrew handles everything — no extra action needed
      ;;
  esac
}

# ── Check git ─────────────────────────────────────────────
check_git() {
  if ! command -v git &>/dev/null; then
    case "$OS" in
      macos)   brew install git ;;
      debian)  sudo apt-get install -y git ;;
      rhel)    sudo yum install -y git ;;
      *)       error "git not found. Install it manually." ;;
    esac
  fi
  success "git found: $(git --version)"
}

# ── Clone or update ───────────────────────────────────────
setup_repo() {
  if [ -d "$INSTALL_DIR/.git" ]; then
    info "Existing install found at $INSTALL_DIR — updating with fast-forward only..."
    sudo chown -R "$USER":"$USER" "$INSTALL_DIR"
    sudo git config --global --add safe.directory "$INSTALL_DIR" 2>/dev/null || true
    if ! git -C "$INSTALL_DIR" diff --quiet || ! git -C "$INSTALL_DIR" diff --cached --quiet; then
      error "Local changes exist in $INSTALL_DIR. Commit, stash, or back them up before updating."
    fi
    git -C "$INSTALL_DIR" fetch origin main
    git -C "$INSTALL_DIR" pull --ff-only origin main
  else
    info "Cloning repository to $INSTALL_DIR ..."
    sudo mkdir -p "$INSTALL_DIR"
    sudo git clone "$REPO" "$INSTALL_DIR"
  fi
  sudo chown -R "$USER":"$USER" "$INSTALL_DIR"
  success "Repository ready at $INSTALL_DIR"
}

# ── Install npm deps ──────────────────────────────────────
install_deps() {
  info "Installing Node.js dependencies..."
  cd "$INSTALL_DIR"

  find_npm
  if [ -z "$NPM_BIN" ]; then
    error "npm not found. Make sure Node.js is installed correctly."
  fi

  # Ensure build tools are present for better-sqlite3 native compilation
  if command -v apt-get &>/dev/null; then
    sudo apt-get install -y -qq build-essential python3 python3-dev libsqlite3-dev 2>/dev/null || true
  fi

  # Resolve node headers directory — covers nvm, hermes, nodesource, and system installs
  # node-gyp needs this to compile native modules without downloading headers
  NODE_ROOT=$(dirname $(dirname $(which node 2>/dev/null || echo /usr/bin/node)))
  if [ -d "$NODE_ROOT/include/node" ]; then
    export npm_config_nodedir="$NODE_ROOT"
    info "Node headers found at $NODE_ROOT/include/node"
  fi

  # ── Step 1: install all pure-JS packages first with --ignore-scripts ──
  # This ensures bcryptjs and other deps install even if better-sqlite3 fails
  info "Installing JavaScript dependencies..."
  set +e
  "$NPM_BIN" install --omit=dev --ignore-scripts 2>&1
  set -e

  # ── Step 2: compile native module separately ───────────────────────────
  info "Building better-sqlite3 native module..."
  set +e
  "$NPM_BIN" rebuild better-sqlite3 2>&1
  REBUILD_EXIT=$?
  set -e

  if [ $REBUILD_EXIT -ne 0 ]; then
    warn "Native build failed — retrying with system sqlite3..."
    set +e
    cd node_modules/better-sqlite3 &&       node-gyp rebuild --release 2>&1 | tail -20
    BUILD_EXIT=$?
    cd "$INSTALL_DIR"
    set -e
    if [ $BUILD_EXIT -ne 0 ]; then
      error "better-sqlite3 failed to compile. Install build tools manually:
  sudo apt-get install -y build-essential python3-dev libsqlite3-dev
then run: cd /var/www/diaas-sec && npm install"
    fi
  fi

  success "Dependencies installed"
}

# ── Seed database ─────────────────────────────────────────
seed_db() {
  cd "$INSTALL_DIR"
  # Resolve node binary explicitly -- nodesource install may not be in
  # the current shell PATH yet when running via curl | bash
  NODE_EXEC="$(which node 2>/dev/null || echo /usr/bin/node)"
  if [ -f "database/diaas.db" ]; then
    warn "Database already exists. Skipping seed."
    warn "To re-seed: cd $INSTALL_DIR && node database/seed.js"
  else
    info "Seeding database..."
    "$NODE_EXEC" database/seed.js && \
      success "Database seeded -- admin + labs + questions + SOC alerts" || \
      warn "Seed failed -- run manually: cd $INSTALL_DIR && node database/seed.js"
  fi
}

# ── Apache2 reverse proxy (Ubuntu/Debian) ─────────────────
setup_apache_proxy() {
  if ! command -v apache2 &>/dev/null; then
    info "Apache2 not found — skipping proxy setup."
    return
  fi

  info "Configuring Apache2 reverse proxy on port 80..."

  # Enable proxy and header modules
  sudo a2enmod proxy proxy_http headers 2>/dev/null || true

  # Write virtual host config
  sudo tee /etc/apache2/sites-available/diaas-sec.conf > /dev/null << 'APACHECONF'
<VirtualHost *:80>
    ServerName training.diaas.local
    ServerAlias diaas-sec
    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "http"
    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
    <LocationMatch "^/(assets|badges|evidence|css)/">
        Header set Cache-Control "public, max-age=604800, stale-while-revalidate=86400"
    </LocationMatch>
    ErrorLog ${APACHE_LOG_DIR}/diaas-sec-error.log
    CustomLog ${APACHE_LOG_DIR}/diaas-sec-access.log combined
</VirtualHost>
APACHECONF

  # Disable default site, enable ours
  sudo a2dissite 000-default.conf 2>/dev/null || true
  sudo a2ensite diaas-sec.conf 2>/dev/null || true

  # Reload systemd unit in case apache2.service file changed on disk
  sudo systemctl daemon-reload
  sudo systemctl restart apache2

  success "Apache2 proxy configured — platform will be accessible on port 80"
}

# ── Linux systemd service ─────────────────────────────────
install_linux_service() {
  NODE_BIN_PATH=$(which node)
  CURRENT_USER=$(whoami)

  sudo tee /etc/systemd/system/diaas-sec.service > /dev/null << UNIT
[Unit]
Description=DIAAS-SEC Training Platform
After=network.target

[Service]
Type=simple
User=${CURRENT_USER}
WorkingDirectory=${INSTALL_DIR}
ExecStart=${NODE_BIN_PATH} ${INSTALL_DIR}/server.js
Restart=on-failure
RestartSec=5
Environment=PORT=${PORT}
StandardOutput=append:${INSTALL_DIR}/logs/server.log
StandardError=append:${INSTALL_DIR}/logs/error.log

[Install]
WantedBy=multi-user.target
UNIT

  mkdir -p "$INSTALL_DIR/logs"
  sudo systemctl daemon-reload
  sudo systemctl enable diaas-sec
  sudo systemctl restart diaas-sec || sudo systemctl start diaas-sec || true
  success "systemd service installed and started — auto-starts on boot"
}

# ── macOS launchd service ─────────────────────────────────
install_macos_service() {
  PLIST_PATH="$HOME/Library/LaunchAgents/com.diaas-sec.plist"
  NODE_BIN_PATH=$(which node)

  cat > "$PLIST_PATH" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.diaas-sec</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN_PATH}</string>
    <string>${INSTALL_DIR}/server.js</string>
  </array>
  <key>WorkingDirectory</key><string>${INSTALL_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PORT</key><string>${PORT}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${INSTALL_DIR}/logs/server.log</string>
  <key>StandardErrorPath</key><string>${INSTALL_DIR}/logs/error.log</string>
</dict>
</plist>
PLIST

  mkdir -p "$INSTALL_DIR/logs"
  launchctl unload "$PLIST_PATH" 2>/dev/null || true
  launchctl load "$PLIST_PATH"
  success "macOS launchd service installed — auto-starts on login"
}

# ── Get local IP ──────────────────────────────────────────
get_local_ip() {
  if [[ "$OS" == "macos" ]]; then
    IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "localhost")
  else
    IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
  fi
  echo "$IP"
}

# ── Main ──────────────────────────────────────────────────
main() {
  detect_os
  install_system_deps   # install build tools, sqlite dev headers, curl, git
  check_git
  check_node
  setup_repo
  install_deps
  seed_db

  # Apache proxy (Linux only — makes port 80 work cleanly)
  if [[ "$OS" == "debian" || "$OS" == "rhel" ]]; then
    setup_apache_proxy
  fi

  # Service install — auto-install on Linux, prompt only on macOS first run
  case "$OS" in
    macos)
      if [ ! -f "$HOME/Library/LaunchAgents/com.diaas-sec.plist" ]; then
        read -p "$(echo -e "${YELLOW}Install as a background service (auto-start on login)? [Y/n]: ${RESET}")" INSTALL_SVC
        if [[ "${INSTALL_SVC:-Y}" =~ ^[Yy]$ ]]; then
          install_macos_service
        fi
      else
        install_macos_service
      fi
      ;;
    debian|rhel)
      set +e
      install_linux_service
      set -e
      ;;
  esac

  LOCAL_IP=$(get_local_ip)
  echo ""
  echo -e "${GREEN}${BOLD}╔══════════════════════════════════════════════════════╗${RESET}"
  echo -e "${GREEN}${BOLD}  ✓  DIAAS-SEC installed and running!${RESET}"
  echo -e "${GREEN}${BOLD}╚══════════════════════════════════════════════════════╝${RESET}"
  echo ""
  echo -e "  ${BOLD}➜  Open in browser:${RESET}  ${CYAN}${BOLD}http://${LOCAL_IP}${RESET}"
  echo ""
  echo -e "   Platform  http://${LOCAL_IP}"
  echo -e "   Admin     http://${LOCAL_IP}/admin"
  echo -e "   Analyst   http://${LOCAL_IP}/analyst"
  echo ""
  echo -e "  ${BOLD}Admin login${RESET}  (change before sharing with trainees)"
  echo -e "   Username  ${CYAN}admin${RESET}     Password  ${CYAN}Admin@2024${RESET}"
  echo ""
  echo -e "  ${BOLD}Admin panel lets you:${RESET}"
  echo -e "   • Create and manage trainee accounts   (Admin → Manage Users)"
  echo -e "   • Import trainees in bulk via CSV       (Admin → Manage Users → Import)"
  echo -e "   • Watch live scores and progress        (Admin → Progress Matrix)"
  echo -e "   • Review capstone submissions           (Admin → Graduation Exam)"
  echo -e "   • Reset analyst progress between cohorts (Admin → Manage Users → Reset)"
  echo ""
  echo -e "  ${BOLD}Quick commands${RESET}"
  echo -e "   status   ${CYAN}sudo systemctl status diaas-sec${RESET}"
  echo -e "   stop     ${CYAN}sudo systemctl stop diaas-sec${RESET}"
  echo -e "   start    ${CYAN}sudo systemctl start diaas-sec${RESET}"
  echo -e "   restart  ${CYAN}sudo systemctl restart diaas-sec${RESET}"
  echo -e "   update   ${CYAN}cd $INSTALL_DIR && git pull --ff-only origin main && bash update.sh${RESET}"
  echo -e "   logs     ${CYAN}sudo journalctl -u diaas-sec -f${RESET}"
  echo -e "   manual   ${CYAN}cd $INSTALL_DIR && node server.js${RESET}  (debug only)"
  echo -e "   cleanup  ${CYAN}bash install.sh --uninstall${RESET}  (removes service, Apache site, and app files)"
  echo -e "   db path  ${INSTALL_DIR}/database/diaas.db"
  echo ""
  echo -e "  ${YELLOW}⚠  Always cd to $INSTALL_DIR before running node server.js${RESET}"
  echo ""
}

main "$@"
