// A JavaScript CPU profile of a page's startup on Chrome 38: attaches to the
// TV page, starts the profiler, reloads the page (cache bypassed) and records
// <seconds> from there, then prints self time by function (top 30). The
// inspector is attached throughout, which slows webOS JavaScript several
// times over: use it for where the time goes, not for how long it takes.
// From scripts/dom-vs-webgl/profile38.mjs.
// Usage: node profile-startup38.mjs <out.cpuprofile> [seconds=15]   Env: INSPECT.
import fs from "node:fs";

const [out, secondsArg] = process.argv.slice(2);
const seconds = Number(secondsArg || 15);
const base = process.env.INSPECT;
const list = await (await fetch(base + "/json")).json();
const page = list.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
const call = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
ws.onmessage = (ev) => {
  const msg = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8"));
  if (msg.id !== undefined && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
  }
};
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
await call("Profiler.enable");
await call("Profiler.start");
await call("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, seconds * 1000));
const { profile } = await call("Profiler.stop");
ws.close();
fs.writeFileSync(out, JSON.stringify(profile));

// Chrome 38 profiles are a tree (head) with hitCount per node; later ones
// are a flat node list. Normalize to a flat list of { name, url, hits }.
const flat = [];
if (profile.head) {
  const walk = (n) => {
    flat.push({ name: n.functionName || "(anonymous)", url: n.url || "", line: n.lineNumber, hits: n.hitCount || 0 });
    (n.children || []).forEach(walk);
  };
  walk(profile.head);
} else {
  for (const n of profile.nodes)
    flat.push({
      name: n.callFrame.functionName || "(anonymous)",
      url: n.callFrame.url || "",
      line: n.callFrame.lineNumber,
      hits: n.hitCount || 0
    });
}
const total = flat.reduce((s, n) => s + n.hits, 0);
const byFn = {};
for (const n of flat) {
  const k = n.name + " " + n.url.replace(/^.*\//, "") + ":" + n.line;
  byFn[k] = (byFn[k] || 0) + n.hits;
}
console.log(`${out}: ${total} samples over ${seconds} s`);
for (const [k, v] of Object.entries(byFn)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 30))
  console.log(`${((100 * v) / total).toFixed(1).padStart(5)}%  ${k}`);
