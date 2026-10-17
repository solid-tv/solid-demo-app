// DOM vs WebGL A/B probe. Does nothing unless the page URL has ?ab=<run id>.
//
// Measures the same things the same way for both renderers, without relying
// on renderer telemetry (the DOM renderer emits no frameTick / fpsUpdate /
// idle):
//  - startup milestones, in ms since navigationStart: bundle running, renderer
//    created, first poster node created, the first frame drawn after it, and
//    the first frame after which every in-viewport poster image and every
//    in-viewport text node has loaded ("visually complete");
//  - every requestAnimationFrame callback time, from which FPS and frame
//    intervals during the scripted navigation are computed;
//  - per simulated key press, the synchronous handler time and the time to
//    the end of the microtask checkpoint it scheduled (as in Benchmark.tsx);
//  - JS heap (performance.memory), DOM element count, ElementNode count, and
//    texture memory on the WebGL arm.
// The result is logged as one `DOMAB {json}` console line (the lg-ab relay
// forwards it to the laptop) and kept in localStorage.domabRuns.
import { rootNode } from "@solidtv/solid";

const params = new URLSearchParams(window.location.search);
export const AB_RUN = params.get("ab");
export const AB_ARM: "dom" | "webgl" = params.get("renderer") === "dom" ? "dom" : "webgl";
const NAV = params.get("nav") !== "false";
const KEY_GAP_MS = Number(params.get("keyGap") || 400);
const SETTLE_MS = Number(params.get("settle") || 3000);
const STARTUP_TIMEOUT_MS = 30000;
const IN_VIEWPORT = 8;

const r1 = (x: number) => Math.round(x * 10) / 10;
const now = () => performance.now();

const marks: { [name: string]: number } = {};
export function mark(name: string) {
  if (AB_RUN && marks[name] === undefined) marks[name] = r1(now());
}
mark("bundleRunning");

// ── API requests: startup is complete only once every TMDB request the
// first screen made has answered, so a row whose data lands late is waited
// for rather than missed. ──
let apiPending = 0;
let apiDone = 0;
if (AB_RUN && typeof (window as any).fetch === "function") {
  const realFetch = (window as any).fetch;
  (window as any).fetch = function (input: any) {
    const url = String(input && input.url ? input.url : input);
    const isApi = url.indexOf("/tmdb/") !== -1 || url.indexOf("api.themoviedb.org") !== -1;
    const p = realFetch.apply(this, arguments as any);
    if (isApi) {
      apiPending++;
      const settle = () => {
        apiPending--;
        apiDone++;
        marks.lastApiResponse = r1(now());
      };
      p.then(settle, settle);
    }
    return p;
  };
}

