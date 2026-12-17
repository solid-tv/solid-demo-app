# DOM vs WebGL: the same SolidTV screen on two LG TVs

Measured on 2026-10-16 (evening, EDT) on two LG webOS devices: LGWhite
(webOS 3.x, Chrome 38, 2 cores) and LGNew (webOS 9.1, Chrome 108, 4 cores).
One build of the demo app, one screen (the TMDB rows page), drawn by
SolidTV's WebGL renderer or by SolidTV's DOM renderer, plus a third column:
the same screen written by hand as plain HTML and CSS with no framework.

These are results for this demo screen on these two devices, not general
claims about every app or every TV.

## Summary

**Quotable:** On a low-end LG TV whose webOS 3 browser is Chrome 38, the same
SolidTV screen ran at 37 frames per second drawn with WebGL and at 4 drawn as
HTML elements by SolidTV's DOM renderer. A hand-written HTML/CSS version of
the screen scrolled about as smoothly as WebGL once a move had started, but
took about 0.9 s to start showing each key press against WebGL's 0.16 s
(both measured under tracing), because every change has to go through the
browser's style, paint and raster stages, which WebGL skips.

|                              | LGWhite (Chrome 38, 2 cores) |                   |                     | LGNew (Chrome 108, 4 cores, 4K panel) |                   |                     |
| ---------------------------- | ---------------------------- | ----------------- | ------------------- | ------------------------------------- | ----------------- | ------------------- |
| **Arm**                      | **main-thread FPS**          | **FPS in a move** | **press to screen** | **main-thread FPS**                   | **FPS in a move** | **press to screen** |
| SolidTV, WebGL renderer      | 36.8                         | 27                | 164 ms              | 59.5                                  | 53                | 30 ms               |
| SolidTV, DOM renderer        | 4.3                          | 6                 | 710 ms              | 4.1                                   | 3                 | 633 ms              |
| Plain HTML/CSS, no framework | 6.0 †                        | 24                | 887 ms              | 35.6                                  | 18                | 173 ms              |

- _Main-thread FPS_: frames per second of the page's own
  `requestAnimationFrame`, median of 5 fresh launches per arm, untraced,
  while 40 simulated remote presses move through the rows. All of SolidTV's
  motion (both renderers) is driven from these frames.
- _FPS in a move_: frames actually presented (GPU buffer swaps) in the 300 ms
  after each press, when every arm is running its 300 ms row or column move,
  as FPS; median over the presses of 3 traced runs (LGWhite: light traces;
  LGNew: full traces). This counts compositor-driven CSS animation too.
- _Press to screen_: from the keydown to the first presented frame after the
  frame that carried the change; median of 3 full traces. Tracing slows
  LGWhite noticeably, so these milliseconds are inflated there; the ratios
  are the result.
- † The plain page animates with CSS transitions, which the compositor runs
  on its own thread, so its main-thread FPS understates its motion; its
  "FPS in a move" is the comparable figure.

What the numbers say:

- **WebGL is the fastest arm on both TVs on every motion and response
  measure.** On LGWhite it is main-thread bound (its own JavaScript, about
  20 ms a frame) and never rasterizes page content.
