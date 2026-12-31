name: Iso Draw migration contract (no deploy)
on:
  pull_request:
    paths:
      - 'src/iso-migration/**'
      - 'vendor/iso-draw/**'
      - 'vendor/iso-draw-adaptations/**'
      - 'src/piperack/components/RackProjectPanel.jsx'
      - 'scripts/iso-draw-*.mjs'
      - 'src/App.jsx'
      - 'src/components/TopNav.jsx'
      - 'vite.config.js'
      - 'tests/iso-migration-*.test.js'
      - 'docs/iso-migration/**'
      - '.github/workflows/iso-migration.yml'
  workflow_dispatch:
permissions:
  contents: read
jobs:
  portable-contract:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: git rev-parse HEAD HEAD^{tree}
      - run: node --test tests/iso-migration-*.test.js
  opt-in-preview:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: VITE_ISO_DRAW_PREVIEW=1 npm run build
      - name: Six registered API-only routes — donor versus packaged recipient
        run: ISO_STAGE_EVIDENCE=iso-evidence/api-parity node scripts/iso-draw-api-parity.mjs
      - name: Replay packaged preview through actual parent UI
        run: |
          npx vite preview --host 127.0.0.1 --port 5190 --strictPort > iso-preview.log 2>&1 &
          pid=$!
          trap 'kill "$pid" 2>/dev/null || true' EXIT
          for i in $(seq 1 90); do
            if curl -fsS http://127.0.0.1:5190/Simplified_Analysis/ >/dev/null; then break; fi
            sleep 1
          done
          ISO_PREVIEW_URL=http://127.0.0.1:5190/Simplified_Analysis/ ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-parent-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-authoring-browser.mjs
          ISO_PREVIEW_URL=http://127.0.0.1:5190/Simplified_Analysis/ ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-rack-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-envelope-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-measure-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/disclosure node scripts/iso-draw-disclosure-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence node scripts/iso-draw-donor-parity-browser.mjs
          node vendor/iso-draw/tests/iso-draw-model-table-browser.mjs http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html iso-evidence/model-table
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/solver node scripts/iso-draw-solver-blank-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/pressure node scripts/iso-draw-pressure-browser.mjs
          ISO_PRESSURE_FAIL=1 ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/pressure-fail node scripts/iso-draw-pressure-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/branch node scripts/iso-draw-branch-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/contact node scripts/iso-draw-contact-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/native node scripts/iso-draw-native-blank-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/friction-reversal node scripts/iso-draw-contact-reversal-browser.mjs
          ISO_CONTACT_CASE=lift ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/lift-reversal node scripts/iso-draw-contact-reversal-browser.mjs
          ISO_CONTACT_CASE=budget ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/contact-budget node scripts/iso-draw-contact-reversal-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/cyclic-bilinear node scripts/iso-draw-cyclic-blank-browser.mjs
          ISO_PREVIEW_URL=http://127.0.0.1:5190/Simplified_Analysis/ ISO_STAGE_EVIDENCE=iso-evidence/landscape node scripts/iso-draw-landscape-browser.mjs
          ISO_STAGE_URL=http://127.0.0.1:5190/Simplified_Analysis/iso-draw-runtime/pipetools/index.html ISO_STAGE_EVIDENCE=iso-evidence/fast-selection node scripts/iso-draw-fast-selection-browser.mjs
          node --input-type=module -e "import {verifyIsoDrawPackagedRuntime} from './scripts/iso-draw-runtime.mjs'; console.log('Verified runtime files',verifyIsoDrawPackagedRuntime('dist/iso-draw-runtime'))"
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: iso-preview-browser-evidence
          path: |
            iso-evidence/
            iso-preview.log
