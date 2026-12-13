// Works out part specs from product titles (and a few lookup tables), so that every
// product in a shop feed can become a part in the catalogue without typing specs in by hand.
// Anything we can't work out is left as null, and the checker treats it as "couldn't check".

const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
const slug = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------- CPUs: model -> specs ----------
// [model, socket, memoryTypes, cores, tdpW, peakPowerW, integratedGraphics, includesCooler, gamingScore]
const CPU_TABLE = [
  ["Ryzen 5 5500", "AM4", ["DDR4"], 6, 65, 76, false, true, 3],
  ["Ryzen 5 5600", "AM4", ["DDR4"], 6, 65, 76, false, true, 4],
  ["Ryzen 5 5600X", "AM4", ["DDR4"], 6, 65, 76, false, true, 4],
  ["Ryzen 5 5600G", "AM4", ["DDR4"], 6, 65, 88, true, true, 3],
  ["Ryzen 7 5700X", "AM4", ["DDR4"], 8, 65, 76, false, false, 4],
  ["Ryzen 7 5700X3D", "AM4", ["DDR4"], 8, 105, 142, false, false, 6],
  ["Ryzen 7 5800X3D", "AM4", ["DDR4"], 8, 105, 142, false, false, 6],
  ["Ryzen 5 7500F", "AM5", ["DDR5"], 6, 65, 88, false, true, 6],
  ["Ryzen 5 7600", "AM5", ["DDR5"], 6, 65, 88, true, true, 6],
  ["Ryzen 5 7600X", "AM5", ["DDR5"], 6, 105, 142, true, false, 6],
  ["Ryzen 7 7700", "AM5", ["DDR5"], 8, 65, 88, true, true, 7],
  ["Ryzen 7 7700X", "AM5", ["DDR5"], 8, 105, 142, true, false, 7],
  ["Ryzen 7 7800X3D", "AM5", ["DDR5"], 8, 120, 162, true, false, 10],
  ["Ryzen 9 7900X", "AM5", ["DDR5"], 12, 170, 230, true, false, 8],
  ["Ryzen 9 7950X", "AM5", ["DDR5"], 16, 170, 230, true, false, 8],
  ["Ryzen 5 9600", "AM5", ["DDR5"], 6, 65, 88, true, true, 7],
  ["Ryzen 5 9600X", "AM5", ["DDR5"], 6, 65, 88, true, false, 7],
  ["Ryzen 7 9700X", "AM5", ["DDR5"], 8, 65, 88, true, false, 8],
  ["Ryzen 7 9800X3D", "AM5", ["DDR5"], 8, 120, 162, true, false, 11],
  ["Ryzen 9 9900X", "AM5", ["DDR5"], 12, 120, 162, true, false, 8],
  ["Ryzen 9 9950X", "AM5", ["DDR5"], 16, 170, 230, true, false, 9],
  ["Ryzen 9 9950X3D", "AM5", ["DDR5"], 16, 170, 230, true, false, 11],
  ["Ryzen 7 9850X3D", "AM5", ["DDR5"], 8, 120, 162, true, false, 11.5],
  ["Core i3-12100F", "LGA1700", ["DDR4", "DDR5"], 4, 58, 89, false, true, 3],
  ["Core i5-12400F", "LGA1700", ["DDR4", "DDR5"], 6, 65, 117, false, true, 4],
  ["Core i5-12400", "LGA1700", ["DDR4", "DDR5"], 6, 65, 117, true, true, 4],
  ["Core i5-13400F", "LGA1700", ["DDR4", "DDR5"], 10, 65, 148, false, true, 5],
  ["Core i5-14400F", "LGA1700", ["DDR4", "DDR5"], 10, 65, 148, false, true, 5],
  ["Core i5-14400", "LGA1700", ["DDR4", "DDR5"], 10, 65, 148, true, true, 5],
  ["Core i5-13600K", "LGA1700", ["DDR4", "DDR5"], 14, 125, 181, true, false, 8],
  ["Core i5-14600K", "LGA1700", ["DDR4", "DDR5"], 14, 125, 181, true, false, 8],
  ["Core i5-14600KF", "LGA1700", ["DDR4", "DDR5"], 14, 125, 181, false, false, 8],
  ["Core i7-14700K", "LGA1700", ["DDR4", "DDR5"], 20, 125, 253, true, false, 9],
  ["Core i7-14700KF", "LGA1700", ["DDR4", "DDR5"], 20, 125, 253, false, false, 9],
  ["Core i9-14900K", "LGA1700", ["DDR4", "DDR5"], 24, 125, 253, true, false, 9],
  ["Core Ultra 5 225F", "LGA1851", ["DDR5"], 10, 65, 121, false, true, 5],
  ["Core Ultra 5 245K", "LGA1851", ["DDR5"], 14, 125, 159, true, false, 7],
  ["Core Ultra 5 245KF", "LGA1851", ["DDR5"], 14, 125, 159, false, false, 7],
  ["Core Ultra 7 265K", "LGA1851", ["DDR5"], 20, 125, 250, true, false, 8],
  ["Core Ultra 7 265KF", "LGA1851", ["DDR5"], 20, 125, 250, false, false, 8],
  ["Core Ultra 9 285K", "LGA1851", ["DDR5"], 24, 125, 250, true, false, 9],
  ["Core Ultra 5 250K Plus", "LGA1851", ["DDR5"], 18, 125, 159, true, false, 8],
  ["Core Ultra 5 250KF Plus", "LGA1851", ["DDR5"], 18, 125, 159, false, false, 8],
  ["Core Ultra 7 270K Plus", "LGA1851", ["DDR5"], 24, 125, 250, true, false, 9],
  ["Core Ultra 7 270KF Plus", "LGA1851", ["DDR5"], 24, 125, 250, false, false, 9],
];
// Longest names first so "Ryzen 5 5600X" wins over "Ryzen 5 5600".
const CPU_SORTED = [...CPU_TABLE].sort((a, b) => b[0].length - a[0].length);
const cpuPattern = (model) =>
  new RegExp("\\b" + model.replace(/^Core /, "(?:Core\\s*)?").replace(/[-\s]+/g, "[-\\s]*") + "(?![0-9a-z])", "i");

