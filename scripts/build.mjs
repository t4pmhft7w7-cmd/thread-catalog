// Builds the Walk-in catalog from brands' public Shopify product lists (/products.json).
// Polite: one request at a time, ~1.2 s apart, identifies itself, skips brands that refuse.
import fs from "node:fs";
import { tag, EXCLUDE } from "./tag.mjs";
import { garmentType, TYPE_CAT } from "./types.mjs";
const OUT = process.argv[2] || "out";
const brands = JSON.parse(fs.readFileSync(new URL("../brands.json", import.meta.url)));
const UA = "ThreadCatalogBot/1.0 (+https://janijesenovec.com; once-daily product index)";
const MAX_PAGES = 40, MAX_GENDER_PAGES = 80, sleep = ms => new Promise(r => setTimeout(r, ms));
const NOT_APPAREL = /gift ?card|gift certificate|e-?gift|candle|mug|towel|bedding|sheet set|pillow|blanket|sticker|book\b|poster|insurance|shipping|donation|sample|swatch|fragrance|perfume|lotion|soap|skincare|candles?|home|decor|dog|pet|kids?\b|baby|toddler|boys?\b|girls?\b/i;

// ---- gender -------------------------------------------------------------------------------------------------
// Priority: the store's own Men's / Women's sections (collections) > the garment itself > words in the title,
// type or URL > store tags > the brand's default. A product in both a men's and a women's section is unisex.
const WOMEN_ONLY = /bikini|bralette|\bbra\b|thigh[- ]high|over[- ]the[- ]knee|stiletto|kitten heel|slingback|mary jane|camisole|\bcami\b|\bskirt|\bskort|\bdress(es)?\b(?!\s*(shirt|pant|trouser|shoe|boot|sock|belt|coat))|bodysuit|corset|bustier|halter|tights|\bheels?\b|\bpumps?\b|maternity|romper|playsuit/;
const side = txt => { const w = /wom[ae]n|ladies|female|\bw-apparel|\bw-footwear|\bher\b/.test(txt);
  const m = /men'?s?\b|\bmen|\bmale\b|\bm-apparel|\bhis\b/.test(txt.replace(/wom[ae]n'?s?|female/g, " "));
  return w && !m ? "w" : m && !w ? "m" : ""; };
function gender(hay, tags, handle, d, fromCollections) {
  if (fromCollections) return fromCollections;
  if (WOMEN_ONLY.test(hay)) return "w";
  return side(hay + " " + handle) || side(tags.toLowerCase()) || d;
}
const KID = /kid|child|boy|girl|baby|toddler|junior|youth|mini-?me|tween|infant/i;
const isW = t => /wom[ae]n|ladies|female|\bher\b|womenswear/.test(t);
const isM = t => /\bmen|men'?s\b|\bman\b|\bhim\b|menswear|\bmale\b/.test(t.replace(/wom[ae]n'?s?|womenswear|female/g, " "));
async function getJSON(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, redirect: "follow" });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
  return r.json();
}
// Reads the store's collections, picks its biggest men's and women's ones, and returns handle -> "w" | "m" | "u".
async function genderFromCollections(domain) {
  const cols = [];
  for (let p = 1; p <= 4; p++) {
    const j = await getJSON(`https://${domain}/collections.json?limit=250&page=${p}`); await sleep(1200);
    if (!j || !j.collections) break; cols.push(...j.collections); if (j.collections.length < 250) break;
  }
  const pick = g => cols.filter(c => { const t = (c.handle + " " + c.title).toLowerCase(); if (KID.test(t)) return false;
    return g === "w" ? isW(t) && !isM(t) : isM(t) && !isW(t); })
    .sort((a, b) => (b.products_count || 0) - (a.products_count || 0)).slice(0, 4);
  const map = new Map(); let pages = 0; const used = { w: [], m: [] };
  for (const g of ["w", "m"]) for (const c of pick(g)) {
    used[g].push(c.handle);
    for (let p = 1; p <= MAX_PAGES && pages < MAX_GENDER_PAGES; p++) {
      const j = await getJSON(`https://${domain}/collections/${c.handle}/products.json?limit=250&page=${p}`); pages++; await sleep(1200);
      const ps = (j && j.products) || [];
      for (const x of ps) { const prev = map.get(x.handle); map.set(x.handle, prev && prev !== g ? "u" : g); }
      if (ps.length < 250) break;
    }
  }
  return { map, used, pages };
}

// ---- listing hygiene ------------------------------------------------------------------------------------------
const SIZE_TAIL = /\s*[,\-–(\/]\s*(xxs|xs|s|m|l|xl|xxl|xxxl|[0-9]x|[0-9]{1,2}(\.5)?|one size|os|small|medium|large)\)?\s*$/i;
const hasWord = t => /[a-z]{3,}/i.test(t.replace(/\b[a-z]*\d[a-z\d]*\b/gi, " "));   // "No. 24LVRWNJ1124" has no real word