// ── Frames ──
const frames: number[] = [];
let framesOn = false;
function startFrames() {
  if (framesOn) return;
  framesOn = true;
  const tick = () => {
    frames.push(now());
    if (startupDone === false) queueStartupCheck();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ── Node tracking (both renderers create nodes through createNode /
// createTextNode and report loads through `loaded` / `failed`) ──
type LoadState = "pending" | "loaded" | "failed";
const nodeState = new WeakMap<object, LoadState>();
const nodeLoadedAt = new WeakMap<object, number>();
const textState = new WeakMap<object, LoadState>();
let imageNodesCreated = 0;
let textNodesCreated = 0;
let rendererRef: any = null;

export function installProbe(renderer: any) {
  if (!AB_RUN) return;
  rendererRef = renderer;
  mark("rendererCreated");
  const createNode = renderer.createNode;
  renderer.createNode = function (props: any) {
    const node = createNode.apply(this, arguments as any);
    // Content images only (TMDB posters and backdrops, via the proxy's /img/):
    // app assets such as the nav drawer's background are never loaded by the
    // WebGL renderer while invisible, so they would hold startup open.
    if (node && props && typeof props.src === "string" && props.src.indexOf("/img/") !== -1) {
      imageNodesCreated++;
      mark("firstPosterNode");
      nodeState.set(node, "pending");
      node.on("loaded", (_t: any, p: any) => {
        if (!p || p.type !== "text") {
          nodeState.set(node, "loaded");
          nodeLoadedAt.set(node, now());
        }
      });
      node.on("failed", (_t: any, p: any) => {
        if (!p || p.type !== "text") {
          nodeState.set(node, "failed");
          nodeLoadedAt.set(node, now());
        }
      });
    }
    return node;
  };
  const createTextNode = renderer.createTextNode;
  renderer.createTextNode = function () {
    const node = createTextNode.apply(this, arguments as any);
    if (node) {
      textNodesCreated++;
      textState.set(node, "pending");
      node.on("loaded", () => textState.set(node, "loaded"));
      node.on("failed", () => textState.set(node, "failed"));
    }
    return node;
  };
  startFrames();
}

function inViewport(lng: any) {
  return lng.renderState === IN_VIEWPORT;
}

function collect() {
  const imgs: any[] = [];
  const texts: any[] = [];
  let elementNodes = 0;
  const walk = (node: any) => {
    const children = node && node.children;
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      elementNodes++;
      const lng = child && child.lng;
      if (lng && nodeState.has(lng) && inViewport(lng)) imgs.push(lng);
      // Text nodes have no renderState of their own on the DOM renderer:
      // count a text node when its parent is on screen (rendered) instead.
      if (lng && textState.has(lng) && child.parent && child.parent.lng && isShown(child)) texts.push(lng);
      walk(child);
    }
  };
  walk(rootNode);
  return { imgs, texts, elementNodes };
}

// A text node counts when it and its ancestors are not hidden / alpha 0 and
// its top-left lies on the 1920x1080 screen.
function isShown(el: any): boolean {
  let x = 0;
  let y = 0;
  let n = el;
  while (n) {
    if (n.hidden === true || n.alpha === 0) return false;
    x += n.x || 0;
    y += n.y || 0;
    n = n.parent;
  }
  return x >= 0 && x < 1920 && y >= 0 && y < 1080;
}

function counts(nodes: any[], map: WeakMap<object, LoadState>) {
  let loaded = 0;
  let failed = 0;
  let pending = 0;
  for (let i = 0; i < nodes.length; i++) {
    const s = map.get(nodes[i]);
    if (s === "loaded") loaded++;
    else if (s === "failed") failed++;
    else pending++;
  }
  return { n: nodes.length, loaded, failed, pending };
}

// ── Startup ──
let startupDone = false;
let checkQueued = false;
let lastViewportImages = -1;
// Start of the current run of checks in which every viewport content image
// was loaded: when startup completes, that is the first frame the final
// screen was whole (screenComplete).
let allLoadedSince: number | null = null;
let allLoadedSinceN = 0;
const startup: any = {};

function queueStartupCheck() {
  if (checkQueued) return;
  checkQueued = true;
  // A timer queued from the frame callback runs after that frame's task.
  setTimeout(startupCheck, 0);
}

function startupCheck() {
  checkQueued = false;
  if (startupDone) return;
  const t = now();
  if (marks.firstPosterNode !== undefined && marks.firstContentFrame === undefined) {
    marks.firstContentFrame = r1(t);
  }
  const since = marks.firstPosterNode !== undefined ? marks.firstPosterNode : marks.rendererCreated || 0;
  if (marks.firstPosterNode === undefined) {
    if (t - since > STARTUP_TIMEOUT_MS) finishStartup("timeout", t);
    return;
  }
  const c = collect();
  const ci = counts(c.imgs, nodeState);
  const ct = counts(c.texts, textState);
  if (ci.n > 0 && ci.pending === 0 && marks.imagesComplete === undefined) marks.imagesComplete = r1(t);
  if (ci.n > 0 && ci.pending === 0) {
    if (allLoadedSince === null || ci.n !== allLoadedSinceN) {
      allLoadedSince = t;
      allLoadedSinceN = ci.n;
    }
  } else {
    allLoadedSince = null;
  }
  if (ct.n > 0 && ct.pending === 0 && marks.textComplete === undefined) marks.textComplete = r1(t);
  // The same set two checks running, with no API request still out.
  const stable = ci.n === lastViewportImages && apiPending === 0 && apiDone > 0;
  lastViewportImages = ci.n;
  if (ci.n > 0 && ci.pending === 0 && ct.pending === 0 && stable) {
    marks.visuallyComplete = r1(t);
    if (allLoadedSince !== null) marks.screenComplete = r1(allLoadedSince);
    finishStartup("complete", t, c, ci, ct);
  } else if (t - since > STARTUP_TIMEOUT_MS) {
    finishStartup("timeout", t, c, ci, ct);
  }
}

// For smoke tests over the inspector: what startup is still waiting on.
(window as any).__domabDebug = () => {
  const c = collect();
  const pend = (nodes: any[], map: WeakMap<object, LoadState>) =>
    nodes.filter((n) => map.get(n) === "pending").slice(0, 5).map((n) => String(n.src || (n.props && (n.props.src || n.props.text)) || n.text || "").slice(-60));
  return {
    marks,
    startupDone,
    images: counts(c.imgs, nodeState),
    texts: counts(c.texts, textState),
    pendingImages: pend(c.imgs, nodeState),
    pendingTexts: pend(c.texts, textState),
    frames: frames.length
  };
};

function finishStartup(by: string, _t: number, c?: any, ci?: any, ct?: any) {
  if (startupDone) return;
  startupDone = true;
  startup.stoppedBy = by;
  startup.apiRequests = apiDone;
  startup.apiPending = apiPending;
  if (c) {
    startup.viewportImages = ci;
    startup.viewportTexts = ct;
    startup.elementNodesAtComplete = c.elementNodes;
    startup.domElementsAtComplete = document.getElementsByTagName("*").length;
  }
  startup.heapAtComplete = heap();
  // Lets a driver start a trace between startup and the key presses.
  console.log("DOMAB_READY " + by);
  setTimeout(() => {
    settledScreen();
    if (NAV) runNavigation();
    else report();
  }, SETTLE_MS);
}

// The settled first screen, judged just before the first key press: the
// content images in the viewport then, the last of their load events, and the
// end of the first frame that started after it (the next frame's start).
// Unlike screenComplete this does not depend on which nodes the renderer had
// marked in-viewport while rows were still arriving.
function settledScreen() {
  const c = collect();
  const ci = counts(c.imgs, nodeState);
  let last = 0;
  for (let i = 0; i < c.imgs.length; i++) last = Math.max(last, nodeLoadedAt.get(c.imgs[i]) || 0);
  let end: number | null = null;
  if (ci.pending === 0 && c.imgs.length > 0) {
    for (let k = 0; k < frames.length - 1; k++) {
      if (frames[k]! >= last) {
        end = frames[k + 1]!;
        break;
      }
    }
  }
  startup.settled = { images: ci, lastImageLoad: r1(last) };
  if (end !== null) marks.settledScreenComplete = r1(end);
}

// ── Navigation ──
const presses: any[] = [];
let navStart = 0;
let navEnd = 0;

function keySequence(): string[] {
  const seq: string[] = [];
  for (let r = 0; r < 8; r++) seq.push("ArrowRight", "ArrowRight", "ArrowRight", "ArrowDown");
  for (let r = 0; r < 8; r++) seq.push("ArrowUp");
  return seq;
}

const KEY_CODES: { [k: string]: number } = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };

function press(key: string) {
  const event = document.createEvent("Event");
  event.initEvent("keydown", true, true);
  Object.defineProperty(event, "key", { value: key, enumerable: true, configurable: true });
  Object.defineProperty(event, "code", { value: key, enumerable: true, configurable: true });
  Object.defineProperty(event, "keyCode", { value: KEY_CODES[key], enumerable: true, configurable: true });
  const t0 = now();
  document.dispatchEvent(event);
  const sample = { key: key.replace("Arrow", ""), at: r1(t0), handlerMs: r1(now() - t0), taskMs: 0 };
  presses.push(sample);
  Promise.resolve().then(() => {
    sample.taskMs = r1(now() - t0);
  });
}

function runNavigation() {
  const seq = keySequence();
  let i = 0;
  console.log("DOMAB_NAV start");
  navStart = now();
  const next = () => {
    if (i >= seq.length) {
      // Let the last transition finish inside the window.
      setTimeout(() => {
        navEnd = now();
        report();
      }, 1000);
      return;
    }
    press(seq[i++]!);
    setTimeout(next, KEY_GAP_MS);
  };
  next();
}

// ── Stats ──
function pct(sorted: number[], p: number) {
  if (sorted.length === 0) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return r1(sorted[i]!);
}

function frameStats(a: number, b: number) {
  const ts: number[] = [];
  for (let i = 0; i < frames.length; i++) if (frames[i]! >= a && frames[i]! < b) ts.push(frames[i]!);
  if (ts.length < 2) return null;
  const iv: number[] = [];
  for (let i = 1; i < ts.length; i++) iv.push(ts[i]! - ts[i - 1]!);
  const span = ts[ts.length - 1]! - ts[0]!;
  // Worst one-second window starting at a frame and lying inside [a, b).
  let minFps1s = Infinity;
  let j = 0;
  for (let i = 0; i < ts.length; i++) {
    if (ts[i]! + 1000 > b) break;
    while (j < ts.length && ts[j]! < ts[i]! + 1000) j++;
    minFps1s = Math.min(minFps1s, j - i);
  }
  const sorted = iv.slice().sort((x, y) => x - y);
  let jank = 0;
  let over33 = 0;
  let over50 = 0;
  for (let i = 0; i < iv.length; i++) {
    if (iv[i]! > 16.7) jank += iv[i]! - 16.7;
    if (iv[i]! > 33.4) over33++;
    if (iv[i]! > 50) over50++;
  }
  return {
    frames: iv.length,
    spanMs: r1(span),
    avgFps: r1((iv.length * 1000) / span),
    minFps1s: minFps1s === Infinity ? null : minFps1s,
    p50: pct(sorted, 0.5),
    p90: pct(sorted, 0.9),
    p95: pct(sorted, 0.95),
    p99: pct(sorted, 0.99),
    max: r1(sorted[sorted.length - 1]!),
    over33,
    over50,
    jankMs: r1(jank),
    intervals: iv.map(r1)
  };
}

function heap() {
  const m = (performance as any).memory;
  if (!m) return null;
  return {
    usedMB: r1(m.usedJSHeapSize / 1e6),
    totalMB: r1(m.totalJSHeapSize / 1e6),
    limitMB: r1(m.jsHeapSizeLimit / 1e6)
  };
}

function textureMemory() {
  const r = rendererRef;
  try {
    if (r && typeof r.memoryInfo === "function") {
      const info = r.memoryInfo();
      return { memUsedMB: r1(info.memUsed / 1e6), loadedTextures: info.loadedTextures };
    }
  } catch (e) {}
  return null;
}

function median(xs: number[]) {
  const s = xs.slice().sort((x, y) => x - y);
  if (s.length === 0) return null;
  return r1(s.length % 2 ? s[s.length >> 1]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2);
}

function report() {
  const timing = performance.timing;
  const ns = timing.navigationStart;
  const rel = (v: number) => (v > 0 ? v - ns : null);
  const nav = navEnd > 0 ? frameStats(navStart, navEnd) : null;
  const c = collect();
  const result = {
    run: AB_RUN,
    arm: AB_ARM,
    url: location.pathname + location.search + location.hash,
    ua: navigator.userAgent,
    window: window.innerWidth + "x" + window.innerHeight,
    dpr: window.devicePixelRatio,
    timing: {
      responseEnd: rel(timing.responseEnd),
      domContentLoaded: rel(timing.domContentLoadedEventEnd),
      load: rel(timing.loadEventEnd)
    },
    marks,
    startup,
    nav,
    keys: {
      n: presses.length,
      handlerMedian: median(presses.map((p) => p.handlerMs)),
      handlerMax: presses.length ? Math.max.apply(null, presses.map((p) => p.handlerMs)) : null,
      taskMedian: median(presses.map((p) => p.taskMs)),
      taskMax: presses.length ? Math.max.apply(null, presses.map((p) => p.taskMs)) : null,
      samples: presses
    },
    end: {
      heap: heap(),
      domElements: document.getElementsByTagName("*").length,
      elementNodes: c.elementNodes,
      imageNodesCreated,
      textNodesCreated,
      texture: textureMemory()
    }
  };
  (window as any).__domab = result;
  try {
    const prior = JSON.parse(localStorage.getItem("domabRuns") || "[]");
    prior.push(result);
    localStorage.setItem("domabRuns", JSON.stringify(prior.slice(-6)));
  } catch (e) {}
  console.log("DOMAB " + JSON.stringify(result));
}