- **SolidTV's DOM renderer is slow on both TVs, and is not the fair HTML
  column.** It rewrites each changed element's whole inline style every
  animation frame and draws image tints with masks and blend modes. It also
  draws this screen wrongly: grey posters, and a white background on LGNew
  ([Rendering differences](#rendering-differences)). With the tint and
  background masks switched off it improves only to 5.5 FPS (LGWhite) and
  10.4 FPS (LGNew).
- **Hand-written HTML is the fair column, and the old engine is where it
  hurts.** On LGWhite its compositor kept CSS transitions moving at about
  WebGL's presented rate, but the page itself got about 6 main-thread frames
  a second, stopped producing frames for 3.7 to 15.8 s in 3 of 5 runs, and
  needed about 0.9 s to start showing a press. The traces put that time in
  rasterizing tiles, compositing and uploading textures on a 2-core CPU, not
  in JavaScript. On LGNew the same page ran at 36 FPS and answered a press
  in about 0.17 s: much better, still behind WebGL (60 FPS, 0.03 s).
- **Pixels matter on LGNew.** Its panel has devicePixelRatio 2, so the
  browser rasterizes HTML at 3840x2160 while the WebGL arm draws a 1920x1080
  backing store. WebGL forced to a 4K backing drops to 30 FPS (23 in a move,
  56 ms to respond): still ahead of the plain page on response.
- **Startup is dominated by bundle size, not the renderer.** The plain page
  (one 15 kB script) has its first screen complete in 1.6 s on LGWhite;
  both SolidTV arms take 10.5 to 11.3 s, because the demo app's legacy
  bundle only starts running at 2.8 s. Between the two SolidTV arms the DOM
  renderer reports its screen complete slightly earlier, a comparison biased
  in its favour ([Startup](#startup)).

A first series the same evening (6 launches per arm, DOM and WebGL only)
agreed: LGWhite 4.2 against 35.3 FPS, LGNew 4.0 against 59.6.

## Devices

|                 | LGWhite                                                    | LGNew                                              |
| --------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| Device          | LG 24LM520S-WU, 24-inch TV                                 | LG 27U731SA-WA, 27-inch 4K smart monitor           |
| webOS           | sdkVersion 3.9.0 (per `ares-device -i`), firmware 06.10.60 | sdk 9.1.1, firmware 03.11.07                       |
| Browser engine  | Chrome 38.0.2125.122 (WebAppManager)                       | Chrome 108.0.5359.211 (WebAppManager)              |
| CPU cores       | 2                                                          | 4                                                  |
| GPU             | ARM Mali-400 MP                                            | ARM Mali-G31                                       |
| Memory          | 680 MB, with about 280 MB of swap in use at idle           | not recorded (about 1.24 GB in use during runs)    |
| Window          | 1280x720, devicePixelRatio 1.07                            | 1920x1080 on a 3840x2160 panel, devicePixelRatio 2 |
| Bundle that ran | legacy (SystemJS, Babel output for Chrome 38)              | modern (ES modules)                                |
| Raster          | software, two raster worker threads                        | on the GPU thread (GPU rasterization)              |

GPU models are from the 2026-10-04 renderer results
(`solid-renderer/docs/superpowers/plans/2026-10-04-renderer-v2-lg-device-results.md`).
The Samsung M70A (Tizen 5.5) was unreachable and was not tested.

## What was compared

One page, `#/domab`: the demo's `TMDB.tsx` rows screen (a content block, a
hero row and eight rows of posters from TMDB, inside the app's left nav and
background) on its own route. Every arm loads the same TMDB responses and
images from a caching proxy on the laptop (below).

| Arm          | How it draws                                                                                                                                                                                                                                                     | URL switches                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `webgl`      | SolidTV's normal WebGL renderer (`@solidtv/renderer` 2.0.6)                                                                                                                                                                                                      | `?renderer=webgl`                            |
| `dom`        | SolidTV's DOM renderer (`@solidtv/solid` 1.7.0, `src/core/dom-renderer`, which its header calls experimental): one absolutely positioned `<div>` per node, laid out by SolidTV's own JS flex code                                                                | `?renderer=dom`                              |
| `domclean`   | `dom` without the poster tint and without background images or hero mask: a diagnostic for the DOM renderer's tinted-image path                                                                                                                                  | `?renderer=dom&noTint=true&disableBG=true`   |
| `webglclean` | `webgl` with the same two switches, the like-for-like partner of `domclean`                                                                                                                                                                                      | `?renderer=webgl&noTint=true&disableBG=true` |
| `plain`      | `scripts/dom-vs-webgl/plain/`: the same screen by hand in ES5, no framework. Rows and the column are CSS flexbox; scrolling and focus are CSS `transform` transitions (`translate3d`), which the compositor animates; images load within SolidTV's bounds margin | separate page                                |
| `webgl4k`    | `webgl` with `?size=ultra`: a 2x backing store, the pixels the browser rasterizes HTML at on LGNew                                                                                                                                                               | `?renderer=webgl&size=ultra`                 |
| `webglonly`  | `webgl` from a build without the DOM renderer bundled (control)                                                                                                                                                                                                  | separate build                               |

The `dom` and `webgl` arms run the same bundle: one build with
`SOLIDTV_DOM_RENDERING: true`, the renderer picked at runtime. The control
below shows that carrying the DOM renderer does not slow the WebGL arm.

**What the DOM renderer exercises.** It positions every element absolutely,
with layout computed by SolidTV's JavaScript flex code, so the `dom` arm
measures DOM creation, inline-style writes, style recalculation, paint,
rasterization and compositing, not CSS flexbox layout. The browser still runs
layout for text (line breaking, and `getBoundingClientRect` when the renderer
measures text). The `plain` arm is the one that uses CSS flexbox, though its
layout cost turned out small (about 1 to 3 ms a frame on LGWhite).

**The plain page is one reasonable implementation, written for this test**:
compositor-friendly (`translate3d`, CSS transitions, no JS animation),
roughly matching the SolidTV screen's content and motion (same rows, same
images and image sizes, poster focus scale, 300 ms moves, debounced
background crossfade and hero text), and not tuned per device. It sets the
first item's backdrop and hero text at startup; the SolidTV screen does that
only on the first focus change, so before any press its first screen shows
no backdrop or hero text (see the screenshots). A better HTML page may well
exist; this one sets a reasonable baseline.

## How it was run

**Build.** A git worktree of `solid-demo-app` at `7f3ad258` with the working
tree's `package.json` (`@solidtv/solid` 1.7.0, `@solidtv/renderer` 2.0.6,
solid-js 1.9.9, Vite 8.1.5, `@vitejs/plugin-legacy` 8.2.1, legacy target
`chrome>=38`), on a local branch `bench/dom-vs-webgl` (not committed). The
changes, all for the benchmark:

- `vite.config.js`: defines `SOLIDTV_DOM_RENDERING` (true unless the build
  runs with `SOLIDTV_DOM_RENDERING=false`).
- `src/index.tsx`: `Config.domRendererEnabled = AB_ARM === "dom"`, false
  unless `?renderer=dom`. A no-op `ResizeObserver` when the DOM renderer runs
  without one (Chrome 38 has none, and the DOM renderer's constructor calls
  it). `registerShaderType` only when the renderer has it (the DOM renderer
  does not). In A/B runs, the splash removed at once for both arms (the DOM
  renderer never emits `idle`, which normally hides it) and FPS telemetry
  off. The `#/domab` route.
- `src/domab/probe.ts`: the measurement (below).
- `src/api/index.ts`: `?apiBase=` / `?imgBase=`, to use the laptop proxy.
- `src/components/index.tsx`: `?noTint=true`; `VirtualRow` debug logging off
  in A/B runs (it logged every move).
- `src/pages/LeftNavWrapper.tsx`: the FPS counter hidden on `#/domab`, as on
  `#/benchmark`.

**On the TV.** The lg-ab launcher app (`com.solidtv.perfab`, from
`solid-renderer/tools/lg-ab/`) opens the URL it is launched with, so every
run is a fresh app launch. The laptop serves the build and a caching proxy
for the TMDB API and images from one origin (`scripts/dom-vs-webgl/serve.mjs`),
so every run gets identical data one LAN hop away, never from the TV's cache
(`Cache-Control: no-store`). lg-ab's console relay, injected into the built
`index.html`, forwards console lines and page errors to lg-ab's collector.
The inspector stayed detached during measured runs.

**Order.** `scripts/dom-vs-webgl/driver.sh` runs one discarded warm-up launch
per arm, then rounds in which every arm runs once, the order reversing each
round. The two TVs ran in parallel against the same laptop.

**The probe** (`src/domab/probe.ts`, and the same code in the plain page)
uses no renderer telemetry, since the DOM renderer emits none:

- _Frames:_ a `requestAnimationFrame` loop records every callback time.
- _Navigation:_ 3 s after startup completes, 40 synthetic `keydown` events
  dispatched on `document`, 400 ms apart: three Right and one Down, eight
  times, then eight Up. This is the Benchmark page's method; it skips the
  browser's input pipeline, equally for every arm. The window runs from the
  first press to 1 s after the last.
- _Main-thread FPS_ = rAF frames ÷ window; _min FPS (1 s)_ = fewest frames in
  any one-second window starting on a frame; p50 / p95 / max frame interval;
  _no-frame edge_ = window time before the first and after the last frame.
- _Key task_ = from dispatching a press to the end of the microtask
  checkpoint it scheduled (the handler plus the work it queued).
- _Startup_, in seconds from `navigationStart` of the app page: _first
  content_ is the end of the first frame after the first poster node was
  created; _settled screen_ is, judged just before the first key press, the
  end of the first frame that started after the last `loaded` event of the
  TMDB images then in the viewport.
- _Memory:_ `performance.memory.usedJSHeapSize`, the DOM element count, and,
  after the run, the app's renderer process and the system's memory in use
  from `ares-device -r`.

**Traces.** Separate runs record a DevTools trace through the inspector,
attached only for the trace (`scripts/dom-vs-webgl/trace38.mjs`, written for
Chrome 38's protocol): on LGNew 30 s across the whole navigation; on LGWhite
12 s from the first press, because Chrome 38 could not hand over a 30 s trace
(it never finished within 210 s, and the attempt left the TV unresponsive for
a few minutes). LGWhite also got light traces (categories `gpu` and the
devtools timeline only) for the presented-frame counts, since full tracing
there cuts WebGL from 37 to 27 FPS. `scripts/dom-vs-webgl/trace-split.mjs`
attributes the page's main thread to script, style, layout, paint, layers, GC
and other, measures the compositor, raster and GPU threads (wall time, and
CPU time where Chrome records it), counts presented frames (GPU buffer
swaps), and times each press to the first presented frame after the frame
that carried it (commit, activation, swap).

**CPU profiles.** One JavaScript profile per arm on LGWhite across the first
12 s of presses (`scripts/dom-vs-webgl/profile38.mjs`).

## Results: motion and response

### Untraced, main-thread frames (probe)

LGWhite, series 2 (5 launches per arm, medians; ranges are of the 5 runs'
average FPS):

| Arm        | main-thread FPS (range) | min FPS (1 s) | frame p50 / p95 / max ms | key task median / max ms |
| ---------- | ----------------------- | ------------- | ------------------------ | ------------------------ |
| webgl      | 36.8 (36.6–37.1)        | 12            | 18.7 / 69.9 / 208        | 19.5 / 130               |
| webglclean | 38.6 (38.2–39.1)        | 11            | 17.1 / 71.5 / 202        | 19.5 / 135               |
| dom        | 4.3 (4.0–4.5)           | 1             | 211 / 542 / 1023         | 80.7 / 753               |
| domclean   | 5.5 (5.3–5.9)           | 2             | 154 / 536 / 776          | 66.8 / 576               |
| plain      | 6.0 (1.6–7.1) †         | 1             | 35.8 / 549 / 691         | 2.0 / 31.5               |

† The plain page's frames stopped for 3.7 s, 3.7 s and 15.8 s at the edge of
the window in three of its five runs (no rAF callbacks at all while the
probe's timers kept pressing keys). The 1.6 FPS run is the 15.8 s stall.

LGNew, series 2 (5 launches per arm, medians):

| Arm        | main-thread FPS (range) | min FPS (1 s) | frame p50 / p95 / max ms | key task median / max ms |
| ---------- | ----------------------- | ------------- | ------------------------ | ------------------------ |
| webgl      | 59.5 (59.5–59.7)        | 56            | 16.7 / 19.0 / 45.2       | 4.9 / 26.2               |
| webglclean | 59.5 (59.4–59.6)        | 55            | 16.7 / 19.2 / 50.2       | 4.9 / 24.6               |
| webgl4k    | 30.2 (29.8–30.5)        | 25            | 37.8 / 59.7 / 76.0       | 5.1 / 25.2               |
| dom        | 4.1 (3.9–4.3)           | 3             | 257 / 403 / 483          | 16.6 / 198               |
| domclean   | 10.4 (10.1–11.1)        | 5             | 59.5 / 227 / 276         | 15.5 / 143               |
| plain      | 35.6 (35.3–36.2)        | 16            | 16.7 / 99.5 / 233        | 1.6 / 9.1                |

### Traced: presented frames and response

| LGWhite (Chrome 38) | presented frames/s over the presses | presented in the 300 ms after a press, median (as FPS) | press to first presented frame, median / p90 / max |
| ------------------- | ----------------------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| webgl               | 20.5                                | 8.0 (27)                                               | 164 / 237 / 606 ms                                 |
| dom                 | 8.2                                 | 1.7 (6)                                                | 710 / 1369 / 1604 ms                               |
| domclean            | —                                   | —                                                      | 709 / 1419 / 1956 ms                               |
| plain               | 25.7                                | 7.3 (24)                                               | 887 / 1565 / 2542 ms                               |

Presented frames from 3 light traces per arm; response times from 3 full
12-second traces per arm (the light traces lack the commit events). Under
full tracing the presented counts were lower but in the same order (plain
6.7, webgl 6.3, dom 0.7, domclean 1.0 frames in the 300 ms after a press).
At least one press in every LGWhite arm, WebGL included, had no presented
frame within 300 ms under tracing.

| LGNew (Chrome 108) | presented frames/s over the presses | presented in the 300 ms after a press, median (as FPS) | fewest in any press | press to first presented frame, median / p90 / max |
| ------------------ | ----------------------------------- | ------------------------------------------------------ | ------------------- | -------------------------------------------------- |
| webgl              | 43.1                                | 16.0 (53)                                              | 10                  | 30 / 48 / 92 ms                                    |
| webgl4k            | 23.0                                | 7.0 (23)                                               | 5                   | 56 / 94 / 125 ms                                   |
| dom                | 3.7                                 | 1.0 (3)                                                | 0                   | 633 / 889 / 1181 ms                                |
| domclean           | 7.4                                 | 2.0 (7)                                                | 1                   | 278 / 501 / 782 ms                                 |
| plain              | 22.6                                | 5.3 (18)                                               | 0                   | 173 / 315 / 768 ms                                 |

3 full traces per arm. Presented frames per second over the whole window are
lower than the main-thread rate for WebGL because the renderer presents only
frames in which something changed.

## Where the time goes

Per frame, from the traces. Tracing slows every arm, so compare the split,
not the frame rates with the untraced ones. Main-thread buckets are
exclusive (style or layout forced from inside script counts as style or
layout). "Wall" is the time a thread spends inside its tasks; "CPU" is
thread CPU time where Chrome records it: wall time well above CPU time means
the thread is waiting, for a core or for the GPU.

### LGWhite (Chrome 38), 3 full 12-second traces per arm

| Arm      | FPS while tracing | main thread busy | script  | style  | layout | paint  | layers | GC     | other  |
| -------- | ----------------- | ---------------- | ------- | ------ | ------ | ------ | ------ | ------ | ------ |
| webgl    | 27.0              | 81%              | 22.7 ms | 0.0 ms | 0.0 ms | 0.0 ms | 4.2 ms | 1.4 ms | 2.1 ms |
| dom      | 2.4               | 70%              | 159 ms  | 20 ms  | 14 ms  | 31 ms  | 27 ms  | 22 ms  | 32 ms  |
| domclean | 2.6               | 71%              | 178 ms  | 11 ms  | 12 ms  | 32 ms  | 24 ms  | 19 ms  | 21 ms  |
| plain    | 2.7               | 31%              | 20 ms   | 4.0 ms | 3.0 ms | 35 ms  | 37 ms  | 3.1 ms | 28 ms  |

| Arm      | compositor (wall / CPU) | raster workers, both (wall / CPU) | of which image decode (wall) | GPU thread (wall / CPU) | of which texture uploads (wall) |
| -------- | ----------------------- | --------------------------------- | ---------------------------- | ----------------------- | ------------------------------- |
| webgl    | 3.5 / 2.6 ms            | 0.2 / 0.1 ms                      | 0.0 ms                       | 13.3 / 5.7 ms           | 2.7 ms                          |
| dom      | 101 / 58 ms             | 676 / 216 ms                      | 75 ms                        | 149 / 86 ms             | 66 ms                           |
| domclean | 96 / 53 ms              | 603 / 183 ms                      | 64 ms                        | 146 / 87 ms             | 75 ms                           |
| plain    | 215 / 99 ms             | 729 / 184 ms                      | 98 ms                        | 238 / 106 ms            | 81 ms                           |

- **WebGL** spends its frame in JavaScript on the main thread (the renderer
  and the app) and has almost nothing on the other threads: no page
  rasterization, little GPU-thread time.
- **The plain page's main thread is mostly idle**, yet its frames take 180
  to 450 ms: rasterizing tiles (software raster on two worker threads),
  compositing, and uploading the tiles as textures dominate, on a 2-core CPU
  with a Mali-400. Chrome's threads used about 1.2 to 1.3 cores of CPU time
  for the plain and DOM arms (the rest of the wall time is waiting); webOS's
  own processes are not in the trace.
- **SolidTV's DOM renderer** has the same raster and upload load as the
  plain page plus a busy main thread, mostly script: the renderer writing
  inline styles (and the browser parsing them inside `setAttribute`), the
  framework, and forced layouts from measuring text.

### LGNew (Chrome 108), 3 full 30-second traces per arm

| Arm      | FPS while tracing | main thread busy | script | style  | layout | paint  | layers | GC     | other  |
| -------- | ----------------- | ---------------- | ------ | ------ | ------ | ------ | ------ | ------ | ------ |
| webgl    | 58.8              | 36%              | 3.2 ms | 0.0 ms | 0.0 ms | 0.3 ms | 0.9 ms | 0.1 ms | 1.7 ms |
| webgl4k  | 29.4              | 29%              | 6.7 ms | 0.0 ms | 0.0 ms | 0.3 ms | 0.8 ms | 0.1 ms | 1.8 ms |
| dom      | 3.8               | 26%              | 26 ms  | 7.2 ms | 4.9 ms | 6.2 ms | 6.2 ms | 1.3 ms | 17 ms  |
| domclean | 8.1               | 32%              | 13 ms  | 3.0 ms | 2.4 ms | 4.2 ms | 5.4 ms | 0.5 ms | 11 ms  |
| plain    | 31.3              | 33%              | 1.5 ms | 1.0 ms | 0.2 ms | 1.5 ms | 2.7 ms | 0.0 ms | 3.6 ms |

| Arm      | GPU thread busy (wall) | GPU thread per frame (wall / CPU) |
| -------- | ---------------------- | --------------------------------- |
| webgl    | 67%                    | 11.4 / 3.4 ms                     |
| webgl4k  | 93%                    | 31.8 / 4.2 ms                     |
| dom      | 100%                   | 262 / 160 ms                      |
| domclean | 99%                    | 123 / 77 ms                       |
| plain    | 83%                    | 26.6 / 15.9 ms                    |

- On LGNew every HTML arm, and WebGL at 4K, is limited by the GPU thread,
  where Chrome 108 rasterizes page content and composites. The main threads
  are mostly idle.
- SolidTV's DOM renderer keeps the GPU thread saturated at 260 ms a frame
  (120 ms without the masks and blend modes); the plain page needs 27 ms,
  WebGL 11 ms at 1080p and 32 ms at 4K.

### JavaScript profiles (LGWhite, first 12 s of presses, one run per arm)

Share of samples:

| Arm      | idle | (program) | top JavaScript                                                                                                                                                |
| -------- | ---- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| webgl    | 26%  | 14%       | `texImage2D` 12% (Chrome 38 decodes images synchronously during upload); core-js polyfill code about 24%; `drawElements` 1.5%                                 |
| dom      | 47%  | 14%       | core-js polyfill code about 10%; `getBoundingClientRect` 4.6% (text measurement, forcing layout); `setAttribute` 1.8%; the renderer's `updateNodeStyles` 1.0% |
| domclean | 54%  | 16%       | core-js polyfill code about 10%; `getBoundingClientRect` 3.2%; `setAttribute` 1.7%; `updateNodeStyles` 0.8%                                                   |
| plain    | 87%  | 12%       | almost none (0.5% `getBoundingClientRect`)                                                                                                                    |

The polyfill code is core-js from the legacy bundle: its `Symbol` polyfill's
wrapper around `Object.defineProperty`, its `uncurryThis` helpers and its
string iterator, which the renderers reach through `for…of` and symbol-keyed
properties on Chrome 38. That is a quarter of the WebGL arm's samples while
navigating: a SolidTV performance lead, unrelated to the comparison (it would
make the WebGL arm faster still).

## Startup

Seconds from `navigationStart` of the app page, medians:

| Arm        | LGWhite: JS running | first content | settled screen | LGNew: JS running | first content | settled screen |
| ---------- | ------------------- | ------------- | -------------- | ----------------- | ------------- | -------------- |
| webgl      | 2.79                | 6.81          | 11.31          | 0.41              | 2.00          | 2.75           |
| dom        | 2.78                | 6.84          | 10.49 ‡        | 0.41              | 1.68          | 2.26           |
| domclean   | 2.71                | 6.23          | 10.39          | 0.40              | 1.43          | 1.96           |
| webglclean | 2.78                | 6.37          | 11.00          | 0.41              | 2.07          | 2.75           |
| plain      | 0.24                | 1.06          | 1.63           | 0.16              | 0.50          | 1.14           |
| webgl4k    | —                   | —             | —              | 0.43              | 2.14          | 2.94           |

‡ 3 of 5 runs: in the other 2, two on-screen images had still not loaded 3 s
after the probe's completion check, so the settled screen was never
complete before the first key press.

- The SolidTV arms load the demo app's legacy bundle on LGWhite (about
  1.2 MB of unminified-name JavaScript at startup, plus polyfills); their
  JavaScript only starts at 2.8 s. The plain page's script is 15 kB. This,
  not the renderer, is most of the startup difference with the plain page.
- **Between the SolidTV arms the comparison favours the DOM renderer.** Its
  `loaded` event fires when an `<img>` has downloaded; the browser still has
  to decode and rasterize it before it shows. The WebGL renderer's `loaded`
  fires after the image is decoded. No renderer-neutral "pixels on screen"
  time was measured. On LGWhite the WebGL arm decodes images on the main
  thread inside `texImage2D` (no `createImageBitmap` on Chrome 38), two at a
  time.

## Memory

Medians after the navigation. "App" is the page's renderer process from
`ares-device -r -l`; it does not include GPU memory, which on these devices
lives in the browser process. "System" is memory in use system-wide, which
the other processes on the TV also move, so treat it as rough.

| Arm        | LGWhite: JS heap | DOM elements | app process | system in use | LGNew: app process | system in use |
| ---------- | ---------------- | ------------ | ----------- | ------------- | ------------------ | ------------- |
| webgl      | 11.2 MB          | 36           | 146 MB      | 532 MB        | 74 MB              | 1250 MB       |
| dom        | 10.6 MB          | 589          | 198 MB      | 519 MB        | 86 MB              | 1246 MB       |
| domclean   | 10.0 MB          | 520          | 186 MB      | 502 MB        | 84 MB              | 1241 MB       |
| webglclean | 14.3 MB          | 36           | 141 MB      | 523 MB        | 69 MB              | 1239 MB       |
| plain      | 10.0 MB          | 370          | 130 MB      | 459 MB        | 75 MB              | 1225 MB       |
| webgl4k    | —                | —            | —           | —             | 77 MB              | 1366 MB       |

The WebGL renderer reported 106.6 MB of texture memory in use (97.5 MB
without the background images). Chrome 38's `performance.memory` moves in
coarse steps, so the JS heap differences are within its resolution.

## Rendering differences

Screenshots of each arm's settled first screen (no key pressed) are in the
data folder, `shots-small/` (TMDB artwork, so kept out of the repository).

- **SolidTV's DOM renderer draws the demo's dimmed posters as grey boxes** on
  both TVs; only the focused, untinted poster shows its image. The demo tints
  unfocused posters (`color: #b0b0b0`), and the DOM renderer draws a tinted
  image as a background colour masked by the image, with the `<img>`
  multiplied on top (`mix-blend-mode`); the result is grey.
- **On LGNew the background is white** and text and nav icons drawn on it
  are invisible: the background's hero mask is a tinted image too (tinted
  black). On LGWhite the background is black.
- **With `noTint=true&disableBG=true`** the DOM renderer draws the posters,
  text and icons correctly on both TVs; `domclean` is that arm.
- The plain page draws everything, including the backdrop and hero text that
  the SolidTV screen only sets on the first focus change.

So the `dom` arm draws a different picture from the `webgl` arm, with masks
and blend modes that are expensive to rasterize; `domclean` is the closer
like-for-like DOM run, and `plain` the fairer HTML one.

## Controls and repeatability

- **One bundle for both arms is fair.** LGWhite, 3 rounds alternating:
  WebGL from the A/B bundle 37.3 FPS (36.8–37.7) against the shipping
  WebGL-only bundle 37.0 (36.5–37.4); startup and memory the same.
- **Series 1 and series 2 agree.** LGWhite DOM 4.2 and 4.3, WebGL 35.3 and
  36.8; LGNew DOM 4.0 and 4.1, WebGL 59.6 and 59.5.
- Every untraced arm's runs are tight (ranges above), except the plain page
  on LGWhite, whose frame stalls vary from run to run.

## Caveats

- **This is one demo screen.** A real app with more on screen, video, or
  different motion would give different numbers.
- **SolidTV's DOM renderer is not "HTML".** It is an experimental renderer
  that draws this screen wrongly and writes styles in a costly way. Quote it
  as SolidTV's DOM renderer, and use the plain page for "hand-written HTML".
- **The plain page is one implementation**, compositor-friendly but not
  tuned per device. A different HTML design (fewer layers, smaller images,
  no full-screen crossfade) could do better, especially on LGWhite.
- **Main-thread FPS and presented FPS measure different things.** SolidTV
  animates from rAF, so for both SolidTV renderers the rAF rate is the
  motion rate; the plain page's CSS transitions run on the compositor, so
  its rAF rate understates its motion. "FPS in a move" counts presented
  frames for every arm, but under tracing, and it counts any swap, including
  tiles filling in.
- **Response times are under tracing** and inflated, especially on LGWhite;
  the ordering held in every trace.
- **The DOM renderer's layout is JavaScript**, so the `dom` arm does not
  measure CSS flexbox; the `plain` arm does, and its layout cost was small.
- **Synthetic key events** skip the browser's input pipeline, equally for
  every arm.
- **Startup favours the DOM renderer** (see above), and the startup gap to
  the plain page is mostly bundle size.
- **LGNew rasterizes HTML at devicePixelRatio 2.** Its WebGL arm draws a
  1080p backing store unless forced to 4K (`webgl4k`).
- **LGWhite is memory-starved** (680 MB, about 280 MB swapped at idle); some
  of the plain page's multi-second stalls there may be swapping.
- **Not measured:** the Samsung M70A (unreachable), CSS flexbox layout in
  SolidTV's DOM path (it has none), a renderer-neutral pixels-on-screen
  startup time, GPU memory, and webOS's own processes in the traces.

## What went wrong along the way

- The first LGWhite traces (30 s) never finished transferring and left the
  TV unresponsive for a few minutes; they were dropped and replaced by 12 s
  traces from the first press.
- An LGNew series (N2) and its traces (NT2) were run on the TV at the same
  time by mistake (two drivers relaunching the same app). Both were
  discarded and rerun cleanly as N3 and NT3; the runs from the overlap are
  kept in the data folder's `discarded/`, not used.
- The probe's own average FPS divided by the span from the first to the last
  frame in the window, which overstated the plain page's runs with frame
  stalls at the window edge (one run read 19.9 FPS with 27 frames in 17 s).
  `summarize.mjs` now divides by the whole window; every other run moved by
  less than 3%.
- The DOM renderer logs one uncaught error per launch in the `domclean` arm
  (`Cannot read property 'naturalWidth' of undefined`, its `<img>` load
  handler, when `disableBG` clears the hero mask's `src` mid-load). The runs
  complete.

## Follow-ups

- SolidTV's DOM renderer: tinted images render grey (mask plus
  `mix-blend-mode`); the `<img>` load handler can run after `imgEl` is
  removed; two on-screen images sometimes never load at startup; every
  animation frame rewrites the element's whole inline style.
- The legacy bundle's core-js polyfills take about a quarter of the WebGL
  arm's JavaScript samples on Chrome 38 (`Symbol` / `defineProperty`
  wrapper, string iterator).
