// Where the time goes while the probe presses keys, from trace38.mjs traces.
// Usage: node trace-split.mjs [--md] <trace.json>...   (files named
// <set>-r<n>-<arm>.json; traces of one arm are averaged)
//
// Window: from the first keydown EventDispatch on the page's main thread to
// one second after the last. Frames: main frames (ThreadProxy::BeginMainFrame)
// in that window; the probe keeps a rAF loop running, so the page produces a
// main frame whenever the pipeline lets it.
//
// Main thread (CrRendererMain of the page's renderer process), each instant
// attributed to one bucket, first match in this order:
//   gc       V8 garbage collection (GCEvent, V8.GC*, minorGC, majorGC)
//   style    RecalculateStyles / Document::updateStyle
//   layout   Layout / FrameView::layout
//   paint    Paint / UpdateLayer / Picture::Record (recording what to draw)
//   layers   CompositeLayers, compositing updates, commit to the compositor
//   script   FunctionCall, TimerFire, EventDispatch, FireAnimationFrame,
//            EvaluateScript, XHR callbacks, V8.Execute (JS, including the
//            WebGL calls it makes)
//   other    the rest of the main thread's tasks (loading, IPC, parsing)
// so style or layout forced from inside script counts as style or layout.
// Other threads, busy time (union of their slices): the compositor thread,
// the raster workers (with image decode split out), and the GPU thread in
// the browser process (with texture uploads split out).
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const md = args[0] === '--md';
const files = md ? args.slice(1) : args;

function union(iv) {
  const s = iv.filter((x) => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of s) {
    if (out.length && a <= out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], b);
    else out.push([a, b]);
  }
  return out;
}
function clip(iv, w0, w1) {
  return iv.map(([a, b]) => [Math.max(a, w0), Math.min(b, w1)]).filter(([a, b]) => b > a);
}
function len(iv) {
  return iv.reduce((s, [a, b]) => s + b - a, 0);
}
function intersect(a, b) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i][0], b[j][0]);
    const hi = Math.min(a[i][1], b[j][1]);
    if (hi > lo) out.push([lo, hi]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return out;
}

const BUCKETS = [
  ['gc', /^(GCEvent|V8\.GC|minorGC|majorGC|MinorGC|MajorGC|BlinkGC|ThreadState::)/],
  ['style', /^(RecalculateStyles|Document::updateStyle|UpdateLayoutTree|Document::UpdateStyle)$/],
  ['layout', /^(Layout|FrameView::layout|LocalFrameView::layout)$/],
  ['paint', /^(Paint|PrePaint|UpdateLayer|Picture::Record|PaintImage)$/],
  ['layers', /^(CompositeLayers|Layerize|Commit|RenderLayerCompositor::updateIfNeededRecursive|LayerTreeHost::UpdateLayers|ThreadProxy::BeginMainFrame::commit|GraphicsLayerUpdater::update|CompositingInputsUpdater::update|CompositingLayerAssigner::assign|CompositingRequirementsUpdater::updateRecursive|GraphicsLayerTreeBuilder::rebuild)$/],
  ['script', /^(FunctionCall|TimerFire|EventDispatch|FireAnimationFrame|EvaluateScript|XHRReadyStateChange|XHRLoad|V8\.Execute|v8\.callFunction|v8\.run|ScheduledAction::execute|V8\.ParseLazy|V8\.CompileFullCode)$/],
];

