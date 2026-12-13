// Builds data/catalog.json: every part we know about, with live shop offers and used price ranges.
//   node updater/build-catalog.js
// Sources (each is skipped if its keys aren't set):
//   - eBay Browse API: used and new listings     (EBAY_CLIENT_ID, EBAY_CLIENT_SECRET)
//   - Awin product feeds: Overclockers UK, Scan  (AWIN_FEED_URLS)
//   - data/*.json hand-checked parts (cases and coolers need exact sizes, which titles don't give)
const fs = require("node:fs");
const path = require("node:path");
const S = require("./specs");
const { keyFor, groupListings } = require("./group");

const DATA = path.join(__dirname, "..", "data");
const CATEGORIES = ["cpus", "motherboards", "memory", "gpus", "psus", "cases", "coolers", "storage"];

function emptyCatalog() {
  return Object.fromEntries(CATEGORIES.map((c) => [c, new Map()]));
}

function addPart(catalog, category, part) {
  const map = catalog[category];
  const existing = map.get(part.id);
  if (!existing) { map.set(part.id, { offers: [], ...part }); return map.get(part.id); }
  // keep hand-checked specs, fill in anything missing
  for (const [k, v] of Object.entries(part)) if (existing[k] == null && v != null) existing[k] = v;
  if (part.offers) existing.offers.push(...part.offers);
  return existing;
}

function seedFromTables(catalog) {
  // Every CPU we know the specs of, so they're searchable before any prices arrive.
  for (const row of S.CPU_TABLE) {
    const brand = row[0].startsWith("Ryzen") ? "AMD" : "Intel";
    const c = S.parseCpu(`${brand} ${row[0]}`);
    addPart(catalog, "cpus", { ...c, kind: "model", usedKey: c.id });
  }
  // Every graphics chip, old and new, as "any brand" (mostly bought used).
  for (const name of S.GPU_NAMES) {
    const k = keyFor("gpus", name);
    addPart(catalog, "gpus", { id: k.key, name: k.name, ...k.specs, kind: "generic", usedKey: k.key });
  }
}

function seedFromHandData(catalog) {
  const files = { cpus: "cpus", motherboards: "motherboards", memory: "memory", gpus: "gpus", psus: "psus", cases: "cases", coolers: "coolers", storage: "storage" };
  for (const [category, file] of Object.entries(files)) {
    const parts = JSON.parse(fs.readFileSync(path.join(DATA, `${file}.json`), "utf8"));
    for (const p of parts) {
      let id = p.id;
      if (category === "cpus") id = S.parseCpu(p.name)?.id || p.id; // merge with the model entry
      const usedKey = keyFor(category, p.name)?.key || null;
      addPart(catalog, category, { ...p, id, aliases: [p.id], kind: "product", verified: true, usedKey });
    }
  }
}

function addShopProducts(catalog, products) {
  for (const p of products) {
    let id;
    if (p.category === "cpus") id = p.specs.id;
    else id = p.ean ? `ean-${p.ean}` : S.slug(p.title).slice(0, 80);
    const { id: _ignored, groupByModel, ...specs } = p.specs;
    const usedKey = keyFor(p.category, p.title)?.key || null;
    const name = p.category === "cpus" ? p.specs.name : p.title;
    addPart(catalog, p.category, { id, name, ...specs, image: p.image || null, kind: p.category === "cpus" ? "model" : "product", usedKey, offers: [p.offer] });
  }
}

function addEbay(catalog, ebay, used) {
  for (const [category, byCondition] of Object.entries(ebay)) {
    for (const g of groupListings(category, byCondition.used)) {
      used[g.key] = { ...g.stats, listings: g.listings };
      const exists = [...catalog[category].values()].some((p) => p.usedKey === g.key || p.id === g.key);
      if (!exists) addPart(catalog, category, { id: g.key, name: g.name, ...g.specs, image: g.image, kind: "generic", usedKey: g.key });
      else for (const p of catalog[category].values()) if ((p.usedKey === g.key || p.id === g.key) && !p.image && g.image) p.image = g.image;
    }
    for (const g of groupListings(category, byCondition.new)) {
      const best = g.listings[0];
      const target = catalog[category].get(g.key) || [...catalog[category].values()].find((p) => p.kind !== "product" && p.usedKey === g.key);
      // A new part listed far below what used ones sell for is an accessory or a scam, not the part.
      const usedMedian = used[g.key]?.median;
      if (usedMedian && best && best.price < usedMedian * 0.5) continue;
      if (target && best) target.offers.push({ shop: "eBay", price: best.price, delivery: 0, url: best.url, inStock: true, condition: "new", typical: g.stats.median });
    }
  }
}

function finish(catalog) {
  const out = {};
  for (const [category, map] of Object.entries(catalog)) {
    out[category] = [...map.values()].map((p) => {
      // cheapest offer per shop, cheapest shop first
      const byShop = new Map();
      for (const o of p.offers) {
        const total = o.price + (o.delivery || 0);
        if (!byShop.has(o.shop) || total < byShop.get(o.shop).total) byShop.set(o.shop, { ...o, total: Math.round(total * 100) / 100 });
      }
      const offers = [...byShop.values()].sort((a, b) => (b.inStock - a.inStock) || a.total - b.total);
      const inStock = offers.filter((o) => o.inStock);
      return { ...p, offers, newPrice: inStock.length ? inStock[0].total : null };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  return out;
}

async function main() {
  const log = (m) => console.log(m);
  const catalog = emptyCatalog();
  const used = {};
  seedFromTables(catalog);
  seedFromHandData(catalog);

  const awin = await require("./sources/awin").collect(log);
  if (awin) addShopProducts(catalog, awin);
  const ebay = await require("./sources/ebay").collect(log);
  if (ebay) addEbay(catalog, ebay, used);

  const parts = finish(catalog);
  // Only write when prices or parts actually changed, so the site isn't redeployed for nothing.
  const file = path.join(DATA, "catalog.json");
  const live = { ebay: !!ebay, shops: !!awin };
  try {
    const old = JSON.parse(fs.readFileSync(file, "utf8"));
    if (JSON.stringify({ live: old.live, parts: old.parts, used: old.used }) === JSON.stringify({ live, parts, used })) {
      log("No changes since the last update");
      return;
    }
  } catch { /* first run */ }
  const result = { updatedAt: new Date().toISOString(), live, parts, used };
  fs.writeFileSync(file, JSON.stringify(result));
  const counts = Object.entries(parts).map(([c, l]) => `${c} ${l.length}`).join(", ");
  log(`Wrote data/catalog.json: ${counts}; ${Object.keys(used).length} used price ranges`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { emptyCatalog, seedFromTables, seedFromHandData, addShopProducts, addEbay, finish };
