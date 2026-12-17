# Chrome 38 startup and polyfill overhead: the SolidTV demo on LGWhite

Measured on the night of 2026-10-16 (EDT; the C2 series ran just after
midnight) on LGWhite (LG 24LM520S, webOS 3.x, Chrome 38, 2 cores): the
device where the [DOM vs WebGL A/B](DOM_VS_WEBGL_2026-10-16.md) found the
demo's legacy bundle slow to start. Same screen (`#/domab`, the TMDB rows),
same probe, same laptop proxy and TMDB responses, WebGL renderer only, fresh
app launch per run, inspector detached.

## Summary

The legacy bundle's cost on Chrome 38 was mostly **core-js replacing things
Chrome 38 already has**, not missing features and not `for…of`:

- **`JSON.parse` ran in JavaScript.** core-js 3.49's `es.json.parse` keeps
  the native parser only when the native `Symbol` passes its check, and
  core-js fails every V8 before 41 by design. Every TMDB response and the SDF
  font JSON went through core-js's JavaScript JSON parser: a third of the
  busy startup samples.
- **The renderer parsed each relative image URL with core-js's JavaScript
  `URL`.** `convertUrlToAbsolute` called `new URL()`, which the legacy build
  polyfills (Chrome 38 has `URL` but no `searchParams`): 22.7% of all samples
  while navigating. In yesterday's profile the "Symbol wrapper around
  `defineProperty`, `uncurryThis` and string iterator" samples were almost
  all inside this URL parser.
- **Dozens of other natives were swapped for wrappers** (Array `push`,
  `splice`, `map`; typed array constructors; RegExp; `String#replace`;
  `Map`/`Set` methods; `Promise`; `Reflect.construct`, through which Babel
  then routed every subclass construction).

With the polyfills cut to what Chrome 38 lacks, the renderer's URL fix and a
minified legacy bundle, on LGWhite (medians of 5 launches, series C2):

|                                                | before (`base`)  | after (`native`)     | after, keeping core-js (`narrow`) |
| ---------------------------------------------- | ---------------- | -------------------- | --------------------------------- |
| JS running                                     | 2.85 s           | **1.76 s**           | 2.14 s                            |
| first content                                  | 6.65 s           | **3.95 s**           | 4.73 s                            |
| settled screen                                 | 11.25 s          | **5.00 s**           | 5.82 s                            |
| main-thread FPS on `#/domab` (range of 5)      | 37.2 (36.1–37.6) | **43.5** (41.7–43.7) | 42.0 (41.5–43.1)                  |
| worst 1 s window                               | 12 FPS           | **24 FPS**           | 21 FPS                            |
| frame p95                                      | 70 ms            | **41 ms**            | 44 ms                             |
| key press task, median / max                   | 19.2 / 136 ms    | **8.3 / 61 ms**      | 11.7 / 96 ms                      |
| startup JS (polyfills + index + render chunks) | 1136 kB          | **419 kB**           | 489 kB                            |

Every arm drew the same scene: all 40 measured runs ended with identical
node, image, text and texture counts (386 nodes, 96 images, 109 texts, 95
textures, 106.6 MB) after the same 40 presses and 13 API requests, and pixel-identical screenshots of the settled first
screen for `base`, `narrow` and `native`. No page errors in any run.

