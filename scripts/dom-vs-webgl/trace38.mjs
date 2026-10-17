// Records one DevTools trace from a TV page target, for engines as old as
// Chrome 38: Tracing.start with a category string, events delivered in
// Tracing.dataCollected chunks (lg-ab's trace.mjs uses the newer stream
// transfer, which Chrome 38 lacks). Connects only for the trace window.
// Usage: node trace38.mjs <out.json> [seconds=20]
// Env: INSPECT (required, e.g. http://<tv ip>:9998), CATEGORIES (comma list).
import fs from 'node:fs';

const [out, secondsArg] = process.argv.slice(2);
const seconds = Number(secondsArg || 20);
const base = process.env.INSPECT;
if (!base) {
  console.error('set INSPECT to the device inspector, e.g. http://<tv ip>:9998');
  process.exit(1);
}
const categories =
  process.env.CATEGORIES ||
  'toplevel,blink,cc,gpu,v8,devtools.timeline,disabled-by-default-devtools.timeline,' +
    'disabled-by-default-devtools.timeline.frame,blink.console,webkit.console,benchmark,__metadata';

const list = await (await fetch(base + '/json')).json();
const page = list.find((t) => t.type === 'page');
if (!page) {
  console.error('no page target');
  process.exit(1);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
const events = [];
let done;
const complete = new Promise((r) => (done = r));
const call = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
ws.onmessage = (ev) => {
  const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
  if (msg.id !== undefined && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
  } else if (msg.method === 'Tracing.dataCollected') {
    for (const e of msg.params.value) events.push(e);
  } else if (msg.method === 'Tracing.tracingComplete') {
    done();
  }
};
const watchdog = setTimeout(() => {
  console.error('timeout');
  process.exit(2);
}, (seconds + 180) * 1000);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
const t0 = Date.now();
await call('Tracing.start', { categories, options: 'record-as-much-as-possible' });
await new Promise((r) => setTimeout(r, seconds * 1000));
await call('Tracing.end');
await complete;
clearTimeout(watchdog);
ws.close();
fs.writeFileSync(out, JSON.stringify({ traceEvents: events }));
console.log(`wrote ${out}: ${events.length} events, window ~${Date.now() - t0} ms, page ${page.url.slice(0, 90)}`);
process.exit(0);