// For CPUs not in the table (older or less common models), work out the socket and memory
// from the model number. That's what compatibility needs; other details may be null.
function cpuFromFamily(title) {
  let m = title.match(/Ryzen\s*([3579])\s*(?:PRO\s*)?([1-9])(\d{3})(X3D|XT|X|GE|G|F|E)?\b/i);
  if (m && !/\b\d{4}(U|H|HS|HX)\b/i.test(title)) {
    const [, tier, genD, rest, sufRaw] = m; const gen = Number(genD); const suf = (sufRaw || "").toUpperCase();
    const am5 = gen >= 7;
    const model = `Ryzen ${tier} ${genD}${rest}${suf}`;
    const tdpW = suf === "X3D" ? 120 : suf === "X" ? (tier === "9" ? 170 : 105) : suf === "GE" ? 35 : 65;
    const genScore = { 1: 1, 2: 1.5, 3: 2.5, 4: 2, 5: 4, 7: 6, 8: 5, 9: 7 }[gen] ?? 3;
    return { model, brand: "AMD", socket: am5 ? "AM5" : "AM4", memoryTypes: am5 ? ["DDR5"] : ["DDR4"], generation: gen,
      cores: null, tdpW, peakPowerW: Math.round(tdpW * 1.35),
      integratedGraphics: am5 ? suf !== "F" : /G/.test(suf), includesCooler: null,
      gamingScore: genScore + (suf === "X3D" ? 3 : 0) + { 3: -1, 5: 0, 7: 0.5, 9: 1 }[tier] };
  }
  // Core Ultra 200 series (and 200S Plus) use LGA1851; Core Ultra 400 ("Nova Lake", due 2027) uses LGA1954.
  m = title.match(/Core\s*Ultra\s*([579])\s*([24]\d\d)([A-Z]{0,2})(\s*Plus)?\b/i);
  if (m) {
    const [, tier, num, sufRaw, plus] = m; const suf = sufRaw.toUpperCase();
    const tdpW = suf.startsWith("K") ? 125 : 65;
    const series4 = num[0] === "4";
    return { model: `Core Ultra ${tier} ${num}${suf}${plus ? " Plus" : ""}`, brand: "Intel", socket: series4 ? "LGA1954" : "LGA1851", memoryTypes: ["DDR5"], generation: series4 ? 16 : 15,
      cores: null, tdpW, peakPowerW: suf.startsWith("K") ? 250 : 120, integratedGraphics: !suf.includes("F"),
      includesCooler: suf.startsWith("K") ? false : null, gamingScore: 6 + (tier === "5" ? 0 : 1) + (suf.startsWith("K") ? 1 : 0) };
  }
  m = title.match(/(?:Core\s*)?i([3579])[-\s]*(\d{4,5})([A-Z]{0,2})\b/i);
  if (m) {
    const [, tier, num, sufRaw] = m; const suf = sufRaw.toUpperCase();
    const gen = num.length === 5 ? Number(num.slice(0, 2)) : Number(num[0]);
    let socket, memoryTypes;
    if (gen >= 12) { socket = "LGA1700"; memoryTypes = ["DDR4", "DDR5"]; }
    else if (gen >= 10) { socket = "LGA1200"; memoryTypes = ["DDR4"]; }
    else if (gen >= 8) { socket = "LGA1151v2"; memoryTypes = ["DDR4"]; }
    else if (gen >= 6) { socket = "LGA1151"; memoryTypes = ["DDR4"]; }
    else if (gen === 4) { socket = "LGA1150"; memoryTypes = ["DDR3"]; }
    else { socket = "LGA1155"; memoryTypes = ["DDR3"]; }
    const k = suf.startsWith("K");
    const tdpW = suf === "T" ? 35 : k ? (gen >= 10 ? 125 : gen >= 8 ? 95 : 91) : 65;
    const genScore = gen >= 13 ? 5 : gen === 12 ? 4 : gen >= 10 ? 3 : gen >= 8 ? 2.5 : gen >= 6 ? 1.5 : 1;
    return { model: `Core i${tier}-${num}${suf}`, brand: "Intel", socket, memoryTypes, generation: gen, cores: null, tdpW,
      peakPowerW: k && gen >= 12 ? 181 : Math.round(tdpW * 1.6), integratedGraphics: !suf.includes("F"),
      includesCooler: k ? false : null, gamingScore: genScore + { 3: -1, 5: 0, 7: 1, 9: 1.5 }[tier] + (k ? 1 : 0) };
  }
  return null;
}

