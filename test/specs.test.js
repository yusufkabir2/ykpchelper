const test = require("node:test");
const assert = require("node:assert");
const S = require("../updater/specs");

const cpu = (t) => S.parseCpu(t);
test("CPUs: newest, current and old", () => {
  const cases = [
    ["AMD Ryzen 7 9850X3D 8 Core AM5 Processor", "AM5", "amd-ryzen-7-9850x3d"],
    ["AMD Ryzen 7 9800X3D Processor", "AM5", "amd-ryzen-7-9800x3d"],
    ["Intel Core Ultra 7 270K Plus Desktop Processor", "LGA1851", "intel-core-ultra-7-270k-plus"],
    ["Intel Core Ultra 5 245KF", "LGA1851", "intel-core-ultra-5-245kf"],
    ["Intel Core Ultra 9 485K", "LGA1954", "intel-core-ultra-9-485k"],
    ["Intel Core i5-14600KF 14th Gen", "LGA1700", "intel-core-i5-14600kf"],
    ["Intel Core i7-10700K", "LGA1200", "intel-core-i7-10700k"],
    ["Intel Core i7 8700K 3.7GHz", "LGA1151v2", "intel-core-i7-8700k"],
    ["Intel i5 6600K", "LGA1151", "intel-core-i5-6600k"],
    ["Intel Core i7-4790K", "LGA1150", "intel-core-i7-4790k"],
    ["AMD Ryzen 5 3600 with Wraith Stealth", "AM4", "amd-ryzen-5-3600"],
    ["AMD Ryzen 7 1700X", "AM4", "amd-ryzen-7-1700x"],
    ["AMD Ryzen 5 5600X", "AM4", "amd-ryzen-5-5600x"],
    ["AMD Ryzen 5 8600G", "AM5", "amd-ryzen-5-8600g"],
  ];
  for (const [t, socket, id] of cases) {
    const c = cpu(t);
    assert.ok(c, t);
    assert.strictEqual(c.socket, socket, t);
    assert.strictEqual(c.id, id, t);
  }
  assert.strictEqual(cpu("AMD Ryzen 5 5600X").name, "AMD Ryzen 5 5600X"); // not plain 5600
  assert.strictEqual(cpu("AMD Ryzen 5 5600G").integratedGraphics, true);
  assert.strictEqual(cpu("Intel Core i5-12400F").integratedGraphics, false);
  assert.strictEqual(cpu("AMD Ryzen 7 7800X3D Tray").includesCooler, false);
  assert.strictEqual(cpu("AMD Ryzen 7 5800H laptop"), null);
});

test("GPUs: old and new, longest name wins", () => {
  const g = (t) => S.parseGpu(t)?.chipset;
  assert.strictEqual(g("MSI GeForce RTX 4070 Ti SUPER 16G Ventus"), "RTX 4070 Ti Super");
  assert.strictEqual(g("ASUS Dual GeForce RTX 4070 SUPER"), "RTX 4070 Super");
  assert.strictEqual(g("Gigabyte RTX 5070 Ti Eagle"), "RTX 5070 Ti");
  assert.strictEqual(g("EVGA GTX 1080 Ti FTW3"), "GTX 1080 Ti");
  assert.strictEqual(g("Palit GTX 1660 Super"), "GTX 1660 Super");
  assert.strictEqual(g("Sapphire Nitro+ RX 580 8GB"), "RX 580");
  assert.strictEqual(g("PowerColor Hellhound RX 9070 XT 16GB"), "RX 9070 XT");
  assert.strictEqual(g("XFX RX 7900 XTX"), "RX 7900 XTX");
  assert.strictEqual(g("Intel Arc B580 Limited Edition"), "Arc B580");
  assert.strictEqual(S.parseGpu("Zotac RTX 3060 12GB Twin Edge").vramGB, 12);
});

test("Memory", () => {
  assert.deepStrictEqual(S.parseMemory("Corsair Vengeance 32GB (2x16GB) DDR5 6000MHz CL30"), { type: "DDR5", modules: 2, capacityGB: 32, speedMTs: 6000 });
  assert.deepStrictEqual(S.parseMemory("Kingston FURY Beast 16GB 3200MHz DDR4 Kit of 2"), { type: "DDR4", modules: 2, capacityGB: 16, speedMTs: 3200 });
  assert.deepStrictEqual(S.parseMemory("G.Skill Trident Z5 64GB (2 x 32GB) DDR5-6400"), { type: "DDR5", modules: 2, capacityGB: 64, speedMTs: 6400 });
  assert.strictEqual(S.parseMemory("Crucial 16GB DDR4 SO-DIMM laptop"), null);
});

test("Motherboards incl. old chipsets", () => {
  const m = (t) => S.parseMotherboard(t);
  assert.deepStrictEqual([m("MSI B450 Tomahawk Max").socket, m("MSI B450 Tomahawk Max").formFactor], ["AM4", "ATX"]);
  assert.strictEqual(m("ASUS PRIME Z390-A").socket, "LGA1151v2");
  assert.strictEqual(m("Gigabyte B560M DS3H").formFactor, "Micro-ATX");
  assert.strictEqual(m("ASRock B760M Pro RS/D4").memoryType, "DDR4"); // ASRock marks DDR4 boards with /D4
  assert.strictEqual(m("ASRock B760M Pro RS").memoryType, "DDR5");
  assert.strictEqual(m("MSI PRO B760M-A DDR4").memoryType, "DDR4");
  assert.strictEqual(m("ASUS ROG STRIX B650E-I GAMING WIFI Mini-ITX").formFactor, "Mini-ITX");
  assert.strictEqual(m("MSI MAG Z890 Tomahawk").socket, "LGA1851");
});

test("PSU, storage, category", () => {
  assert.deepStrictEqual(S.parsePsu("Corsair RM850x 850W 80 Plus Gold"), { wattage: 850, formFactor: "ATX", efficiency: "80+ Gold" });
  assert.strictEqual(S.parsePsu("Corsair SF750 750 Watt SFX").formFactor, "SFX");
  assert.deepStrictEqual(S.parseStorage("Samsung 990 PRO 2TB M.2 NVMe"), { interface: "M.2", capacityGB: 2000 });
  assert.strictEqual(S.guessCategory("Graphics Cards", "MSI RTX 4060"), "gpus");
  assert.strictEqual(S.guessCategory("Processors", "AMD Ryzen 5 7600"), "cpus");
  assert.strictEqual(S.guessCategory("CPU Coolers", "Noctua NH-D15"), "coolers");
  assert.strictEqual(S.guessCategory("Gaming PCs", "RTX 4060 Gaming PC"), null);
});
