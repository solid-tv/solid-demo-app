// Per-run table and per-arm medians for one DOM vs WebGL set.
// Usage: node summarize.mjs <results.log> <mem.log> <set> [--md]
// Runs are those whose id is <set>-r<n>-<arm>; warm-ups (<set>-w-<arm>) are
// listed but left out of the medians. --md prints Markdown tables.
import fs from 'node:fs';

const [logFile, memFile, set, flag] = process.argv.slice(2);
// --md: every column; --compact: Markdown with the columns the write-up uses.
const md = flag === '--md' || flag === '--compact';
const compact = flag === '--compact';
const COMPACT = ['run', 'first content s', 'settled screen s', 'avg FPS', 'min FPS (1 s)', 'p50 ms', 'p95 ms', 'max ms', 'no-frame edge s', 'key task med ms', 'key task max ms', 'JS heap MB', 'DOM elements', 'app MB', 'system used MB'];
const lines = fs.readFileSync(logFile, 'utf8').split('\n');
const mem = {};
if (memFile && fs.existsSync(memFile)) {
  for (const l of fs.readFileSync(memFile, 'utf8').split('\n')) {
    const f = l.split('\t');
    if (f.length < 3) continue;
    const o = {};
    for (const kv of f.slice(2)) {
      const [k, v] = kv.split('=');
      o[k] = v === undefined || v === '' ? null : Number(v);
    }
    mem[f[1]] = o;
  }
}
const runs = [];
const errors = {};
for (const l of lines) {
  const f = l.split('\t');
  if (f.length < 5) continue;
  const m = /[?&]ab=([^&]+)&/.exec(f[2]);
  if (!m || !m[1].startsWith(set + '-')) continue;
  const id = m[1];
  if (f[3] === 'pageerror' || f[3] === 'rejection' || f[3] === 'error') (errors[id] = errors[id] || []).push(f.slice(4).join(' ').slice(0, 200));
  if (f[3] === 'log' && f[4].startsWith('DOMAB {')) runs.push(JSON.parse(f[4].slice(6)));
}
const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (s.length === 0) return null;
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const f1 = (x) => (x === null || x === undefined ? '—' : Number.isInteger(x) ? String(x) : x.toFixed(1));
const s1 = (x) => (x === null || x === undefined ? '—' : (x / 1000).toFixed(2));

const allCols = [
  ['run', (r) => r.run],
  ['bundle s', (r) => s1(r.marks.bundleRunning)],
  ['first content s', (r) => s1(r.marks.firstContentFrame)],
  ['screen complete s', (r) => s1(r.marks.screenComplete)],
  ['all data drawn s', (r) => s1(r.marks.visuallyComplete)],
  ['imgs', (r) => (r.startup.viewportImages ? r.startup.viewportImages.n : '—')],
  ['settled screen s', (r) => s1(r.marks.settledScreenComplete)],
  ['settled imgs', (r) => (r.startup.settled ? r.startup.settled.images.n : '—')],
  ['avg FPS', (r) => f1(r.nav && r.nav.avgFps)],
  ['min FPS (1 s)', (r) => f1(r.nav && r.nav.minFps1s)],
  ['p50 ms', (r) => f1(r.nav && r.nav.p50)],
  ['p95 ms', (r) => f1(r.nav && r.nav.p95)],
  ['max ms', (r) => f1(r.nav && r.nav.max)],
  ['frames >50 ms', (r) => f1(r.nav && r.nav.over50)],
  ['no-frame edge s', (r) => (r.nav ? (r.nav.edgeGapMs / 1000).toFixed(1) : '—')],
  ['key task med ms', (r) => f1(r.keys.taskMedian)],
  ['key task max ms', (r) => f1(r.keys.taskMax)],
  ['JS heap MB', (r) => f1(r.end.heap && r.end.heap.usedMB)],
  ['DOM elements', (r) => f1(r.end.domElements)],
  ['app MB', (r) => (mem[r.run] && mem[r.run].appKB ? (mem[r.run].appKB / 1024).toFixed(1) : '—')],
  ['system used MB', (r) => (mem[r.run] && mem[r.run].sysUsedKB ? (mem[r.run].sysUsedKB / 1024).toFixed(0) : '—')],
];
const cols = compact ? allCols.filter((c) => COMPACT.includes(c[0])) : allCols;
const allNum = {
  'bundle s': (r) => r.marks.bundleRunning,
  'first content s': (r) => r.marks.firstContentFrame,
  'screen complete s': (r) => r.marks.screenComplete,
  'all data drawn s': (r) => r.marks.visuallyComplete,
  imgs: (r) => r.startup.viewportImages && r.startup.viewportImages.n,
  'settled screen s': (r) => r.marks.settledScreenComplete,
  'settled imgs': (r) => r.startup.settled && r.startup.settled.images.n,
  'avg FPS': (r) => r.nav && r.nav.avgFps,
  'min FPS (1 s)': (r) => r.nav && r.nav.minFps1s,
  'p50 ms': (r) => r.nav && r.nav.p50,
  'p95 ms': (r) => r.nav && r.nav.p95,
  'max ms': (r) => r.nav && r.nav.max,
  'frames >50 ms': (r) => r.nav && r.nav.over50,
  'no-frame edge s': (r) => r.nav && r.nav.edgeGapMs,
  'key task med ms': (r) => r.keys.taskMedian,
  'key task max ms': (r) => r.keys.taskMax,
  'JS heap MB': (r) => r.end.heap && r.end.heap.usedMB,
  'DOM elements': (r) => r.end.domElements,
  'app MB': (r) => mem[r.run] && mem[r.run].appKB && mem[r.run].appKB / 1024,
  'system used MB': (r) => mem[r.run] && mem[r.run].sysUsedKB && mem[r.run].sysUsedKB / 1024,
};

