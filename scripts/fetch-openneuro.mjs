// Downloads OpenNeuro datasets from their PUBLIC storage (no login, no extra tools). Needs Node 18+.
// Usage:  node scripts/fetch-openneuro.mjs <outDir> <dsId>[:filterRegex] ...
//   node scripts/fetch-openneuro.mjs data/raw ds004504 ds006036 ds007427
//   node scripts/fetch-openneuro.mjs data/raw "ds004504:participants|dataset_description|eyesclosed"   (only matching files)
// Safe to re-run: files already complete are skipped.
import { mkdirSync, existsSync, statSync, createWriteStream, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const BASE = "https://s3.amazonaws.com/openneuro.org";
const args = process.argv.slice(2), DRY = args.includes("--list"), [out, ...specs] = args.filter((a) => a !== "--list");
if (!out || !specs.length) { console.error("usage: node scripts/fetch-openneuro.mjs <outDir> <dsId>[:regex] ..."); process.exit(1); }
const tag = (x, t) => [...x.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, "g"))].map((m) => m[1]);
const dec = (s) => s.replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'");

async function list(ds) {
  const files = []; let token = "";
  for (;;) {
    const u = `${BASE}?list-type=2&prefix=${ds}/${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
    const r = await fetch(u); if (!r.ok) throw new Error(`list failed ${r.status} for ${ds}`);
    const x = await r.text(), keys = tag(x, "Key").map(dec), sizes = tag(x, "Size").map(Number);
    keys.forEach((k, i) => { if (!k.endsWith("/")) files.push({ key: k, size: sizes[i] }); });
    if (tag(x, "IsTruncated")[0] === "true") token = dec(tag(x, "NextContinuationToken")[0]); else break;
  }
  return files;
}
async function get(f, dest) {
  if (existsSync(dest) && statSync(dest).size === f.size) return "skip";
  mkdirSync(dirname(dest), { recursive: true });
  for (let a = 1; a <= 4; a++) {
    try {
      const r = await fetch(`${BASE}/${f.key.split("/").map(encodeURIComponent).join("/")}`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(dest + ".part")); renameSync(dest + ".part", dest);
      if (statSync(dest).size !== f.size) throw new Error("size mismatch"); return "ok";
    } catch (e) { if (a === 4) return `FAILED (${e.message})`; await new Promise((r) => setTimeout(r, 1500 * a)); }
  }
}
for (const spec of specs) {
  const [ds, rx] = spec.split(":"); const re = rx ? new RegExp(rx) : null;
  console.log(`\n== ${ds}: listing files…`);
  const all = await list(ds), files = all.filter((f) => !re || re.test(f.key));
  const gb = files.reduce((a, f) => a + f.size, 0) / 1e9;
  console.log(`${files.length} files (${gb.toFixed(2)} GB)${re ? ` matching /${rx}/ of ${all.length}` : ""}. Downloading to ${join(out, ds)}`);
  if (DRY) continue;
  let i = 0, bad = 0; const queue = [...files];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f; (f = queue.shift()); ) { const res = await get(f, join(out, f.key)); i++; if (res.startsWith("FAILED")) { bad++; console.log(`  !! ${f.key} ${res}`); } else if (i % 20 === 0 || files.length < 20) console.log(`  ${i}/${files.length} ${f.key.split("/").pop()} ${res}`); } }));
  console.log(`${ds}: done, ${files.length - bad} ok, ${bad} failed`);
}
