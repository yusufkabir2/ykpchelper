// UK shop product feeds through Awin (Overclockers UK, Scan, and other shops you join).
// Set AWIN_FEED_URLS to one or more feed download links (comma separated), copied from
// Awin > Toolbox > Create-a-Feed. Choose CSV, gzip, and include at least these columns:
// product_name, search_price, aw_deep_link, merchant_name, merchant_category, ean, mpn, in_stock, delivery_cost,
// merchant_image_url (product photo).
const zlib = require("node:zlib");
const S = require("../specs");

// Small CSV parser that handles quoted fields with commas, quotes and newlines.
function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i]])));
}

// Turns one feed row into { category, product } or null.
function fromRow(r) {
  const title = S.norm(r.product_name);
  const price = Number(r.search_price || r.store_price || r.display_price?.replace(/[^0-9.]/g, ""));
  if (!title || !price) return null;
  if (r.condition && !/^new$/i.test(r.condition)) return null; // shop "refurbished/used" handled separately later
  const category = S.guessCategory(`${r.merchant_category || ""} ${r.category_name || ""}`, title);
  if (!category) return null;
  const specs = S.PARSERS[category](title);
  if (!specs) return null;
  return {
    category, title, specs,
    ean: (r.ean || "").replace(/\D/g, "") || null,
    image: r.merchant_image_url || r.aw_image_url || r.large_image || null,
    offer: {
      shop: r.merchant_name || "Shop", price, delivery: Number(r.delivery_cost || 0) || 0,
      url: r.aw_deep_link || r.merchant_deep_link, inStock: !/^(0|no|false|out)/i.test(r.in_stock || "1"), condition: "new",
    },
  };
}

async function collect(log = console.log) {
  const urls = (process.env.AWIN_FEED_URLS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!urls.length) { log("Awin: no AWIN_FEED_URLS set, skipping"); return null; }
  const products = [];
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok) { log(`Awin: feed download failed (${res.status})`); continue; }
    let buf = Buffer.from(await res.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
    const rows = parseCsv(buf.toString("utf8"));
    const before = products.length;
    for (const r of rows) { const p = fromRow(r); if (p) products.push(p); }
    log(`Awin: ${rows.length} rows, ${products.length - before} PC parts`);
  }
  return products;
}

module.exports = { collect, parseCsv, fromRow };