function parseCpu(title) {
  for (const row of CPU_SORTED) {
    if (cpuPattern(row[0]).test(title)) {
      const [model, socket, memoryTypes, cores, tdpW, peakPowerW, integratedGraphics, includesCooler, gamingScore] = row;
      const brand = model.startsWith("Ryzen") ? "AMD" : "Intel";
      const generation = cpuFromFamily(`${brand} ${model}`)?.generation ?? null;
      return { id: slug(`${brand} ${model}`), name: `${brand} ${model}`, brand, socket, memoryTypes, cores, tdpW, peakPowerW, generation,
        integratedGraphics, includesCooler: includesCooler && !/\btray\b|\boem\b/i.test(title), gamingScore, groupByModel: true };
    }
  }
  const fam = cpuFromFamily(title);
  if (!fam) return null;
  const { model, ...rest } = fam;
  if (/\btray\b|\boem\b/i.test(title)) rest.includesCooler = false;
  return { id: slug(`${fam.brand} ${model}`), name: `${fam.brand} ${model}`, ...rest, groupByModel: true };
}

// ---------- Graphics cards: chipset -> typical board power and score ----------
// [chipset, typical board power W, relative gaming score]. Older cards included for the used market.
const GPU_LIST = [
  ["RTX 5090", 575, 22], ["RTX 5080", 360, 16], ["RTX 5070 Ti", 300, 13], ["RTX 5070", 250, 10],
  ["RTX 5060 Ti", 180, 7], ["RTX 5060", 145, 5], ["RTX 5050", 130, 4],
  ["RTX 4090", 450, 18], ["RTX 4080 Super", 320, 14], ["RTX 4080", 320, 14], ["RTX 4070 Ti Super", 285, 11],
  ["RTX 4070 Ti", 285, 10], ["RTX 4070 Super", 220, 9], ["RTX 4070", 200, 8], ["RTX 4060 Ti", 165, 5], ["RTX 4060", 115, 4],
  ["RTX 3090 Ti", 450, 11], ["RTX 3090", 350, 10], ["RTX 3080 Ti", 350, 10], ["RTX 3080", 320, 9], ["RTX 3070 Ti", 290, 7],
  ["RTX 3070", 220, 6.5], ["RTX 3060 Ti", 200, 5.5], ["RTX 3060", 170, 4], ["RTX 3050", 130, 2.5],
  ["RTX 2080 Ti", 250, 7], ["RTX 2080 Super", 250, 6], ["RTX 2080", 215, 5.5], ["RTX 2070 Super", 215, 5],
  ["RTX 2070", 175, 4.5], ["RTX 2060 Super", 175, 4], ["RTX 2060", 160, 3.5],
  ["GTX 1660 Super", 125, 3], ["GTX 1660 Ti", 120, 3], ["GTX 1660", 120, 2.5], ["GTX 1650 Super", 100, 2], ["GTX 1650", 75, 1.5],
  ["GTX 1080 Ti", 250, 5], ["GTX 1080", 180, 4], ["GTX 1070 Ti", 180, 3.5], ["GTX 1070", 150, 3], ["GTX 1060", 120, 2], ["GTX 1050 Ti", 75, 1],
  ["RX 9070 XT", 304, 13], ["RX 9070", 220, 11], ["RX 9060 XT", 160, 6],
  ["RX 7900 XTX", 355, 14], ["RX 7900 XT", 315, 12], ["RX 7900 GRE", 260, 9], ["RX 7800 XT", 263, 8], ["RX 7700 XT", 245, 7],
  ["RX 7600 XT", 190, 4.5], ["RX 7600", 165, 4],
  ["RX 6950 XT", 335, 9], ["RX 6900 XT", 300, 8.5], ["RX 6800 XT", 300, 8], ["RX 6800", 250, 7], ["RX 6750 XT", 250, 6],
  ["RX 6700 XT", 230, 5.5], ["RX 6700", 175, 5], ["RX 6650 XT", 180, 4.5], ["RX 6600 XT", 160, 4], ["RX 6600", 132, 3.5],
  ["RX 6500 XT", 107, 1.5], ["RX 6400", 53, 1],
  ["RX 5700 XT", 225, 4], ["RX 5700", 180, 3.5], ["RX 5600 XT", 150, 3], ["RX 5500 XT", 130, 2],
  ["RX 590", 225, 2.5], ["RX 580", 185, 2], ["RX 570", 150, 1.5],
  ["Arc B580", 190, 5], ["Arc B570", 150, 4], ["Arc A770", 225, 4.5], ["Arc A750", 225, 4], ["Arc A580", 185, 3.5],
];
// Longest names first, so "RTX 4070 Ti Super" is tried before "RTX 4070".
const GPU_TABLE = [...GPU_LIST].sort((a, b) => b[0].length - a[0].length).map(([chipset, w, score]) => [
  new RegExp("\\b" + chipset.replace(/\s+/g, "\\s*") + "(?![0-9a-z])", "i"), chipset, w, score]);

