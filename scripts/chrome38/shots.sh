#!/bin/bash
# One screenshot of each arm's settled first screen (no key presses), over the
# TV's inspector, to check the builds draw the same thing. From
# scripts/dom-vs-webgl/shots.sh, with the arms as builds on ARM_PORTS.
# Usage: shots.sh <tag> <arms...>
# Env: as driver.sh (ARM_PORTS, HOST, TV, DEVICE, DATA, NODE22). Writes $DATA/shots/.
set -u
S=$(cd "$(dirname "$0")" && pwd)
TAG=$1; shift
: "${HOST:?set HOST}" "${TV:?set TV}" "${ARM_PORTS:?set ARM_PORTS}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/chrome38-perf-data}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}
LOG=$DATA/logs/results.log
mkdir -p "$DATA/shots"
for arm in "$@"; do
  id="$TAG-$arm"
  port=$(echo " $ARM_PORTS " | grep -oE " $arm=[0-9]+ " | cut -d= -f2 | tr -d ' ')
  "$LGAB/launch.sh" "http://$HOST:$port/index.html?ab=$id&renderer=webgl&nav=false&settle=60000&apiBase=/tmdb&imgBase=/img/#/domab" > /dev/null 2>&1
  t0=$SECONDS
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q DOMAB_READY || [ $((SECONDS - t0)) -ge 90 ]; do sleep 1; done
  sleep 4
  INSPECT=http://$TV:9998 node "$LGAB/cdp.mjs" shot "$DATA/shots/$id.png"
  $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab > /dev/null 2>&1
  sleep 4
done
