// Builds the Thread catalog from brands' public Shopify product lists (/products.json).
// Polite: one request at a time, ~1.2 s apart, identifies itself, skips brands that refuse.
import fs from "node:fs";
import { tag, EXCLUDE } from "./tag.mjs";
const OUT = process.argv[2] || "out";
const brands = JSON.parse(fs.readFileSync(new URL("../brands.json", import.meta.url)));
const UA = "ThreadCatalogBot/1.0 (+https://janijesenovec.com; once-daily product index)";
const MAX_PAGES = 40, sleep = ms => new Promise(r => setTimeout(r, ms));
const NOT_APPAREL = /gift ?card|gift certificate|e-?gift|candle|mug|towel|bedding|sheet set|pillow|blanket|sticker|book\b|poster|insurance|shipping|donation|sample|swatch|fragrance|perfume|lotion|soap|skincare|candles?|home|decor|dog|pet|kids?\b|baby|toddler|boys?\b|girls?\b/i;
const CAT = [[/over[- ]the[- ]knee|thigh[- ]high/,"shoes"],[/sneaker|trainer|running shoe/,"shoes"],[/puffer|parka|down jacket|blazer|sport coat|coat|trench|jacket|shacket|(puffer|fleece|down|quilted|sherpa) vest|gilet|anorak|windbreaker/,"outer"],
 [/\bdress(es)?\b(?!\s*(shirt|pant|trouser|shoe|boot|sock|belt|coat))|gown|jumpsuit|romper/,"dress"],[/skirt|skort/,"bottom"],[/jean|pant|trouser|chino|jogger|legging|cargo|shorts|\bshort\b(?!\s*-?sleeve)|sweatpant/,"bottom"],[/fleece/,"outer"],
 [/boot|clog|mule|flat\b|loafer|heel|pump|sandal|slide|shoe|slipper/,"shoes"],[/tights|sock|beanie|\bhat\b|\bcap\b|scarf|glove|belt|\bbag\b|tote|purse|crossbody|clutch|backpack|wallet|sunglass/,"acc"],
 [/hoodie|sweatshirt|half[- ]zip|quarter[- ]zip|t-shirt|\btee\b|sweater|cardigan|knit|pullover|turtleneck|crewneck|shirt|blouse|polo|tank|\bvest\b|cami|bodysuit|\btop\b|henley|bra\b|bralette/,"top"]];
// Gender: store tags/type/handle first (tags are often run together, e.g. "24wintersalewomens", "w-apparel-size"),
// then garments that are almost always women's, then the brand's default.
const WOMEN_ONLY = /bikini|bralette|\bbra\b|thigh[- ]high|over[- ]the[- ]knee|stiletto|kitten heel|slingback|mary jane|camisole|\bcami\b|\bskirt|\bskort|\bdress(es)?\b(?!\s*(shirt|pant|trouser|shoe|boot|sock|belt|coat))|bodysuit|corset|bustier|halter|tights|\bheels?\b|\bpumps?\b|maternity/;
function gender(hay, tags, handle, d) {
  const side = txt => { const w = /wom[ae]n|ladies|female|\bw-apparel|\bher\b/.test(txt);
    const m = /men'?s?\b|\bmen|\bmale\b|\bm-apparel|\bhis\b/.test(txt.replace(/wom[ae]n'?s?|female/g, " "));
    return w && !m ? "w" : m && !w ? "m" : ""; };
  if (WOMEN_ONLY.test(hay)) return "w";                       // garment itself
  return side(hay + " " + handle) || side(tags.toLowerCase()) || d;   // title/type/URL, then store tags, then brand
}

const shards = {}, report = [];
for (const [name, domain, gdef, hints] of brands) {
  let n = 0, pages = 0, status = "ok", seen = 0;
  try {
    for (let p = 1; p <= MAX_PAGES; p++) {
      const r = await fetch(`https://${domain}/products.json?limit=250&page=${p}`, { headers: { "user-agent": UA, accept: "application/json" }, redirect: "follow" });
      if (!r.ok) { status = "HTTP " + r.status; break; }
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) { status = "not json"; break; }
      const j = await r.json(); const ps = j.products || []; pages++; seen += ps.length;
      const host = new URL(r.url).host;
      for (const x of ps) {
        const vs = (x.variants || []).filter(v => v.available !== false);
        if (!vs.length) continue;
        const type = (x.product_type || "").toLowerCase(), tags = (Array.isArray(x.tags) ? x.tags : String(x.tags || "").split(",")).map(t => t.trim().toLowerCase());
        const hay = (x.title + " " + type).toLowerCase();
        if (NOT_APPAREL.test(hay) || EXCLUDE.test(hay + " " + tags.join(" "))) continue;
        const cat = (CAT.find(([re]) => re.test(hay)) || [])[1]; if (!cat) continue;
        const img = x.images && x.images[0] && x.images[0].src; if (!img) continue;
        const price = Math.min(...vs.map(v => parseFloat(v.price)).filter(v => !isNaN(v)));
        const cmp = Math.max(0, ...vs.map(v => parseFloat(v.compare_at_price) || 0));
        const colorOpt = (x.options || []).find(o => /colou?r/i.test(o.name));
        const colors = colorOpt ? colorOpt.values.slice(0, 6).join(" ").toLowerCase() : "";
        const kw = [type, colors, tags.filter(t => t.length < 24 && !/[:_]/.test(t)).slice(0, 8).join(" ")].join(" ").replace(/\s+/g, " ").trim().slice(0, 160);
        (shards[cat] ||= []).push({ t: x.title.slice(0, 120), b: name, p: Math.round(price), s: cmp > price ? 1 : 0,
          u: `https://${host}/products/${x.handle}`, i: img + (img.includes("?") ? "&" : "?") + "width=480", g: gender(hay, tags.join(" "), x.handle, gdef), k: kw });
        Object.assign(shards[cat].at(-1), tag(shards[cat].at(-1), hay + " " + kw, hints));
        n++;
      }
      if (ps.length < 250) break;
      await sleep(1200);
    }
  } catch (e) { status = "error " + (e.cause?.code || e.message).toString().slice(0, 40); }
  report.push({ name, domain, status, pages, seen, kept: n });
  console.log(`${status.padEnd(14)} ${String(n).padStart(5)} kept / ${String(seen).padStart(5)} seen  ${name} (${domain})`);
  await sleep(1200);
}
fs.mkdirSync(OUT, { recursive: true });
let total = 0;
// One file per category and gender (e.g. top-w.json), so a phone only downloads what the shopper can see.
const files = {};
for (const [cat, rows] of Object.entries(shards)) for (const r of rows) (files[`${cat}-${r.g}`] ||= []).push(r);
for (const [name, rows] of Object.entries(files)) { fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(rows)); total += rows.length;
  console.log(`shard ${name}: ${rows.length} items, ${(fs.statSync(`${OUT}/${name}.json`).size / 1e6).toFixed(2)} MB`); }
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ updated: new Date().toISOString(), total, maxp: Math.max(...Object.values(shards).flat().map(r => r.p || 0)), cats: Object.fromEntries(Object.entries(files).map(([c, r]) => [c, r.length])), brands: report }, null, 1));
console.log("TOTAL", total);