function parseGpu(title) {
  for (const [re, chipset, boardPowerW, gamingScore] of GPU_TABLE) {
    if (re.test(title)) {
      const vram = title.match(/(\d{1,2})\s*GB/i);
      const length = title.match(/(\d{3})\s*mm/i);
      return { chipset, boardPowerW, gamingScore, vramGB: vram ? Number(vram[1]) : null, lengthMm: length ? Number(length[1]) : null };
    }
  }
  return null;
}

// ---------- Memory ----------
function parseMemory(title) {
  const type = title.match(/\bDDR([345])\b/i);
  if (!type) return null;
  if (/SO-?DIMM|laptop|notebook/i.test(title)) return null; // laptop memory doesn't fit desktops
  let modules = 1, capacityGB = null;
  const kit = title.match(/(\d)\s*x\s*(\d{1,3})\s*GB/i) || title.match(/\((\d)\s*x\s*(\d{1,3})\s*G\)/i);
  if (kit) { modules = Number(kit[1]); capacityGB = modules * Number(kit[2]); }
  else {
    const cap = title.match(/(\d{1,3})\s*GB/i);
    if (cap) capacityGB = Number(cap[1]);
    const kitOf = title.match(/kit\s*of\s*(\d)|(\d)\s*-?\s*(?:stick|module|piece)s?|dual\s*channel\s*kit/i);
    if (kitOf) modules = Number(kitOf[1] || kitOf[2] || 2);
  }
  const speed = title.match(/DDR[345][-\s]?(\d{4,5})/i) || title.match(/(\d{4,5})\s*(?:MHz|MT\/s)/i);
  return { type: `DDR${type[1]}`, modules, capacityGB, speedMTs: speed ? Number(speed[1]) : null };
}

