// Evaluates an expression in the TV's page over the inspector and prints the
// result by value. Chrome 38's Runtime.evaluate cannot await promises, so for
// async work have the expression stash its result on window and evaluate
// again. Usage: node eval38.mjs '<expression>'   Env: INSPECT.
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
    msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
  }
};
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
const r = await call("Runtime.evaluate", { expression: process.argv[2], returnByValue: true });
ws.close();
console.log(r.wasThrown ? "THROWN " + JSON.stringify(r.result) : JSON.stringify(r.result.value, null, 1));