const num = compact ? Object.fromEntries(Object.entries(allNum).filter(([k]) => COMPACT.includes(k))) : allNum;

function table(rows) {
  const head = cols.map((c) => c[0]);
  const body = rows.map((r) => cols.map((c) => String(c[1](r))));
  if (md) {
    console.log('| ' + head.join(' | ') + ' |');
    console.log('|' + head.map(() => ' --- ').join('|') + '|');
    for (const b of body) console.log('| ' + b.join(' | ') + ' |');
  } else {
    const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
    console.log(head.map((h, i) => h.padStart(w[i])).join('  '));
    for (const b of body) console.log(b.map((x, i) => x.padStart(w[i])).join('  '));
  }
}

// avg FPS over the whole key-press window (first press to 1 s after the
// last, as the probe defines it), not over the span from the first to the
// last frame inside it: when a page stops producing frames for seconds at
// the window's edge, the probe's own avgFps overstates it. `edgeGapMs` is the
// window time before the first and after the last frame.
for (const r of runs) {
  if (!r.nav || !r.keys || !r.keys.samples || r.keys.samples.length === 0) continue;
  const s = r.keys.samples;
  const g = /[?&]keyGap=(\d+)/.exec(r.url);
  const windowMs = s[s.length - 1].at - s[0].at + (g ? Number(g[1]) : 400) + 1000;
  r.nav.probeAvgFps = r.nav.avgFps;
  r.nav.avgFps = Math.round((r.nav.frames * 10000) / windowMs) / 10;
  r.nav.edgeGapMs = Math.max(0, windowMs - r.nav.spanMs);
}

const byArm = {};
for (const r of runs) {
  const m = /-(r\d+|w)-(\w+)$/.exec(r.run);
  const arm = m ? m[2] : r.arm;
  (byArm[arm] = byArm[arm] || []).push(r);
}
for (const [arm, rs] of Object.entries(byArm)) {
  console.log((md ? '\n#### ' : '\n== ') + arm + ` (${rs.filter((r) => !/-w-/.test(r.run)).length} measured runs)\n`);
  table(rs);
}
console.log((md ? '\n#### ' : '\n== ') + 'Medians of measured runs (warm-ups excluded)\n');
const medRows = Object.entries(byArm).map(([arm, rs]) => {
  const ms = rs.filter((r) => !/-w-/.test(r.run));
  const o = { arm };
  for (const [k, fn] of Object.entries(num)) o[k] = median(ms.map(fn));
  return o;
});
const head = ['arm', ...Object.keys(num)];
const fmt = (k, v) => (v === null ? '—' : k.endsWith(' s') ? (v / 1000).toFixed(2) : v.toFixed(1));
if (md) {
  console.log('| ' + head.join(' | ') + ' |');
  console.log('|' + head.map(() => ' --- ').join('|') + '|');
  for (const o of medRows) console.log('| ' + head.map((k) => (k === 'arm' ? o.arm : fmt(k, o[k]))).join(' | ') + ' |');
} else {
  for (const o of medRows) console.log(head.map((k) => k + '=' + (k === 'arm' ? o.arm : fmt(k, o[k]))).join('  '));
}
const errIds = Object.keys(errors);
// One line per distinct message, with the runs that logged it.
const byMsg = {};
for (const id of errIds) {
  const m = errors[id].find((e) => !e.startsWith('[GLOBAL_ERROR]')) || errors[id][0];
  const k = m.split(' | ')[0].slice(0, 140);
  (byMsg[k] = byMsg[k] || []).push(id);
}
console.log('\nPage errors: ' + (errIds.length === 0 ? 'none' : Object.entries(byMsg).map(([m, ids]) => m + ' (' + ids.join(', ') + ')').join('\n')));
