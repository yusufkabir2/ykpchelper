// PC Builder front end. Plain JavaScript, no framework.
(async function () {
  const D = window.PC_DATA || { catalog: await (await fetch("data/catalog.json")).json(), templates: await (await fetch("data/templates.json")).json() };
  const { catalog, templates } = D;
  const parts = catalog.parts;
  const usedInfo = catalog.used || {};
  const { checkBuild } = window.Compatibility;
  const { pickBuild, typicalUsed } = window.Budget;

  // ---------- Data helpers ----------
  const aliases = {};
  for (const list of Object.values(parts)) for (const p of list) for (const a of p.aliases || []) aliases[a] = p.id;
  const resolve = (id) => (id && aliases[id]) || id;

  // prices[id] = { new: cheapest in-stock shop price, used: { low, high } typical range }
  const prices = {};
  for (const list of Object.values(parts)) for (const p of list) {
    const u = usedInfo[p.usedKey];
    if (p.newPrice != null || u) prices[p.id] = { new: p.newPrice ?? null, used: u ? { low: u.low, high: u.high, count: u.count } : null };
  }

  const CATEGORIES = [
    { key: "cpu", data: "cpus", label: "CPU", help: "The brain of the PC",
      specs: (p) => [p.socket, p.cores && `${p.cores} cores`, p.tdpW && `${p.tdpW}W`, p.memoryTypes?.join("/"), p.integratedGraphics && "built-in graphics", p.includesCooler && "cooler in box"],
      fields: { socket: "Socket", cores: "Cores", tdpW: "TDP (W)", peakPowerW: "Peak power (W)", memoryTypes: "Memory type", integratedGraphics: "Built-in graphics", includesCooler: "Cooler in box" } },
    { key: "motherboard", data: "motherboards", label: "Motherboard", help: "Connects everything together",
      specs: (p) => [p.socket, p.chipset, p.formFactor, p.memoryType, p.memorySlots && `${p.memorySlots} RAM slots`, p.m2Slots && `${p.m2Slots} M.2`],
      fields: { socket: "Socket", formFactor: "Size", memoryType: "Memory type", memorySlots: "RAM slots", m2Slots: "M.2 slots" } },
    { key: "memory", data: "memory", label: "Memory (RAM)", help: "16GB+ for gaming",
      specs: (p) => [p.type, p.capacityGB && `${p.capacityGB}GB (${p.modules} sticks)`, p.speedMTs && `${p.speedMTs} MT/s`],
      fields: { type: "Type", capacityGB: "Capacity (GB)", modules: "Number of sticks", speedMTs: "Speed" } },
    { key: "gpu", data: "gpus", label: "Graphics card", help: "Runs your games and monitor",
      specs: (p) => [p.chipset, p.vramGB && `${p.vramGB}GB`, p.lengthMm && `${p.lengthMm}mm long`, p.boardPowerW && `${p.boardPowerW}W`],
      fields: { lengthMm: "Length (mm)", boardPowerW: "Power (W)", vramGB: "VRAM (GB)" } },
    { key: "cooler", data: "coolers", label: "CPU cooler", help: "Keeps the CPU from overheating",
      specs: (p) => [p.type === "liquid" ? `liquid, ${p.radiatorMm ?? "?"}mm radiator` : p.heightMm && `${p.heightMm}mm tall`, p.sockets && `fits ${p.sockets.join(", ")}`, p.maxTdpW && `up to ${p.maxTdpW}W`],
      fields: { heightMm: "Height (mm)", radiatorMm: "Radiator size (mm)", sockets: "Sockets", maxTdpW: "Cooling capacity (W)" } },
    { key: "storage", data: "storage", label: "Storage (SSD)", help: "Where your games and files live",
      specs: (p) => [p.interface, p.capacityGB && (p.capacityGB >= 1000 ? p.capacityGB / 1000 + "TB" : p.capacityGB + "GB")],
      fields: { interface: "Connection", capacityGB: "Capacity (GB)" } },
    { key: "psu", data: "psus", label: "Power supply", help: "Powers every part",
      specs: (p) => [p.wattage && `${p.wattage}W`, p.formFactor, p.efficiency],
      fields: { wattage: "Wattage", formFactor: "Size", efficiency: "Efficiency" } },
    { key: "case", data: "cases", label: "Case", help: "Holds it all",
      specs: (p) => [p.supportedFormFactors && `fits ${p.supportedFormFactors.join(", ")}`, p.maxGpuLengthMm && `GPU up to ${p.maxGpuLengthMm}mm`, p.maxCoolerHeightMm && `cooler up to ${p.maxCoolerHeightMm}mm`, p.radiatorSizes && (p.radiatorSizes.length ? `radiators ${p.radiatorSizes.join("/")}mm` : "no radiators")],
      fields: { supportedFormFactors: "Motherboard sizes", maxGpuLengthMm: "Max GPU length (mm)", maxCoolerHeightMm: "Max cooler height (mm)", psuFormFactors: "PSU size", radiatorSizes: "Radiator sizes (mm)" } },
  ];
  // Beginner help for each part. Kept short: what it does, what to check, how much of the budget.
  const GUIDES = {
    cpu: { what: "The processor runs everything: games, Windows, apps. For gaming it matters less than the graphics card.",
      check: ["Socket (like AM5 or LGA1700) must match the motherboard. We check this for you.", "\"X3D\" AMD chips are the best for gaming.", "Intel CPUs ending in F and some AMD ones have no built-in graphics, so you need a graphics card."],
      spend: "Usually about 15–20% of a gaming budget." },
    motherboard: { what: "The board everything plugs into. It decides which CPUs, memory and size of case you can use.",
      check: ["Same socket as your CPU.", "Size: ATX is full size, Micro-ATX is smaller, Mini-ITX is tiny and needs a small-case-friendly build.", "DDR4 or DDR5 memory. Boards only take one type."],
      spend: "A basic board is fine for most people. Expensive boards rarely make games faster." },
    memory: { what: "RAM is short-term memory. Too little makes games stutter.",
      check: ["16GB is the minimum for gaming, 32GB is comfortable.", "Buy one kit of 2 sticks rather than mixing kits.", "DDR4 or DDR5 must match the motherboard."],
      spend: "RAM prices are very high right now, so 16GB plus an upgrade later is a sensible way to save." },
    gpu: { what: "The graphics card draws your games. It's the biggest factor in gaming performance.",
      check: ["More VRAM (8GB, 12GB, 16GB) helps at higher resolutions.", "Check the length fits your case.", "Bigger cards need bigger power supplies. Watch the power bar."],
      spend: "Usually 35–45% of a gaming budget. Used cards are often great value." },
    cooler: { what: "Keeps the CPU from overheating. Some CPUs come with one in the box.",
      check: ["Must support your CPU's socket.", "Tall air coolers need a case with enough room.", "Powerful CPUs (like X3D or K chips) need a decent cooler.", "Liquid coolers (AIOs) need a radiator spot in the case. We check the size for you."],
      spend: "A good air cooler costs £25–£40 and is enough for most builds." },
    storage: { what: "Where Windows, games and files live. SSDs are much faster than old hard drives.",
      check: ["NVMe M.2 drives are fastest and plug straight into the motherboard.", "1TB is a good start; modern games are big.", "SATA SSDs are fine for extra space."],
      spend: "Better bought new: used SSDs wear out over time." },
    psu: { what: "The power supply powers every part. A bad one can damage your PC.",
      check: ["Enough watts for your build. We show a recommendation.", "80+ Bronze or better; Gold is a great choice.", "Most cases take ATX size; small cases may need SFX."],
      spend: "Don't go cheap here, and buy new if you can." },
    case: { what: "The box that holds everything. Mostly about size, airflow and looks.",
      check: ["Must fit your motherboard size.", "Check the max graphics card length and cooler height.", "Mesh fronts keep things cooler and quieter."],
      spend: "A £50–£90 case with good airflow is plenty. Used cases are cheap and low risk." },
  };
  let openGuide = null;

  // Simple line drawings of each part, shown when there's no product photo yet.
  // Lucide icons (site/icons.js). icon("cpu") returns an inline SVG element.
  const ICONS = window.ICONS || {};
  function icon(name, cls = "ic") {
    const span = document.createElement("span");
    span.className = cls;
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
    return span;
  }
  function partVisual(catKey, part, size = "md") {
    const box = el("span", `pv pv-${size}${part ? "" : " pv-empty"}`);
    const showIcon = () => { box.innerHTML = ""; box.appendChild(icon(catKey, "pv-ic")); };
    if (part?.image) {
      const img = el("img");
      img.src = part.image; img.alt = part.name; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
      img.addEventListener("error", showIcon);
      box.appendChild(img);
    } else showIcon();
    return box;
  }

  const RISKIER_USED = { psu: "power supplies", storage: "SSDs" };
  const EXAMPLES = { cpu: "9800X3D", gpu: "RTX 3070", memory: "DDR5 32GB", motherboard: "B650", psu: "850W", storage: "2TB", case: "ATX", cooler: "Noctua" };
  const specText = (cat, p) => cat.specs(p).filter(Boolean).join(" · ");

  const store = {
    get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not saved */ } },
  };
  const state = store.get("pcb-build", null) || { ids: {}, conditions: {} };
  for (const k of Object.keys(state.ids)) state.ids[k] = resolve(state.ids[k]);
  let openPicker = null;
  let justPicked = null; // row to highlight after choosing a part
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // AutoAnimate (vendor/auto-animate.min.mjs) smoothly animates children being added, removed or moved.
  function animateList(node) {
    if (reduceMotion) return;
    const go = () => window.autoAnimate(node, { duration: 220, easing: "ease-out" });
    if (window.autoAnimate) go(); else document.addEventListener("autoanimate-ready", go, { once: true });
  }
  // Keyed update: keeps existing elements (so they can animate), adds new ones, removes old ones.
  function syncList(list, items, keyOf, make) {
    const old = new Map([...list.children].map((c) => [c.dataset.key, c]));
    const keep = new Set();
    let prev = null;
    for (const item of items) {
      const key = keyOf(item);
      keep.add(key);
      let node = old.get(key);
      if (!node) { node = make(item); node.dataset.key = key; }
      const want = prev ? prev.nextSibling : list.firstChild;
      if (node !== want) list.insertBefore(node, want);
      prev = node;
    }
    for (const [key, node] of old) if (!keep.has(key)) node.remove();
  }

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const withIcon = (btn, name) => { btn.prepend(icon(name)); return btn; };
  const gbp = (n) => "£" + Math.round(n).toLocaleString("en-GB");
  const byId = {};
  for (const cat of CATEGORIES) byId[cat.key] = new Map(parts[cat.data].map((p) => [p.id, p]));
  const partOf = (key, id) => byId[key].get(id);
  for (const k of Object.keys(state.ids)) if (state.ids[k] && !partOf(k, state.ids[k])) state.ids[k] = undefined;

  const priceFor = (id, c) => { if (c === "owned") return 0; const p = prices[id]; if (!p) return null; return c === "new" ? p.new : typicalUsed(p.used); };
  const usedLow = (id) => prices[id]?.used?.low ?? null;
  const usedHigh = (id) => prices[id]?.used?.high ?? null;
  // Used prices are a range, never one fixed price. With one listing (or all listings the same) say so plainly.
  const usedRange = (id) => { const u = prices[id]?.used; if (!u || u.low == null) return null;
    if (u.count === 1) return `${gbp(u.low)} (1 listing)`;
    return u.low === u.high ? `about ${gbp(u.low)}` : `${gbp(u.low)}–${gbp(u.high)}`; };
  const usedLabel = (id) => { const u = prices[id]?.used; if (!u || u.low == null) return null;
    return u.count === 1 ? `1 used listing · ${gbp(u.low)}` : `${usedRange(id)} used`; };

  function toBuild(ids) {
    const get = (key) => (ids[key] ? partOf(key, ids[key]) : undefined);
    return { cpu: get("cpu"), motherboard: get("motherboard"), gpu: get("gpu"), psu: get("psu"), case: get("case"), cooler: get("cooler"),
      memory: get("memory") ? [get("memory")] : [], storage: get("storage") ? [get("storage")] : [] };
  }
  function conditionFor(key, id) {
    const chosen = state.conditions[key];
    if (chosen && priceFor(id, chosen) != null) return chosen;
    if (priceFor(id, "new") != null) return "new";
    return priceFor(id, "used") != null ? "used" : null;
  }
  // Errors that just mean "you still need another part" don't count against a part in the picker.
  const NEEDS_MORE = new Set(["no-cooler", "no-display-output"]);
  const errorCount = (ids) => checkBuild(toBuild(ids)).issues.filter((i) => i.severity === "error" && !NEEDS_MORE.has(i.rule)).length;
  const save = () => store.set("pcb-build", state);

  // ---------- Live price banner ----------
  const live = catalog.live || {};
  const banner = $("live");
  if (live.ebay || live.shops) {
    const when = new Date(catalog.updatedAt);
    banner.textContent = `Live prices from ${[live.shops && "UK shops", live.ebay && "eBay"].filter(Boolean).join(" and ")}, updated ${when.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.`;
  } else {
    banner.textContent = "Live prices switch on once the eBay and UK shop feeds are connected. For now you can search every part and check compatibility.";
    banner.classList.add("off");
  }

  // ---------- Part picker (search) ----------
  function renderPicker(cat, container) {
    const box = el("div", "picker");
    const search = el("input");
    search.type = "search";
    search.placeholder = `Search ${parts[cat.data].length} parts, e.g. ${EXAMPLES[cat.key]}`;
    const opts = el("div", "picker-opts");
    const fitLabel = el("label"); const fitOnly = el("input"); fitOnly.type = "checkbox"; fitOnly.checked = true;
    fitLabel.append(fitOnly, " Only parts that fit my build");
    const pricedLabel = el("label"); const pricedOnly = el("input"); pricedOnly.type = "checkbox";
    pricedOnly.checked = !!(live.ebay || live.shops);
    pricedLabel.append(pricedOnly, " Only parts with a price");
    const sort = el("select");
    for (const [v, t] of [["relevance", "Best match"], ["cheapest", "Cheapest first"], ["fastest", "Fastest first"], ["az", "A to Z"]]) sort.add(new Option(t, v));
    opts.append(fitLabel, pricedLabel, sort);
    const list = el("ul", "results");
    animateList(list);
    const count = el("p", "muted");
    const searchWrap = el("div", "search-wrap");
    searchWrap.append(icon("search"), search);
    box.append(searchWrap, opts, count, list);
    container.appendChild(box);

    const without = { ...state.ids, [cat.key]: undefined };
    const baseErrors = errorCount(without);
    const fitCache = new Map();
    const fits = (p) => { if (!fitCache.has(p.id)) fitCache.set(p.id, errorCount({ ...without, [cat.key]: p.id }) <= baseErrors); return fitCache.get(p.id); };
    const cheapest = (p) => Math.min(priceFor(p.id, "new") ?? Infinity, usedLow(p.id) ?? Infinity);

    function draw() {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let results = parts[cat.data].filter((p) => {
        const hay = `${p.name} ${specText(cat, p)}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      if (pricedOnly.checked) results = results.filter((p) => cheapest(p) < Infinity);
      if (fitOnly.checked) results = results.filter(fits);
      const s = sort.value;
      if (s === "cheapest") results.sort((a, b) => cheapest(a) - cheapest(b));
      else if (s === "fastest") results.sort((a, b) => (b.gamingScore ?? -1) - (a.gamingScore ?? -1) || cheapest(a) - cheapest(b));
      else if (s === "az") results.sort((a, b) => a.name.localeCompare(b.name));
      else results.sort((a, b) => (cheapest(a) < Infinity ? 0 : 1) - (cheapest(b) < Infinity ? 0 : 1) || a.name.localeCompare(b.name));
      count.textContent = `${results.length} match${results.length === 1 ? "" : "es"}${results.length > 60 ? ", showing the first 60" : ""}`;
      if (!results.length && (pricedOnly.checked || fitOnly.checked)) count.textContent += ". Try unticking the boxes above to see more.";
      const fitNow = new Map(results.slice(0, 60).map((p) => [p.id, fits(p)]));
      syncList(list, results.slice(0, 60), (p) => p.id + (fitNow.get(p.id) ? "" : "!"), (p) => {
        const li = el("li");
        const btn = el("button", "result");
        const left = el("span", "r-main");
        left.append(el("strong", null, p.name), el("small", null, specText(cat, p)));
        const right = el("span", "r-price");
        const n = priceFor(p.id, "new"), u = usedRange(p.id);
        right.append(el("span", null, n != null ? `${gbp(n)} new` : "–"), el("small", null, u ? usedLabel(p.id) : "no used price yet"));
        if (!fitNow.get(p.id)) left.append(el("em", "nofit", "✖ Won't fit your build"));
        btn.append(partVisual(cat.key, p, "sm"), left, right);
        btn.addEventListener("click", () => { state.ids[cat.key] = p.id; if (state.conditions[cat.key] === "owned") delete state.conditions[cat.key]; openPicker = null; justPicked = cat.key; update(); });
        li.appendChild(btn);
        return li;
      });
    }
    for (const c of [search, fitOnly, pricedOnly, sort]) c.addEventListener("input", draw);
    draw();
    setTimeout(() => search.focus(), 0);
  }

  // Which parts each compatibility rule is about, so every row can show its own status.
  const RULE_CATS = {
    "cpu-socket": ["cpu", "motherboard"], "memory-type": ["memory", "motherboard"], "cpu-memory-type": ["cpu", "memory"],
    "memory-slots": ["memory", "motherboard"], "mixed-memory-kits": ["memory"], "case-motherboard-size": ["motherboard", "case"],
    "bios-update": ["motherboard", "cpu"], "chipset-generation": ["motherboard", "cpu"], "radiator-fit": ["cooler", "case"],
    "gpu-length": ["gpu", "case"], "cooler-socket": ["cooler", "cpu"], "cooler-height": ["cooler", "case"], "cooler-capacity": ["cooler"],
    "psu-too-small": ["psu"], "psu-low-headroom": ["psu"], "psu-size": ["psu", "case"], "m2-slots": ["storage", "motherboard"],
    "maybe-no-cooler": ["cpu"], "cpu-bottleneck": ["cpu", "gpu"], "low-vram": ["gpu"], "low-ram": ["memory"],
  };
  // The part to swap when a rule fails (the one that's usually easiest or cheapest to change).
  const FIX_CAT = {
    "cpu-socket": "motherboard", "memory-type": "memory", "cpu-memory-type": "memory", "memory-slots": "memory",
    "case-motherboard-size": "case", "chipset-generation": "motherboard", "radiator-fit": "cooler", "gpu-length": "case",
    "cooler-socket": "cooler", "cooler-height": "cooler", "psu-too-small": "psu", "psu-low-headroom": "psu", "psu-size": "psu",
    "m2-slots": "storage", "no-cooler": "cooler", "no-display-output": "gpu", "cooler-capacity": "cooler",
  };
  // Specs each kind of part needs before we can fully vouch for it. Missing ones mean "needs verification".
  const KEY_SPECS = {
    cpu: ["socket", "memoryTypes", "tdpW"], motherboard: ["socket", "formFactor", "memoryType", "memorySlots", "m2Slots"],
    memory: ["type", "modules", "capacityGB"], gpu: ["lengthMm", "boardPowerW"], cooler: ["sockets", "maxTdpW"],
    storage: ["interface"], psu: ["wattage", "formFactor"], case: ["supportedFormFactors", "maxGpuLengthMm", "maxCoolerHeightMm", "psuFormFactors"],
  };
  const missingSpecs = (key, part) => (KEY_SPECS[key] || []).filter((f) => part[f] == null);
  function rowStatus(key, part, issues) {
    if (!part) return null;
    const mine = issues.filter((i) => (RULE_CATS[i.rule] || []).includes(key) || (i.rule === "no-cooler" && key === "cpu") || (i.rule === "no-display-output" && key === "cpu"));
    if (mine.some((i) => i.severity === "error")) return { cls: "bad", text: "Won't work", icon: "error" };
    if (mine.some((i) => i.severity === "warning")) return { cls: "warn", text: "Check this", icon: "warning" };
    const miss = missingSpecs(key, part);
    if (miss.length) return { cls: "verify", text: "Needs verification", icon: "info", title: `We don't have: ${miss.join(", ")}. Check the product page.` };
    return { cls: "ok", text: "Compatible", icon: "ok" };
  }
  // Up to n parts that would clear an error, best first.
  function alternativesFor(rule, n = 3) {
    const key = FIX_CAT[rule];
    if (!key) return [];
    const cat = CATEGORIES.find((c) => c.key === key);
    const current = state.ids[key] && partOf(key, state.ids[key]);
    const ruleHits = (ids) => checkBuild(toBuild(ids)).issues.filter((i) => i.rule === rule && i.severity !== "info").length;
    const now = errorCount(state.ids);
    const target = current?.gamingScore ?? current?.wattage ?? null;
    const cheapest = (p) => Math.min(priceFor(p.id, "new") ?? Infinity, usedLow(p.id) ?? Infinity);
    return parts[cat.data]
      .filter((p) => p.id !== current?.id)
      .map((p) => { const ids = { ...state.ids, [key]: p.id }; return { p, hits: ruleHits(ids), errs: errorCount(ids) }; })
      .filter((x) => x.hits === 0 && x.errs < Math.max(now, 1) + (current ? 0 : 1))
      .sort((a, b) => a.errs - b.errs || cheapest(a.p) - cheapest(b.p)
        || (target != null ? Math.abs((a.p.gamingScore ?? a.p.wattage ?? 0) - target) - Math.abs((b.p.gamingScore ?? b.p.wattage ?? 0) - target) : 0)
        || (a.p.kind === "generic") - (b.p.kind === "generic"))
      .slice(0, n).map((x) => ({ key, part: x.p }));
  }

  // ---------- Builder rows ----------
  function renderRows(result) {
    const rows = $("rows");
    rows.innerHTML = "";
    for (const cat of CATEGORIES) {
      const row = el("div", "row"); row.dataset.cat = cat.key;
      const part = state.ids[cat.key] && partOf(cat.key, state.ids[cat.key]);
      const st = rowStatus(cat.key, part, [...result.issues, ...pairingIssues()]);
      if (st?.cls === "bad") row.classList.add("has-error");
      if (justPicked === cat.key) row.classList.add("picked");

      if (!part) row.classList.add("empty");
      const label = el("div", "row-label");
      label.append(el("strong", null, cat.label), el("small", null, cat.help));
      const helpBtn = withIcon(el("button", "link help-btn", openGuide === cat.key ? "Hide help" : "What is this?"), "info");
      helpBtn.addEventListener("click", () => { openGuide = openGuide === cat.key ? null : cat.key; update(); });
      label.appendChild(helpBtn);

      const middle = el("div", "row-main");
      middle.appendChild(label);
      row.appendChild(partVisual(cat.key, part));
      if (part) {
        const nameLine = el("div", "part-name", part.name);
        if (st) { const chip = el("span", `row-status ${st.cls}`, st.text); chip.prepend(icon(st.icon)); if (st.title) chip.title = st.title; nameLine.append(chip); }
        middle.append(nameLine);
        const specs = el("div", "specs");
        specs.appendChild(withTerms(specText(cat, part)));
        const report = el("button", "link report", "Report a wrong spec");
        report.addEventListener("click", () => openReport(cat, part));
        specs.appendChild(report);
        middle.appendChild(specs);
        middle.appendChild(renderOffers(part));
        if (conditionFor(cat.key, part.id) === "used" && USED_CAUTION[cat.key]) middle.append(el("p", "used-caution", USED_CAUTION[cat.key]));
      } else middle.append(el("div", "empty-note", "Nothing picked yet"));

      const actions = el("div", "row-actions");
      const choose = withIcon(el("button", "choose", part ? "Change" : "Choose"), part ? "change" : "search");
      choose.addEventListener("click", () => { openPicker = openPicker === cat.key ? null : cat.key; update(); });
      actions.appendChild(choose);
      if (part) {
        const remove = withIcon(el("button", "link", "Remove"), "remove");
        remove.addEventListener("click", () => { state.ids[cat.key] = undefined; update(); });
        actions.appendChild(remove);
      }

      const cond = el("div", "cond");
      for (const c of ["new", "used", "owned"]) {
        const b = el("button");
        b.dataset.c = c;
        const price = part ? priceFor(part.id, c) : null;
        b.disabled = !part || price == null;
        if (c === "owned") b.title = "You already have this part, so it costs nothing. We still check it fits.";
        b.append(c === "new" ? "New" : c === "used" ? "Used" : "I own it", el("small", null, price == null ? "–" : c === "new" ? gbp(price) : c === "used" ? usedRange(part.id) : "£0"));
        if (part && conditionFor(cat.key, part.id) === c) b.classList.add("on");
        b.addEventListener("click", () => { state.conditions[cat.key] = c; update(); });
        cond.appendChild(b);
      }
      const side = el("div", "row-side");
      if (part) side.append(cond);
      side.append(actions);
      row.append(middle, side);
      rows.appendChild(row);
      if (openGuide === cat.key) {
        const g = GUIDES[cat.key];
        const box = el("div", "guide");
        box.append(el("p", null, g.what));
        const ul = el("ul");
        for (const c of g.check) ul.append(el("li", null, c));
        box.append(el("strong", null, "What to check"), ul, el("p", "muted", g.spend));
        rows.appendChild(box);
      }
      if (openPicker === cat.key) renderPicker(cat, rows);
    }
  }

  function renderOffers(part) {
    const box = el("div", "offers");
    const shops = (part.offers || []).filter((o) => o.inStock).slice(0, 3);
    for (const o of shops) {
      const a = el("a", null, `${gbp(o.total)} at ${o.shop}`);
      a.href = o.url; a.target = "_blank"; a.rel = "noopener sponsored";
      box.appendChild(a);
    }
    const u = usedInfo[part.usedKey];
    if (u) {
      const d = el("details");
      d.append(el("summary", null, u.count === 1 ? `Used: 1 listing at ${gbp(u.low)}` : u.low === u.high ? `Used: about ${gbp(u.low)} (${u.count} listings)` : `Used: typically ${gbp(u.low)}–${gbp(u.high)} (${u.count} listings)`));
      const ul = el("ul");
      for (const l of u.listings) {
        const li = el("li"); const a = el("a", null, `${gbp(l.price)} · ${l.title}`);
        a.href = l.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); ul.appendChild(li);
      }
      d.appendChild(ul);
      box.appendChild(d);
    }
    if (!shops.length && !u) box.append(el("span", "muted", "No live price yet"));
    box.appendChild(amazonButton(part));
    box.appendChild(searchLinks(part));
    return box;
  }

  // Parts where buying used carries real risk. Shown when the person picks "Used" for that part.
  const USED_CAUTION = {
    psu: "Careful with used power supplies: they wear out with age, and a failing one can damage other parts. Buy one under 5 years old with warranty left, from a known brand, or buy new.",
    cooler: "Check with the seller that the mounting bracket for your CPU socket is included. Used coolers often come without the AM5/AM4 or Intel LGA1700/1851 bracket, and it won't fit without it.",
    storage: "Careful with used SSDs: they wear out the more they're written to, and could hold the last owner's data. Ask the seller for a health check (CrystalDiskInfo) showing 90%+ health, and keep important files backed up.",
  };

  // Search links for places without a price feed. Amazon links carry our Associates tag once we have one,
  // which is how we earn the sales Amazon requires before it gives live price access.
  const AMAZON_TAG = "ykpchelper-21"; // Amazon Associates UK tracking id
  // eBay affiliate (Partner Network / Ambassador) tracking for the UK site. campid is our campaign.
  const EBAY_AFF = "mkcid=1&mkrid=710-53481-19255-0&siteid=3&campid=5339280407&toolid=10001&mkevt=1";
  const SEARCH_SITES = [
    ["eBay", (q) => `https://www.ebay.co.uk/sch/i.html?_nkw=${q}&${EBAY_AFF}`],
    ["Amazon", (q) => `https://www.amazon.co.uk/s?k=${q}${AMAZON_TAG ? `&tag=${AMAZON_TAG}` : ""}`],
    ["FB Marketplace", (q) => `https://www.facebook.com/marketplace/search/?query=${q}`],
    ["Vinted", (q) => `https://www.vinted.co.uk/catalog?search_text=${q}`],
    ["Depop", (q) => `https://www.depop.com/search/?q=${q}`],
  ];
  // A clear Amazon button on every part. Amazon has no live prices for us until the Creators API,
  // so this opens Amazon's own search (with our Associates tag) where the buyer sees today's price.
  const amazonUrl = (part) => SEARCH_SITES.find(([n]) => n === "Amazon")[1](encodeURIComponent(part.name.replace(/\(any brand\)/i, "").trim()));
  function amazonButton(part) {
    const a = el("a", "amazon-btn", "Check price on Amazon");
    a.href = amazonUrl(part); a.target = "_blank"; a.rel = "noopener sponsored";
    return a;
  }
  function searchLinks(part) {
    const line = el("div", "search-links");
    line.append(el("span", "muted", "Search on"));
    const q = encodeURIComponent(part.name.replace(/\(any brand\)/i, "").trim());
    SEARCH_SITES.forEach(([name, url], i) => {
      const a = el("a", "chip", name);
      a.href = url(q); a.target = "_blank"; a.rel = "noopener sponsored";
      line.append(a);
    });
    return line;
  }

  // Counts the total up or down smoothly instead of jumping.
  let shown = { low: 0, high: 0 }, tweenId = 0;
  function tweenTotal(low, high) {
    const fmt = (a, b) => (Math.round(a) === Math.round(b) ? gbp(a) : `${gbp(a)}–${gbp(b)}`);
    const from = { ...shown }, id = ++tweenId, start = performance.now(), dur = reduceMotion ? 0 : 450;
    const step = (now) => {
      if (id !== tweenId) return;
      const t = dur ? Math.min(1, (now - start) / dur) : 1, e = 1 - (1 - t) ** 3;
      const a = from.low + (low - from.low) * e, b = from.high + (high - from.high) * e;
      $("total").textContent = fmt(a, b);
      $("mb-total").textContent = fmt(a, b);
      if (t < 1) requestAnimationFrame(step); else shown = { low, high };
    };
    requestAnimationFrame(step);
  }

  // ---------- "What can it run?" ----------
  // Rough tiers from the graphics card's gaming score. Deliberately plain: a guide, not a benchmark.
  const TIERS = [
    [2, "Esports and older games at 1080p"],
    [4, "1080p gaming, high settings"],
    [6, "1080p max settings, some 1440p"],
    [9, "1440p gaming, high settings"],
    [13, "1440p max settings, some 4K"],
    [18, "4K gaming, high settings"],
    [Infinity, "4K gaming, max settings"],
  ];
  function perfOf(b) {
    if (b.gpu?.gamingScore != null) {
      const i = TIERS.findIndex(([max]) => b.gpu.gamingScore <= max);
      return { level: i + 1, label: TIERS[i][1] };
    }
    if (!b.gpu && b.cpu?.integratedGraphics) return { level: 1, label: "Light games only, using the CPU's built-in graphics" };
    return null;
  }
  function renderPerf() {
    const box = $("perf");
    const p = perfOf(toBuild(state.ids));
    box.hidden = !p;
    if (!p) return;
    box.innerHTML = "";
    const meter = el("div", "perf-meter");
    for (let i = 1; i <= TIERS.length; i++) meter.append(el("span", i <= p.level ? "on" : null));
    box.append(el("span", "perf-head", "What can it run?"), el("strong", null, p.label), meter);
  }
  function pairingIssues() {
    const b = toBuild(state.ids), out = [];
    const cs = b.cpu?.gamingScore, gs = b.gpu?.gamingScore;
    if (cs != null && gs != null) {
      if ((cs <= 4 && gs >= 10) || (cs <= 6 && gs >= 16)) out.push({ severity: "warning", rule: "cpu-bottleneck",
        message: `The ${b.cpu.name} will hold back the ${b.gpu.name} in many games.`,
        why: "The graphics card ends up waiting for the CPU, so you won't get all the performance you paid for. A faster gaming CPU (an X3D chip is best) fixes it." });
      else if (cs >= 10 && gs <= 6) out.push({ severity: "info", rule: "unbalanced-cpu",
        message: "Your CPU is much stronger than your graphics card.",
        why: "For gaming, moving some of the CPU budget to the graphics card usually gives more FPS." });
    }
    if (b.gpu?.vramGB != null && b.gpu.vramGB <= 8 && gs >= 5) out.push({ severity: "info", rule: "low-vram",
      message: `${b.gpu.vramGB}GB of video memory is tight for new games at 1440p.`,
      why: "Some recent games need lower texture settings with 8GB. 12–16GB is safer for 1440p." });
    const ram = b.memory.reduce((t, m) => t + (m?.capacityGB || 0), 0);
    if (b.memory.length && ram && ram < 16) out.push({ severity: "warning", rule: "low-ram",
      message: `${ram}GB of RAM isn't enough for modern games.`,
      why: "Games and Windows together need 16GB to run smoothly. Below that you'll get stutters." });
    return out;
  }

  // ---------- Share link ----------
  // The whole build goes in the link itself, so sharing needs no accounts or server.
  const b64 = { enc: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
    dec: (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))))) };
  let sharedLoaded = false;
  if (location.hash.startsWith("#build=")) {
    try {
      const o = b64.dec(location.hash.slice(7));
      state.ids = {}; state.conditions = {}; state.savedId = undefined;
      for (const cat of CATEGORIES) {
        const id = resolve(o.i?.[cat.key]);
        if (id && partOf(cat.key, id)) { state.ids[cat.key] = id; if (o.c?.[cat.key]) state.conditions[cat.key] = o.c[cat.key]; }
      }
      sharedLoaded = true;
    } catch { /* bad link: keep the saved build */ }
    history.replaceState(null, "", location.pathname + location.search);
  }
  withIcon($("share"), "share");
  document.querySelectorAll("[data-icon]").forEach((n) => n.prepend(icon(n.dataset.icon)));
  animateList($("issues"));
  $("share").addEventListener("click", async () => {
    const ids = {}, c = {};
    for (const cat of CATEGORIES) if (state.ids[cat.key]) { ids[cat.key] = state.ids[cat.key]; if (state.conditions[cat.key]) c[cat.key] = state.conditions[cat.key]; }
    const url = `${location.origin}${location.pathname}#build=${b64.enc({ i: ids, c })}`;
    try { await navigator.clipboard.writeText(url); toast("Link copied. Paste it anywhere to share this build."); }
    catch { history.replaceState(null, "", url); toast("Copy the link from your address bar to share this build."); }
  });

  // ---------- Jargon tooltips (Floating UI) ----------
  const TERMS = {
    "AM4": "AMD's older CPU socket (Ryzen 1000–5000). The CPU and motherboard must both be AM4.",
    "AM5": "AMD's current CPU socket (Ryzen 7000 and newer). Needs DDR5 memory.",
    "LGA1700": "Intel's socket for 12th, 13th and 14th gen Core CPUs.",
    "LGA1851": "Intel's socket for Core Ultra 200 series CPUs. Needs DDR5 memory.",
    "LGA1200": "Intel's socket for 10th and 11th gen Core CPUs.",
    "DDR4": "Older memory type. Only fits boards made for DDR4.",
    "DDR5": "Newer, faster memory type. Only fits boards made for DDR5.",
    "E-ATX": "Extra-wide motherboard size. Needs a case that lists E-ATX.",
    "Micro-ATX": "Smaller motherboard size. Fits most cases, usually with fewer slots.",
    "Mini-ITX": "Tiny motherboard size for small builds. Usually 2 RAM slots.",
    "ATX": "The standard full-size motherboard (and power supply) size.",
    "SFX": "A small power supply size for compact cases.",
    "M.2": "A slot on the motherboard that fast SSDs plug straight into. No cables needed.",
    "NVMe": "The fast kind of M.2 SSD. Much quicker than SATA.",
    "SATA": "An older, slower connection for SSDs and hard drives. Still fine for extra storage.",
    "MT/s": "Memory speed. Higher is a little faster; 6000 is the sweet spot for DDR5.",
    "80+ Bronze": "Power supply efficiency rating. Bronze is fine for budget builds.",
    "80+ Gold": "Good efficiency rating: less wasted heat and usually better parts.",
    "80+ Platinum": "Very high efficiency rating, usually on premium power supplies.",
    "built-in graphics": "The CPU can drive a monitor without a graphics card. Handy for testing, too slow for most games.",
    "cooler in box": "Comes with a basic cooler, so you don't have to buy one.",
    "radiator": "The part of a liquid cooler with the fans. The case needs a spot that size.",
  };
  const termRe = new RegExp("(" + Object.keys(TERMS).sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|") + ")", "g");
  function withTerms(text) {
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(termRe)) {
      if (m.index > last) frag.append(text.slice(last, m.index));
      const t = el("button", "term", m[0]);
      t.type = "button"; t.dataset.term = m[0];
      t.setAttribute("aria-label", `${m[0]}: ${TERMS[m[0]]}`);
      frag.append(t);
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    return frag;
  }
  const tip = el("div", "tip");
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipFor = null;
  function showTip(target) {
    const F = window.FloatingUIDOM;
    tipFor = target;
    tip.textContent = TERMS[target.dataset.term];
    tip.hidden = false;
    if (!F) { const r = target.getBoundingClientRect(); Object.assign(tip.style, { left: `${r.left + scrollX}px`, top: `${r.bottom + scrollY + 6}px` }); return; }
    F.computePosition(target, tip, { placement: "top", middleware: [F.offset(8), F.flip(), F.shift({ padding: 8 })] })
      .then(({ x, y }) => Object.assign(tip.style, { left: `${x}px`, top: `${y}px` }));
  }
  const hideTip = () => { tip.hidden = true; tipFor = null; };
  document.addEventListener("pointerover", (e) => { const t = e.target.closest?.(".term"); if (t && e.pointerType === "mouse") showTip(t); });
  document.addEventListener("pointerout", (e) => { if (e.target.closest?.(".term") && e.pointerType === "mouse") hideTip(); });
  document.addEventListener("focusin", (e) => { if (e.target.classList?.contains("term")) showTip(e.target); });
  document.addEventListener("focusout", (e) => { if (e.target.classList?.contains("term")) hideTip(); });
  document.addEventListener("click", (e) => { const t = e.target.closest?.(".term"); if (t) showTip(t); else hideTip(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
  addEventListener("scroll", hideTip, { passive: true });

  // ---------- Summary ----------
  function renderSummary(result) {
    let low = 0, high = 0, typical = 0, allNew = 0, usedCount = 0, unpriced = 0, owned = 0;
    for (const cat of CATEGORIES) {
      const id = state.ids[cat.key];
      if (!id) continue;
      const c = conditionFor(cat.key, id);
      if (!c) { unpriced++; continue; }
      if (c === "owned") { owned++; continue; }
      if (c === "used") { usedCount++; low += usedLow(id); high += usedHigh(id); }
      else { low += priceFor(id, "new"); high += priceFor(id, "new"); }
      typical += priceFor(id, c);
      allNew += priceFor(id, "new") ?? priceFor(id, c);
    }
    tweenTotal(low, high);
    $("savings").textContent = [
      usedCount ? "Used prices vary by listing, so this is a typical range." : "",
      allNew - typical >= 5 ? `Buying used saves about ${gbp(allNew - typical)} vs all new.` : "",
      owned ? `${owned} part${owned > 1 ? "s" : ""} you already own count${owned > 1 ? "" : "s"} as £0.` : "",
      unpriced ? `${unpriced} part${unpriced > 1 ? "s have" : " has"} no live price yet and ${unpriced > 1 ? "aren't" : "isn't"} included.` : "",
    ].filter(Boolean).join(" ");

    const picked = Object.values(state.ids).filter(Boolean).length;
    const status = $("status");
    const errors = result.issues.filter((i) => i.severity === "error").length;
    const warnings = result.issues.filter((i) => i.severity === "warning").length;
    if (!picked) { status.className = "status empty"; status.textContent = "Pick a part, choose a template, or let us build for your budget."; }
    else if (errors) { status.className = "status bad"; status.textContent = `${errors} problem${errors > 1 ? "s" : ""} to fix`; }
    else if (warnings) { status.className = "status warn"; status.textContent = `Works, but ${warnings} thing${warnings > 1 ? "s" : ""} to check`; }
    else { status.className = "status ok"; status.textContent = "Everything is compatible"; }

    const { estimatedW, recommendedPsuW } = result.power;
    const psu = toBuild(state.ids).psu;
    $("power-text").textContent = psu ? `${estimatedW}W of ${psu.wattage}W` : `about ${estimatedW}W`;
    const bar = $("power-bar");
    bar.style.width = (psu ? Math.min(100, (estimatedW / psu.wattage) * 100) : 0) + "%";
    bar.style.background = !psu ? "var(--line)" : estimatedW > psu.wattage ? "var(--bad)" : psu.wattage < recommendedPsuW ? "var(--warn)" : "var(--ok)";
    $("power-note").textContent = estimatedW > 50 ? `We recommend a ${recommendedPsuW}W or bigger power supply.` : "";

    const stIcon = { bad: "error", warn: "warning", ok: "ok" }[status.className.split(" ")[1]];
    if (stIcon) status.prepend(icon(stIcon));
    $("mb-status").textContent = status.textContent;
    $("mb-status").className = status.className.replace("status", "mb-status");

    renderPerf();
    $("progress").textContent = `${picked} of ${CATEGORIES.length} parts picked`;
    $("progress-bar").style.width = `${(picked / CATEGORIES.length) * 100}%`;
    $("share").disabled = !picked;

    const list = $("issues");
    const issues = [...result.issues, ...pairingIssues()];
    for (const [key, what] of Object.entries(RISKIER_USED)) {
      const id = state.ids[key];
      if (id && conditionFor(key, id) === "used") issues.push({ severity: "info", message: `Buying used ${what}: check the age and ask if it's still under warranty.`, why: "These wear out with use more than other parts." });
    }
    const order = { error: 0, warning: 1, info: 2 };
    issues.sort((a, b) => order[a.severity] - order[b.severity]);
    lastIssues = issues;
    syncList(list, issues, (i) => i.severity + "|" + i.message + "|" + Object.values(state.ids).join(","), (i) => {
      const li = el("li", i.severity);
      const head = el("strong", null, i.message);
      head.prepend(icon(i.severity === "error" ? "error" : i.severity === "warning" ? "warning" : "info"));
      li.append(head, el("p", null, i.why));
      if (i.severity !== "info" || i.rule === "no-cooler") {
        const alts = alternativesFor(i.rule);
        if (alts.length) {
          const fix = el("div", "fixes");
          fix.append(el("span", "muted", "Try instead:"));
          for (const a of alts) {
            const b = el("button", "chip", a.part.name);
            b.addEventListener("click", () => { state.ids[a.key] = a.part.id; delete state.conditions[a.key]; justPicked = a.key; update(); toast(`Swapped in the ${a.part.name}.`); });
            fix.append(b);
          }
          li.append(fix);
        }
      }
      return li;
    });
  }

  let lastIssues = [];
  const listeners = [];
  function update() {
    save();
    const result = checkBuild(toBuild(state.ids));
    renderRows(result);
    renderSummary(result);
    justPicked = null;
    for (const fn of listeners) fn(result);
  }

  function loadIds(ids, conditions = {}) {
    state.savedId = undefined;
    state.ids = {};
    for (const [k, v] of Object.entries(ids)) state.ids[k] = resolve(Array.isArray(v) ? v[0] : v);
    state.conditions = {};
    for (const cat of CATEGORIES) { const id = state.ids[cat.key]; if (id && conditions[id]) state.conditions[cat.key] = conditions[id]; }
    openPicker = null;
    update();
    if (location.hash && location.hash !== "#/") location.hash = "#/";
    setTimeout(() => document.querySelector(".builder").scrollIntoView({ behavior: "smooth" }), 30);
  }

  // ---------- Modes ----------
  document.querySelectorAll(".modes button").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll(".modes button").forEach((b) => b.classList.toggle("active", b === btn));
    $("mode-template").hidden = btn.dataset.mode !== "template";
    $("mode-budget").hidden = btn.dataset.mode !== "budget";
  }));

  // Templates: high-end featured on top, then AMD and Intel side by side so they're clearly separate.
  function templateCard(t, featured) {
    const ids = Object.entries(t.parts).map(([k, v]) => [k, resolve(Array.isArray(v) ? v[0] : v)]);
    const card = el("div", "card tpl" + (featured ? " featured" : ""));
    const tier = /high/.test(t.id) ? "High-end" : /mid/.test(t.id) ? "Mid-range" : "Budget";
    const brand = /^intel/.test(t.id) ? "Intel" : /^amd/.test(t.id) ? "AMD" : null;
    const top = el("div", "tpl-top");
    top.append(el("span", "tpl-tier", tier));
    if (featured && brand) top.append(el("span", `wordmark ${brand.toLowerCase()}`, brand));
    card.append(top, el("h3", null, t.name));
    const newTotal = ids.reduce((s, [, id]) => s + (priceFor(id, "new") ?? NaN), 0);
    card.append(el("div", "muted", Number.isNaN(newTotal) ? "Prices appear once live prices are on" : `${gbp(newTotal)} new today`));
    const ul = el("ul");
    for (const [k, id] of ids) if (["cpu", "gpu", "memory"].includes(k)) {
      const li = el("li");
      li.append(icon(k), partOf(k, id)?.name || id);
      ul.append(li);
    }
    const use = el("button", "primary", "Use this build");
    use.addEventListener("click", () => loadIds(t.parts));
    card.append(ul, use);
    return card;
  }
  {
    const box = $("templates");
    const high = templates.filter((t) => /high/.test(t.id)).sort((a, b) => (/^amd/.test(a.id) ? 0 : 1) - (/^amd/.test(b.id) ? 0 : 1));
    const brands = [["AMD", (t) => /^amd/.test(t.id) && !/high/.test(t.id)], ["Intel", (t) => /^intel/.test(t.id) && !/high/.test(t.id)]];
    const featured = el("div", "tpl-featured");
    for (const t of high) featured.appendChild(templateCard(t, true));
    const cols = el("div", "tpl-cols");
    for (const [brand, test] of brands) {
      const col = el("div", `tpl-col tpl-${brand.toLowerCase()}`);
      const head = el("h3", "tpl-brand");
      head.append(el("span", `wordmark ${brand.toLowerCase()}`, brand), "builds");
      col.append(head);
      for (const t of templates.filter(test)) col.appendChild(templateCard(t, false));
      cols.appendChild(col);
    }
    const rest = templates.filter((t) => !high.includes(t) && !brands.some(([, test]) => test(t)));
    for (const t of rest) cols.firstChild.appendChild(templateCard(t, false));
    if (high.length) box.appendChild(featured);
    box.appendChild(cols);
  }

  $("budget-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const budget = Number($("budget").value);
    const condition = document.querySelector("input[name=cond]:checked").value;
    if (!Object.keys(prices).length) { $("budget-result").textContent = "Budget builds need live prices, which switch on once the eBay and shop feeds are connected."; return; }
    const best = pickBuild(parts, prices, budget, condition);
    if (!best) { $("budget-result").textContent = `We couldn't fit a full gaming PC into ${gbp(budget)}. Try a bigger budget, or allow used parts.`; return; }
    $("budget-result").textContent = `Here's the strongest build we found for ${gbp(budget)}: about ${gbp(best.total)} at typical prices. You can swap any part below.`;
    loadIds(best.ids, best.conditions);
  });

  $("mb-details").addEventListener("click", () => document.querySelector(".summary").scrollIntoView({ behavior: "smooth" }));
  $("clear").addEventListener("click", () => { state.ids = {}; state.conditions = {}; openPicker = null; update(); });

  // ---------- Spec reports ----------
  // Kept in this browser for now. Once the site is online with accounts, they'll be sent to us.
  let reporting = null;
  function openReport(cat, part) {
    reporting = { cat, part };
    $("report-part").textContent = part.name;
    const field = $("report-field");
    field.innerHTML = "";
    for (const [k, label] of Object.entries(cat.fields)) {
      const v = Array.isArray(part[k]) ? part[k].join(", ") : part[k] ?? "unknown";
      field.add(new Option(`${label} (we say: ${v})`, k));
    }
    field.add(new Option("Something else", "other"));
    $("report-value").value = "";
    $("report-source").value = "";
    $("report").showModal();
  }
  $("report").addEventListener("close", () => {
    if ($("report").returnValue !== "send" || !reporting) return;
    const reports = store.get("pcb-reports", []);
    reports.push({ partId: reporting.part.id, category: reporting.cat.data, field: $("report-field").value,
      suggested: $("report-value").value, source: $("report-source").value, at: new Date().toISOString() });
    store.set("pcb-reports", reports);
    toast("Thanks! We'll check that spec.");
  });
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.hidden = true), 2500);
  }

  // Privacy notice: shown once. Adverts later will need a proper consent tool instead.
  if (!store.get("pcb-notice-ok", false)) {
    $("consent").hidden = false;
    $("consent-ok").addEventListener("click", () => { store.set("pcb-notice-ok", true); $("consent").hidden = true; });
  }
  // Shared with site/extra.js (components, saved builds, assistant).
  window.YK = { CATEGORIES, GUIDES, parts, prices, usedInfo, live, catalog, templates, state, byId, partOf, priceFor, usedLow, usedHigh, usedRange, usedLabel, gbp, el, icon, withIcon,
    partVisual, specText, withTerms, toBuild, checkBuild, estimatePower: window.Compatibility.estimatePower, perfOf, pairingIssues, TIERS, conditionFor, missingSpecs,
    alternativesFor, errorCount, store, toast, b64, TERMS, syncList, animateList, loadIds, resolve, pickBuild, SEARCH_SITES, amazonButton, KEY_SPECS,
    issues: () => lastIssues, onUpdate: (fn) => listeners.push(fn), update: () => update(), setJustPicked: (k) => (justPicked = k) };
  document.body.classList.add("entering");
  update();
  if (sharedLoaded) toast("Loaded a shared build. Change anything you like.");
  requestAnimationFrame(() => document.body.classList.add("loaded"));
  setTimeout(() => document.body.classList.remove("entering"), 1600);
})();
