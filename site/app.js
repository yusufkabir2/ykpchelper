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
    if (p.newPrice != null || u) prices[p.id] = { new: p.newPrice ?? null, used: u ? { low: u.low, high: u.high } : null };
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
      specs: (p) => [p.heightMm && `${p.heightMm}mm tall`, p.sockets && `fits ${p.sockets.join(", ")}`, p.maxTdpW && `up to ${p.maxTdpW}W`],
      fields: { heightMm: "Height (mm)", sockets: "Sockets", maxTdpW: "Cooling capacity (W)" } },
    { key: "storage", data: "storage", label: "Storage (SSD)", help: "Where your games and files live",
      specs: (p) => [p.interface, p.capacityGB && (p.capacityGB >= 1000 ? p.capacityGB / 1000 + "TB" : p.capacityGB + "GB")],
      fields: { interface: "Connection", capacityGB: "Capacity (GB)" } },
    { key: "psu", data: "psus", label: "Power supply", help: "Powers every part",
      specs: (p) => [p.wattage && `${p.wattage}W`, p.formFactor, p.efficiency],
      fields: { wattage: "Wattage", formFactor: "Size", efficiency: "Efficiency" } },
    { key: "case", data: "cases", label: "Case", help: "Holds it all",
      specs: (p) => [p.supportedFormFactors && `fits ${p.supportedFormFactors.join(", ")}`, p.maxGpuLengthMm && `GPU up to ${p.maxGpuLengthMm}mm`, p.maxCoolerHeightMm && `cooler up to ${p.maxCoolerHeightMm}mm`],
      fields: { supportedFormFactors: "Motherboard sizes", maxGpuLengthMm: "Max GPU length (mm)", maxCoolerHeightMm: "Max cooler height (mm)", psuFormFactors: "PSU size" } },
  ];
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

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const gbp = (n) => "£" + Math.round(n).toLocaleString("en-GB");
  const byId = {};
  for (const cat of CATEGORIES) byId[cat.key] = new Map(parts[cat.data].map((p) => [p.id, p]));
  const partOf = (key, id) => byId[key].get(id);
  for (const k of Object.keys(state.ids)) if (state.ids[k] && !partOf(k, state.ids[k])) state.ids[k] = undefined;

  const priceFor = (id, c) => { const p = prices[id]; if (!p) return null; return c === "new" ? p.new : typicalUsed(p.used); };
  const usedLow = (id) => prices[id]?.used?.low ?? null;
  const usedHigh = (id) => prices[id]?.used?.high ?? null;
  const usedRange = (id) => usedLow(id) == null ? null : `${gbp(usedLow(id))}–${gbp(usedHigh(id))}`;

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
    const count = el("p", "muted");
    box.append(search, opts, count, list);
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
      list.innerHTML = "";
      for (const p of results.slice(0, 60)) {
        const li = el("li");
        const btn = el("button", "result");
        const left = el("span", "r-main");
        left.append(el("strong", null, p.name), el("small", null, specText(cat, p)));
        const right = el("span", "r-price");
        const n = priceFor(p.id, "new"), u = usedRange(p.id);
        right.append(el("span", null, n != null ? `${gbp(n)} new` : "–"), el("small", null, u ? `${u} used` : "no used price yet"));
        if (!fits(p)) left.append(el("em", "nofit", "✖ Won't fit your build"));
        btn.append(left, right);
        btn.addEventListener("click", () => { state.ids[cat.key] = p.id; openPicker = null; update(); });
        li.appendChild(btn);
        list.appendChild(li);
      }
    }
    for (const c of [search, fitOnly, pricedOnly, sort]) c.addEventListener("input", draw);
    draw();
    setTimeout(() => search.focus(), 0);
  }

  // ---------- Builder rows ----------
  function renderRows(result) {
    const rows = $("rows");
    rows.innerHTML = "";
    const errorText = result.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" ");
    for (const cat of CATEGORIES) {
      const row = el("div", "row");
      const part = state.ids[cat.key] && partOf(cat.key, state.ids[cat.key]);
      if (part && errorText.includes(part.name)) row.classList.add("has-error");

      const label = el("div", "row-label");
      label.append(el("strong", null, cat.label), el("small", null, cat.help));

      const middle = el("div", "row-main");
      if (part) {
        middle.append(el("div", "part-name", part.name));
        const specs = el("div", "specs", specText(cat, part));
        const report = el("button", "link report", "Report a wrong spec");
        report.addEventListener("click", () => openReport(cat, part));
        specs.appendChild(report);
        middle.appendChild(specs);
        middle.appendChild(renderOffers(part));
      } else middle.append(el("div", "muted", "Nothing picked yet"));

      const actions = el("div", "row-actions");
      const choose = el("button", "choose", part ? "Change" : "Choose");
      choose.addEventListener("click", () => { openPicker = openPicker === cat.key ? null : cat.key; update(); });
      actions.appendChild(choose);
      if (part) {
        const remove = el("button", "link", "Remove");
        remove.addEventListener("click", () => { state.ids[cat.key] = undefined; update(); });
        actions.appendChild(remove);
      }

      const cond = el("div", "cond");
      for (const c of ["new", "used"]) {
        const b = el("button");
        b.dataset.c = c;
        const price = part ? priceFor(part.id, c) : null;
        b.disabled = !part || price == null;
        b.append(c === "new" ? "New" : "Used", el("small", null, price == null ? "–" : c === "new" ? gbp(price) : usedRange(part.id)));
        if (part && conditionFor(cat.key, part.id) === c) b.classList.add("on");
        b.addEventListener("click", () => { state.conditions[cat.key] = c; update(); });
        cond.appendChild(b);
      }
      const side = el("div", "row-side");
      side.append(cond, actions);
      row.append(label, middle, side);
      rows.appendChild(row);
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
      d.append(el("summary", null, `Used: typically ${gbp(u.low)}–${gbp(u.high)} (${u.count} listings)`));
      const ul = el("ul");
      for (const l of u.listings) {
        const li = el("li"); const a = el("a", null, `${gbp(l.price)} · ${l.title}`);
        a.href = l.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); ul.appendChild(li);
      }
      d.appendChild(ul);
      box.appendChild(d);
    }
    if (!shops.length && !u) box.append(el("span", "muted", "No live price yet"));
    box.appendChild(searchLinks(part));
    return box;
  }

  // Search links for places without a price feed. Amazon links carry our Associates tag once we have one,
  // which is how we earn the sales Amazon requires before it gives live price access.
  const AMAZON_TAG = ""; // e.g. "pcbuilder-21" once the Amazon Associates UK account is approved
  const SEARCH_SITES = [
    ["Amazon", (q) => `https://www.amazon.co.uk/s?k=${q}${AMAZON_TAG ? `&tag=${AMAZON_TAG}` : ""}`],
    ["Facebook Marketplace", (q) => `https://www.facebook.com/marketplace/search/?query=${q}`],
    ["Vinted", (q) => `https://www.vinted.co.uk/catalog?search_text=${q}`],
    ["Depop", (q) => `https://www.depop.com/search/?q=${q}`],
  ];
  function searchLinks(part) {
    const line = el("div", "search-links");
    line.append(el("span", "muted", "Also check: "));
    const q = encodeURIComponent(part.name.replace(/\(any brand\)/i, "").trim());
    SEARCH_SITES.forEach(([name, url], i) => {
      const a = el("a", null, name);
      a.href = url(q); a.target = "_blank"; a.rel = "noopener sponsored";
      line.append(a);
      if (i < SEARCH_SITES.length - 1) line.append(", ");
    });
    return line;
  }

  // ---------- Summary ----------
  function renderSummary(result) {
    let low = 0, high = 0, typical = 0, allNew = 0, usedCount = 0, unpriced = 0;
    for (const cat of CATEGORIES) {
      const id = state.ids[cat.key];
      if (!id) continue;
      const c = conditionFor(cat.key, id);
      if (!c) { unpriced++; continue; }
      if (c === "used") { usedCount++; low += usedLow(id); high += usedHigh(id); }
      else { low += priceFor(id, "new"); high += priceFor(id, "new"); }
      typical += priceFor(id, c);
      allNew += priceFor(id, "new") ?? priceFor(id, c);
    }
    $("total").textContent = low === high ? gbp(low) : `${gbp(low)}–${gbp(high)}`;
    $("savings").textContent = [
      usedCount ? "Used prices vary by listing, so this is a typical range." : "",
      allNew - typical >= 5 ? `Buying used saves about ${gbp(allNew - typical)} vs all new.` : "",
      unpriced ? `${unpriced} part${unpriced > 1 ? "s have" : " has"} no live price yet and ${unpriced > 1 ? "aren't" : "isn't"} included.` : "",
    ].filter(Boolean).join(" ");

    const picked = Object.values(state.ids).filter(Boolean).length;
    const status = $("status");
    const errors = result.issues.filter((i) => i.severity === "error").length;
    const warnings = result.issues.filter((i) => i.severity === "warning").length;
    if (!picked) { status.className = "status empty"; status.textContent = "Pick a part, choose a template, or let us build for your budget."; }
    else if (errors) { status.className = "status bad"; status.textContent = `✖ ${errors} problem${errors > 1 ? "s" : ""} to fix`; }
    else if (warnings) { status.className = "status warn"; status.textContent = `⚠ Works, but ${warnings} thing${warnings > 1 ? "s" : ""} to check`; }
    else { status.className = "status ok"; status.textContent = "✓ Everything is compatible"; }

    const { estimatedW, recommendedPsuW } = result.power;
    const psu = toBuild(state.ids).psu;
    $("power-text").textContent = psu ? `${estimatedW}W of ${psu.wattage}W` : `about ${estimatedW}W`;
    const bar = $("power-bar");
    bar.style.width = (psu ? Math.min(100, (estimatedW / psu.wattage) * 100) : 0) + "%";
    bar.style.background = !psu ? "var(--line)" : estimatedW > psu.wattage ? "var(--bad)" : psu.wattage < recommendedPsuW ? "var(--warn)" : "var(--ok)";
    $("power-note").textContent = estimatedW > 50 ? `We recommend a ${recommendedPsuW}W or bigger power supply.` : "";

    const list = $("issues");
    list.innerHTML = "";
    const issues = [...result.issues];
    for (const [key, what] of Object.entries(RISKIER_USED)) {
      const id = state.ids[key];
      if (id && conditionFor(key, id) === "used") issues.push({ severity: "info", message: `Buying used ${what}: check the age and ask if it's still under warranty.`, why: "These wear out with use more than other parts." });
    }
    const order = { error: 0, warning: 1, info: 2 };
    issues.sort((a, b) => order[a.severity] - order[b.severity]);
    for (const i of issues) {
      const li = el("li", i.severity);
      li.append(el("strong", null, i.message), el("p", null, i.why));
      list.appendChild(li);
    }
  }

  function update() {
    save();
    const result = checkBuild(toBuild(state.ids));
    renderRows(result);
    renderSummary(result);
  }

  function loadIds(ids, conditions = {}) {
    state.ids = {};
    for (const [k, v] of Object.entries(ids)) state.ids[k] = resolve(Array.isArray(v) ? v[0] : v);
    state.conditions = {};
    for (const cat of CATEGORIES) { const id = state.ids[cat.key]; if (id && conditions[id]) state.conditions[cat.key] = conditions[id]; }
    openPicker = null;
    update();
    document.querySelector(".builder").scrollIntoView({ behavior: "smooth" });
  }

  // ---------- Modes ----------
  document.querySelectorAll(".modes button").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll(".modes button").forEach((b) => b.classList.toggle("active", b === btn));
    $("mode-template").hidden = btn.dataset.mode !== "template";
    $("mode-budget").hidden = btn.dataset.mode !== "budget";
  }));

  for (const t of templates) {
    const ids = Object.entries(t.parts).map(([k, v]) => [k, resolve(Array.isArray(v) ? v[0] : v)]);
    const card = el("div", "card");
    card.append(el("h3", null, t.name));
    const newTotal = ids.reduce((s, [, id]) => s + (priceFor(id, "new") ?? NaN), 0);
    card.append(el("div", "muted", Number.isNaN(newTotal) ? "Prices appear once live prices are on" : `${gbp(newTotal)} new today`));
    const ul = el("ul");
    for (const [k, id] of ids) if (["cpu", "gpu", "memory"].includes(k)) ul.append(el("li", null, partOf(k, id)?.name || id));
    const use = el("button", "primary", "Use this build");
    use.addEventListener("click", () => loadIds(t.parts));
    card.append(ul, use);
    $("templates").appendChild(card);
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

  update();
})();
