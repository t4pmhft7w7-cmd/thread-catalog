// Builds the Walk-in catalog from brands' public Shopify product lists (/products.json).
// Polite: one request at a time, ~1.2 s apart, identifies itself, skips brands that refuse.
import fs from "node:fs";
import { tag, EXCLUDE } from "./tag.mjs";
import { garmentType, TYPE_CAT } from "./types.mjs";
const OUT = process.argv[2] || "out";
const brands = JSON.parse(fs.readFileSync(new URL("../brands.json", import.meta.url)));
const UA = "ThreadCatalogBot/1.0 (+https://janijesenovec.com; once-daily product index)";
const MAX_PAGES = 40, MAX_GENDER_PAGES = 60, sleep = ms => new Promise(r => setTimeout(r, ms));
const NOT_APPAREL = /gift ?card|gift certificate|e-?gift|candle|mug|towel|bedding|sheet set|pillow|blanket|sticker|book\b|poster|insurance|shipping|donation|sample|swatch|fragrance|perfume|lotion|soap|skincare|candles?|home|decor|dog|pet|kids?\b|baby|toddler|boys?\b|girls?\b/i;

// ---- gender -------------------------------------------------------------------------------------------------
// Priority: an explicit label in the title ("WMNS", "Men's") > the store's own Men's / Women's sections
// (collections) > the garment itself > words in the type or URL > store tags > the brand's default.
// A product found in both a men's and a women's section gives no collection signal (gift and sale pages mix them).
const WOMEN_ONLY = /bikini|bralette|\bbra\b|thigh[- ]high|over[- ]the[- ]knee|stiletto|kitten heel|slingback|mary jane|camisole|\bcami\b|\bskirt|\bskort|\bdress(es)?\b(?!\s*(shirt|pant|trouser|shoe|boot|sock|belt|coat))|bodysuit|corset|bustier|halter|tights|\bheels?\b|\bpumps?\b|maternity|romper|playsuit/;
const side = txt => { const w = /wom[ae]n|ladies|female|\bwmns\b|\bw-apparel|\bw-footwear|\bher\b/.test(txt);
  const m = /men'?s?\b|\bmen|\bmale\b|\bm-apparel|\bhis\b/.test(txt.replace(/wom[ae]n'?s?|female/g, " "));
  return w && !m ? "w" : m && !w ? "m" : ""; };
function gender(title, hay, tags, handle, d, fromCollections) {
  const t = side(title.toLowerCase()); if (t) return t;
  if (fromCollections === "w" || fromCollections === "m") return fromCollections;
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
  // Prefer the main "shop all men's / women's" sections; gift, holiday, test and edit pages often mix genders.
  // Main sections have short, plain names ("womens", "shop-all-mens", "mens-clothing") and many products.
  const rank = c => { const h = c.handle.toLowerCase(), parts = h.split("-").length;
    return (/^(shop-)?(all-)?(wo)?m[ae]n'?s?(-(all|clothing|apparel|shop-all|all-products|products|collection))?$|^(all|shop-all)-(wo)?m[ae]ns?(-(clothing|products|apparel))?$/.test(h) ? 5 : 0)
      - (/gift|black-friday|cyber|holiday|test|dev-|archive|edit|plus|bundle|stocking|except|sample|collab|x-/.test(h) ? 4 : 0)
      - parts * 0.5 + Math.log10((c.products_count || 0) + 1); };
  const NEG = /(excluding|exclude|except|without|non|not|no|minus)[- ](wo)?m[ae]n'?s?\b/;   // "shop-all-excluding-mens" is not a men's section
  const pick = g => cols.filter(c => { const t = (c.handle + " " + c.title).toLowerCase(); if (KID.test(t) || NEG.test(t)) return false;
    return g === "w" ? isW(t) && !isM(t) : isM(t) && !isW(t); })
    .sort((a, b) => rank(b) - rank(a) || (b.products_count || 0) - (a.products_count || 0)).slice(0, 4);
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

// Section lookups are slow (hundreds of requests), so they are cached in the data branch and refreshed for each
// brand about once a week, spread across the days of the week.
const CACHE_URL = "https://raw.githubusercontent.com/t4pmhft7w7-cmd/thread-catalog/data/gender-cache.json";
let cache = {}; try { const r = await fetch(CACHE_URL); if (r.ok) cache = await r.json(); } catch (e) {}
const day = Math.floor(Date.now() / 864e5), hsh = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const newCache = {}, RULES_V = 2;   // bump when the section-picking rules change, so every brand is re-read
const shards = {}, report = [], seenImg = new Set(), seenTitle = new Map();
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
      const c = cache[domain], fresh = c && c.v === RULES_V && (day - c.day < 8) && (day + hsh(domain)) % 7 !== 0;
      if (fresh) { gmap = new Map(Object.entries(c.map)); newCache[domain] = c; gsrc = `collections (cached ${day - c.day}d) ${gmap.size} products`; }
      else try { const g = await genderFromCollections(domain); gmap = g.map; newCache[domain] = { v: RULES_V, day, map: Object.fromEntries(g.map) };
        gsrc = `collections w:[${g.used.w.join(",")}] m:[${g.used.m.join(",")}] ${g.map.size} products, ${g.pages} pages`; } catch (e) { gsrc = "collections failed"; if (c) newCache[domain] = c; }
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
      // Some stores list every size as its own product (same photo): keep one. Colourways listed separately under
      // one name: keep up to 3, so colour choice survives without a wall of near-identical cards.
      const imgKey = img.split("?")[0], tkey = name + "|" + title.replace(SIZE_TAIL, "").toLowerCase();
      if (seenImg.has(imgKey) || (seenTitle.get(tkey) || 0) >= 3) { dup++; continue; }
      seenImg.add(imgKey); seenTitle.set(tkey, (seenTitle.get(tkey) || 0) + 1);
      const cmp = Math.max(0, ...vs.map(v => parseFloat(v.compare_at_price) || 0));
      const colorOpt = (x.options || []).find(o => /colou?r/i.test(o.name));
      const colors = colorOpt ? colorOpt.values.slice(0, 6).join(" ").toLowerCase() : "";
      const kw = [type, colors, tags.filter(t => t.length < 24 && !/[:_]/.test(t)).slice(0, 8).join(" ")].join(" ").replace(/\s+/g, " ").trim().slice(0, 160);
      const row = { t: title.slice(0, 120), b: name, p: Math.round(price), s: cmp > price ? 1 : 0, ty,
        u: `https://${host}/products/${x.handle}`, i: img + (img.includes("?") ? "&" : "?") + "width=480",
        g: gender(title, hay, tags.join(" "), x.handle, gdef, gmap && gmap.get(x.handle)), k: kw };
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
fs.writeFileSync(`${OUT}/gender-cache.json`, JSON.stringify(newCache));
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ updated: new Date().toISOString(), total, maxp: Math.max(...all.map(r => r.p || 0)),
  genders: cnt("g"), types: cnt("ty"), cats: Object.fromEntries(Object.entries(files).map(([c, r]) => [c, r.length])), brands: report }, null, 1));
console.log("TOTAL", total, JSON.stringify(cnt("g")));
