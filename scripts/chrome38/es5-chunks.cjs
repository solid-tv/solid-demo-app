// Parses every -legacy chunk of a build as ES5, which is what Chrome 38 can
// run. Usage: node es5-chunks.cjs <acorn dir> <build dir>
const fs = require("fs");
const path = require("path");
const acorn = require(process.argv[2]);
const dir = path.join(process.argv[3], "assets");
let n = 0;
for (const f of fs.readdirSync(dir)) {
  if (!/-legacy-.*\.js$/.test(f)) continue;
  try {
    acorn.parse(fs.readFileSync(path.join(dir, f), "utf8"), { ecmaVersion: 5 });
    n++;
  } catch (e) {
    console.error("not ES5: " + f + ": " + e.message);
    process.exit(1);
  }
}
console.log("ES5 OK: " + n + " legacy chunks");
