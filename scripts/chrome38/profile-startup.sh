#!/bin/bash
# Startup CPU profiles on LGWhite, one per arm: launches the arm with
# nav=false, waits for it to boot, then profile-startup38.mjs reloads the
# page with the profiler running and records PROFILE_S seconds (default 25).
# Writes $DATA/profiles/<tag>-<arm>.cpuprofile and a top-functions file.
# Usage: profile-startup.sh <tag> <arms...>   Env: as driver.sh (ARM_PORTS,
# HOST, TV, DEVICE, DATA, NODE22).
set -u
S=$(cd "$(dirname "$0")" && pwd)
TAG=$1; shift
: "${HOST:?set HOST}" "${TV:?set TV}" "${ARM_PORTS:?set ARM_PORTS}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/chrome38-perf-data}
PROFILE_S=${PROFILE_S:-25}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}
LOG=$DATA/logs/results.log
mkdir -p "$DATA/profiles"
for arm in "$@"; do
  id="$TAG-$arm"
  port=$(echo " $ARM_PORTS " | grep -oE " $arm=[0-9]+ " | cut -d= -f2 | tr -d ' ')
  "$LGAB/launch.sh" "http://$HOST:$port/index.html?ab=$id&renderer=webgl&nav=false&apiBase=/tmdb&imgBase=/img/#/domab" > /dev/null 2>&1
  t0=$SECONDS
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q "	boot	" || [ $((SECONDS - t0)) -ge 60 ]; do sleep 1; done
  sleep 12
  INSPECT=http://$TV:9998 node "$S/profile-startup38.mjs" "$DATA/profiles/$id.cpuprofile" "$PROFILE_S" > "$DATA/profiles/$id.txt" 2>&1
  $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab > /dev/null 2>&1
  sleep 4
done