`narrow` keeps core-js but only 35 of its 153 modules, and is the low-risk
change. `native` drops core-js for a 300-line ES5 file built on Chrome 38's
own `Symbol`, `Map`, `Set` and `Promise`, and is faster still, but it has only
been exercised on this screen (see [Caveats](#caveats)).

## Results by change

Series C1, 5 measured launches per arm after one discarded warm-up each,
arm order reversing every round. Each arm adds one change to the one above
it:

| arm      | change                                                         | JS running s | renderer created s | first content s | settled screen s | main-thread FPS (range) | min FPS (1 s) | frame p95 ms | key task median ms |
| -------- | -------------------------------------------------------------- | ------------ | ------------------ | --------------- | ---------------- | ----------------------- | ------------- | ------------ | ------------------ |
| `base`   | the A/B's WebGL-only build: npm renderer 2.0.6 and solid 1.7.0 | 2.79         | 3.59               | 6.97            | 11.36            | 37.4 (35.6–37.7)        | 12            | 67.8         | 19.0               |
| `min`    | legacy bundle minified, function and class names kept          | 2.62         | 3.31               | 6.28            | 10.72            | 37.4 (35.7–38.2)        | 12            | 67.4         | 19.7               |
| `url`    | + renderer resolves relative URLs with an `<a>` element        | 2.62         | 3.33               | 6.18            | 10.29            | 42.1 (40.7–42.3)        | 22            | 45.9         | 20.0               |
| `loops`  | + index loops in `@solidtv/solid`'s per-node paths             | 2.53         | 3.20               | 6.08            | 10.29            | 42.1 (40.7–42.6)        | 21            | 44.2         | 19.1               |
| `narrow` | + legacy polyfills cut to 35 core-js modules                   | 2.19         | 2.66               | 4.62            | 5.71             | 43.0 (42.9–43.1)        | 23            | 43.5         | 10.7               |

Series C2, the same way, a second session:

| arm      | change                                                      | JS running s | renderer created s | first content s | settled screen s | main-thread FPS (range) | min FPS (1 s) | frame p95 ms | key task median ms |
| -------- | ----------------------------------------------------------- | ------------ | ------------------ | --------------- | ---------------- | ----------------------- | ------------- | ------------ | ------------------ |
| `base`   | as above                                                    | 2.85         | 3.61               | 6.65            | 11.25            | 37.2 (36.1–37.6)        | 12            | 70.4         | 19.2               |
| `narrow` | as above                                                    | 2.14         | 2.62               | 4.73            | 5.82             | 42.0 (41.5–43.1)        | 21            | 43.8         | 11.7               |
| `native` | `narrow`, with core-js replaced by `src/legacyPolyfills.js` | 1.76         | 2.21               | 3.95            | 5.00             | 43.5 (41.7–43.7)        | 24            | 41.2         | 8.3                |

What each change did:

- **Minifying** (`min`): the startup chunks shrink from 1136 kB to 567 kB;
  JavaScript starts about 0.2 s sooner and the screen settles about 0.6 s
  sooner. No effect on motion. Mangling function names as well (`full`) would
  save only another 32 kB (6%), so `names` keeps on-device stack traces
  readable for almost all of the gain.
- **The URL fix** (`url`): main-thread FPS 37 to 42, worst one-second window
  12 to 22 FPS, frame p95 67 to 46 ms. Startup a little faster (fewer URL
  parses while the first posters load).
- **Index loops** (`loops`): no measurable change. The renderer already
  avoided `for…of` in its per-frame code; the framework's remaining
  `for…of` sites cost little.
- **Narrowed polyfills** (`narrow`): the settled screen in half (10.3 to
  5.7 s), first content 1.5 s sooner, the key press task nearly halved
  (19 to 11 ms). This is mostly `JSON.parse` going native, plus the wrappers
  that came off `push`, typed arrays, RegExp and `Reflect.construct`.
- **No core-js** (`native`): another 0.4 s to JS running and 0.8 s to the
  settled screen, key task 12 to 8 ms, worst one-second window 21 to 24
  FPS: core-js's own start-up, Promise and `Symbol` wrappers gone.

## Where the time went: profiles

JavaScript CPU profiles on LGWhite, inspector attached (which slows webOS
JavaScript several times over, so these give shares, not durations).

**Startup** (`profile-startup38.mjs`: profiler on, page reloaded, 25 s; the
probe's `report()`, which runs after startup, left out):

| arm      | busy samples | core-js JSON parser | other polyfill-chunk code | app, framework, renderer | native (WebGL, DOM) | (program) + GC |
| -------- | ------------ | ------------------- | ------------------------- | ------------------------ | ------------------- | -------------- |
| `url`    | 9518         | **34.6%**           | 24.0%                     | 16.5%                    | 11.1%               | 13.9%          |
| `narrow` | 5107         | 0%                  | 23.8%                     | 31.4%                    | 18.4%               | 26.5%          |

`narrow` needed 46% fewer busy samples for the same startup. In `url` the
JSON parser was reached two ways: whatwg-fetch's `response.json()`, which
hands `JSON.parse` straight to `.then` (so it runs under core-js's microtask
runner), and the renderer's SDF font loader. What remained of the polyfill
chunk in `narrow` was core-js's Promise and microtask runner, its own
initialisation and its `Symbol` wrappers around `Object.defineProperty`,
which is what the `native` arm removes. (The polyfill chunk also holds
SystemJS and whatwg-fetch, counted in that column.)

**Navigation** (`profile38.mjs`, the first 12 s of key presses), share of
all samples:

| profile                       | polyfill chunk | app, framework, renderer | native | of which `texImage2D` |
| ----------------------------- | -------------- | ------------------------ | ------ | --------------------- |
| yesterday's `webgl` arm (WP1) | **28.1%**      | 13.1%                    | 18.7%  | 12.3%                 |
| `url`                         | 6.8%           | 19.3%                    | 23.3%  | 13.2%                 |
| `narrow`                      | 2.7%           | 19.0%                    | 23.8%  | 14.4%                 |
| `native`                      | **0.2%**       | 22.7%                    | 24.5%  | 15.0%                 |

In yesterday's profile 22.7 of the 28.1 points sat under the renderer's
`convertUrlToAbsolute`, inside core-js's URL parser (which itself iterates
the string with core-js's string iterator and defines its state through the
`Symbol` wrapper). The `for…of` iterator helper itself was about 0.3%.

What is left on LGWhite is the renderer's own JavaScript, `texImage2D` (Chrome
38 has no `createImageBitmap`, so images decode synchronously inside the
upload) and, at 2.6%, `gl.getError()` from the renderer's idle maintenance
(its out-of-memory check, deliberately kept out of the frame loop but
stalling for the GPU between presses).

## What the legacy bundle pulled in

`@vitejs/plugin-legacy` picks core-js modules by usage for `chrome>=38`. For
this app that was **153 core-js modules** plus whatwg-fetch (172 kB).
Usage detection matches method names, not types, so it also pulls in
polyfills for methods the code never calls: iterator helpers, Set methods,
`getOrInsert`, typed array `toSorted` / `with`, base64 on `Uint8Array`,
`ArrayBuffer#transfer`, about 40 modules.

The costly ones replace natives that Chrome 38 has, because core-js judges
them non-compliant for edge cases this app never hits:

| Replaced on Chrome 38                                                                                                  | Why core-js replaces it                                                                                                        | What it cost here                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `JSON.parse`                                                                                                           | `es.json.parse` (source text access) installs its own `parse`, and returns to the native one only when `NATIVE_SYMBOL` is true | every `JSON.parse` in a JavaScript parser                                                                         |
| `URL`                                                                                                                  | no `URL#searchParams` until Chrome 51                                                                                          | a JavaScript URL parser per relative image URL in the renderer                                                    |
| `Symbol`, with wrappers around `Object.defineProperty`, `getOwnPropertyDescriptor`, `getOwnPropertyNames`, `create`    | Chrome 38-40 symbols fail core-js's detection (`String(symbol)` throws; DOM collection inheritance)                            | every `defineProperty` through a JavaScript wrapper, including Babel's class set-up                               |
| `Array#push`, `splice`, `unshift`, `concat`, `slice`, `map`, `filter`, `indexOf`, `reduce`                             | length-setter and `Symbol.species` edge cases                                                                                  | solid-js pushes to its queues on every signal write                                                               |
| typed array constructors, `TypedArray#set`                                                                             | iterable constructor arguments                                                                                                 | the renderer allocates and grows typed arrays                                                                     |
| `RegExp#exec` / `test`, `String#replace` / `split` / `match` / `search` / `trim`                                       | sticky, named groups, `Symbol.replace` delegation                                                                              | every regex and string replace                                                                                    |
| `Map` / `Set` methods, `WeakMap`, `WeakSet`, `Promise`, `JSON.stringify`, `Number`, `Error`, `Object.keys` and friends | chaining, `-0` keys, rejection tracking, primitives                                                                            | wrappers on every call                                                                                            |
| `Reflect.construct`, `Reflect.get` (absent on 38)                                                                      | -                                                                                                                              | Babel's class helpers detect them and route every subclass construction and `super` property read through core-js |

The feature probe (`scripts/chrome38/features38.mjs`, run in a fresh
iframe) confirms what core-js was working around is fine for this app:
Chrome 38 has `Symbol` with `Symbol.iterator`, iterable `Map` / `Set`
constructors whose `set` / `add` chain and treat `-0` as `0`, iterators on
arrays, strings and `Map`, native `Promise`, and a `URL` constructor that
resolves against a base (only `searchParams` is missing). It lacks
`Object.assign`, `Object.values`, `Array.from`, `Array#includes` / `find` /
`fill`, `String#includes` / `startsWith` / `repeat`, `Promise#finally`,
`fetch`, `URLSearchParams`, `queueMicrotask`, `globalThis`, `Reflect`,
`Proxy` and iterators on DOM collections, and its `Array#sort` is **not
stable** for 30 items (V8 before 7.0).

## Changes

On local branches only; nothing pushed, nothing on `main`:

| Repo (worktree)                            | Branch                                            | Change                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `solid-renderer` (`../solid-renderer-c38`) | `perf/chrome38-hot-paths`                         | `ce1b4e44`, on the 2.0.6 tag: `convertUrlToAbsolute` resolves relative URLs with one reused `<a>` element when there is a document; `new URL` only without one (workers, node). Test included; renderer suite (3254 tests) and both type-checks pass.                                                                                                                                                                    |
| `solid` (`../solid-c38`)                   | `perf/chrome38-hot-paths`                         | `57302c1`, on the 1.7 release: index loops instead of `for…of` in `assignEffects`, `hasBorderWidth`, `render`'s child wiring and `keyExists`. Suite passes. No measurable effect (above).                                                                                                                                                                                                                                |
| `solid-demo-app` (`../solid-demo-app-c38`) | `perf/chrome38-legacy`, from `bench/dom-vs-webgl` | `vite.config.js`: `LEGACY_MINIFY` (`names`, `full`), `LEGACY_POLYFILLS` (`narrow`, `native`) and `SOLIDTV_RENDERER_DIR` / `SOLIDTV_SOLID_DIR` (build against local checkouts; verified byte-identical to the npm packages before the changes). `src/legacyPolyfills.js` (the `native` set). `scripts/chrome38/`: arm builds, driver, startup and navigation profilers, screenshots, feature probe, table. This write-up. |

Defaults are unchanged: without the switches the demo builds as before. To
ship, the choice is which switches become the defaults.

The `narrow` list (`NARROW_LEGACY_POLYFILLS` in `vite.config.js`) keeps
core-js's base on Chrome 38 (its `Symbol`, iterators, `Map`, `Set`,
`Promise`, so `for…of`, spread and `Array.from` agree), the features Chrome
38 lacks that the app uses, `URL` / `URLSearchParams` for the router and the
app's query switches, and the stable `Array#sort` (the router ranks routes
with `sort`). The `native` file covers the same features against the
engine's own builtins, adds iterators and `forEach` on DOM collections
(Vite's module preload polyfill runs `for…of` over `querySelectorAll`) and a
stable `sort` for comparator sorts over 10 items, and replaces nothing else.

## Caveats

- **One screen.** Every run is `#/domab`. `narrow` and especially `native`
  were not exercised on the demo's other routes (the player and shaka,
  Firebolt, the grids), and a route could call something neither list
  covers (for example `Array#values`, which neither provides). Smoke-test
  the routes before making either the default.
