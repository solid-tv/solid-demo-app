// Evaluates feature tests in the TV's page over the inspector and prints
// which natives the engine has: what a legacy polyfill set can rely on.
// Usage: node features38.mjs   Env: INSPECT (e.g. http://<tv>:9998).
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
// ES5 only: this runs in Chrome 38, possibly after core-js has patched the
// page, so it tests a fresh iframe's globals (w.*): literals like [] or ''
// would belong to the page's own, patched realm.
const expr = `(function () {
  var f = document.createElement('iframe'); f.style.display = 'none'; document.body.appendChild(f);
  var w = f.contentWindow, out = {};
  function t(name, fn) { try { out[name] = fn(); } catch (e) { out[name] = 'throws: ' + e.message; } }
  t('ua', function () { return w.navigator.userAgent; });
  t('Symbol', function () { return typeof w.Symbol; });
  t('Symbol.iterator', function () { return typeof w.Symbol.iterator; });
  t('Symbol.toStringTag', function () { return typeof w.Symbol.toStringTag; });
  t('Object(sym) instanceof Symbol', function () { return w.Object(w.Symbol('x')) instanceof w.Symbol; });
  t('String(sym)', function () { return w.String(w.Symbol('x')); });
  t('getOwnPropertySymbols', function () { return typeof w.Object.getOwnPropertySymbols; });
  t('[][@@iterator]', function () { return typeof w.Array.prototype[w.Symbol.iterator]; });
  t('""[@@iterator]', function () { return typeof w.String.prototype[w.Symbol.iterator]; });
  t('Map', function () { return typeof w.Map; });
  t('new Map(iterable).get', function () { return new w.Map([[1, 2]]).get(1); });
  t('Map#set chains', function () { var m = new w.Map(); return m.set(1, 1) === m; });
  t('Set#add chains', function () { var s = new w.Set(); return s.add(1) === s; });
  t('new Set(iterable).size', function () { return new w.Set([1, 2, 2]).size; });
  t('Map -0 key', function () { return new w.Map().set(-0, 1).has(0); });
  t('Map#forEach', function () { return typeof w.Map.prototype.forEach; });
  t('Map#entries', function () { return typeof w.Map.prototype.entries; });
  t('map.entries()[@@iterator]', function () { return typeof new w.Map().entries()[w.Symbol.iterator]; });
  t('WeakMap', function () { return typeof w.WeakMap; });
  t('WeakSet', function () { return typeof w.WeakSet; });
  t('Promise', function () { return typeof w.Promise; });
  t('Promise#finally', function () { return typeof w.Promise.prototype['finally']; });
  t('URL', function () { return typeof w.URL; });
  t('new URL(rel, base).href', function () { return new w.URL('/a?b=1#c', 'http://sr/x').href; });
  t('URL#searchParams', function () { return typeof new w.URL('http://sr/?a=1').searchParams; });
  t('URLSearchParams', function () { return typeof w.URLSearchParams; });
  t('fetch', function () { return typeof w.fetch; });
  t('Object.assign', function () { return typeof w.Object.assign; });
  t('Object.values', function () { return typeof w.Object.values; });
  t('Array.from', function () { return typeof w.Array.from; });
  t('Array#includes', function () { return typeof w.Array.prototype.includes; });
  t('Array#find', function () { return typeof w.Array.prototype.find; });
  t('Array#fill', function () { return typeof w.Array.prototype.fill; });
  t('Array#values', function () { return typeof w.Array.prototype.values; });
  t('Array#keys', function () { return typeof w.Array.prototype.keys; });
  t('String#includes', function () { return typeof w.String.prototype.includes; });
  t('String#startsWith', function () { return typeof w.String.prototype.startsWith; });
  t('String#repeat', function () { return typeof w.String.prototype.repeat; });
  t('Reflect', function () { return typeof w.Reflect; });
  t('Proxy', function () { return typeof w.Proxy; });
  t('queueMicrotask', function () { return typeof w.queueMicrotask; });
  t('globalThis', function () { return typeof w.globalThis; });
  t('NodeList#forEach', function () { return typeof w.NodeList.prototype.forEach; });
  t('Math.trunc', function () { return typeof w.Math.trunc; });
  t('Number.isInteger', function () { return typeof w.Number.isInteger; });
  t('Object.setPrototypeOf', function () { return typeof w.Object.setPrototypeOf; });
  t('TypedArray#fill', function () { return typeof new w.Float32Array(1).fill; });
  t('createImageBitmap', function () { return typeof w.createImageBitmap; });
  t('native sort stable (30 items, 2 keys)', function () { var a = []; for (var i = 0; i < 30; i++) a.push({ k: i % 2, i: i }); w.Array.prototype.sort.call(a, function (x, y) { return x.k - y.k; }); for (var j = 1; j < a.length; j++) if (a[j].k === a[j - 1].k && a[j].i < a[j - 1].i) return false; return true; });
  document.body.removeChild(f);
  return JSON.stringify(out);
})()`;
const { result } = await call("Runtime.evaluate", { expression: expr, returnByValue: true });
ws.close();
const out = JSON.parse(result.value);
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(32), v);