- The Samsung M70A (Tizen 5.5, Chrome 69) when it is reachable; installing
  there needs the Antigravity Tizen extension (see `BENCHMARKING.md`).
- `DOMvsLightningJS/` (an older vanilla-DOM carousel against Lightning 2 +
  SolidJS) was not run: its DOM app uses ES2015 syntax that Chrome 38 cannot
  parse, and it would be a Lightning 2 data point, not SolidTV.

## Reproducing

All commands from the worktree (`solid-demo-app-domab`, branch
`bench/dom-vs-webgl`), with the laptop at `192.168.1.182`:

```bash
HOST=192.168.1.182 scripts/dom-vs-webgl/build.sh                      # A/B bundle -> ab-dist/
SOLIDTV_DOM_RENDERING=false HOST=192.168.1.182 scripts/dom-vs-webgl/build.sh ab-dist-webglonly
HOST=192.168.1.182 scripts/dom-vs-webgl/plain/build.sh                # plain page -> plain-dist/

DATA=~/Documents/Code/Lightning/dom-vs-webgl-data
node scripts/dom-vs-webgl/serve.mjs ab-dist $DATA/tmdb-cache 8100 &
node scripts/dom-vs-webgl/serve.mjs ab-dist-webglonly $DATA/tmdb-cache 8101 &
node scripts/dom-vs-webgl/serve.mjs plain-dist $DATA/tmdb-cache 8102 &
OUT=$DATA/logs node ../solid-renderer/tools/lg-ab/collector.mjs results.log &

# untraced series (one TV per driver; never two drivers on one TV)
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 \
  scripts/dom-vs-webgl/driver.sh W2 5 plain "dom webgl domclean webglclean plain"
DEVICE=LGNew HOST=192.168.1.182 TV=192.168.1.235 \
  scripts/dom-vs-webgl/driver.sh N3 5 plain "dom webgl domclean webglclean plain webgl4k"

# traces
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 WARMUP=0 TRACE_AT=nav TRACE_S=12 \
  scripts/dom-vs-webgl/driver.sh WT2 3 trace "dom webgl domclean plain"
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 WARMUP=0 TRACE_AT=nav TRACE_S=12 \
  CATEGORIES="gpu,disabled-by-default-devtools.timeline,__metadata" \
  scripts/dom-vs-webgl/driver.sh LT1 3 trace "webgl plain dom"
DEVICE=LGNew HOST=192.168.1.182 TV=192.168.1.235 WARMUP=0 TRACE_S=30 \
  CATEGORIES="toplevel,blink,cc,gpu,viz,v8.execute,devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,__metadata" \
  scripts/dom-vs-webgl/driver.sh NT3 3 trace "domclean plain webgl4k"

# profiles, screenshots, control
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 scripts/dom-vs-webgl/profiles.sh WP1
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 scripts/dom-vs-webgl/shots.sh shotW
DEVICE=LGWhite HOST=192.168.1.182 TV=192.168.1.87 WARMUP=0 \
  scripts/dom-vs-webgl/driver.sh WC1 3 plain "webgl webglonly"

# summaries
node scripts/dom-vs-webgl/summarize.mjs $DATA/logs/results.log $DATA/logs/mem.log W2 --compact
node scripts/dom-vs-webgl/trace-split.mjs --md $DATA/traces/WT2-*.json
```