- **Silent failures under `native`.** Chrome 38's own `Promise` fires no
  `unhandledrejection`, so an error inside a promise chain is invisible to
  the console relay (core-js's Promise used to report it). The first
  `native` build failed exactly this way (no `NodeList` iterator) and showed
  only as a run that never finished. Scene counts and screenshots were
  compared for that reason.
- **The URL fix matters only for relative URLs.** The A/B serves posters from
  the laptop as `/img/...`, so every poster hit `new URL`. The shipping demo
  loads TMDB posters from absolute `http://image.tmdb.org/...` URLs, which
  skip it, so on those it would not have paid the 22.7%; local assets and
  apps that use relative or same-origin paths do. The `JSON.parse` cost
  applies to every app on Chrome 38-40.
- **That artefact also depressed yesterday's LGWhite WebGL numbers.** The
  DOM vs WebGL write-up's 36.8 FPS for WebGL on LGWhite was measured with
  relative poster URLs through the URL polyfill; with absolute URLs, as in
  production, it would have been higher. Its comparisons stand and are
  conservative for WebGL.
- **Profiles** were taken with the inspector attached: shares, not times.
  The startup profile reloads an already-running page, so network and
  caching differ from a cold launch.
- **Press-to-screen** latency and presented frames were not re-traced; the
  key press task and main-thread FPS above are untraced probe numbers.
- **The renderer and framework changes** sit on top of the 2.0.6 and 1.7
  releases, not on current `main` of either repo.

## Follow-ups

- Smoke-test `narrow` and `native` across the demo's routes (a scripted
  route walk with the console relay; `native` needs a way to see promise
  rejections, such as a temporary `then` wrapper in a debug build), then
  pick the default.