// ---------- Motherboards ----------
const CHIPSETS = [
  [/\b(A320|B350|X370|B450|X470|A520|B550|X570)/i, "AM4", "DDR4"],
  [/\b(H110|B150|H170|Z170|B250|H270|Z270)/i, "LGA1151", "DDR4"],
  [/\b(H310|B360|B365|H370|Z370|Z390)/i, "LGA1151v2", "DDR4"],
  [/\b(H410|B460|H470|Z490|H510|B560|H570|Z590)/i, "LGA1200", "DDR4"],
  [/\b(H81|B85|H87|H97|Z87|Z97)/i, "LGA1150", "DDR3"],
  [/\b(A620|B650E?|X670E?|B850|X870E?)/i, "AM5", "DDR5"],
  [/\b(H610|B660|H670|Z690|B760|Z790)/i, "LGA1700", null],
  [/\b(H810|B860|Z890)/i, "LGA1851", "DDR5"],
];
function parseMotherboard(title) {
  for (const [re, socket, mem] of CHIPSETS) {
    const m = title.match(re);
    if (!m) continue;
    const memoryType = mem || (/DDR4|\bD4\b/i.test(title) ? "DDR4" : "DDR5");
    let formFactor = "ATX";
    if (/mini[-\s]?itx|\bITX\b|-I\b/i.test(title)) formFactor = "Mini-ITX";
    else if (/micro[-\s]?atx|m-?atx|\b[ABHXZ]\d{2,3}E?M\b/i.test(title)) formFactor = "Micro-ATX";
    else if (/E-?ATX/i.test(title)) formFactor = "E-ATX";
    return { socket, chipset: m[1].toUpperCase(), formFactor, memoryType, memorySlots: formFactor === "Mini-ITX" ? 2 : 4, m2Slots: null };
  }
  return null;
}

// ---------- Power supplies ----------
function parsePsu(title) {
  const w = title.match(/(\d{3,4})\s*W(?:att)?\b/i);
  if (!w) return null;
  const eff = title.match(/80\s*\+?\s*(?:plus)?\s*(Bronze|Silver|Gold|Platinum|Titanium)/i);
  return { wattage: Number(w[1]), formFactor: /SFX-?L/i.test(title) ? "SFX-L" : /\bSFX\b/i.test(title) ? "SFX" : "ATX",
    efficiency: eff ? `80+ ${eff[1][0].toUpperCase()}${eff[1].slice(1).toLowerCase()}` : null };
}

// ---------- Storage ----------
function parseStorage(title) {
  // word boundaries so model codes like "SD8TB8U-256G" don't read as 8TB
  const tb = title.match(/(?<![\w.])(\d+(?:\.\d+)?)\s*TB\b/i), gb = title.match(/(?<![\w.])(\d{3,4})\s*GB\b/i);
  const capacityGB = tb ? Math.round(Number(tb[1]) * 1000) : gb ? Number(gb[1]) : null;
  if (!capacityGB) return null;
  if (/external|portable|usb/i.test(title)) return null;
  const iface = /M\.?2|NVMe|PCIe/i.test(title) ? "M.2" : /SATA|2\.5/i.test(title) ? "SATA" : null;
  return iface ? { interface: iface, capacityGB } : null;
}

