// Tags one catalog row with an age range ("lo-hi"), up to 3 styles and any trends, using taxonomy.json.
// Pure rules, no AI at runtime: Claude rewrites taxonomy.json monthly (see PLAYBOOK.md).
import fs from "node:fs";
const T = JSON.parse(fs.readFileSync(new URL("../taxonomy.json", import.meta.url)));
const re = s => new RegExp(s, "i");
export const EXCLUDE = re(T.exclude);
const YOUNG = re(T.age.younger.re), OLD = re(T.age.older.re);
const SEA = [["w", "winter"], ["f", "fall"], ["p", "spring"], ["s", "summer"]].map(([c, k]) => [c, re(T.seasons[k])]);
const STY = Object.entries(T.styles).map(([k, v]) => [k, re(v)]), TRD = Object.entries(T.trends).map(([k, v]) => [k, re(v)]);
const count = (rx, s) => (s.match(new RegExp(rx.source, "gi")) || []).length;
export function tag(row, text, brandHints) {
  const [lo0, hi0] = T.age.brand[row.b] || T.age.default;
  let shift = count(YOUNG, text) * T.age.younger.shift + count(OLD, text) * T.age.older.shift;
  shift = Math.max(-T.age.max_shift, Math.min(T.age.max_shift, shift));
  for (const [a, b, s] of T.age.price) if (row.p >= a && row.p < b) shift += s;
  const [cmin, cmax] = T.age.clamp;
  const lo = Math.max(cmin, Math.min(cmax - 8, lo0 + shift)), hi = Math.min(cmax, Math.max(lo + 8, hi0 + shift));
  const sc = {}; for (const h of (brandHints || "").split(" ").filter(Boolean)) sc[h] = 1;
  for (const [k, rx] of STY) { const n = count(rx, text); if (n) sc[k] = (sc[k] || 0) + n * 1.5; }
  const st = Object.entries(sc).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  const tl = T.age.timeless; let hiF = hi;
  if (tl && st.some(k => tl.styles.includes(k))) hiF = Math.max(hi, tl.hi);
  const tr = TRD.filter(([, rx]) => rx.test(text)).map(([k]) => k);
  const se = SEA.filter(([, rx]) => rx.test(text)).map(([k]) => k).join("");   // e.g. "wf" = winter+fall, "s" = summer, "" = all-season
  return { se, a: `${lo}-${hiF}`, st: st.join(" ") || "classic", tr: tr.join(" ") };
}