const shards = {}, report = [], seenKey = new Set();
for (const [name, domain, gdef, hints] of brands) {
  let n = 0, pages = 0, status = "ok", seen = 0, dup = 0, gsrc = "";
  const raw = [];
  try {
    let host = domain;
    for (let p = 1; p <= MAX_PAGES; p++) {
      const r = await fetch(`https://${domain}/products.json?limit=250&page=${p}`, { headers: { "user-agent": UA, accept: "application/json" }, redirect: "follow" });
      if (!r.ok) { status = "HTTP " + r.status; break; }
      if (!(r.headers.get("content-type") || "").includes("json")) { status = "not json"; break; }
      const ps = (await r.json()).products || []; pages++; seen += ps.length; host = new URL(r.url).host;
      raw.push(...ps.map(x => ({ x, host })));
      if (ps.length < 250) break;
      await sleep(1200);
    }
    // Mixed or unisex brands: ask the store which products sit in its men's and women's sections.
    let gmap = null;
    const mixed = raw.length && (gdef === "u" || raw.some(({ x }) => { const g = side(((x.tags || []) + " " + x.handle + " " + x.title).toLowerCase()); return g && g !== gdef; }));
    if (mixed) {
      try { const g = await genderFromCollections(domain); gmap = g.map;
        gsrc = `collections w:[${g.used.w.join(",")}] m:[${g.used.m.join(",")}] ${g.map.size} products, ${g.pages} pages`; } catch (e) { gsrc = "collections failed"; }
    }
    for (const { x, host } of raw) {
      const vs = (x.variants || []).filter(v => v.available !== false);
      if (!vs.length) continue;
      const type = (x.product_type || "").toLowerCase(), tags = (Array.isArray(x.tags) ? x.tags : String(x.tags || "").split(",")).map(t => t.trim().toLowerCase());
      const title = x.title.trim(), hay = (title + " " + type).toLowerCase();
      if (NOT_APPAREL.test(hay) || EXCLUDE.test(hay + " " + tags.join(" ")) || !hasWord(title)) continue;
      const ty = garmentType(title, type, tags); if (!ty) continue;
      const cat = TYPE_CAT[ty];
      const img = x.images && x.images[0] && x.images[0].src; if (!img) continue;
      const price = Math.min(...vs.map(v => parseFloat(v.price)).filter(v => !isNaN(v)));
      // Some stores list every size (or an identical colourway) as its own product: keep one.
      const key = name + "|" + title.replace(SIZE_TAIL, "").toLowerCase() + "|" + Math.round(price);
      if (seenKey.has(key)) { dup++; continue; } seenKey.add(key);
      const cmp = Math.max(0, ...vs.map(v => parseFloat(v.compare_at_price) || 0));
      const colorOpt = (x.options || []).find(o => /colou?r/i.test(o.name));
      const colors = colorOpt ? colorOpt.values.slice(0, 6).join(" ").toLowerCase() : "";
      const kw = [type, colors, tags.filter(t => t.length < 24 && !/[:_]/.test(t)).slice(0, 8).join(" ")].join(" ").replace(/\s+/g, " ").trim().slice(0, 160);
      const row = { t: title.slice(0, 120), b: name, p: Math.round(price), s: cmp > price ? 1 : 0, ty,
        u: `https://${host}/products/${x.handle}`, i: img + (img.includes("?") ? "&" : "?") + "width=480",
        g: gender(hay, tags.join(" "), x.handle, gdef, gmap && gmap.get(x.handle)), k: kw };
      Object.assign(row, tag(row, hay + " " + kw, hints));
      (shards[cat] ||= []).push(row); n++;
    }
  } catch (e) { status = "error " + (e.cause?.code || e.message).toString().slice(0, 40); }
  report.push({ name, domain, status, pages, seen, kept: n, dup, gender: gsrc });
  console.log(`${status.padEnd(14)} ${String(n).padStart(5)} kept / ${String(seen).padStart(5)} seen  ${name} (${domain})${dup ? ` ${dup} dupes` : ""}${gsrc ? " | " + gsrc : ""}`);
  await sleep(1200);
}
fs.mkdirSync(OUT, { recursive: true });
let total = 0;
// One file per category and gender (e.g. top-w.json), so a phone only downloads what the shopper can see.
const files = {};
for (const [cat, rows] of Object.entries(shards)) for (const r of rows) (files[`${cat}-${r.g}`] ||= []).push(r);
for (const [name, rows] of Object.entries(files)) { fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(rows)); total += rows.length;
  console.log(`shard ${name}: ${rows.length} items, ${(fs.statSync(`${OUT}/${name}.json`).size / 1e6).toFixed(2)} MB`); }
const all = Object.values(shards).flat(), cnt = k => all.reduce((m, r) => (m[r[k]] = (m[r[k]] || 0) + 1, m), {});
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ updated: new Date().toISOString(), total, maxp: Math.max(...all.map(r => r.p || 0)),
  genders: cnt("g"), types: cnt("ty"), cats: Object.fromEntries(Object.entries(files).map(([c, r]) => [c, r.length])), brands: report }, null, 1));
console.log("TOTAL", total, JSON.stringify(cnt("g")));
