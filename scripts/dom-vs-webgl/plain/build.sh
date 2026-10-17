#!/bin/bash
# Assembles plain-dist/ (the plain HTML/CSS rows page, its fonts and images)
# and injects the lg-ab console relay. Serve it with serve.mjs like ab-dist.
# Usage: HOST=<laptop ip> scripts/dom-vs-webgl/plain/build.sh
set -e
cd "$(dirname "$0")/../../.."
: "${HOST:?set HOST to the laptop LAN address the TV reaches}"
LGAB=${LGAB:-../solid-renderer/tools/lg-ab}
rm -rf plain-dist && mkdir -p plain-dist/fonts plain-dist/assets
cp scripts/dom-vs-webgl/plain/index.html scripts/dom-vs-webgl/plain/plain.js plain-dist/
cp public/fonts/Roboto-Regular.ttf public/fonts/Roboto-Bold.ttf plain-dist/fonts/
cp public/assets/icons_white.png public/assets/solidWord.png public/assets/tmdb.png public/assets/fallback.png plain-dist/assets/
node "$LGAB/inject.mjs" plain plain-dist/index.html "http://$HOST:8099/log"
ACORN=$(cd "$LGAB/../.." && ls -d "$PWD"/node_modules/.pnpm/acorn@8*/node_modules/acorn | head -1)
node -e 'const a=require(process.argv[1]);a.parse(require("fs").readFileSync(process.argv[2],"utf8"),{ecmaVersion:5});console.log("ES5 OK: plain.js")' "$ACORN" plain-dist/plain.js
node "$LGAB/es5check.cjs" "$ACORN" plain-dist/index.html
