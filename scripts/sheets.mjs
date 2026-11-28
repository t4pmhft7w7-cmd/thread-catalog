// Review contact sheets: a random sample of product photos per brand, tiled with numbers, so Claude can look
// at real images when (re)building taxonomy.json. Output: out/review/sheet-N.jpg + out/review/review.json.
import fs from "node:fs"; import { execFileSync } from "node:child_process";
const OUT = process.argv[2] || "out", PER = +(process.argv[3] || 6), dir = `${OUT}/review`, tmp = "/tmp/thumbs";
fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const rows = [];
for (const f of fs.readdirSync(OUT)) if (/^[a-z]+\.json$/.test(f) && f !== "meta.json")
  for (const r of JSON.parse(fs.readFileSync(`${OUT}/${f}`))) rows.push({ ...r, cat: f.slice(0, -5) });
const byBrand = {}; for (const r of rows) (byBrand[r.b] ||= []).push(r);
const pick = []; for (const list of Object.values(byBrand)) { list.sort(() => Math.random() - .5); pick.push(...list.slice(0, PER)); }
const got = [];
for (const r of pick) {
  const n = got.length + 1, file = `${tmp}/${String(n).padStart(3, "0")}.jpg`;
  try { const res = await fetch(r.i.replace(/width=\d+/, "width=320")); if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer()); fs.writeFileSync(file, buf);
    fs.mkdirSync(`${dir}/t`, { recursive: true }); fs.writeFileSync(`${dir}/t/${String(n).padStart(3, "0")}.jpg`, buf);
    got.push({ ...r, n, i: `review/t/${String(n).padStart(3, "0")}.jpg` }); } catch (e) {}
}
const files = fs.readdirSync(tmp).sort();
for (let s = 0; s * 48 < files.length; s++) {
  const chunk = files.slice(s * 48, s * 48 + 48).map(f => `${tmp}/${f}`);
  execFileSync("montage", ["-label", "%t", "-pointsize", "18", ...chunk, "-tile", "8x6", "-geometry", "150x190+3+3", "-background", "white", "-quality", "70", `${dir}/sheet-${s + 1}.jpg`]);
}
fs.writeFileSync(`${dir}/review.json`, JSON.stringify(got));
console.log(`review: ${got.length} photos on ${Math.ceil(files.length / 48)} sheets`);
