#!/bin/bash
# DOM vs WebGL A/B on an LG webOS TV: fresh app launches through the lg-ab
# launcher (com.solidtv.perfab), arms alternating, the arm that goes first
# alternating each round (DOM/WebGL, then WebGL/DOM, ...). One discarded
# warm-up launch per arm first.
#
# Usage: driver.sh <set> <rounds> [mode=plain|trace] [arms="dom webgl"]
#   plain: untraced runs; after each run the app's process memory is sampled
#          with `ares-device -r -l` (after the result is in, so it does not
#          perturb the run).
#   trace: each run records a trace38.mjs trace of TRACE_S seconds (default
#          30). TRACE_AT=ready (default) starts it at the probe's DOMAB_READY
#          line, with settle raised so it is running before the key presses;
#          TRACE_AT=nav starts it at the DOMAB_NAV line (the first key press),
#          for Chrome 38, which cannot hand over a 30 s trace.
# Arms: dom, webgl (both from the A/B bundle on PORT), webgl4k (webgl with
# ?size=ultra: a 2x backing store, for panels with devicePixelRatio 2, where
# the browser rasterizes the DOM arm at 2x), webglonly (the WebGL-only
# shipping bundle on PORT_ONLY), plain (the plain HTML/CSS page on PORT_PLAIN),
# domclean / webglclean (dom / webgl with ?noTint=true&disableBG=true: no
# poster tint and no background images or hero mask, a diagnostic for the DOM
# renderer's tinted-image path).
# Env: HOST (laptop LAN address), TV (TV address, for the inspector),
# DEVICE (ares name, default LGWhite), DATA (default
# ~/Documents/Code/Lightning/dom-vs-webgl-data), PORT (8100), PORT_ONLY (8101),
# NODE22 (a Node with util.isDate, for the ares CLI), WARMUP (1; 0 skips it),
# EXTRA (extra query string, e.g. "&keyGap=300").
set -u
S=$(cd "$(dirname "$0")" && pwd)
SET=$1 ROUNDS=$2 MODE=${3:-plain} ARMS=${4:-"dom webgl"}
: "${HOST:?set HOST}" "${TV:?set TV}"
export DEVICE=${DEVICE:-LGWhite}
DATA=${DATA:-$HOME/Documents/Code/Lightning/dom-vs-webgl-data}
PORT=${PORT:-8100} PORT_ONLY=${PORT_ONLY:-8101} PORT_PLAIN=${PORT_PLAIN:-8102} TRACE_S=${TRACE_S:-30} WARMUP=${WARMUP:-1}
TRACE_AT=${TRACE_AT:-ready}
EXTRA=${EXTRA:-}
NODE22=${NODE22:-$(ls -d "$HOME"/.nvm/versions/node/v22.*/bin/node | sort -V | tail -1)}
ARES_BIN=$(dirname "$(readlink -f "$(command -v ares-launch)")")
export ARES_LAUNCH="$NODE22 $ARES_BIN/ares-launch.js"
LOG=$DATA/logs/results.log
DLOG=$DATA/logs/driver.log
MLOG=$DATA/logs/mem.log
mkdir -p "$DATA/logs" "$DATA/traces"
LGAB=${LGAB:-$S/../../../solid-renderer/tools/lg-ab}

say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$DLOG"; }
has() { grep -F "ab=$1&" "$LOG" 2>/dev/null | grep -q -F -- "$2"; }

url_for() { # <run id> <arm>
  local id=$1 arm=$2 port=$PORT renderer=$2 settle="" size="" hash="#/domab"
  if [ "$arm" = webglonly ]; then port=$PORT_ONLY renderer=webgl; fi
  if [ "$arm" = webgl4k ]; then renderer=webgl size="&size=ultra"; fi
  if [ "$arm" = plain ]; then port=$PORT_PLAIN hash=""; fi
  if [ "$arm" = domclean ]; then renderer=dom size="&noTint=true&disableBG=true"; fi
  if [ "$arm" = webglclean ]; then renderer=webgl size="&noTint=true&disableBG=true"; fi
  if [ "$MODE" = trace ] && [ "$TRACE_AT" = ready ]; then settle="&settle=8000"; fi
  echo "http://$HOST:$port/index.html?ab=$id&renderer=$renderer&apiBase=/tmdb&imgBase=/img/$size$settle$EXTRA$hash"
}

