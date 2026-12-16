#!/bin/bash
# Double-click to launch LedgerHome in your browser.
# Close this Terminal window (or press Ctrl+C) to stop the server.

cd "$(dirname "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js/npm not found. Install Node.js 20+ from https://nodejs.org/"
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
fi

# Install dependencies if missing or out of date
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  echo "Installing dependencies..."
  npm install || { read -n 1 -s -r -p "npm install failed. Press any key to close..."; exit 1; }
fi

echo "Starting LedgerHome..."
npm run dev -- --host 127.0.0.1 --open