- The renderer's idle `gl.getError()` drain is 2.6% of samples on LGWhite
  during navigation; it could run less often there, or only after uploads.
- `texImage2D` with synchronous decode is now the largest single cost on
  LGWhite (15%); decode concurrency is already 2.
- core-js's `JSON.parse` behaviour on Chrome 38-40 is worth reporting
  upstream or noting in SolidTV's legacy build docs: any app with the
  default plugin-legacy set pays it.

## Reproducing

From `solid-demo-app-c38` (branch `perf/chrome38-legacy`), with the laptop
at `192.168.1.182`, the renderer worktree built (`pnpm build` in
`../solid-renderer-c38`) and `src/api/key.ts` present:

```bash
export HOST=192.168.1.182 R=$PWD/../solid-renderer-c38 S=$PWD/../solid-c38
scripts/chrome38/build-arm.sh base
LEGACY_MINIFY=names scripts/chrome38/build-arm.sh min
LEGACY_MINIFY=names SOLIDTV_RENDERER_DIR=$R scripts/chrome38/build-arm.sh url
LEGACY_MINIFY=names SOLIDTV_RENDERER_DIR=$R SOLIDTV_SOLID_DIR=$S scripts/chrome38/build-arm.sh loops
LEGACY_MINIFY=names LEGACY_POLYFILLS=narrow SOLIDTV_RENDERER_DIR=$R SOLIDTV_SOLID_DIR=$S scripts/chrome38/build-arm.sh narrow
LEGACY_MINIFY=names LEGACY_POLYFILLS=native SOLIDTV_RENDERER_DIR=$R SOLIDTV_SOLID_DIR=$S scripts/chrome38/build-arm.sh native

DATA=~/Documents/Code/Lightning/chrome38-perf-data
CACHE=~/Documents/Code/Lightning/dom-vs-webgl-data/tmdb-cache
for a in base:8110 min:8111 url:8112 loops:8113 narrow:8114 native:8115; do
  node scripts/dom-vs-webgl/serve.mjs c38-dist/${a%%:*} $CACHE ${a##*:} &
done
OUT=$DATA/logs node ../solid-renderer/tools/lg-ab/collector.mjs results.log &

export ARM_PORTS="base=8110 min=8111 url=8112 loops=8113 narrow=8114 native=8115" TV=192.168.1.87
scripts/chrome38/driver.sh C1 5 plain "base min url loops narrow"
scripts/chrome38/driver.sh C2 5 plain "base narrow native"
node scripts/chrome38/table.mjs $DATA/logs/results.log C1 base min url loops narrow

scripts/chrome38/profile-startup.sh SP1 url narrow   # startup profiles
scripts/chrome38/profiles.sh NP1 url narrow native   # navigation profiles
scripts/chrome38/shots.sh SH1 base narrow native     # settled-screen screenshots
INSPECT=http://192.168.1.87:9998 node scripts/chrome38/features38.mjs  # with any arm open
```

`build-arm.sh` also writes `c38-dist/<arm>.polyfills.txt` (the legacy
polyfill list plugin-legacy chose) and `<arm>.sizes.txt`. The ares CLI needs
Node 22; the scripts pick the newest installed one.

## Raw data

`~/Documents/Code/Lightning/chrome38-perf-data/` (outside any repository):
`logs/results.log` (every relayed console line, with each run's `DOMAB`
record; sets `SMOKE*`, `C1`, `C2`, `SP1`, `NP1`, `SH1`, `FEAT1`, `DBG1`),
`logs/driver.log`, `logs/mem.log`, `logs/features38.txt`, `profiles/`,
`shots/` (TMDB artwork, so kept out of the repository).