The ares CLI needs Node 22 (it breaks on Node 23); the scripts pick the
newest installed Node 22 from nvm. The LGNew traces NT1 (dom, webgl) used the
same settings as NT3.

## Raw data

`~/Documents/Code/Lightning/dom-vs-webgl-data/` on the laptop that ran the
tests, outside any repository: `logs/results.log` (every relayed console
line, including each run's full `DOMAB` record with per-frame intervals and
per-press timings), `logs/driver.log`, `logs/mem.log`, `traces/` (1.1 GB), `profiles/`, `shots/` and `shots-small/`, `tmdb-cache/` (the TMDB
responses and images every run used), and `discarded/`.

## Appendix: per-run values

Times in seconds, frame intervals and key tasks in ms, memory in MB.
Warm-up runs (`-w-`) are shown and left out of the medians.

### LGWhite, series 2 (W2)

**dom (5 measured runs)**

| run       | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| --------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W2-w-dom  | 6.36            | 10.56            | 3.9     | 1             | 213.1  | 639.1  | 1058.5 | 0.0             | 88.4            | 698.4           | 11.2       | 589          | 197.4  | 525            |
| W2-r1-dom | 6.92            | —                | 4.3     | 1             | 210.6  | 541.9  | 1133.1 | 0.3             | 83.5            | 752.5           | 11.2       | 589          | 199.3  | 520            |
| W2-r2-dom | 6.32            | 10.77            | 4.5     | 1             | 205.3  | 496.5  | 1022.9 | 0.0             | 79.7            | 816.2           | 11.9       | 589          | 195.1  | 519            |
| W2-r3-dom | 6.97            | 10.49            | 4.3     | 1             | 205.3  | 533.1  | 1040.7 | 0.0             | 89.4            | 952.9           | 10.6       | 589          | 198.3  | 520            |
| W2-r4-dom | 6.18            | —                | 4       | 2             | 220.8  | 546.3  | 881.4  | 0.0             | 80.7            | 653.5           | 10         | 589          | 197.7  | 515            |
| W2-r5-dom | 6.84            | 10.45            | 4.3     | 2             | 213.1  | 557.7  | 847.9  | 0.1             | 75.7            | 715.5           | 10         | 589          | 196.5  | 514            |

