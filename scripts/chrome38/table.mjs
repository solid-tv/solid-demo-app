// Markdown table of per-arm medians for one Chrome 38 A/B set: startup
// milestones (s from navigationStart), main-thread FPS with the range of the
// runs, and key-press task time. Warm-ups (<set>-w-<arm>) are left out.
// Usage: node table.mjs <results.log> <set> [arms in order...]
import fs from "node:fs";

const [logFile, set, ...order] = process.argv.slice(2);
const byArm = {};
const errors = {};
for (const l of fs.readFileSync(logFile, "utf8").split("\n")) {
  const f = l.split("\t");
  if (f.length < 5) continue;
  const m = /[?&]ab=([^&]+)&/.exec(f[2]);
  if (!m || !m[1].startsWith(set + "-") || /-w-/.test(m[1])) continue;
  const arm = m[1].replace(/^.*-r\d+-/, "");
  if (f[3] === "pageerror" || f[3] === "rejection" || f[3] === "error") errors[arm] = (errors[arm] || 0) + 1;
  if (f[3] === "log" && f[4].startsWith("DOMAB {")) (byArm[arm] = byArm[arm] || []).push(JSON.parse(f[4].slice(6)));
}
const med = (xs) => {
  const s = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const sec = (x) => (x == null ? "—" : (x / 1000).toFixed(2));
const one = (x) => (x == null ? "—" : x.toFixed(1));
const rows = [];
for (const arm of order.length ? order : Object.keys(byArm)) {
  const rs = byArm[arm] || [];
  const fps = rs.map((r) => r.nav && r.nav.avgFps).filter((x) => typeof x === "number");
  rows.push([
    arm,
    String(rs.length),
    sec(med(rs.map((r) => r.marks.bundleRunning))),
    sec(med(rs.map((r) => r.marks.rendererCreated))),
    sec(med(rs.map((r) => r.marks.firstContentFrame))),
    sec(med(rs.map((r) => r.marks.settledScreenComplete))),
    `${one(med(fps))} (${one(Math.min(...fps))}–${one(Math.max(...fps))})`,
    one(med(rs.map((r) => r.nav && r.nav.minFps1s))),
    one(med(rs.map((r) => r.nav && r.nav.p95))),
    one(med(rs.map((r) => r.keys && r.keys.taskMedian))),
    String(errors[arm] || 0)
  ]);
}
const head = [
  "arm",
  "runs",
  "JS running s",
  "renderer created s",
  "first content s",
  "settled screen s",
  "main-thread FPS (range)",
  "min FPS (1 s)",
  "frame p95 ms",
  "key task median ms",
  "page errors"
];
console.log("| " + head.join(" | ") + " |");
console.log("| " + head.map(() => "---").join(" | ") + " |");
for (const r of rows) console.log("| " + r.join(" | ") + " |");