function analyze(file) {
  const ev = JSON.parse(fs.readFileSync(file, 'utf8')).traceEvents;
  const tname = {};
  for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') tname[e.pid + ':' + e.tid] = e.args.name;
  // Slices per thread: X events and B/E pairs (per-name stacks).
  const slices = new Map();
  const stacks = new Map();
  const add = (k, s) => {
    if (!slices.has(k)) slices.set(k, []);
    slices.get(k).push(s);
  };
  for (const e of ev) {
    const k = e.pid + ':' + e.tid;
    if (e.ph === 'X') add(k, [e.ts, e.ts + (e.dur || 0), e.name, e.args, e.tdur]);
    else if (e.ph === 'B') {
      const sk = k + '|' + e.name;
      if (!stacks.has(sk)) stacks.set(sk, []);
      stacks.get(sk).push(e);
    } else if (e.ph === 'E') {
      const sk = k + '|' + e.name;
      const b = stacks.has(sk) ? stacks.get(sk).pop() : undefined;
      if (b) add(k, [b.ts, e.ts, b.name, b.args]);
    }
  }
  const threads = Object.keys(tname);
  let main = null;
  let best = -1;
  for (const k of threads.filter((t) => tname[t] === 'CrRendererMain')) {
    const n = (slices.get(k) || []).filter((s) => s[2] === 'FireAnimationFrame').length;
    if (n > best) {
      best = n;
      main = k;
    }
  }
  const pid = main.split(':')[0];
  const ms = slices.get(main) || [];
  const keys = ms.filter((s) => s[2] === 'EventDispatch' && s[3] && s[3].data && s[3].data.type === 'keydown').map((s) => s[0]).sort((a, b) => a - b);
  const all = ms.map((s) => s[1]);
  const traceEnd = Math.max(...all);
  const w0 = keys[0];
  const w1 = Math.min(keys[keys.length - 1] + 1e6, traceEnd);
  // One main frame per ThreadProxy::BeginMainFrame (several rAF callbacks,
  // the probe's and the renderer's, can run inside one frame).
  let raf = ms.filter((s) => (s[2] === 'ThreadProxy::BeginMainFrame' || s[2] === 'ProxyMain::BeginMainFrame') && s[0] >= w0 && s[0] < w1).map((s) => s[0]).sort((a, b) => a - b);
  if (raf.length < 2) raf = ms.filter((s) => s[2] === 'FireAnimationFrame' && s[0] >= w0 && s[0] < w1).map((s) => s[0]).sort((a, b) => a - b);
  const nF = raf.length - 1;
  const span = (raf[raf.length - 1] - raf[0]) / 1000;
  const iv = [];
  for (let i = 1; i < raf.length; i++) iv.push((raf[i] - raf[i - 1]) / 1000);
  iv.sort((a, b) => a - b);

  // Main thread buckets, exclusive by priority.
  let claimed = [];
  const out = {};
  for (const [name, re] of BUCKETS) {
    const u = union(clip(ms.filter((s) => re.test(s[2])).map((s) => [s[0], s[1]]), w0, w1));
    out[name] = (len(u) - len(intersect(u, claimed))) / 1000;
    claimed = union(claimed.concat(u));
  }
  const busy = union(clip(ms.filter((s) => /^(MessageLoop::RunTask|Program|ThreadControllerImpl::RunTask|RunTask)$/.test(s[2])).map((s) => [s[0], s[1]]), w0, w1).concat(claimed));
  out.other = (len(busy) - len(claimed)) / 1000;
  out.busy = len(busy) / 1000;

  // Other threads.
  const busyOf = (k, pred) => (k ? len(union(clip((slices.get(k) || []).filter((s) => pred === undefined || pred(s[2])).map((s) => [s[0], s[1]]), w0, w1))) / 1000 : 0);
  const comp = threads.find((t) => t.startsWith(pid + ':') && tname[t] === 'Compositor');
  const rasters = threads.filter((t) => t.startsWith(pid + ':') && /^(CompositorRasterWorker|CompositorTileWorker)/.test(tname[t]));
  const gpu = threads.find((t) => tname[t] === 'Chrome_InProcGpuThread' || tname[t] === 'CrGpuMain');
  const isDecode = (n) => /^(Decode Image|Decode LazyPixelRef|ImageDecodeTask|ImageFrameGenerator::decode)/.test(n);
  const isUpload = (n) => /^(glTexImage2D|glTexSubImage2D|PerformAsyncTexImage2D|PerformAsyncTexSubImage2D|GLES2DecoderImpl::HandleTexImage2D|GLES2DecoderImpl::HandleTexSubImage2D|GLES2DecoderImpl::DoTexImage2D|GLES2DecoderImpl::DoTexSubImage2D)$/.test(n);
  const other = {
    compositor: busyOf(comp),
    raster: rasters.reduce((s, k) => s + busyOf(k), 0),
    rasterDecode: rasters.reduce((s, k) => s + busyOf(k, isDecode), 0),
    gpu: busyOf(gpu),
    gpuUpload: busyOf(gpu, isUpload),
  };
  // CPU time (thread time, `tdur`) of each thread's top-level tasks in the
  // window, where the trace records it: wall time overstates work when more
  // threads are runnable than there are cores.
  const TOP = /^(MessageLoop::RunTask|TaskGraphRunner::RunTask|ThreadControllerImpl::RunTask|RunTask|ThreadPool_RunTask)$/;
  const cpuOf = (k) => {
    const top = (slices.get(k) || []).filter((s) => TOP.test(s[2]) && s[4] !== undefined && s[1] > w0 && s[0] < w1).sort((a, b) => a[0] - b[0]);
    let end = -Infinity;
    let sum = 0;
    for (const s of top) {
      if (s[0] < end) continue; // nested inside an accepted task
      end = s[1];
      const wall = s[1] - s[0];
      const inside = Math.min(s[1], w1) - Math.max(s[0], w0);
      sum += wall > 0 ? (s[4] * inside) / wall : 0;
    }
    return sum / 1000;
  };
  const cpu = { main: cpuOf(main), compositor: comp ? cpuOf(comp) : 0, raster: rasters.reduce((x, k) => x + cpuOf(k), 0), gpu: gpu ? cpuOf(gpu) : 0, all: 0 };
  for (const k of threads) cpu.all += cpuOf(k);
  // Presented frames: buffer swaps on the GPU thread, wherever the motion came
  // from (the page's rAF, or the compositor running CSS transitions, as the
  // plain page's are). Counted over the window and in the 300 ms after each
  // key press, when every arm is running its 300 ms row or column move.
  const SWAP = /^(NativeViewGLSurfaceEGL:RealSwapBuffers|GLES2DecoderImpl::DoSwapBuffers)$/;
  const swapName = (gpu && (slices.get(gpu) || []).some((x) => x[2] === 'NativeViewGLSurfaceEGL:RealSwapBuffers')) ? 'NativeViewGLSurfaceEGL:RealSwapBuffers' : 'GLES2DecoderImpl::DoSwapBuffers';
  const swaps = gpu ? (slices.get(gpu) || []).filter((x) => x[2] === swapName && SWAP.test(x[2])).map((x) => x[1]).sort((a, b) => a - b) : [];
  const inWin = swaps.filter((t) => t >= w0 && t < w1);
  const perPress = keys.map((k) => swaps.filter((t) => t >= k && t < k + 3e5).length).sort((a, b) => a - b);
  // Response: from a keydown to the first swap after the first main-frame
  // commit that followed it has been activated (its tiles ready), i.e. the
  // first presented frame that can show the press. Needs the cc category.
  const commits = ms.filter((x) => /^(ThreadProxy|ProxyMain)::BeginMainFrame::commit$/.test(x[2])).map((x) => [x[0], x[1]]).sort((a, b) => a[0] - b[0]);
  const acts = comp ? (slices.get(comp) || []).filter((x) => /^(ThreadProxy::ScheduledActionActivateSyncTree|LayerTreeHostImpl::ActivateSyncTree\(\))$/.test(x[2])).map((x) => x[1]).sort((a, b) => a - b) : [];
  const response = [];
  if (commits.length && acts.length) {
    for (const k of keys) {
      const c = commits.find((x) => x[0] >= k);
      if (!c) continue;
      const a = acts.find((t) => t >= c[1]);
      if (a === undefined) continue;
      const sw = swaps.find((t) => t >= a);
      if (sw !== undefined) response.push((sw - k) / 1000);
    }
  }
  response.sort((a, b) => a - b);
  const presented = {
    perSecond: (inWin.length * 1e6) / (w1 - w0),
    pressMedian: perPress[Math.floor(perPress.length / 2)],
    pressMin: perPress[0],
    responseMedian: response.length ? response[Math.floor(response.length / 2)] : NaN,
    responseP90: response.length ? response[Math.min(response.length - 1, Math.ceil(0.9 * response.length) - 1)] : NaN,
    responseMax: response.length ? response[response.length - 1] : NaN,
  };
  return {
    presented,
    cpu,
    file: path.basename(file),
    windowMs: (w1 - w0) / 1000,
    keys: keys.length,
    frames: nF,
    fps: (nF * 1000) / span,
    medianInterval: iv[Math.floor(iv.length / 2)],
    main: out,
    other,
  };
}

