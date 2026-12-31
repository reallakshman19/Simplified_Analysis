#!/usr/bin/env bash
set -euo pipefail
# This is the same production build that the deploy job will upload.
# Do not use a dev server (which could serve source absent from dist).
ROOT="http://127.0.0.1:5197/Simplified_Analysis/"
export ISO_STAGE_EVIDENCE="${ISO_STAGE_EVIDENCE:-/tmp/sa-iso-production-browser}"
mkdir -p "$ISO_STAGE_EVIDENCE"
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5197 --strictPort > "$ISO_STAGE_EVIDENCE/preview.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in $(seq 1 90); do
  if curl -fsS "${ROOT}iso-draw-release.json" >/dev/null && curl -fsS "${ROOT}iso-draw-runtime/pipetools/index.html" >/dev/null; then break; fi
  sleep 1
done
curl -fsS "${ROOT}iso-draw-release.json" > "$ISO_STAGE_EVIDENCE/served-release.json"
ISO_PREVIEW_URL="$ROOT" node scripts/iso-draw-parent-browser.mjs
ISO_STAGE_URL="${ROOT}iso-draw-runtime/pipetools/index.html" ISO_STAGE_EVIDENCE="$ISO_STAGE_EVIDENCE/solver" node scripts/iso-draw-solver-blank-browser.mjs
