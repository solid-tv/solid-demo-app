#!/bin/bash
# One JavaScript CPU profile per arm across the first PROFILE_S seconds of the
# key presses (profile38.mjs), each in a fresh launch. Writes
# $DATA/profiles/<tag>-<arm>.cpuprofile and a top-functions text file.
# Usage: profiles.sh <tag> [arms="dom domclean webgl plain"]
# Env: as driver.sh (HOST, TV, DEVICE, DATA, NODE22), PROFILE_S (default 12).
set -u
S=$(cd "$(dirname "$0")" && pwd)
TAG=$1 ARMS=${2:-"dom domclean webgl plain"}
: "${HOST:?set HOST}" "${TV:?set TV}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/dom-vs-webgl-data}
PROFILE_S=${PROFILE_S:-12}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}
LOG=$DATA/logs/results.log
mkdir -p "$DATA/profiles"
for arm in $ARMS; do
  id="$TAG-$arm"
  port=8100 renderer=$arm extra="" hash="#/domab"
  case $arm in
    plain) port=8102 hash="" ;;
    domclean) renderer=dom extra="&noTint=true&disableBG=true" ;;
    webglclean) renderer=webgl extra="&noTint=true&disableBG=true" ;;
  esac
  "$LGAB/launch.sh" "http://$HOST:$port/index.html?ab=$id&renderer=$renderer&apiBase=/tmdb&imgBase=/img/$extra$hash" > /dev/null 2>&1
  t0=$SECONDS
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q DOMAB_NAV || [ $((SECONDS - t0)) -ge 120 ]; do sleep 0.2; done
  INSPECT=http://$TV:9998 node "$S/profile38.mjs" "$DATA/profiles/$id.cpuprofile" "$PROFILE_S" > "$DATA/profiles/$id.txt" 2>&1
  until grep -F "ab=$id&" "$LOG" 2>/dev/null | grep -q "DOMAB {" || [ $((SECONDS - t0)) -ge 240 ]; do sleep 1; done
  $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab > /dev/null 2>&1
  sleep 4
done
