// Groups listings (mostly used eBay listings) into parts, and works out a typical price range.
// Used parts are grouped loosely on purpose: someone buying a used RTX 3070 cares about the
// chip, not which brand made the card, so "RTX 3070 (any brand)" is one part with many listings.
const S = require("./specs");

const JUNK = /faulty|broken|for parts|spares|not working|untested|box only|empty box|\bbox\b only|read desc|damaged|bent pin|\bbundle\b|gaming pc|laptop|backplate only|cooler only|fan only|waterblock|water block|heatsink only|\bshroud\b|\bbracket\b/i;

// Returns { category, key, name, specs } for a listing title, or null if we can't use it.
function keyFor(category, title) {
  if (JUNK.test(title)) return null;
  switch (category) {
    case "cpus": {
      const c = S.parseCpu(title);
      return c && { key: c.id, name: c.name, specs: c };
    }
    case "gpus": {
      const g = S.parseGpu(title);
      return g && { key: "gpu-" + S.slug(g.chipset), name: `${g.chipset} (any brand)`,
        specs: { chipset: g.chipset, boardPowerW: g.boardPowerW, gamingScore: g.gamingScore, vramGB: null, lengthMm: null } };
    }
    case "memory": {
      const m = S.parseMemory(title);
      if (!m || !m.capacityGB) return null;
      const per = m.capacityGB / m.modules;
      const speed = m.speedMTs ? ` ${m.speedMTs}` : "";
      return { key: S.slug(`${m.type} ${m.capacityGB}gb ${m.modules}x${per}${speed}`),
        name: `${m.type} ${m.capacityGB}GB (${m.modules}x${per}GB)${speed} (any brand)`, specs: m };
    }
    case "motherboards": {
      const b = S.parseMotherboard(title);
      return b && { key: S.slug(`${b.chipset} ${b.formFactor} ${b.memoryType}`),
        name: `${b.chipset} ${b.formFactor} board, ${b.memoryType} (any brand)`, specs: b };
    }
    case "psus": {
      const p = S.parsePsu(title);
      if (!p || p.wattage < 300 || p.wattage > 2000) return null;
      const eff = p.efficiency ? ` ${p.efficiency}` : "";
      return { key: S.slug(`psu ${p.wattage} ${p.formFactor} ${p.efficiency || ""}`),
        name: `${p.wattage}W${eff} ${p.formFactor} power supply (any brand)`, specs: p };
    }
    case "storage": {
      const d = S.parseStorage(title);
      if (!d) return null;
      const size = d.capacityGB >= 1000 ? `${d.capacityGB / 1000}TB` : `${d.capacityGB}GB`;
      return { key: S.slug(`${d.interface} ${size}`), name: `${size} ${d.interface === "M.2" ? "NVMe M.2" : "SATA"} SSD (any brand)`, specs: d };
    }
    default:
      return null;
  }
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// Typical range = middle half of listings (25th to 75th percentile), so one silly
// £1 auction or £5,000 listing doesn't skew it.
function priceStats(listings) {
  const totals = listings.map((l) => l.price + (l.shipping || 0)).sort((a, b) => a - b);
  if (!totals.length) return null;
  const median = percentile(totals, 0.5);
  // drop listings wildly below the median (often parts-only or scams)
  const sane = totals.filter((t) => t >= median * 0.35 && t <= median * 3);
  return {
    low: Math.round(percentile(sane, 0.25)), high: Math.round(percentile(sane, 0.75)),
    median: Math.round(percentile(sane, 0.5)), count: sane.length,
  };
}

function groupListings(category, listings) {
  const groups = new Map();
  for (const l of listings) {
    const k = keyFor(category, l.title);
    if (!k) continue;
    if (!groups.has(k.key)) groups.set(k.key, { ...k, listings: [] });
    groups.get(k.key).listings.push(l);
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.listings.length < 2) continue; // one listing isn't a price range
    const stats = priceStats(g.listings);
    const cheapest = [...g.listings].sort((a, b) => (a.price + (a.shipping || 0)) - (b.price + (b.shipping || 0)))
      .filter((l) => l.price + (l.shipping || 0) >= stats.low * 0.6).slice(0, 5)
      .map(({ title, price, shipping, url, source, image }) => ({ title, price: Math.round((price + (shipping || 0)) * 100) / 100, url, source, image: image || null }));
    out.push({ key: g.key, name: g.name, specs: g.specs, stats, listings: cheapest, image: cheapest.find((l) => l.image)?.image || null });
  }
  return out;
}

module.exports = { keyFor, priceStats, groupListings, JUNK };
