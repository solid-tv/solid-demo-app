#!/bin/bash
# One JavaScript CPU profile per arm across the first PROFILE_S seconds of the
# key presses (scripts/dom-vs-webgl/profile38.mjs), each in a fresh launch,
# with the arms as builds on ARM_PORTS. From scripts/dom-vs-webgl/profiles.sh.
# Writes $DATA/profiles/<tag>-<arm>.cpuprofile and a top-functions text file.
# Usage: profiles.sh <tag> <arms...>
# Env: as driver.sh (ARM_PORTS, HOST, TV, DEVICE, DATA, NODE22), PROFILE_S (default 12).
set -u
S=$(cd "$(dirname "$0")" && pwd)
TAG=$1; shift
: "${HOST:?set HOST}" "${TV:?set TV}" "${ARM_PORTS:?set ARM_PORTS}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/chrome38-perf-data}
PROFILE_S=${PROFILE_S:-12}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}
LOG=$DATA/logs/results.log
mkdir -p "$DATA/profiles"
for arm in "$@"; do
  id="$TAG-$arm"
  port=$(echo " $ARM_PORTS " | grep -oE " $arm=[0-9]+ " | cut -d= -f2 | tr -d ' ')
  "$LGAB/launch.sh" "http://$HOST:$port/index.html?ab=$id&renderer=webgl&apiBase=/tmdb&imgBase=/img/#/domab" > /dev/null 2>&1
  t0=$SECONDS
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q DOMAB_NAV || [ $((SECONDS - t0)) -ge 120 ]; do sleep 0.2; done
  INSPECT=http://$TV:9998 node "$S/../dom-vs-webgl/profile38.mjs" "$DATA/profiles/$id.cpuprofile" "$PROFILE_S" > "$DATA/profiles/$id.txt" 2>&1
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q "DOMAB {" || [ $((SECONDS - t0)) -ge 240 ]; do sleep 1; done
  $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab > /dev/null 2>&1
  sleep 4
done
