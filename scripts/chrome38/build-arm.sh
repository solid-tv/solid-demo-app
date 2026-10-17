#!/bin/bash
# Builds one arm of the Chrome 38 startup / polyfill A/B (WebGL only) into
# c38-dist/<arm>/, injects the lg-ab console relay, checks the legacy chunks
# parse as ES5, and records the legacy polyfill list and chunk sizes.
# Usage: HOST=<laptop ip> scripts/chrome38/build-arm.sh <arm>
# Arms set these, all optional (see vite.config.js):
#   LEGACY_MINIFY=names|full      LEGACY_POLYFILLS=narrow
#   SOLIDTV_RENDERER_DIR=<checkout, built>  SOLIDTV_SOLID_DIR=<checkout>
set -e
cd "$(dirname "$0")/../.."
: "${HOST:?set HOST to the laptop LAN address the TV reaches}"
ARM=${1:?arm name}
OUT=c38-dist/$ARM
mkdir -p c38-dist
LGAB=${LGAB:-../solid-renderer/tools/lg-ab}
INSPECT_ALL=$(mktemp -t inspect-all).cjs
echo "require('util').inspect.defaultOptions.maxArrayLength = null;" > "$INSPECT_ALL"
SOLIDTV_DOM_RENDERING=false DEBUG=vite:legacy NODE_OPTIONS="--require $INSPECT_ALL" \
  pnpm exec vite build --sourcemap=false --base=./ --outDir "$OUT" --emptyOutDir > "$OUT.log" 2>&1 \
  || { tail -30 "$OUT.log"; exit 1; }
rm -f "$INSPECT_ALL"
node "$LGAB/inject.mjs" "$ARM" "$OUT/index.html" "http://$HOST:8099/log"
ACORN=$(cd "$LGAB/../.." && ls -d "$PWD"/node_modules/.pnpm/acorn@8*/node_modules/acorn | head -1)
node "$LGAB/es5check.cjs" "$ACORN" "$OUT/index.html"
node scripts/chrome38/es5-chunks.cjs "$ACORN" "$OUT"
sed -n '/legacy polyfills/,/^}/p' "$OUT.log" | grep -oE "core-js/modules/[a-z0-9.-]+|regenerator[a-z/.-]*|whatwg-fetch|[a-z0-9./-]*polyfills[a-z0-9./-]*" \
  | sed 's#core-js/modules/##; s#\.js$##' | sort -u > "$OUT.polyfills.txt"
{
  echo "arm $ARM: LEGACY_MINIFY=${LEGACY_MINIFY:-} LEGACY_POLYFILLS=${LEGACY_POLYFILLS:-} renderer=${SOLIDTV_RENDERER_DIR:-npm} solid=${SOLIDTV_SOLID_DIR:-npm}"
  echo "polyfill modules: $(wc -l < "$OUT.polyfills.txt" | tr -d ' ')"
  for c in polyfills index render; do
    f=$(ls "$OUT"/assets/$c-legacy-*.js)
    echo "$c-legacy: $(wc -c < "$f" | tr -d ' ') bytes, gzip $(gzip -9c "$f" | wc -c | tr -d ' ')"
  done
} | tee "$OUT.sizes.txt"
