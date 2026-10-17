#!/bin/bash
# One screenshot of each arm's settled first screen (no key presses), over the
# TV's inspector, for the record of what each renderer draws.
# Usage: shots.sh <tag> [arms="dom webgl plain domclean webglclean"]
# Env: as driver.sh (HOST, TV, DEVICE, DATA, NODE22). Writes $DATA/shots/.
set -u
S=$(cd "$(dirname "$0")" && pwd)
TAG=$1 ARMS=${2:-"dom webgl plain domclean webglclean"}
: "${HOST:?set HOST}" "${TV:?set TV}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/dom-vs-webgl-data}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}
LOG=$DATA/logs/results.log
mkdir -p "$DATA/shots"
for arm in $ARMS; do
  id="$TAG-$arm"
  port=8100 renderer=$arm extra="" hash="#/domab"
  case $arm in
    plain) port=8102 hash="" ;;
    domclean) renderer=dom extra="&noTint=true&disableBG=true" ;;
    webglclean) renderer=webgl extra="&noTint=true&disableBG=true" ;;
    webgl4k) renderer=webgl extra="&size=ultra" ;;
  esac
  "$LGAB/launch.sh" "http://$HOST:$port/index.html?ab=$id&renderer=$renderer&nav=false&settle=60000&apiBase=/tmdb&imgBase=/img/$extra$hash" > /dev/null 2>&1
  t0=$SECONDS
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q DOMAB_READY || [ $((SECONDS - t0)) -ge 90 ]; do sleep 1; done
  sleep 4
  INSPECT=http://$TV:9998 node "$LGAB/cdp.mjs" shot "$DATA/shots/$id.png"
  $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab > /dev/null 2>&1
  sleep 4
done
