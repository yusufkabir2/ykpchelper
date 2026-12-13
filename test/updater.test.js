const test = require("node:test");
const assert = require("node:assert");
const { parseCsv, fromRow } = require("../updater/sources/awin");
const { groupListings, priceStats } = require("../updater/group");
const B = require("../updater/build-catalog");

const CSV = `product_name,search_price,aw_deep_link,merchant_name,merchant_category,ean,in_stock,delivery_cost
"AMD Ryzen 7 9800X3D 8 Core, AM5 Processor",449.99,https://awin.example/1,Overclockers UK,Processors,0730143316019,1,0
AMD Ryzen 7 9800X3D Processor,439.99,https://awin.example/2,Scan,CPUs,0730143316019,1,5.99
"Corsair Vengeance 32GB (2x16GB) DDR5 6000MHz CL30",389.99,https://awin.example/3,Scan,Memory,0840006600001,1,0
"Corsair Vengeance 32GB (2x16GB) DDR5 6000MHz CL30",399.99,https://awin.example/4,Overclockers UK,Memory,0840006600001,0,0
"MSI GeForce RTX 5070 Ti 16G Ventus 3X OC",729.99,https://awin.example/5,Overclockers UK,Graphics Cards,4711377000001,1,0
"Logitech G502 Mouse",39.99,https://awin.example/6,Scan,Mice,,1,0
`;

test("Awin CSV parsing and row mapping", () => {
  const rows = parseCsv(CSV);
  assert.strictEqual(rows.length, 6);
  assert.strictEqual(rows[0].product_name, "AMD Ryzen 7 9800X3D 8 Core, AM5 Processor");
  const products = rows.map(fromRow).filter(Boolean);
  assert.deepStrictEqual(products.map((p) => p.category), ["cpus", "cpus", "memory", "memory", "gpus"]);
});

const used = (titles) => titles.map(([title, price]) => ({ title, price, shipping: 0, url: "https://ebay.example/" + price, source: "eBay" }));

test("used price range ignores silly listings", () => {
  const s = priceStats(used([["a", 1], ["b", 300], ["c", 310], ["d", 320], ["e", 330], ["f", 340], ["g", 5000]]));
  assert.ok(s.low >= 300 && s.high <= 340, JSON.stringify(s));
});

test("used GPU listings group by chip, junk is dropped", () => {
  const groups = groupListings("gpus", used([
    ["MSI RTX 3070 Gaming X Trio 8GB", 260], ["ASUS TUF RTX 3070 OC", 280], ["Zotac RTX 3070 Twin Edge", 250],
    ["RTX 3070 FAULTY for parts", 40], ["EVGA GTX 1080 Ti FTW3", 170], ["GTX 1080 Ti Founders", 160], ["Gigabyte GTX 1080 Ti", 165],
  ]));
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g]));
  assert.strictEqual(byKey["gpu-rtx-3070"].stats.count, 3);
  assert.ok(byKey["gpu-gtx-1080-ti"]);
  assert.strictEqual(byKey["gpu-rtx-3070"].name, "RTX 3070 (any brand)");
});

test("catalog merges shops, eBay and hand-checked parts", () => {
  const cat = B.emptyCatalog();
  B.seedFromTables(cat);
  B.seedFromHandData(cat);
  B.addShopProducts(cat, parseCsv(CSV).map(fromRow).filter(Boolean));
  const usedRanges = {};
  B.addEbay(cat, {
    cpus: { used: used([["AMD Ryzen 7 9800X3D", 360], ["Ryzen 7 9800X3D AM5 CPU", 380], ["AMD Ryzen 7 9800X3D processor", 370], ["AMD Ryzen 5 3600", 45], ["Ryzen 5 3600 CPU", 50], ["Ryzen 5 3600 boxed", 48]]), new: [] },
    gpus: { used: used([["RTX 3070 Gaming", 260], ["RTX 3070 OC", 270], ["RTX 3070 Twin", 255]]), new: [] },
  }, usedRanges);
  const parts = B.finish(cat);
  const x3d = parts.cpus.find((p) => p.id === "amd-ryzen-7-9800x3d");
  assert.strictEqual(x3d.offers.length, 2);
  assert.strictEqual(x3d.newPrice, 445.98); // Scan £439.99 + £5.99 delivery beats Overclockers £449.99
  assert.ok(usedRanges["amd-ryzen-7-9800x3d"]);
  assert.ok(parts.cpus.find((p) => p.id === "amd-ryzen-5-3600"), "old CPU found on eBay is added");
  const ram = parts.memory.find((p) => p.id === "ean-0840006600001");
  assert.strictEqual(ram.newPrice, 389.99); // out-of-stock shop not used for the price
  assert.ok(parts.gpus.find((p) => p.name.startsWith("MSI GeForce RTX 5070 Ti")).usedKey === "gpu-rtx-5070-ti");
  assert.strictEqual(parts.gpus.filter((p) => p.id === "gpu-rtx-3070").length, 1);
});

test("case and cooler listings match only the exact hand-checked model", () => {
  const { keyFor } = require("../updater/group");
  assert.equal(keyFor("cases", "Corsair 4000D Airflow Mid Tower ATX Case Black")?.key, "corsair-4000d-airflow");
  assert.equal(keyFor("cases", "Lian Li O11 Dynamic EVO XL"), null);
  assert.equal(keyFor("coolers", "Arctic Liquid Freezer III Pro 360 A-RGB AIO")?.key, "arctic-lf3-pro-360");
  assert.equal(keyFor("coolers", "Noctua NH-D15 G2"), null);
  assert.equal(keyFor("cases", "Fractal North glass side panel replacement"), null);
});

test("cheap accessories and server PSUs don't become part prices", () => {
  const { keyFor } = require("../updater/group");
  const S = require("../updater/specs");
  assert.equal(keyFor("psus", "SuperMicro PWS-1K02A-1R 1000W 1U 80 Plus Titanium Redundant Power Supply"), null);
  assert.equal(S.parseStorage("SanDisk X400 256GB 2.5in SATA Internal SSD SD8TB8U-256G-1001").capacityGB, 256);
  const cat = B.emptyCatalog(); B.seedFromTables(cat);
  const usedRanges = {};
  B.addEbay(cat, { gpus: {
    used: used([["RTX 4090 Gaming OC 24GB", 1500], ["RTX 4090 Trinity", 1550], ["RTX 4090 Suprim", 1600]]),
    new: used([["RTX 4090 power cable 12VHPWR", 28], ["RTX 4090 GPU support bracket", 25], ["RTX 4090 sag holder", 29]]) } }, usedRanges);
  const gpu = B.finish(cat).gpus.find((p) => p.id === "gpu-rtx-4090");
  assert.strictEqual(gpu.newPrice, null);
});