const groups = new Map();
for (const f of files) {
  const r = analyze(f);
  const m = /-(\w+)\.json$/.exec(r.file);
  const g = m ? m[1] : r.file;
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(r);
}
const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
const names = ['script', 'style', 'layout', 'paint', 'layers', 'gc', 'other'];
const rowsOut = [];
for (const [g, rs] of groups) {
  for (const r of rs) {
    console.log(
      `${r.file}: ${r.keys} keys, ${r.frames} frames in ${f1(r.windowMs / 1000)} s = ${f1(r.fps)} fps (median interval ${f1(r.medianInterval)} ms); ` +
        `main busy ${f1((100 * r.main.busy) / r.windowMs)}%: ` +
        names.map((n) => `${n} ${f1(r.main[n] / r.frames)}`).join(', ') +
        ` ms/frame; compositor ${f1(r.other.compositor / r.frames)}, raster ${f1(r.other.raster / r.frames)} (decode ${f1(r.other.rasterDecode / r.frames)}), gpu ${f1(r.other.gpu / r.frames)} (uploads ${f1(r.other.gpuUpload / r.frames)}) ms/frame` +
        `; CPU ms/frame: main ${f1(r.cpu.main / r.frames)}, raster ${f1(r.cpu.raster / r.frames)}, compositor ${f1(r.cpu.compositor / r.frames)}, gpu ${f1(r.cpu.gpu / r.frames)}; all threads ${f2(r.cpu.all / r.windowMs)} cores` +
        `; presented ${f1(r.presented.perSecond)}/s, in the 300 ms after a press median ${r.presented.pressMedian} (min ${r.presented.pressMin})` +
        `; press to first presented frame median ${f1(r.presented.responseMedian)} ms (p90 ${f1(r.presented.responseP90)}, max ${f1(r.presented.responseMax)})`,
    );
  }
  const mean = (fn) => rs.reduce((s, r) => s + fn(r), 0) / rs.length;
  rowsOut.push({
    arm: g,
    n: rs.length,
    fps: mean((r) => r.fps),
    interval: mean((r) => r.medianInterval),
    busyPct: mean((r) => (100 * r.main.busy) / r.windowMs),
    perFrame: Object.fromEntries(names.map((n) => [n, mean((r) => r.main[n] / r.frames)])),
    share: Object.fromEntries(names.map((n) => [n, mean((r) => (100 * r.main[n]) / r.windowMs)])),
    other: Object.fromEntries(Object.keys(rs[0].other).map((k) => [k, mean((r) => r.other[k] / r.frames)])),
    otherPct: Object.fromEntries(Object.keys(rs[0].other).map((k) => [k, mean((r) => (100 * r.other[k]) / r.windowMs)])),
    cpu: Object.fromEntries(['main', 'raster', 'compositor', 'gpu'].map((k) => [k, mean((r) => r.cpu[k] / r.frames)])),
    cores: mean((r) => r.cpu.all / r.windowMs),
    presentedPerSecond: mean((r) => r.presented.perSecond),
    pressMedian: mean((r) => r.presented.pressMedian),
    pressMin: Math.min(...rs.map((r) => r.presented.pressMin)),
    responseMedian: mean((r) => r.presented.responseMedian),
    responseP90: mean((r) => r.presented.responseP90),
    responseMax: Math.max(...rs.map((r) => r.presented.responseMax)),
  });
}
console.log('');
if (md) {
  console.log('| arm | traces | FPS while tracing | median frame interval ms | main thread busy | ' + names.join(' | ') + ' |');
  console.log('|' + ' --- |'.repeat(5 + names.length));
  for (const o of rowsOut)
    console.log(
      `| ${o.arm} | ${o.n} | ${f1(o.fps)} | ${f1(o.interval)} | ${f1(o.busyPct)}% | ` + names.map((n) => `${f1(o.perFrame[n])} ms (${f1(o.share[n])}%)`).join(' | ') + ' |',
    );
  console.log('\n| arm | compositor thread | raster workers (all) | of which image decode | GPU thread | of which texture uploads |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const o of rowsOut)
    console.log(
      `| ${o.arm} | ${f1(o.other.compositor)} ms (${f1(o.otherPct.compositor)}%) | ${f1(o.other.raster)} ms (${f1(o.otherPct.raster)}%) | ${f1(o.other.rasterDecode)} ms | ${f1(o.other.gpu)} ms (${f1(o.otherPct.gpu)}%) | ${f1(o.other.gpuUpload)} ms |`,
    );
  console.log('\n| arm | main-thread frames/s | presented frames/s (GPU swaps) | presented in the 300 ms after a press: median (as FPS) | fewest in any press | press to first presented frame: median / p90 / max ms |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const o of rowsOut) console.log(`| ${o.arm} | ${f1(o.fps)} | ${f1(o.presentedPerSecond)} | ${f1(o.pressMedian)} (${f1(o.pressMedian / 0.3)}) | ${o.pressMin} | ${f1(o.responseMedian)} / ${f1(o.responseP90)} / ${f1(o.responseMax)} |`);
  console.log('\n| arm | CPU ms/frame: main thread | raster workers | compositor | GPU thread | all threads, cores busy |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const o of rowsOut) console.log(`| ${o.arm} | ${f1(o.cpu.main)} | ${f1(o.cpu.raster)} | ${f1(o.cpu.compositor)} | ${f1(o.cpu.gpu)} | ${f2(o.cores)} |`);
} else {
  for (const o of rowsOut) console.log(JSON.stringify(o));
}
