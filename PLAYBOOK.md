# Walk-in catalog: monthly style refresh (run by Claude)

The website has no AI. Every item is tagged at build time by plain rules in `taxonomy.json`
(age range, styles, trends; see `scripts/tag.mjs`). Once a month, ask Claude to "refresh the Walk-in styles".
Claude then does this:

1. **Pull today's catalog.** Clone branch `data` of this repo (shards `*.json`, `meta.json`, `review/`).
2. **Check the brands.** Read `meta.json` → `brands[]`. Drop brands that failed for a month, try new Shopify
   brands that fit (test: `https://<store>/products.json` returns JSON). Edit `brands.json`
   (`[name, domain, default gender w/m/u, style hints]`) and add each new brand's age range to
   `taxonomy.json → age.brand` (a weak prior; keywords and photos refine it).
3. **Mine keywords.** Count words in titles + store tags (`k`) by brand and category. Look for new silhouettes,
   fabrics and trend words; add them to `age.younger` / `age.older` / `styles` / `trends`, and anything that is
   not clothing for adults to `exclude`.
4. **Look at the photos.** Open `review/sheet-*.jpg` (6 random items per brand, numbered; details in
   `review/review.json`, including the tags each item got). Check that age ranges, styles and categories match
   what is in the picture. Fix the rules where they don't (e.g. kids' items, home goods, wrong category).
5. **Refresh trends.** Search the web for the current season's trend reports; update `taxonomy.json → trends`
   and the trend copy in the app (`TR` and `TQ` in `public/walkin/index.html` of janijesenovec-site).
6. **Test, then push.** Run the tagger over today's data locally (age-midpoint histogram, spot checks), bump
   `taxonomy.json → version`, push to `main`. The push rebuilds the catalog with new review sheets; the website
   picks it up within an hour (Worker cache).

Log of refreshes:
- 2026-11-28 — first version. 39 brands, ~32.5k items after exclusions. Age = brand prior ± keyword shifts
  (±3 each, capped ±5) ± price (−2 under $40, +2 $300–600, +3 over $600). Photo review fixed: kids/tween items,
  bedding, "short sleeve" read as shorts, "fleece short" read as outerwear, women's "vest" tops.
- 2026-12-08 — gender + type overhaul after user reports (men's results showing women's items; "jeans" finding
  nothing; "shirts" showing pants). Builder now reads each mixed/unisex brand's own Men's/Women's collections
  (`/collections.json` → biggest gendered collections → product handles); store sections beat every other signal.
  New exact garment type `ty` per item (`scripts/types.mjs`: last garment word in the name wins; colour text after
  " - " ignored; store product type before title words). Category now comes from the type. Size-split duplicate
  listings and code-only titles are dropped. App search matches types exactly (see TYPE_WORDS in the app).
- 2026-12-09 — follow-ups: explicit title labels (WMNS / Men's) beat store sections; products in both a men's and a
  women's section fall back to other clues (then the brand default) instead of becoming unisex; section names that
  exclude a gender ("shop-all-excluding-mens") are skipped; main sections ranked by plain short names + size; section
  lookups cached in `data/gender-cache.json` and re-read per brand about weekly (bump RULES_V in build.mjs to force).
  Store tags only give a garment type on whole-tag matches. Result: unisex 8.8k → 5.7k (mostly truly unisex brands);
  1,020 men's search results checked with no women's items.

## Outfit profile (Outfits tab, `FORMULAS` in walkin/index.html)
Researched stylist formulas per occasion × gender (everyday, work, date, weekend, cozy). Each formula has
a dressiness level `f` (0 lounge … 3 polished), optional seasons `se`, and slots with exact garment types.
Rules every look must pass:
- One piece per slot: a dress, or a top + bottom; always shoes; optional layer/accessory.
- Gender-pure: clothes and shoes only from that gender's lines (unisex allowed for bags, hats, belts, scarves).
- Colour: neutral base, at most one accent colour; at most one pattern; no denim on denim.
- Polished looks (f 3) skip streetwear/athletic pieces; smart looks (f ≥ 2) skip graphic/slogan tops.
- Winter adds a coat or puffer layer (coat for dressier looks); summer drops optional layers.
- Generic "shoes" only count in smart slots when the name says derby/oxford/loafer/monk etc.
- Non-wearables (laces, shoe trees, inserts, cleaners, socks, underwear) never enter a look.
Monthly refresh: re-run the live test (both genders × all occasions, build + "Show 10 more"): every formula
should appear, 0 broken looks, 0 wrong-gender pieces. `window.OFAIL` on the live page counts which slot
blocks a formula (formula > slot (pool size)); add formulas or widen slot filters where a pool is tiny.
