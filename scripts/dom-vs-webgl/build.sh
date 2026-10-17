#!/bin/bash
# Builds the DOM vs WebGL A/B bundle (both renderers in one build; the arm is
# picked at runtime with ?renderer=dom) into ab-dist/, then injects the lg-ab
# console relay so console lines and page errors reach the laptop collector.
# Usage: HOST=<laptop ip> scripts/dom-vs-webgl/build.sh [outDir=ab-dist]
# SOLIDTV_DOM_RENDERING=false builds the shipping WebGL-only bundle instead.
set -e
cd "$(dirname "$0")/../.."
: "${HOST:?set HOST to the laptop LAN address the TV reaches}"
OUTDIR=${1:-ab-dist}
LGAB=${LGAB:-../solid-renderer/tools/lg-ab}
pnpm exec vite build --sourcemap=false --base=./ --outDir "$OUTDIR" --emptyOutDir
node "$LGAB/inject.mjs" ab "$OUTDIR/index.html" "http://$HOST:8099/log"
ACORN=$(cd "$LGAB/../.." && ls -d "$PWD"/node_modules/.pnpm/acorn@8*/node_modules/acorn | head -1)
node "$LGAB/es5check.cjs" "$ACORN" "$OUTDIR/index.html"
if grep -q "DOMRendererMain" "$OUTDIR"/assets/render-legacy-*.js; then
  echo "DOM renderer: bundled"
else
  echo "DOM renderer: not bundled"
fi
