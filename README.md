# thread-catalog

Daily product catalog for the Walk-in shopping app at https://walkin.janijesenovec.com.

- `brands.json` — brands included: `[name, store domain, default gender (w/m/u), style hints]`.
- `scripts/build.mjs` — reads each brand's public Shopify product list (`/products.json`) once a day,
  politely (one request at a time, ~1.2 s apart), keeps in-stock clothing, shoes and accessories, and writes
  `top|bottom|outer|dress|shoes|acc.json` plus `meta.json`.
- `.github/workflows/daily.yml` — runs it daily and force-pushes the result to the `data` branch as a single
  commit, so the repo holds only today's catalog and never grows.

To add or drop a brand, edit `brands.json`. Brands whose stores don't share their list are skipped automatically.
