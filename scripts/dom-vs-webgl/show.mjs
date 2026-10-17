// Prints one run's DOMAB result from a collector log, without the per-frame
// intervals, plus any page errors the relay saw for that run.
// Usage: node show.mjs <results.log> <run id>
import fs from 'node:fs';

const [file, id] = process.argv.slice(2);
const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('ab=' + id + '&'));
for (const l of lines) {
  const f = l.split('\t');
  if (f[3] === 'pageerror' || f[3] === 'rejection' || f[3] === 'error') console.log('ERROR ' + f.slice(3).join(' ').slice(0, 400));
}
const res = lines.filter((l) => l.split('\t')[4]?.startsWith('DOMAB '));
if (res.length === 0) {
  console.log('no result yet for ' + id);
  process.exit(1);
}
const r = JSON.parse(res[res.length - 1].split('\t')[4].slice(6));
if (r.nav) delete r.nav.intervals;
r.keys.samples = r.keys.samples.map((x) => x.key[0] + ':' + x.handlerMs + '/' + x.taskMs).join(' ');
delete r.ua;
console.log(JSON.stringify(r));
