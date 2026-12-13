// eBay Browse API (official). Needs a free eBay developer account:
//   EBAY_CLIENT_ID and EBAY_CLIENT_SECRET (Production keys).
// Docs: https://developer.ebay.com/api-docs/buy/browse/resources/item_summary/methods/search
const S = require("../specs");

const MARKETPLACE = process.env.EBAY_MARKETPLACE || "EBAY_GB";
// eBay Partner Network / Ambassador campaign id (not a secret: it appears in every affiliate link).
const EBAY_CAMPAIGN_ID = process.env.EBAY_CAMPAIGN_ID || "5339280407";
// eBay category ids (shared by eBay UK and US for these computer components).
const CATEGORY_IDS = { cpus: "164", gpus: "27386", memory: "170083", motherboards: "1244", psus: "42017", storage: "175669" };
const CONDITION = { new: "1000", used: "3000" };

async function getToken() {
  const id = process.env.EBAY_CLIENT_ID, secret = process.env.EBAY_CLIENT_SECRET;
  if (!id || !secret) return null;
  const res = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64") },
    body: "grant_type=client_credentials&scope=" + encodeURIComponent("https://api.ebay.com/oauth/api_scope"),
  });
  if (!res.ok) throw new Error(`eBay sign-in failed: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function search(token, { query, category, condition, limit = 200 }) {
  const filter = [`conditionIds:{${CONDITION[condition]}}`, "buyingOptions:{FIXED_PRICE|BEST_OFFER}", "itemLocationCountry:GB", "priceCurrency:GBP"].join(",");
  const url = new URL("https://api.ebay.com/buy/browse/v1/item_summary/search");
  url.searchParams.set("q", query);
  if (CATEGORY_IDS[category]) url.searchParams.set("category_ids", CATEGORY_IDS[category]);
  url.searchParams.set("filter", filter);
  url.searchParams.set("limit", String(limit));
  // With our affiliate campaign id, eBay returns tracked links (itemAffiliateWebUrl) that earn commission.
  const headers = { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": MARKETPLACE };
  if (EBAY_CAMPAIGN_ID) headers["X-EBAY-C-ENDUSERCTX"] = `affiliateCampaignId=${EBAY_CAMPAIGN_ID}`;
  const res = await fetch(url, { headers });
  if (res.status === 429) throw new Error("eBay daily limit reached");
  if (!res.ok) throw new Error(`eBay search failed for "${query}": ${res.status}`);
  const data = await res.json();
  return (data.itemSummaries || []).filter((i) => i.price?.currency === "GBP").map((i) => ({
    itemId: i.legacyItemId || i.itemId, title: i.title, price: Number(i.price.value),
    shipping: Number(i.shippingOptions?.[0]?.shippingCost?.value || 0),
    url: i.itemAffiliateWebUrl || i.itemWebUrl, condition, source: "eBay", image: i.thumbnailImages?.[0]?.imageUrl || i.image?.imageUrl || null,
  }));
}

const handNames = (file) => require(`../../data/${file}.json`).map((p) => p.name.replace(/\(.*?\)/g, "").trim());

// Broad searches that find almost every part people sell, old and new.
function discoveryQueries() {
  return {
    cpus: ["Ryzen 3", "Ryzen 5", "Ryzen 7", "Ryzen 9", "Core i3", "Core i5", "Core i7", "Core i9", "Core Ultra 5", "Core Ultra 7", "Core Ultra 9"],
    gpus: require("../specs").GPU_NAMES,
    memory: ["DDR4 8GB", "DDR4 16GB", "DDR4 32GB", "DDR4 64GB", "DDR5 16GB", "DDR5 32GB", "DDR5 48GB", "DDR5 64GB", "DDR3 8GB", "DDR3 16GB"],
    motherboards: ["B450", "B550", "X570", "A520", "B650", "X670", "B850", "X870", "A620", "B460", "B560", "Z490", "Z590", "B660", "B760", "Z690", "Z790", "B860", "Z890", "B360", "Z390", "Z370"],
    psus: ["550W PSU", "650W PSU", "750W PSU", "850W PSU", "1000W PSU", "1200W PSU"],
    // Exact model searches for the hand-checked cases and coolers (no eBay category: titles are matched instead).
    cases: handNames("cases"),
    coolers: handNames("coolers"),
    storage: ["NVMe 500GB", "NVMe 1TB", "NVMe 2TB", "NVMe 4TB", "SATA SSD 500GB", "SATA SSD 1TB", "SATA SSD 2TB"],
  };
}

async function collect(log = console.log) {
  const token = await getToken();
  if (!token) { log("eBay: no EBAY_CLIENT_ID/EBAY_CLIENT_SECRET set, skipping"); return null; }
  const out = {};
  const handNames = (file) => require(`../../data/${file}.json`).map((p) => p.name.replace(/\(.*?\)/g, "").trim());

// Broad searches overlap ("Ryzen 3" and "Ryzen 5" both return the same listing), so keep each listing once.
  const seen = new Set();
  const fresh = (l) => { const k = l.itemId || l.url; if (seen.has(k)) return false; seen.add(k); return true; };
  for (const [category, queries] of Object.entries(discoveryQueries())) {
    out[category] = { new: [], used: [] };
    for (const query of queries) for (const condition of ["used", "new"]) {
      try { out[category][condition].push(...(await search(token, { query, category, condition })).filter(fresh)); }
      catch (e) { log(`eBay: ${e.message}`); if (/daily limit/.test(e.message)) return out; }
    }
    log(`eBay: ${category}: ${out[category].used.length} used, ${out[category].new.length} new listings`);
  }
  return out;
}

module.exports = { collect, search, getToken, discoveryQueries, CATEGORY_IDS };