# The app's own process (resource monitor, -l), then the whole system: memory
# used without buffers/cache, and swap used. KB.
sample_mem() { # <run id>
  local out app sys swap
  out=$("$NODE22" "$ARES_BIN/ares-device.js" -d "$DEVICE" -r -l -t 1 2>/dev/null & p=$!; sleep 6; kill $p 2>/dev/null; wait $p 2>/dev/null)
  app=$(echo "$out" | grep "com.solidtv.perfab" | tail -1 | awk '{print $NF}')
  out=$("$NODE22" "$ARES_BIN/ares-device.js" -d "$DEVICE" -r -t 1 2>/dev/null & p=$!; sleep 6; kill $p 2>/dev/null; wait $p 2>/dev/null)
  # webOS 3 prints a "buffers" (-/+ buffers/cache) row; newer webOS prints
  # only the "memory" row, whose used column already excludes the cache.
  sys=$(echo "$out" | grep "^buffers" | tail -1 | awk '{print $2}')
  [ -z "$sys" ] && sys=$(echo "$out" | grep "^memory" | tail -1 | awk '{print $3}')
  swap=$(echo "$out" | grep "^swap" | tail -1 | awk '{print $3}')
  echo "$(date -u +%FT%TZ)	$1	appKB=$app	sysUsedKB=$sys	swapUsedKB=$swap" >> "$MLOG"
}

one() { # <run id> <arm>
  local id=$1 arm=$2 url attempt t0
  url=$(url_for "$id" "$arm")
  for attempt in 1 2; do
    say "START $id (attempt $attempt) $url"
    if ! "$LGAB/launch.sh" "$url" 2>&1 | grep -q "Launched application"; then
      say "LAUNCH-FAILED $id"; sleep 10; continue
    fi
    t0=$SECONDS
    until has "$id" "	boot	" || [ $((SECONDS - t0)) -ge 45 ]; do sleep 1; done
    if ! has "$id" "	boot	"; then say "NO-BOOT $id"; continue; fi
    if [ "$MODE" = trace ]; then
      local marker=DOMAB_READY
      [ "$TRACE_AT" = nav ] && marker=DOMAB_NAV
      until has "$id" "$marker" || [ $((SECONDS - t0)) -ge 90 ]; do sleep 0.2; done
      if has "$id" "$marker"; then
        INSPECT=http://$TV:9998 node "$S/trace38.mjs" "$DATA/traces/$id.json" "$TRACE_S" >> "$DLOG" 2>&1
      else
        say "NO-READY $id"
      fi
    fi
    until has "$id" "DOMAB {" || [ $((SECONDS - t0)) -ge 240 ]; do sleep 1; done
    if has "$id" "DOMAB {"; then
      say "DONE $id in $((SECONDS - t0))s"
      [ "$MODE" = plain ] && sample_mem "$id"
      grep -F "ab=$id&" "$LOG" | grep -q -E "	(pageerror|rejection|error)	" && say "NOTE $id logged errors"
    else
      say "TIMEOUT $id"
    fi
    $ARES_LAUNCH -d "$DEVICE" --close com.solidtv.perfab >/dev/null 2>&1
    sleep 4
    return 0
  done
  say "GAVE-UP $id"
}

read -r -a A <<< "$ARMS"
say "SET $SET rounds=$ROUNDS mode=$MODE arms=$ARMS device=$DEVICE"
if [ "$WARMUP" = 1 ]; then
  for arm in "${A[@]}"; do one "$SET-w-$arm" "$arm"; done
fi
for r in $(seq 1 "$ROUNDS"); do
  if [ $((r % 2)) = 1 ]; then order=("${A[@]}"); else order=(); for ((i=${#A[@]}-1; i>=0; i--)); do order+=("${A[i]}"); done; fi
  for arm in "${order[@]}"; do one "$SET-r$r-$arm" "$arm"; done
done
say "END $SET"
