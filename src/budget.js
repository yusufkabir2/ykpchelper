// Picks the best gaming build that fits a budget and passes every compatibility check.
// condition: "new", "used" or "cheapest" (whichever of new/used is cheaper for each part).
(function (root) {
  const checkBuild = typeof require !== "undefined" ? require("./compatibility").checkBuild : root.Compatibility.checkBuild;

  // Used prices are a range ({ low, high }) because every listing is different.
  // For totals and budget picking we use the middle of the range as a typical price.
  function typicalUsed(used) {
    if (used == null) return null;
    return typeof used === "number" ? used : Math.round((used.low + used.high) / 2);
  }

  function priceOf(prices, part, condition) {
    const raw = prices[part.id];
    if (!raw) return null;
    const p = { new: raw.new, used: typicalUsed(raw.used) };
    if (condition === "cheapest") {
      const options = [["new", p.new], ["used", p.used]].filter(([, v]) => v != null).sort((a, b) => a[1] - b[1]);
      return options.length ? { condition: options[0][0], price: options[0][1] } : null;
    }
    return p[condition] != null ? { condition, price: p[condition] } : null;
  }

  function pickBuild(db, prices, budget, condition = "cheapest") {
    const priced = (category) =>
      db[category].map((part) => ({ part, ...priceOf(prices, part, condition) })).filter((x) => x.price != null);

    // With thousands of parts we can't try every combination, so first shortlist:
    // CPUs and GPUs: only ones where nothing cheaper is at least as fast.
    // Everything else: the cheapest few of each kind that matters for compatibility.
    const fastest = (list) => {
      const sorted = [...list].sort((a, b) => a.price - b.price);
      const out = []; let bestScore = -Infinity;
      for (const x of sorted) if ((x.part.gamingScore ?? 0) > bestScore) { out.push(x); bestScore = x.part.gamingScore ?? 0; }
      return out;
    };
    const cheapestPer = (list, keyFn, n = 2) => {
      const groups = new Map();
      for (const x of [...list].sort((a, b) => a.price - b.price)) {
        const k = keyFn(x.part);
        if (!groups.has(k)) groups.set(k, []);
        if (groups.get(k).length < n) groups.get(k).push(x);
      }
      return [...groups.values()].flat();
    };
    const cpus = fastest(priced("cpus"));
    const gpus = fastest(priced("gpus"));
    const boards = cheapestPer(priced("motherboards"), (p) => `${p.socket}|${p.memoryType}|${p.chipset || ""}|${p.formFactor}`, 1);
    const mems = cheapestPer(priced("memory"), (p) => `${p.type}|${p.capacityGB >= 32 ? "32+" : "16"}`, 2);
    const psus = cheapestPer(priced("psus"), (p) => `${Math.ceil(p.wattage / 100)}|${p.formFactor}`, 1);
    const cases = cheapestPer(priced("cases"), (p) => p.supportedFormFactors.join(","), 2);
    const coolers = cheapestPer(priced("coolers"), (p) => (p.sockets || []).join(","), 2);
    const storage = priced("storage").filter((x) => x.part.capacityGB >= 500).sort((a, b) => a.price - b.price).slice(0, 1);
    if (!cpus.length || !boards.length || !mems.length || !gpus.length || !psus.length || !cases.length || !storage.length) return null;

    let best = null;
    for (const cpu of cpus) for (const mb of boards) {
      if (cpu.part.socket !== mb.part.socket) continue;
      for (const mem of mems) {
        if (mem.part.type !== mb.part.memoryType) continue;
        const coreCost = cpu.price + mb.price + mem.price + storage[0].price;
        if (coreCost > budget) continue;
        const coolerOptions = cpu.part.includesCooler ? [null, ...coolers] : coolers;
        for (const gpu of gpus) {
          const score = (cpu.part.gamingScore ?? 0) + 2 * (gpu.part.gamingScore ?? 0) + (mem.part.capacityGB >= 32 ? 1 : 0);
          if (best && score < best.score) continue;
          for (const psu of psus) for (const pcCase of cases) for (const cooler of coolerOptions) {
            const chosen = [cpu, mb, mem, gpu, psu, pcCase, cooler, storage[0]].filter(Boolean);
            const total = chosen.reduce((s, x) => s + x.price, 0);
            if (total > budget) continue;
            if (best && score === best.score && total >= best.total) continue;
            const build = {
              cpu: cpu.part, motherboard: mb.part, memory: [mem.part], gpu: gpu.part,
              psu: psu.part, case: pcCase.part, cooler: cooler?.part, storage: [storage[0].part],
            };
            const result = checkBuild(build);
            if (result.issues.some((i) => i.severity !== "info")) continue;
            best = {
              score, total,
              ids: { cpu: cpu.part.id, motherboard: mb.part.id, memory: [mem.part.id], gpu: gpu.part.id,
                psu: psu.part.id, case: pcCase.part.id, cooler: cooler?.part.id, storage: [storage[0].part.id] },
              conditions: Object.fromEntries(chosen.map((x) => [x.part.id, x.condition])),
            };
          }
        }
      }
    }
    return best;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { pickBuild, priceOf, typicalUsed };
  else root.Budget = { pickBuild, priceOf, typicalUsed };
})(typeof window !== "undefined" ? window : globalThis);