**webgl (5 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W2-w-webgl  | 6.83            | 11.38            | 36.6    | 12            | 17.8   | 72.3   | 260.9  | 0.0             | 19.6            | 180.6           | 11.2       | 36           | 145.1  | 535            |
| W2-r1-webgl | 6.70            | 11.32            | 36.8    | 12            | 18.8   | 69.9   | 223.8  | 0.0             | 19.7            | 129.5           | 10.6       | 36           | 145.9  | 530            |
| W2-r2-webgl | 6.86            | 11.31            | 36.9    | 12            | 18.3   | 69.9   | 202.3  | 0.0             | 20.2            | 125.2           | 11.2       | 36           | 145.4  | 535            |
| W2-r3-webgl | 6.41            | 10.90            | 37.1    | 12            | 18.7   | 72.2   | 208.1  | 0.0             | 17.6            | 113.7           | 12.7       | 36           | 155.2  | 532            |
| W2-r4-webgl | 6.81            | 11.13            | 36.7    | 13            | 18.6   | 69.7   | 223.4  | 0.0             | 19.5            | 145.9           | 11.2       | 36           | 146.1  | 532            |
| W2-r5-webgl | 6.93            | 11.42            | 36.6    | 11            | 18.7   | 73.5   | 196.6  | 0.1             | 18.6            | 144.5           | 11.2       | 36           | 145.5  | 531            |

**domclean (5 measured runs)**

| run            | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| -------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W2-w-domclean  | 6.15            | 10.41            | 5.3     | 2             | 151.8  | 583.6  | 789.5  | 0.2             | 85.4            | 554             | 11.2       | 520          | 189.5  | 510            |
| W2-r1-domclean | 6.74            | 10.18            | 5.3     | 2             | 179.3  | 533.2  | 734.8  | 0.3             | 61.5            | 575.5           | 10         | 520          | 185.6  | 503            |
| W2-r2-domclean | 6.13            | 10.44            | 5.4     | 2             | 154.4  | 604.4  | 776.1  | 0.3             | 66.8            | 668.7           | 10         | 520          | 186.0  | 502            |
| W2-r3-domclean | 6.01            | 10.39            | 5.5     | 2             | 174.9  | 493.2  | 656.5  | 0.3             | 51.1            | 546             | 10         | 520          | 186.9  | 498            |
| W2-r4-domclean | 6.75            | 10.15            | 5.9     | 1             | 128    | 545.8  | 1110.6 | 0.3             | 68.8            | 563.6           | 11.9       | 520          | 185.4  | 502            |
| W2-r5-domclean | 6.23            | 10.41            | 5.5     | 2             | 144.9  | 536    | 787.6  | 0.2             | 82.3            | 587.1           | 11.9       | 520          | 185.5  | 502            |

**webglclean (5 measured runs)**

| run              | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ---------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W2-w-webglclean  | 7.00            | 11.05            | 39      | 12            | 17.3   | 70.3   | 206.6  | 0.0             | 19.9            | 134.8           | 14.3       | 36           | 141.1  | 528            |
| W2-r1-webglclean | 6.30            | 11.00            | 39.1    | 11            | 17.1   | 70.3   | 202.8  | 0.1             | 19.5            | 127.8           | 10.6       | 36           | 142.2  | 524            |
| W2-r2-webglclean | 6.43            | 10.98            | 38.6    | 11            | 17.1   | 73.6   | 225.4  | 0.1             | 19.3            | 136.1           | 14.3       | 36           | 141.1  | 525            |
| W2-r3-webglclean | 6.46            | 11.22            | 38.5    | 12            | 17     | 71.5   | 200.8  | 0.1             | 20.1            | 140             | 10.6       | 36           | 142.1  | 516            |
| W2-r4-webglclean | 6.37            | 11.05            | 38.7    | 11            | 17.2   | 70     | 201.7  | 0.0             | 19              | 134.8           | 14.3       | 36           | 141.3  | 516            |
| W2-r5-webglclean | 6.11            | 10.73            | 38.2    | 11            | 17.1   | 73.9   | 202    | 0.1             | 19.7            | 123.2           | 14.3       | 36           | 140.9  | 523            |

**plain (5 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W2-w-plain  | 1.02            | 2.11             | 5.1     | 2             | 143.5  | 590.3  | 832.2  | 0.0             | 3.7             | 43.5            | 10         | 370          | 144.4  | 482            |
| W2-r1-plain | 0.82            | 2.00             | 6.1     | 2             | 50.5   | 600.4  | 652.7  | 0.0             | 2               | 15.3            | 10         | 370          | 148.8  | 479            |
| W2-r2-plain | 1.13            | 1.63             | 6       | 1             | 34.1   | 584.6  | 721.8  | 3.7             | 2.5             | 32.8            | 10         | 370          | 130.2  | 459            |
| W2-r3-plain | 1.04            | 1.61             | 1.6     | 1             | 30.6   | 221.2  | 228.6  | 15.8            | 1.1             | 13.3            | 10         | 370          | 83.3   | 413            |
| W2-r4-plain | 1.09            | 2.13             | 5.5     | 1             | 35.8   | 532.6  | 719.3  | 3.7             | 2.9             | 31.5            | 10         | 370          | 127.2  | 448            |
| W2-r5-plain | 1.06            | 1.63             | 7.1     | 2             | 41.9   | 549    | 690.5  | 0.0             | 2               | 39.6            | 10         | 370          | 144.7  | 475            |

**Medians of measured runs (warm-ups excluded)**

| arm        | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ---------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| dom        | 6.84            | 10.49            | 4.3     | 1.0           | 210.6  | 541.9  | 1022.9 | 0.03            | 80.7            | 752.5           | 10.6       | 589.0        | 197.7  | 518.7          |
| webgl      | 6.81            | 11.31            | 36.8    | 12.0          | 18.7   | 69.9   | 208.1  | 0.04            | 19.5            | 129.5           | 11.2       | 36.0         | 145.9  | 531.8          |
| domclean   | 6.23            | 10.39            | 5.5     | 2.0           | 154.4  | 536.0  | 776.1  | 0.26            | 66.8            | 575.5           | 10.0       | 520.0        | 185.6  | 502.3          |
| webglclean | 6.37            | 11.00            | 38.6    | 11.0          | 17.1   | 71.5   | 202.0  | 0.05            | 19.5            | 134.8           | 14.3       | 36.0         | 141.3  | 522.5          |
| plain      | 1.06            | 1.63             | 6.0     | 1.0           | 35.8   | 549.0  | 690.5  | 3.66            | 2.0             | 31.5            | 10.0       | 370.0        | 130.2  | 459.4          |

Page errors: Uncaught TypeError: Cannot read property 'naturalWidth' of undefined @ http://192.168.1.182:8100/assets/render-legacy-uxLg-Ha_.js:2257:46 (W2-w-domclean, W2-r1-domclean, W2-r2-domclean, W2-r3-domclean, W2-r4-domclean, W2-r5-domclean)

### LGNew, series 2 (N3)

**dom (5 measured runs)**

| run       | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| --------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-dom  | 2.21            | 2.66             | 4.3     | 3             | 230.9  | 389.7  | 477.5  | 0.0             | 16.4            | 170.9           | 10         | 588          | 87.1   | 1244           |
| N3-r1-dom | 1.38            | 2.10             | 4       | 3             | 262.7  | 382.9  | 480.8  | 0.2             | 17.2            | 171.9           | 10         | 588          | 86.0   | 1246           |
| N3-r2-dom | 1.78            | 2.52             | 4.3     | 3             | 215.3  | 412.9  | 531.8  | 0.0             | 16.6            | 182.7           | 10         | 588          | 85.4   | 1240           |
| N3-r3-dom | 1.73            | 2.26             | 4.3     | 3             | 210.1  | 384.6  | 418.8  | 0.1             | 16.3            | 210.5           | 10         | 588          | 85.7   | 1248           |
| N3-r4-dom | 1.68            | 2.32             | 3.9     | 3             | 268.4  | 424    | 482.8  | 0.0             | 17.7            | 197.9           | 10         | 588          | 86.6   | 1246           |
| N3-r5-dom | 1.55            | 2.26             | 4.1     | 3             | 257    | 402.7  | 517.2  | 0.1             | 15.5            | 200.5           | 10         | 588          | 86.3   | 1249           |

**webgl (5 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-webgl  | 2.17            | 2.96             | 59.6    | 55            | 16.7   | 18.9   | 45.7   | 0.0             | 4.8             | 20.8            | 10         | 35           | 73.6   | 1245           |
| N3-r1-webgl | 1.89            | 2.73             | 59.5    | 56            | 16.7   | 19     | 53.4   | 0.0             | 4.9             | 21.9            | 10         | 35           | 69.6   | 1250           |
| N3-r2-webgl | 2.04            | 2.70             | 59.7    | 56            | 16.7   | 18.6   | 47.8   | 0.0             | 4.8             | 26.2            | 10         | 35           | 74.8   | 1249           |
| N3-r3-webgl | 2.00            | 2.76             | 59.5    | 54            | 16.7   | 18.9   | 44     | 0.0             | 5               | 28.7            | 10         | 35           | 73.0   | 1248           |
| N3-r4-webgl | 2.09            | 2.80             | 59.5    | 54            | 16.7   | 19.6   | 34.6   | 0.0             | 5               | 23.6            | 10         | 35           | 75.0   | 1250           |
| N3-r5-webgl | 2.00            | 2.75             | 59.6    | 57            | 16.7   | 19     | 45.2   | 0.0             | 4.9             | 44              | 10         | 35           | 73.6   | 1251           |

**domclean (5 measured runs)**

| run            | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| -------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-domclean  | 1.39            | 1.94             | 9.7     | 4             | 78     | 229.3  | 355.6  | 0.0             | 14.2            | 157.2           | 10         | 519          | 84.5   | 1236           |
| N3-r1-domclean | 1.35            | 1.96             | 11.1    | 5             | 53.6   | 231.2  | 281.7  | 0.0             | 15.5            | 160.7           | 10         | 519          | 84.4   | 1237           |
| N3-r2-domclean | 1.43            | 2.04             | 10.8    | 5             | 55.6   | 226.7  | 295.7  | 0.0             | 15.4            | 136.8           | 10         | 519          | 84.3   | 1232           |
| N3-r3-domclean | 1.39            | 1.92             | 10.2    | 5             | 59.5   | 230.9  | 276.4  | 0.0             | 15.8            | 171.7           | 10         | 519          | 83.8   | 1241           |
| N3-r4-domclean | 1.72            | 2.10             | 10.1    | 5             | 66.4   | 222    | 267.7  | 0.0             | 16.8            | 143.1           | 10         | 519          | 85.0   | 1242           |
| N3-r5-domclean | 1.60            | 1.92             | 10.4    | 5             | 60.1   | 221.4  | 267.4  | 0.0             | 15.2            | 137.2           | 10         | 519          | 84.3   | 1241           |

**webglclean (5 measured runs)**

| run              | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ---------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-webglclean  | 2.05            | 2.68             | 59.9    | 58            | 16.7   | 18.6   | 45.6   | 0.0             | 4.7             | 20.6            | 10         | 35           | 69.4   | 1239           |
| N3-r1-webglclean | 2.37            | 2.96             | 59.6    | 56            | 16.7   | 19.2   | 59.9   | 0.0             | 4.7             | 23              | 10         | 35           | 69.8   | 1239           |
| N3-r2-webglclean | 2.00            | 2.73             | 59.6    | 58            | 16.7   | 18.7   | 47.2   | 0.0             | 5               | 27.6            | 10         | 35           | 69.1   | 1239           |
| N3-r3-webglclean | 2.11            | 2.89             | 59.5    | 55            | 16.7   | 18.2   | 51.1   | 0.0             | 4.9             | 28.9            | 10         | 35           | 68.2   | 1238           |
| N3-r4-webglclean | 2.07            | 2.75             | 59.5    | 54            | 16.7   | 19.5   | 50.2   | 0.0             | 5               | 24.6            | 10         | 35           | 68.1   | 1240           |
| N3-r5-webglclean | 2.03            | 2.73             | 59.4    | 55            | 16.7   | 19.4   | 37.8   | 0.0             | 4.9             | 21.5            | 10         | 35           | 72.9   | 1243           |

**plain (5 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-plain  | 0.68            | 1.15             | 36.5    | 18            | 16.7   | 96.5   | 245.6  | 0.0             | 1.7             | 7.8             | 10         | 370          | 75.1   | 1224           |
| N3-r1-plain | 0.38            | 1.16             | 35.6    | 15            | 16.7   | 98     | 232    | 0.0             | 1.5             | 9.1             | 10         | 370          | 75.7   | 1220           |
| N3-r2-plain | 0.34            | 0.98             | 35.5    | 16            | 16.7   | 101.4  | 232.2  | 0.0             | 2.1             | 8.2             | 10         | 370          | 75.4   | 1226           |
| N3-r3-plain | 0.83            | 1.14             | 35.6    | 17            | 16.7   | 99.5   | 232.9  | 0.0             | 1.6             | 8.5             | 10         | 370          | 75.5   | 1223           |
| N3-r4-plain | 0.50            | 1.16             | 36.2    | 16            | 16.7   | 96.2   | 248.2  | 0.0             | 2.3             | 9.8             | 10         | 370          | 75.2   | 1225           |
| N3-r5-plain | 0.50            | 1.05             | 35.3    | 20            | 16.7   | 102.8  | 234.3  | 0.0             | 1.5             | 10.4            | 10         | 370          | 74.4   | 1237           |

**webgl4k (5 measured runs)**

| run           | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N3-w-webgl4k  | 2.21            | 2.93             | 30.7    | 25            | 37.6   | 57     | 76.2   | 0.0             | 5.2             | 24.2            | 10         | 35           | 77.5   | 1363           |
| N3-r1-webgl4k | 2.49            | 3.24             | 30.3    | 26            | 37.5   | 60.1   | 74.3   | 0.0             | 5.1             | 25.2            | 10         | 35           | 77.1   | 1364           |
| N3-r2-webgl4k | 2.07            | 2.83             | 30.2    | 25            | 37.8   | 58.6   | 78.5   | 0.0             | 5.1             | 26.8            | 10         | 35           | 73.9   | 1365           |
| N3-r3-webgl4k | 2.14            | 2.94             | 29.8    | 24            | 37.9   | 59.7   | 76     | 0.0             | 5               | 21.4            | 10         | 35           | 80.6   | 1366           |
| N3-r4-webgl4k | 2.14            | 2.91             | 29.9    | 25            | 37.6   | 62.2   | 76.6   | 0.0             | 5.2             | 26.3            | 10         | 35           | 77.7   | 1366           |
| N3-r5-webgl4k | 2.19            | 3.12             | 30.5    | 25            | 37.9   | 58.2   | 69.6   | 0.0             | 5.2             | 23.3            | 10         | 35           | 76.6   | 1372           |

**Medians of measured runs (warm-ups excluded)**

| arm        | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ---------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| dom        | 1.68            | 2.26             | 4.1     | 3.0           | 257.0  | 402.7  | 482.8  | 0.07            | 16.6            | 197.9           | 10.0       | 588.0        | 86.0   | 1246.3         |
| webgl      | 2.00            | 2.75             | 59.5    | 56.0          | 16.7   | 19.0   | 45.2   | 0.02            | 4.9             | 26.2            | 10.0       | 35.0         | 73.6   | 1249.7         |
| domclean   | 1.43            | 1.96             | 10.4    | 5.0           | 59.5   | 226.7  | 276.4  | 0.02            | 15.5            | 143.1           | 10.0       | 519.0        | 84.3   | 1240.7         |
| webglclean | 2.07            | 2.75             | 59.5    | 55.0          | 16.7   | 19.2   | 50.2   | 0.02            | 4.9             | 24.6            | 10.0       | 35.0         | 69.1   | 1239.1         |
| plain      | 0.50            | 1.14             | 35.6    | 16.0          | 16.7   | 99.5   | 232.9  | 0.00            | 1.6             | 9.1             | 10.0       | 370.0        | 75.4   | 1224.9         |
| webgl4k    | 2.14            | 2.94             | 30.2    | 25.0          | 37.8   | 59.7   | 76.0   | 0.01            | 5.1             | 25.2            | 10.0       | 35.0         | 77.1   | 1365.8         |

Page errors: none

### LGWhite, series 1 (W1)

The settled-screen measure was added after series 1.

**dom (6 measured runs)**

| run       | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| --------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W1-w-dom  | 7.30            | —                | 4.5     | 1             | 205.2  | 551.4  | 1086.3 | 0.0             | 70.4            | 788.3           | 11.9       | 589          | 198.1  | 531            |
| W1-r1-dom | 7.18            | —                | 4.2     | 2             | 216.5  | 546.6  | 891    | 0.0             | 48.9            | 618.9           | 10         | 589          | 192.3  | 538            |
| W1-r2-dom | 6.91            | —                | 4.1     | 1             | 209    | 546.7  | 1096   | 0.0             | 94.2            | 834.6           | 10.6       | 589          | 198.0  | 538            |
| W1-r3-dom | 6.90            | —                | 4.4     | 2             | 193.7  | 575.9  | 993.1  | 0.0             | 86.2            | 711.7           | 11.2       | 589          | 201.4  | 537            |
| W1-r4-dom | 6.90            | —                | 4       | 2             | 223.5  | 625.5  | 951.4  | 0.4             | 69.8            | 846.2           | 10         | 589          | 195.5  | 532            |
| W1-r5-dom | 6.71            | —                | 4.2     | 1             | 224.5  | 529.8  | 1049.4 | 0.1             | 90.3            | 766.7           | 11.2       | 589          | 196.5  | 536            |
| W1-r6-dom | 6.97            | —                | 3.8     | 2             | 228.6  | 562.3  | 952.6  | 0.0             | 71.7            | 733.4           | 10         | 589          | 197.5  | 532            |

**webgl (6 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| W1-w-webgl  | 7.33            | —                | 33.9    | 8             | 17.9   | 88.3   | 332    | 0.1             | 21.4            | 166.4           | 10.6       | 36           | 146.5  | 490            |
| W1-r1-webgl | 7.38            | —                | 35.3    | 12            | 20     | 70.7   | 201.9  | 0.1             | 20.3            | 146.5           | 10.6       | 36           | 146.1  | 489            |
| W1-r2-webgl | 7.81            | —                | 35.4    | 10            | 18.8   | 80.8   | 219.3  | 0.1             | 23.6            | 134.3           | 11.2       | 36           | 146.2  | 529            |
| W1-r3-webgl | 7.51            | —                | 35.9    | 12            | 18.9   | 71.7   | 236.1  | 0.1             | 19.2            | 147.8           | 10.6       | 36           | 145.3  | 491            |
| W1-r4-webgl | 7.89            | —                | 34.4    | 8             | 18.5   | 87.3   | 210.1  | 0.0             | 20.6            | 183.8           | 11.2       | 36           | 146.4  | 525            |
| W1-r5-webgl | 7.24            | —                | 36.3    | 12            | 18.3   | 71.2   | 232.7  | 0.0             | 20.4            | 132             | 10.6       | 36           | 145.0  | 489            |
| W1-r6-webgl | 7.83            | —                | 34.8    | 7             | 18.4   | 83.4   | 333.6  | 0.1             | 19.5            | 168.7           | 11.2       | 36           | 145.4  | 529            |

**Medians of measured runs (warm-ups excluded)**

| arm   | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| dom   | 6.91            | —                | 4.2     | 2.0           | 220.0  | 554.5  | 972.9  | 0.05            | 79.0            | 750.0           | 10.3       | 589.0        | 197.0  | 536.2          |
| webgl | 7.66            | —                | 35.3    | 11.0          | 18.6   | 76.3   | 226.0  | 0.05            | 20.4            | 147.2           | 10.9       | 36.0         | 145.7  | 507.8          |

Page errors: none

### LGNew, series 1 (N1)

System memory was not parsed on webOS 9 in series 1.

**dom (6 measured runs)**

| run       | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| --------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N1-w-dom  | 2.29            | —                | 4.1     | 3             | 278.6  | 430.6  | 517.3  | 0.1             | 17.2            | 180.8           | 10         | 588          | 82.4   | —              |
| N1-r1-dom | 1.35            | —                | 4       | 3             | 275.5  | 410.3  | 496.6  | 0.0             | 18.1            | 179.9           | 10         | 588          | 84.5   | —              |
| N1-r2-dom | 1.73            | —                | 3.9     | 3             | 276.9  | 401.8  | 503.4  | 0.2             | 17.4            | 182.2           | 10         | 588          | 86.6   | —              |
| N1-r3-dom | 1.70            | —                | 4.3     | 3             | 202.1  | 400.2  | 547.7  | 0.1             | 16.6            | 206.7           | 10         | 588          | 86.1   | —              |
| N1-r4-dom | 1.33            | —                | 4       | 3             | 239.4  | 405.2  | 515.4  | 0.1             | 16.7            | 203.6           | 10         | 588          | 86.0   | —              |
| N1-r5-dom | 1.65            | —                | 4.1     | 3             | 248    | 371.5  | 504.7  | 0.0             | 16.6            | 179.4           | 10         | 588          | 85.1   | —              |
| N1-r6-dom | 1.72            | —                | 4.2     | 3             | 241    | 391.3  | 536.2  | 0.0             | 17.8            | 172.9           | 10         | 588          | 86.0   | —              |

**webgl (6 measured runs)**

| run         | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| N1-w-webgl  | 2.24            | —                | 59.6    | 57            | 16.7   | 18.7   | 40.4   | 0.0             | 4.9             | 20.4            | 10         | 35           | 73.3   | —              |
| N1-r1-webgl | 2.24            | —                | 59.6    | 56            | 16.7   | 18.6   | 46.8   | 0.0             | 5.1             | 20.5            | 10         | 35           | 69.8   | —              |
| N1-r2-webgl | 2.54            | —                | 58.4    | 46            | 16.7   | 21.8   | 42.9   | 0.0             | 5.4             | 25.1            | 10         | 35           | 72.2   | —              |
| N1-r3-webgl | 1.96            | —                | 59.5    | 54            | 16.7   | 18.4   | 39.2   | 0.0             | 4.6             | 24.6            | 10         | 35           | 73.7   | —              |
| N1-r4-webgl | 2.19            | —                | 59.7    | 56            | 16.7   | 18.8   | 32.7   | 0.0             | 4.9             | 21.7            | 10         | 35           | 75.3   | —              |
| N1-r5-webgl | 2.37            | —                | 59.6    | 55            | 16.7   | 18.5   | 48.5   | 0.0             | 4.8             | 24              | 10         | 35           | 74.2   | —              |
| N1-r6-webgl | 2.00            | —                | 59.7    | 56            | 16.7   | 18.7   | 43.2   | 0.0             | 4.8             | 20.3            | 10         | 35           | 73.8   | —              |

**Medians of measured runs (warm-ups excluded)**

| arm   | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ----- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| dom   | 1.68            | —                | 4.0     | 3.0           | 244.5  | 401.0  | 510.0  | 0.04            | 17.0            | 181.1           | 10.0       | 588.0        | 86.0   | —              |
| webgl | 2.21            | —                | 59.6    | 55.5          | 16.7   | 18.6   | 43.0   | 0.02            | 4.8             | 22.9            | 10.0       | 35.0         | 73.8   | —              |

Page errors: none

### LGWhite, bundle control (WC1)

**webgl (3 measured runs)**

| run          | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ------------ | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| WC1-r1-webgl | 7.74            | 11.82            | 36.8    | 13            | 18.8   | 69.6   | 218.2  | 0.0             | 19              | 132.5           | 14.3       | 36           | 145.9  | 515            |
| WC1-r2-webgl | 6.77            | 11.49            | 37.3    | 13            | 18.1   | 68.5   | 208.6  | 0.0             | 19.4            | 132.6           | 14.3       | 36           | 145.0  | 516            |
| WC1-r3-webgl | 6.73            | 11.61            | 37.7    | 13            | 17.7   | 67.5   | 206.5  | 0.0             | 17              | 116.3           | 11.2       | 36           | 144.7  | 516            |

**webglonly (3 measured runs)**

| run              | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| ---------------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| WC1-r1-webglonly | 7.18            | 11.52            | 37.4    | 11            | 18.4   | 67.4   | 187.2  | 0.0             | 19.5            | 132.7           | 11.2       | 36           | 144.9  | 513            |
| WC1-r2-webglonly | 6.67            | 11.41            | 36.5    | 11            | 18.3   | 74.6   | 221.2  | 0.1             | 19.7            | 116.3           | 14.3       | 36           | 145.5  | 522            |
| WC1-r3-webglonly | 6.63            | 11.46            | 37      | 11            | 18.8   | 71.1   | 212.3  | 0.0             | 20.4            | 123             | 10.6       | 36           | 145.1  | 516            |

**Medians of measured runs (warm-ups excluded)**

| arm       | first content s | settled screen s | avg FPS | min FPS (1 s) | p50 ms | p95 ms | max ms | no-frame edge s | key task med ms | key task max ms | JS heap MB | DOM elements | app MB | system used MB |
| --------- | --------------- | ---------------- | ------- | ------------- | ------ | ------ | ------ | --------------- | --------------- | --------------- | ---------- | ------------ | ------ | -------------- |
| webgl     | 6.77            | 11.61            | 37.3    | 13.0          | 18.1   | 68.5   | 208.6  | 0.04            | 19.0            | 132.5           | 14.3       | 36.0         | 145.0  | 515.8          |
| webglonly | 6.67            | 11.46            | 37.0    | 11.0          | 18.4   | 71.1   | 212.3  | 0.05            | 19.7            | 123.0           | 11.2       | 36.0         | 145.1  | 516.1          |

Page errors: none
