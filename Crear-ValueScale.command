#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ "$(uname -s)" != Darwin ]]; then
  echo "Ejecutá este archivo en macOS."
  exit 1
fi
if ! command -v npm >/dev/null; then
  echo "Instalá Node.js LTS desde https://nodejs.org/ y volvé a abrir este archivo."
  exit 1
fi
npm ci --registry=https://registry.npmjs.org
npm run dist:mac
open dist
