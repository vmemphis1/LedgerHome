# How the LedgerHome Mac app starts LedgerHome. Read by macos/launcher.sh.
#
# LedgerHome keeps your workbooks in the browser's storage for
# http://127.0.0.1:5173, so the app always uses exactly that address.
# It serves a production build, which loads faster than the development
# server, and rebuilds it whenever the source files change.

APP_NAME="LedgerHome"
APP_ID="com.github.vmemphis1.ledgerhome"
PORT=5173
APP_URL="http://127.0.0.1:5173/"
HEALTH_MATCH="LedgerHome"

# Settings from your Terminal that install-app.command copies into the app.
SAVE_VARS="LEDGERHOME_DATA_DIR"

prepare() {
  need node "Node.js isn't installed. Install Node.js 20 or newer from nodejs.org, then open LedgerHome again."
  if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    need npm "npm isn't installed. Install Node.js 20 or newer from nodejs.org, then open LedgerHome again."
    step "Installing LedgerHome's dependencies. The first start can take a few minutes."
    npm install --no-audit --no-fund ||
      fail "Couldn't install LedgerHome's dependencies. Check your internet connection, then open LedgerHome again."
  fi
  if [ ! -f dist/index.html ] || newer_than dist/index.html src public index.html vite.config.ts \
    package.json package-lock.json node_modules/.package-lock.json tsconfig.json tsconfig.app.json tsconfig.node.json; then
    step "Building LedgerHome. This takes a moment after an update."
    if ! node node_modules/vite/bin/vite.js build; then
      [ -f dist/index.html ] || fail "Couldn't build LedgerHome. The log has the details."
      echo "The build failed, so the previous build will be used."
    fi
  fi
}

serve() {
  exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$PORT" --strictPort
}

# On a Raspberry Pi, pi/install.sh installs these first, then runs pi_setup.
PI_NEEDS="node"

pi_setup() {
  if [ ! -f "$HOME/.config/ledgerhome/backup.env" ]; then
    step "Your workbooks are only kept on this Pi. To back them up somewhere else too, run: bash pi/backup.sh setup"
  elif [ "$(systemctl is-enabled ledgerhome-backup.timer 2>/dev/null)" = disabled ]; then
    step "You've stopped the hourly backups, so they stay off. To start them again, run: bash pi/backup.sh schedule"
  else
    step "Turning on the backups."
    bash pi/backup.sh schedule
  fi
}