// ---------- Cases and coolers: sizes aren't in titles, so only basic facts ----------
function parseCase(title) {
  let supportedFormFactors = ["ATX", "Micro-ATX", "Mini-ITX"];
  if (/mini[-\s]?itx|\bITX\b|SFF|small form/i.test(title) && !/\bATX\b(?!.*ITX)/i.test(title.replace(/mini[-\s]?itx|E-?ATX|m-?atx|micro[-\s]?atx/gi, ""))) supportedFormFactors = ["Mini-ITX"];
  else if (/micro[-\s]?atx|m-?atx/i.test(title) && !/\bATX\b/i.test(title.replace(/micro[-\s]?atx|m-?atx|mini[-\s]?itx|E-?ATX/gi, ""))) supportedFormFactors = ["Micro-ATX", "Mini-ITX"];
  if (/E-?ATX/i.test(title)) supportedFormFactors = ["E-ATX", ...supportedFormFactors];
  return { supportedFormFactors, maxGpuLengthMm: null, maxCoolerHeightMm: null, psuFormFactors: supportedFormFactors.length === 1 ? ["SFX"] : ["ATX"] };
}
function parseCooler(title) {
  const sockets = [];
  if (/AM4/i.test(title)) sockets.push("AM4");
  if (/AM5/i.test(title)) sockets.push("AM5");
  if (/1700/.test(title)) sockets.push("LGA1700");
  if (/1851/.test(title)) sockets.push("LGA1851");
  const h = title.match(/(\d{2,3})\s*mm\s*(?:tall|height)/i);
  const liquid = /AIO|liquid|water/i.test(title);
  const rad = liquid ? title.match(/\b(120|140|240|280|360|420)\s*(?:mm)?\b/) : null;
  return { type: liquid ? "liquid" : "air", heightMm: liquid ? null : h ? Number(h[1]) : null, radiatorMm: rad ? Number(rad[1]) : null,
    sockets: sockets.length ? sockets : null, maxTdpW: null };
}

const PARSERS = { cpus: parseCpu, gpus: parseGpu, memory: parseMemory, motherboards: parseMotherboard,
  psus: parsePsu, storage: parseStorage, cases: parseCase, coolers: parseCooler };

// Guess the category from the shop's category name or the title.
function guessCategory(shopCategory, title) {
  const t = `${shopCategory} | ${title}`;
  if (/laptop|notebook|prebuilt|gaming pc\b|desktop pc|monitor|keyboard|mouse|headset|cable|adapter|bracket|riser|thermal paste/i.test(t)) return null;
  if (/graphics|video card|\bGPU\b/i.test(t) || /\b(RTX|GTX)\s*\d{4}|\bRX\s*[5-9]\d{3}|Arc\s*B5/i.test(title)) return "gpus";
  if (/processor|\bCPU\b(?!\s*cool)/i.test(t) && !/cooler|fan/i.test(t)) return "cpus";
  if (/motherboard/i.test(t)) return "motherboards";
  if (/memory|\bRAM\b|DIMM/i.test(t) && /DDR/i.test(title)) return "memory";
  if (/power suppl|\bPSU\b/i.test(t)) return "psus";
  if (/cooler|cooling|heatsink|\bAIO\b/i.test(t)) return "coolers";
  if (/\bcase\b|chassis|tower/i.test(t)) return "cases";
  if (/\bSSD\b|solid state|NVMe|hard drive|storage/i.test(t)) return "storage";
  return null;
}

const GPU_NAMES = GPU_LIST.map((g) => g[0]);

module.exports = { GPU_NAMES, parseCpu, parseGpu, parseMemory, parseMotherboard, parsePsu, parseStorage, parseCase, parseCooler,
  PARSERS, guessCategory, slug, norm, CPU_TABLE };
