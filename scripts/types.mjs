// Exact garment type for every item (jeans, shirt, tee, boots...). The garment word that comes LAST in the name wins,
// as in English ("Heavy Bag Tee" is a tee, "Trucker Cap" a cap, "Shirt Dress" a dress); on a tie the earlier, more
// specific rule wins ("Dressing Gown" is a robe). Colour/variant text after " - " is ignored when the name has a type.
// Matched on the title first, then the store's product type, then its tags. Mirrored in the app (TYPE_CAT, TYPE_WORDS).
export const TYPES = [
  ["sneakers", /sneaker|\bsneaks\b|\b(low|high|hi|mid)[- ]tops?\b(?! (tee|tank|shirt))|trainer|running shoe|tennis shoe|court shoe|\bsamba\b|\bgazelle\b|\b990v\d|\bcortez\b/],
  ["boots", /\bboots?\b(?![- ]?cut)|bootie|chelsea|\bwellies\b|wellington/],
  ["heels", /\bheels?\b|wedges?\b|heeled (sandal|mule|pump|loafer)|stiletto|\bpumps?\b|slingback|kitten/],
  ["sandals", /sandal|\bslides?\b|flip[- ]?flops?|espadrille/],
  ["clogs", /\bclogs?\b|\bmules?\b/],
  ["flats", /\bflats?\b|loafer|ballet flat|ballerina|mary jane|moccasin|\bderby\b|oxford shoe|slip[- ]on|boat shoe|slipper/],
  ["shoes", /\bshoes?\b|footwear/],
  ["swim", /bikini|swimsuit|one[- ]piece|swim (top|bottom|brief)|swimwear|rash guard|tankini/],
  ["underwear", /boxer shorts?|boxer briefs?|boxer|\bbriefs?\b|underwear|\bthong\b|\bundershirt\b|bra(lette)? and brief/],
  ["robe", /\brobe\b|dressing gown|pajama|pyjama|sleep ?(shirt|set|short|pant)|nightgown|nightie|lounge set/],
  ["jumpsuit", /jumpsuit|romper|playsuit|overalls?\b|coverall|boiler ?suit|onesie|unitard|all[- ]?in[- ]?one/],
  ["dress", /\bdress(es)?\b(?!\s*(shirt|pant|trouser|shoe|boot|sock|belt|coat))|\bgown\b|sundress|shirtdress|kaftan|caftan|\bslip\b(?![- ]?on)/],
  ["skirt", /skirt|skort/],
  ["shorts", /\bshorts\b|\bshort\b(?!\s*-?sleeve)|bermuda|jorts|sweatshorts?|board ?shorts?|swim (short|trunk)s?/],
  ["jeans", /\bjeans?\b(?!\s*(jacket|shirt|skirt|shorts?|dress|vest|overall))|denim (pant|trouser)s?|\b(501|505|511|512|514|550|ribcage)\b/],
  ["leggings", /legging|\bflare tights?\b|bike pant/],
  ["pants", /\bpants?\b|trouser|chino|jogger|sweatpant|track ?pant|cargo|slacks|culotte|palazzo|\bcords\b|carpenter (pant|jean)|\bsweats\b/],
  ["puffer", /puffer|down jacket|down parka|quilted jacket|insulated jacket|nuptse/],
  ["blazer", /blazer|sport ?coat|suit jacket|tuxedo jacket/],
  ["vest", /(puffer|down|fleece|quilted|sherpa|utility|work|insulated|shell|hunting|field|trail|gilet) vest|gilet/],
  ["coat", /coat\b(?!ed)|trench|parka|peacoat|duster|\bcape\b|poncho/],
  ["jacket", /jacket|bomber|shacket|anorak|windbreaker|fleece(?! (pant|short|jogger|sweat))|trucker(?! (cap|hat))|harrington|track top|coach jacket/],
  ["hoodie", /hoodie|hooded sweat|\bhoody\b|hooded pullover/],
  ["sweatshirt", /sweatshirt|crewneck sweat|\bcrew sweat|half[- ]zip|quarter[- ]zip|1\/4 zip|\bsweat ?top\b|track jacket/],
  ["sweater", /sweater vest|knit vest|sweater|cardigan|jumper|\bknit\b|knitted|turtleneck|mock ?neck|pullover|cashmere crew|merino crew|\bcrewneck\b|\bv-neck\b(?!.*tee)/],
  ["polo", /\bpolos?\b/],
  ["tee", /t[- ]?shirt|short ?sleeve|long ?sleeve|\btees?\b|tshirt|\bringer\b|\bbaby tee\b/],
  ["shirt", /shirt|blouse|button[- ]?(down|up)|\boxford\b|flannel|overshirt|camp collar/],
  ["bodysuit", /bodysuit|\bbody\b(?= ?(in|-|$))/],
  ["tank", /\btank\b|\bcami\b|camisole|bralette|\bbra\b|sports bra|tube top|crop top|halter|\bvest\b|singlet/],
  ["top", /\btops?\b|henley|tunic|corset|bustier|blouson|\bshell\b/],
  ["tights", /tights|hosiery|stocking/],
  ["socks", /\bsocks?\b/],
  ["bag", /\bbags?\b|tote|purse|crossbody|clutch|backpack|duffle|duffel|wallet|pouch|satchel|cardholder|card holder|\bsling\b/],
  ["hat", /\bhats?\b|\bcaps?\b(?!\s*-?sleeve)|beanie|visor|balaclava|beret|fedora|bucket\b/],
  ["scarf", /scarf|scarves|bandana|snood|\bshawl\b/],
  ["gloves", /gloves?|mittens?/],
  ["belt", /\bbelts?\b|waistbelt|belt bag/],
  ["sunglasses", /sunglass|eyewear|glasses/],
];
export const TYPE_CAT = {
  sneakers: "shoes", boots: "shoes", shoes: "shoes", heels: "shoes", sandals: "shoes", clogs: "shoes", flats: "shoes",
  swim: "top", underwear: "acc", robe: "top", jumpsuit: "dress", dress: "dress",
  skirt: "bottom", shorts: "bottom", jeans: "bottom", leggings: "bottom", pants: "bottom",
  puffer: "outer", blazer: "outer", vest: "outer", coat: "outer", jacket: "outer",
  hoodie: "top", sweatshirt: "top", sweater: "top", polo: "top", tee: "top", shirt: "top", bodysuit: "top", tank: "top", top: "top",
  tights: "acc", socks: "acc", bag: "acc", hat: "acc", scarf: "acc", gloves: "acc", belt: "acc", sunglasses: "acc",
};
const RX = TYPES.map(([ty, re]) => [ty, new RegExp(re.source, "g")]);
function find(s) {
  s = (s || "").toLowerCase(); let best = "", end = -1;
  for (const [ty, re] of RX) { re.lastIndex = 0; let m;
    while ((m = re.exec(s))) { const e = m.index + m[0].length; if (e > end) { end = e; best = ty; } if (!m[0].length) re.lastIndex++; } }
  return best;
}
// Store tags are only trusted when a whole tag names a garment ("jeans", "womens-dresses"), never a fragment
// (a pen tagged "chino-variant-oos" is not trousers).
const TAG_TYPE = { jeans: "jeans", denim: "jeans", pants: "pants", trousers: "pants", shorts: "shorts", skirts: "skirt", skirt: "skirt",
  dresses: "dress", dress: "dress", tops: "top", tees: "tee", "t-shirts": "tee", tshirts: "tee", shirts: "shirt", sweaters: "sweater",
  knitwear: "sweater", hoodies: "hoodie", sweatshirts: "sweatshirt", jackets: "jacket", coats: "coat", outerwear: "jacket",
  boots: "boots", sneakers: "sneakers", sandals: "sandals", heels: "heels", flats: "flats", bags: "bag", hats: "hat", socks: "socks" };
const fromTags = tags => { for (const t of tags || []) { const k = String(t).toLowerCase().replace(/^(mens|womens|men|women)[- ]/, "");
  if (TAG_TYPE[k]) return TAG_TYPE[k]; } return ""; };
export function garmentType(title, productType, tags) {
  const head = (title || "").split(/\s+[-–|\/~]+\s+|\s+--\s+|\s*\(/)[0];   // name before " - colour", " / variant", "~ …", "(…"
  return find(head) || find(productType) || find(title) || fromTags(tags);
}
