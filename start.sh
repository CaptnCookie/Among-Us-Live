#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed."
  echo "Install Node.js 20 or newer: https://nodejs.org"
  exit 1
fi

NODE_MAJOR=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node.js 20+ is required (found $(node -v))."
  echo "Update Node.js: https://nodejs.org"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "First start: installing dependencies..."
  npm install
fi

echo "Building the game..."
npm run build

echo ""
echo "Starting the server. Phones join via the URL shown below."
echo ""
npm run start:server
