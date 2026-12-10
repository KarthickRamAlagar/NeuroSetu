// After `vite build`: list every built file in dist/ and write it into dist/sw.js so the whole app works with no network.
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
const root = "dist", files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push(relative(root, p).replaceAll("\\", "/")); } };
walk(root);
const list = files.filter((f) => f !== "sw.js").map((f) => "./" + f).concat(["./"]);
const h = createHash("sha256"); for (const f of files.filter((f) => f !== "sw.js").sort()) h.update(readFileSync(join(root, f)));
let sw = readFileSync(join(root, "sw.js"), "utf8");
sw = sw.replace('const VERSION = "dev";', `const VERSION = "${h.digest("hex").slice(0, 12)}";`).replace("const PRECACHE = [];", `const PRECACHE = ${JSON.stringify(list)};`);
writeFileSync(join(root, "sw.js"), sw);
console.log(`sw.js: ${list.length} files precached`);
