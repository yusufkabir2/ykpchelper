// Extra pages: navigation, theme, components browser, saved builds and compare, compatibility report, assistant.
// Uses the helpers that site/app.js shares on window.YK. Plain JavaScript, no framework.
(function () {
  const Y = window.YK;
  if (!Y) return;
  const { CATEGORIES, parts, el, icon, withIcon, gbp, partOf, priceFor, usedLow, usedHigh, usedRange, usedLabel, store, toast, state } = Y;
  const $ = (id) => document.getElementById(id);
  const catBy = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));
  const hasPrices = () => Object.keys(Y.prices).some((id) => Y.prices[id].new != null || Y.prices[id].used);
  const cheapest = (p) => Math.min(priceFor(p.id, "new") ?? Infinity, usedLow(p.id) ?? Infinity);
  const plural = (n, w, s = "s") => `${n} ${w}${n === 1 ? "" : s}`;
  const fmtDate = (iso) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const brandOf = (p) => {
    if (p.brand) return p.brand;
    const n = p.name.replace(/\(any brand\)/i, "").trim();
    if (/^(RTX|GTX)\b/.test(n)) return "NVIDIA";
    if (/^RX\b/.test(n)) return "AMD";
    if (/^Arc\b/.test(n)) return "Intel";
    if (/^be quiet!/i.test(n)) return "be quiet!";
    if (/^Cooler Master/i.test(n)) return "Cooler Master";
    if (/^Lian Li/i.test(n)) return "Lian Li";
    if (/^Fractal/i.test(n)) return "Fractal Design";
    if (/^G\.Skill/i.test(n)) return "G.Skill";
    if (/^Western Digital|^WD\b/i.test(n)) return "WD";
    return n.split(/\s+/)[0];
  };
  const isGeneric = (p) => p.kind === "generic";

  // Icons on anything added by index.html after app.js ran
  const iconize = (root) => root.querySelectorAll("[data-icon]").forEach((n) => { if (!n.querySelector(":scope > .ic")) n.prepend(icon(n.dataset.icon)); });
  iconize(document);

  // ---------- Theme ----------
  const themeBtn = $("theme");
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    themeBtn.innerHTML = "";
    themeBtn.append(icon(t === "dark" ? "sun" : "moon"));
    themeBtn.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
    document.querySelector('meta[name="theme-color"]').content = t === "dark" ? "#0d1119" : "#3d8bff";
  }
  applyTheme(store.get("pcb-theme", "light"));
  themeBtn.addEventListener("click", () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; store.set("pcb-theme", t); applyTheme(t); });

  // ---------- Router ----------
  const views = [...document.querySelectorAll("[data-view]")];
  const renderers = {};
  function route() {
    const h = location.hash;
    if (h.startsWith("#build=")) return;
    const name = (h.match(/^#\/(\w+)/) || [])[1] || "home";
    const target = views.find((v) => v.dataset.view === name) ? name : "home";
    for (const v of views) v.hidden = v.dataset.view !== target;
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === target));
    document.body.dataset.route = target;
    renderers[target]?.();
    if (h.startsWith("#/")) scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }
  addEventListener("hashchange", route);
  // The logo always goes home: switch to the builder if needed, otherwise scroll back to the top.
  document.querySelector(".brand")?.addEventListener("click", (e) => {
    e.preventDefault();
    if (location.hash !== "#/") location.hash = "#/";
    else route();
    scrollTo({ top: 0, behavior: "smooth" });
  });
  // "Start building" jumps to the start section on the home view.
  document.querySelector('.hero-cta a[href="#start"]')?.addEventListener("click", (e) => {
    e.preventDefault();
    $("start").scrollIntoView({ behavior: "smooth" });
  });

  // ---------- Saved builds ----------
  const loadSaved = () => store.get("pcb-saved", []);
  const putSaved = (list) => store.set("pcb-saved", list);
  const newId = () => Math.random().toString(36).slice(2, 10);
  function buildFacts(ids, conditions = {}) {
    const b = Y.toBuild(ids);
    const result = Y.checkBuild(b);
    let low = 0, high = 0, priced = 0, picked = 0;
    for (const cat of CATEGORIES) {
      const id = ids[cat.key];
      if (!id) continue;
      picked++;
      const c = conditions[cat.key] && priceFor(id, conditions[cat.key]) != null ? conditions[cat.key] : priceFor(id, "new") != null ? "new" : priceFor(id, "used") != null ? "used" : null;
      if (!c) continue;
      priced++;
      if (c === "used") { low += usedLow(id); high += usedHigh(id); } else { const v = priceFor(id, c); low += v; high += v; }
    }
    const errors = result.issues.filter((i) => i.severity === "error").length;
    const warnings = result.issues.filter((i) => i.severity === "warning").length;
    const missing = CATEGORIES.length - picked;
    const status = !picked ? { cls: "empty", text: "Empty" } : errors ? { cls: "bad", text: plural(errors, "problem") } : warnings ? { cls: "warn", text: plural(warnings, "thing") + " to check" } : { cls: "ok", text: "Compatible" };
    return { b, result, low, high, priced, picked, missing, status, perf: Y.perfOf(b), power: result.power };
  }
  const totalText = (f) => !f.priced ? "No prices yet" : Math.round(f.low) === Math.round(f.high) ? gbp(f.low) : `${gbp(f.low)}–${gbp(f.high)}`;
  const shareUrl = (ids, c) => {
    const i = {}, cc = {};
    for (const cat of CATEGORIES) if (ids[cat.key]) { i[cat.key] = ids[cat.key]; if (c?.[cat.key]) cc[cat.key] = c[cat.key]; }
    return `${location.origin}${location.pathname}#build=${Y.b64.enc({ i, c: cc })}`;
  };
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); } catch { prompt("Copy this:", text); }
  }

  function renderEditing() {
    const s = loadSaved().find((x) => x.id === state.savedId);
    if (state.savedId && !s) state.savedId = undefined;
    $("editing").hidden = !s;
    if (s) $("editing").textContent = `Editing your saved build "${s.name}". Press Save to keep your changes.`;
  }
  Y.onUpdate(renderEditing);
  renderEditing();

  // Clearing, templates, budget picks and shared links start a fresh (unsaved) build.
  $("clear").addEventListener("click", () => { state.savedId = undefined; Y.update(); });
  const origLoad = Y.loadIds;
  Y.loadIds = (ids, conditions) => { state.savedId = undefined; origLoad(ids, conditions); };

  const saveDialog = $("save-dialog");
  $("save-build").addEventListener("click", () => {
    if (!Object.values(state.ids).some(Boolean)) { toast("Pick at least one part before saving."); return; }
    const existing = loadSaved().find((x) => x.id === state.savedId);
    $("save-name").value = existing?.name || "";
    $("save-as-new").hidden = !existing;
    $("save-error").hidden = true;
    saveDialog.showModal();
  });
  $("save-form").addEventListener("submit", (e) => {
    const action = e.submitter?.value;
    if (action === "cancel") return;
    const name = $("save-name").value.trim();
    if (!name) { e.preventDefault(); $("save-error").textContent = "Give your build a name."; $("save-error").hidden = false; return; }
    const list = loadSaved();
    const now = new Date().toISOString();
    const snapshot = { ids: { ...state.ids }, conditions: { ...state.conditions } };
    const existing = list.find((x) => x.id === state.savedId);
    if (existing && action === "save") {
      existing.history = [...(existing.history || []), { at: existing.updatedAt, ids: existing.ids, conditions: existing.conditions }].slice(-10);
      Object.assign(existing, snapshot, { name, updatedAt: now });
      toast(`Saved changes to "${name}".`);
    } else {
      const b = { id: newId(), name, ...snapshot, savedAt: now, updatedAt: now, history: [] };
      list.unshift(b);
      state.savedId = b.id;
      toast(`Saved "${name}". Find it under My builds.`);
    }
    putSaved(list);
    Y.update();
    renderStrip();
  });

  function exportText(name, ids, conditions) {
    const f = buildFacts(ids, conditions);
    const lines = [`${name || "My PC build"} (YKpchelper)`, `Exported ${fmtDate(new Date().toISOString())}`, ""];
    for (const cat of CATEGORIES) {
      const p = ids[cat.key] && partOf(cat.key, ids[cat.key]);
      if (!p) { lines.push(`${cat.label}: (not picked)`); continue; }
      const c = conditions?.[cat.key] || "new";
      const price = c === "owned" ? "£0 (already owned)" : c === "used" ? (usedLabel(p.id) || "used, no price yet") : priceFor(p.id, "new") != null ? `${gbp(priceFor(p.id, "new"))} new` : "no live price yet";
      lines.push(`${cat.label}: ${p.name} | ${price}`);
    }
    lines.push("", `Total: ${totalText(f)}`, `Estimated power: about ${f.power.estimatedW}W (we recommend a ${f.power.recommendedPsuW}W+ power supply)`);
    if (f.perf) lines.push(`What it can run: ${f.perf.label} (a rough guide, not a benchmark)`);
    lines.push(`Compatibility: ${f.status.text}`);
    for (const i of f.result.issues) lines.push(`- [${i.severity}] ${i.message} ${i.why}`);
    lines.push("", `Open this build: ${shareUrl(ids, conditions)}`);
    return lines.join("\n");
  }
  function download(filename, text) {
    const a = el("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const slug = (s) => (s || "pc-build").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pc-build";
  $("export-build").addEventListener("click", () => {
    const s = loadSaved().find((x) => x.id === state.savedId);
    download(`${slug(s?.name)}.txt`, exportText(s?.name, state.ids, state.conditions));
    toast("Downloaded your build as a text file.");
  });

  // ---------- Compatibility report ----------
  $("open-report").addEventListener("click", () => {
    const box = $("compat-report");
    box.innerHTML = "";
    const f = buildFacts(state.ids, state.conditions);
    const head = el("div", "dlg-head");
    head.append(el("h3", null, "Compatibility report"), closeBtn("report-dialog"));
    box.append(head);
    const st = el("p", `status ${f.status.cls}`, f.picked ? (f.status.cls === "ok" ? "Everything we could check is compatible" : f.status.text) : "Nothing picked yet");
    box.append(st);
    const table = el("table", "spec-table");
    table.append(rowOf(["Part", "Picked", "Status"], "th"));
    const issues = Y.issues();
    for (const cat of CATEGORIES) {
      const p = state.ids[cat.key] && partOf(cat.key, state.ids[cat.key]);
      let s = "–", cls = "";
      if (p) {
        const mine = issues.filter((i) => i.message.includes(p.name));
        const miss = Y.missingSpecs(cat.key, p);
        if (mine.some((i) => i.severity === "error")) { s = "Won't work"; cls = "bad"; }
        else if (mine.some((i) => i.severity === "warning")) { s = "Check this"; cls = "warn"; }
        else if (miss.length) { s = `Needs verification (no data for ${miss.join(", ")})`; cls = "verify"; }
        else { s = "Compatible"; cls = "ok"; }
      }
      const tr = rowOf([cat.label, p ? p.name : "Not picked", s]);
      tr.lastChild.className = `st ${cls}`;
      table.append(tr);
    }
    box.append(table);
    const pw = f.power, bd = pw.breakdown;
    box.append(el("h4", null, "Power estimate"),
      el("p", null, `About ${pw.estimatedW}W at full load: CPU ${bd.cpuW}W, graphics ${bd.gpuW || 0}W, memory ${bd.memoryW}W, storage ${bd.storageW}W, fans and board ${bd.baseW}W. We recommend a ${pw.recommendedPsuW}W or bigger power supply${f.b.psu ? `; yours is ${f.b.psu.wattage}W` : ""}. This is an estimate from rated figures, not a measurement.`));
    if (f.perf) box.append(el("h4", null, "Performance"), el("p", null, `${f.perf.label}. A rough guide from the graphics card, not a benchmark.`));
    box.append(el("h4", null, "Issues and notes"));
    const ul = el("ul", "issues");
    for (const i of issues) { const li = el("li", i.severity); li.append(el("strong", null, i.message), el("p", null, i.why)); ul.append(li); }
    if (!issues.length) ul.append(el("li", "info", "No issues."));
    box.append(ul);
    const actions = el("div", "dialog-actions");
    const dl = withIcon(el("button", "ghost", "Download report"), "download");
    dl.addEventListener("click", () => download("compatibility-report.txt", exportText("Compatibility report", state.ids, state.conditions)));
    actions.append(dl);
    box.append(actions);
    $("report-dialog").showModal();
  });
  function closeBtn(dialogId) {
    const b = el("button", "icon-btn");
    b.setAttribute("aria-label", "Close");
    b.append(icon("x"));
    b.addEventListener("click", () => $(dialogId).close());
    return b;
  }
  function rowOf(cells, tag = "td") {
    const tr = el("tr");
    for (const c of cells) { const td = el(tag); if (c instanceof Node) td.append(c); else td.textContent = c ?? "–"; tr.append(td); }
    return tr;
  }
  // Close dialogs by clicking the backdrop
  for (const d of document.querySelectorAll("dialog.wide")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });

  // ---------- Home: saved builds strip ----------
  function renderStrip() {
    const strip = $("saved-strip");
    const list = loadSaved().slice(0, 4);
    strip.hidden = !list.length;
    strip.innerHTML = "";
    if (!list.length) return;
    const head = el("div", "strip-head");
    const all = el("a", "link", "All my builds");
    all.href = "#/builds";
    head.append(el("strong", null, "Your saved builds"), all);
    strip.append(head);
    const row = el("div", "strip-row");
    for (const s of list) {
      const f = buildFacts(s.ids, s.conditions);
      const b = el("button", "strip-card");
      b.append(el("strong", null, s.name), el("small", null, `${f.picked}/${CATEGORIES.length} parts · ${totalText(f)}`), el("span", `dot ${f.status.cls}`, f.status.text));
      b.addEventListener("click", () => openSaved(s.id));
      row.append(b);
    }
    strip.append(row);
  }
  function openSaved(id) {
    const s = loadSaved().find((x) => x.id === id);
    if (!s) return;
    origLoad(s.ids, {});
    state.conditions = { ...s.conditions };
    state.savedId = s.id;
    Y.update();
    toast(`Opened "${s.name}".`);
  }

  // ---------- My builds ----------
  const selected = new Set();
  renderers.builds = function () {
    const box = $("builds-list");
    box.innerHTML = "";
    const list = loadSaved();
    for (const id of [...selected]) if (!list.some((s) => s.id === id)) selected.delete(id);
    if (!list.length) {
      const empty = el("div", "empty-state card");
      empty.append(icon("save", "big-ic"), el("h3", null, "No saved builds yet"), el("p", "muted", "Build a PC, then press Save in the summary. Your builds stay in this browser."));
      const go = el("a", "btn primary", "Start building"); go.href = "#/";
      empty.append(go);
      box.append(empty);
      $("builds-compare").innerHTML = "";
      return;
    }
    for (const s of list) {
      const f = buildFacts(s.ids, s.conditions);
      const card = el("article", "card build-card");
      const top = el("div", "bc-top");
      const pick = el("label", "bc-pick");
      const cb = el("input"); cb.type = "checkbox"; cb.checked = selected.has(s.id);
      cb.addEventListener("change", () => {
        if (cb.checked && selected.size >= 3) { cb.checked = false; toast("You can compare up to 3 builds."); return; }
        cb.checked ? selected.add(s.id) : selected.delete(s.id);
        renderCompare();
      });
      pick.append(cb, " Compare");
      top.append(el("h3", null, s.name), pick);
      card.append(top);
      card.append(el("p", "muted small", `Saved ${fmtDate(s.savedAt)}${s.updatedAt !== s.savedAt ? ` · edited ${fmtDate(s.updatedAt)}` : ""}${s.history?.length ? ` · ${plural(s.history.length, "earlier version")}` : ""}`));
      const facts = el("div", "bc-facts");
      facts.append(fact("Total", totalText(f)), fact("Parts", `${f.picked} of ${CATEGORIES.length}`), fact("Power", `~${f.power.estimatedW}W`));
      card.append(facts);
      const status = el("span", `row-status ${f.status.cls}`, f.status.text);
      card.append(status);
      const ul = el("ul", "bc-parts");
      for (const k of ["cpu", "gpu", "memory"]) { const p = k === "memory" ? f.b.memory[0] : f.b[k]; const li = el("li"); li.append(icon(k), p ? p.name : "Not picked"); ul.append(li); }
      card.append(ul);
      const actions = el("div", "bc-actions");
      const act = (label, ic, fn, cls = "ghost") => { const b = withIcon(el("button", cls, label), ic); b.addEventListener("click", fn); actions.append(b); return b; };
      act("Open", "wrench", () => { openSaved(s.id); location.hash = "#/"; }, "primary");
      act("Duplicate", "copy", () => {
        const l = loadSaved(); const now = new Date().toISOString();
        l.unshift({ ...structuredClone(s), id: newId(), name: `${s.name} (copy)`.slice(0, 60), savedAt: now, updatedAt: now, history: [] });
        putSaved(l); renderers.builds(); renderStrip(); toast("Duplicated.");
      });
      act("Rename", "pencil", () => {
        const name = prompt("New name", s.name)?.trim();
        if (!name) return;
        const l = loadSaved(); const t = l.find((x) => x.id === s.id); t.name = name.slice(0, 60); putSaved(l); renderers.builds(); renderStrip(); Y.update();
      });
      act("Share", "share", () => copy(shareUrl(s.ids, s.conditions), "Link copied. Anyone with it sees this build."));
      act("Export", "download", () => download(`${slug(s.name)}.txt`, exportText(s.name, s.ids, s.conditions)));
      const del = act("Delete", "trash", () => {
        if (!del.classList.contains("confirm")) { del.classList.add("confirm"); del.lastChild.textContent = "Tap again to delete"; setTimeout(() => { del.classList.remove("confirm"); del.lastChild.textContent = "Delete"; }, 3000); return; }
        putSaved(loadSaved().filter((x) => x.id !== s.id));
        selected.delete(s.id);
        if (state.savedId === s.id) state.savedId = undefined;
        renderers.builds(); renderStrip(); Y.update(); toast(`Deleted "${s.name}".`);
      }, "ghost danger");
      card.append(actions);
      box.append(card);
    }
    renderCompare();
  };
  function fact(label, value) { const d = el("div", "fact"); d.append(el("small", null, label), el("strong", null, value)); return d; }

  function renderCompare() {
    const box = $("builds-compare");
    box.innerHTML = "";
    const list = loadSaved().filter((s) => selected.has(s.id));
    if (list.length < 2) { if (loadSaved().length > 1) box.append(el("p", "muted", "Tick two or three builds above to compare them side by side.")); return; }
    const facts = list.map((s) => ({ s, f: buildFacts(s.ids, s.conditions) }));
    box.append(el("h2", "section-title", "Side by side"));
    const wrap = el("div", "table-wrap");
    const table = el("table", "spec-table compare-table");
    table.append(rowOf(["", ...facts.map((x) => x.s.name)], "th"));
    const name = (k) => (x) => (k === "memory" || k === "storage" ? x.f.b[k][0]?.name : x.f.b[k]?.name) || "Not picked";
    const ram = (x) => x.f.b.memory[0]?.capacityGB ?? null;
    const rows = [
      ["Total", (x) => totalText(x.f), (x) => (x.f.priced ? x.f.low : null), "low", "Cheapest"],
      ["CPU", name("cpu")], ["Graphics card", name("gpu")], ["Motherboard", name("motherboard")], ["Memory", name("memory")], ["Storage", name("storage")], ["Power supply", name("psu")], ["Case", name("case")], ["CPU cooler", name("cooler")],
      ["Estimated power", (x) => `~${x.f.power.estimatedW}W`, (x) => x.f.power.estimatedW, "low", "Lowest"],
      ["Compatibility", (x) => x.f.status.text],
      ["What it can run", (x) => x.f.perf?.label || "Unknown", (x) => x.f.perf?.level ?? null, "high", "Fastest"],
      ["Best for", (x) => useFor(x.f)],
      ["RAM", (x) => (ram(x) ? `${ram(x)}GB` : "–"), ram, "high", "Most"],
    ];
    for (const [label, val, num, better, badge] of rows) {
      const vals = facts.map(val);
      const tr = rowOf([label, ...vals]);
      tr.firstChild.className = "rl";
      if (new Set(vals).size > 1) tr.classList.add("diff");
      if (num) {
        const nums = facts.map(num);
        const valid = nums.filter((n) => n != null);
        if (valid.length > 1 && new Set(valid).size > 1) {
          const best = better === "low" ? Math.min(...valid) : Math.max(...valid);
          nums.forEach((n, i) => { if (n === best) { const td = tr.children[i + 1]; td.classList.add("best"); td.append(el("span", "badge", badge)); } });
        }
      }
      if (facts.some((x) => x.f.status.cls === "bad") && label === "Compatibility") facts.forEach((x, i) => tr.children[i + 1].classList.add(x.f.status.cls));
      table.append(tr);
    }
    wrap.append(table);
    box.append(wrap, el("p", "muted small", "Highlighted rows are where the builds differ. Performance is a rough guide from the graphics card, not a benchmark."));
  }
  function useFor(f) {
    const cores = f.b.cpu?.cores ?? 0, lvl = f.perf?.level ?? 0, ram = f.b.memory[0]?.capacityGB ?? 0;
    const out = [];
    if (lvl >= 5) out.push("high-end gaming"); else if (lvl >= 3) out.push("gaming"); else if (lvl >= 1) out.push("light gaming");
    if (cores >= 12 && ram >= 32) out.push("workstation and content creation"); else if (cores >= 8) out.push("streaming");
    if (!out.length) out.push(f.picked ? "everyday use" : "–");
    return out.join(", ");
  }

  // ---------- Components ----------
  const FACETS = {
    cpu: [["socket", "Socket"], ["memoryTypes", "Memory type"], ["cores", "Cores"]],
    motherboard: [["socket", "Socket"], ["formFactor", "Size"], ["memoryType", "Memory type"]],
    memory: [["type", "Type"], ["capacityGB", "Capacity (GB)"], ["speedMTs", "Speed (MT/s)"]],
    gpu: [["vramGB", "VRAM (GB)"]],
    cooler: [["type", "Type"], ["sockets", "Socket"]],
    storage: [["interface", "Connection"], ["capacityGB", "Capacity (GB)"]],
    psu: [["wattage", "Wattage"], ["formFactor", "Size"], ["efficiency", "Efficiency"]],
    case: [["supportedFormFactors", "Fits boards"], ["psuFormFactors", "PSU size"]],
  };
  const comp = { cat: "cpu", search: "", sort: "match", f: {}, priceMin: null, priceMax: null, onlyPriced: false, onlyFits: false, inStock: false, shown: 24 };
  const compareSel = []; // part ids, same category
  const wish = () => store.get("pcb-wish", []);
  const recent = () => store.get("pcb-recent", []);
  let compInit = false;

  function partsIn(key) { return parts[catBy[key].data]; }
  renderers.components = function () {
    if (!compInit) {
      compInit = true;
      const tabs = $("cat-tabs");
      for (const cat of CATEGORIES) {
        const b = el("button", "cat-tab");
        b.dataset.cat = cat.key;
        b.setAttribute("role", "tab");
        b.append(icon(cat.key), cat.label.replace(/ \(.+\)/, ""), el("small", null, String(partsIn(cat.key).length)));
        b.addEventListener("click", () => { comp.cat = cat.key; comp.f = {}; comp.priceMin = comp.priceMax = null; comp.shown = 24; compareSel.length = 0; drawFilters(); drawComp(); });
        tabs.append(b);
      }
      $("comp-search").addEventListener("input", (e) => { comp.search = e.target.value; comp.shown = 24; drawComp(); });
      $("comp-sort").addEventListener("input", (e) => { comp.sort = e.target.value; drawComp(); });
      $("comp-more").addEventListener("click", () => { comp.shown += 24; drawComp(); });
      Y.animateList($("comp-grid"));
      drawFilters();
    }
    drawComp();
    drawSideLists();
  };
  function valuesOf(p, field) { const v = p[field]; return v == null ? [] : Array.isArray(v) ? v : [v]; }
  function drawFilters() {
    const box = $("filters");
    box.innerHTML = "";
    const head = el("div", "filters-head");
    const reset = el("button", "link", "Reset");
    reset.addEventListener("click", () => { comp.f = {}; comp.priceMin = comp.priceMax = null; comp.onlyPriced = comp.onlyFits = comp.inStock = false; drawFilters(); drawComp(); });
    const active = Object.values(comp.f).reduce((n, set) => n + set.size, 0) + (comp.priceMin != null) + (comp.priceMax != null) + comp.onlyPriced + comp.onlyFits + comp.inStock;
    const toggle = el("button", "filters-toggle", active ? `Filters (${active})` : "Filters");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(box.classList.contains("open")));
    toggle.addEventListener("click", () => { box.classList.toggle("open"); toggle.setAttribute("aria-expanded", String(box.classList.contains("open"))); });
    head.append(toggle, reset);
    box.append(head);
    const list = partsIn(comp.cat);
    const groups = [["brand", "Brand"], ...(FACETS[comp.cat] || [])];
    for (const [field, label] of groups) {
      const vals = new Map();
      for (const p of list) for (const v of field === "brand" ? [brandOf(p)] : valuesOf(p, field)) vals.set(String(v), (vals.get(String(v)) || 0) + 1);
      if (vals.size < 2) continue;
      const fs = el("fieldset");
      fs.append(el("legend", null, label));
      const sorted = [...vals.keys()].sort((a, b) => (isNaN(a) || isNaN(b) ? a.localeCompare(b) : Number(a) - Number(b)));
      for (const v of sorted) {
        const lab = el("label", "chk");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = comp.f[field]?.has(v) ?? false;
        cb.addEventListener("change", () => { comp.f[field] ||= new Set(); cb.checked ? comp.f[field].add(v) : comp.f[field].delete(v); comp.shown = 24; drawComp(); });
        lab.append(cb, ` ${v === "true" ? "Yes" : v === "false" ? "No" : v}`, el("small", null, String(vals.get(v))));
        fs.append(lab);
      }
      box.append(fs);
    }
    const price = el("fieldset");
    price.append(el("legend", null, "Price (£)"));
    const pr = el("div", "price-range");
    const mk = (ph, key) => {
      const i = el("input"); i.type = "number"; i.min = "0"; i.step = "10"; i.placeholder = ph; i.value = comp[key] ?? "";
      i.addEventListener("input", () => {
        const n = i.value === "" ? null : Number(i.value);
        i.classList.toggle("invalid", n != null && (Number.isNaN(n) || n < 0));
        comp[key] = n != null && n >= 0 ? n : null; comp.shown = 24; drawComp();
      });
      return i;
    };
    pr.append(mk("Min", "priceMin"), el("span", null, "to"), mk("Max", "priceMax"));
    price.append(pr);
    if (!hasPrices()) price.append(el("small", "muted", "Live prices aren't on yet, so price filters hide every part for now."));
    box.append(price);
    const opts = el("fieldset");
    opts.append(el("legend", null, "Show"));
    for (const [key, text] of [["onlyFits", "Only parts that fit my build"], ["onlyPriced", "Only parts with a price"], ["inStock", "Only in stock at a shop"]]) {
      const lab = el("label", "chk"); const cb = el("input"); cb.type = "checkbox"; cb.checked = comp[key];
      cb.addEventListener("change", () => { comp[key] = cb.checked; comp.shown = 24; drawComp(); });
      lab.append(cb, " " + text); opts.append(lab);
    }
    box.append(opts);
  }
  function refreshFilterCount() {
    const t = document.querySelector(".filters-toggle");
    if (!t) return;
    const active = Object.values(comp.f).reduce((n, set) => n + set.size, 0) + (comp.priceMin != null) + (comp.priceMax != null) + comp.onlyPriced + comp.onlyFits + comp.inStock;
    t.textContent = active ? `Filters (${active})` : "Filters";
  }
  function matchesFilters(p) {
    for (const [field, set] of Object.entries(comp.f)) {
      if (!set.size) continue;
      const vals = field === "brand" ? [brandOf(p)] : valuesOf(p, field);
      if (!vals.some((v) => set.has(String(v)))) return false;
    }
    const c = cheapest(p);
    if (comp.priceMin != null && !(c >= comp.priceMin)) return false;
    if (comp.priceMax != null && !(c <= comp.priceMax)) return false;
    if (comp.onlyPriced && c === Infinity) return false;
    if (comp.inStock && !(p.offers || []).some((o) => o.inStock)) return false;
    return true;
  }
  function drawComp() {
    document.querySelectorAll(".cat-tab").forEach((t) => t.classList.toggle("active", t.dataset.cat === comp.cat));
    const cat = catBy[comp.cat];
    const all = partsIn(comp.cat);
    $("comp-search").placeholder = `Search ${all.length} ${cat.label.toLowerCase().replace(/ \(.+\)/, "")}s`;
    const words = comp.search.toLowerCase().split(/[^a-z0-9.+!]+/).filter(Boolean);
    const without = { ...state.ids, [comp.cat]: undefined };
    const base = Y.errorCount(without);
    let list = all.map((p, i) => ({ p, i })).filter(({ p }) => {
      const hay = `${p.name} ${brandOf(p)} ${Y.specText(cat, p)}`.toLowerCase().split(/[^a-z0-9.+!]+/);
      return words.every((w) => hay.some((h) => h.startsWith(w))) && matchesFilters(p);
    });
    if (comp.onlyFits) list = list.filter(({ p }) => Y.errorCount({ ...without, [comp.cat]: p.id }) <= base);
    const perf = (p) => p.gamingScore ?? p.wattage ?? p.capacityGB ?? -1;
    const s = comp.sort;
    if (s === "price-asc") list.sort((a, b) => cheapest(a.p) - cheapest(b.p));
    else if (s === "price-desc") list.sort((a, b) => (cheapest(b.p) === Infinity ? -1 : cheapest(b.p)) - (cheapest(a.p) === Infinity ? -1 : cheapest(a.p)));
    else if (s === "value") list.sort((a, b) => (perf(b.p) / cheapest(b.p) || 0) - (perf(a.p) / cheapest(a.p) || 0) || perf(b.p) - perf(a.p));
    else if (s === "fast") list.sort((a, b) => perf(b.p) - perf(a.p));
    else if (s === "new") list.sort((a, b) => (b.p.generation ?? 0) - (a.p.generation ?? 0) || b.i - a.i);
    else if (s === "az") list.sort((a, b) => a.p.name.localeCompare(b.p.name));
    else list.sort((a, b) => (isGeneric(a.p) - isGeneric(b.p)) || a.p.name.localeCompare(b.p.name));
    const note = (s === "price-asc" || s === "price-desc" || s === "value") && !hasPrices() ? " Prices aren't live yet, so price sorting has nothing to sort on." : "";
    $("comp-count").textContent = `${plural(list.length, "part")}${note}`;
    const shown = list.slice(0, comp.shown);
    Y.syncList($("comp-grid"), shown, ({ p }) => p.id + "|" + (state.ids[comp.cat] === p.id) + "|" + wish().includes(p.id) + "|" + compareSel.includes(p.id), ({ p }) => compCard(cat, p));
    $("comp-more").hidden = list.length <= comp.shown;
    if (!list.length) {
      const empty = el("div", "empty-state");
      empty.append(el("h3", null, "No parts match"), el("p", "muted", "Try removing a filter or searching for something shorter."));
      $("comp-grid").append(empty);
    }
    drawTray();
    refreshFilterCount();
  }
  function priceBlock(p) {
    const box = el("div", "price-block");
    const n = priceFor(p.id, "new"), u = usedRange(p.id);
    if (n == null && !u) box.append(el("span", "muted", "No live price yet"));
    if (n != null) box.append(el("strong", null, `${gbp(n)} new`));
    if (u) box.append(el("span", "used", usedLabel(p.id)));
    return box;
  }
  function stockText(p) {
    const offers = p.offers || [];
    if (!offers.length) return { cls: "unknown", text: "Stock not checked yet" };
    const n = offers.filter((o) => o.inStock).length;
    return n ? { cls: "in", text: `In stock at ${plural(n, "shop")}` } : { cls: "out", text: "Out of stock" };
  }
  function compCard(cat, p) {
    const card = el("article", "card comp-card");
    const inBuild = state.ids[cat.key] === p.id;
    if (inBuild) card.classList.add("in-build");
    const top = el("div", "cc-top");
    top.append(Y.partVisual(cat.key, p, "md"));
    const heart = el("button", "icon-btn heart" + (wish().includes(p.id) ? " on" : ""));
    heart.setAttribute("aria-label", wish().includes(p.id) ? "Remove from wishlist" : "Add to wishlist");
    heart.append(icon("heart"));
    heart.addEventListener("click", () => toggleWish(p.id));
    top.append(heart);
    card.append(top);
    card.append(el("small", "brand-name", brandOf(p)));
    const title = el("button", "cc-title", p.name);
    title.addEventListener("click", () => openPart(cat.key, p.id));
    card.append(title);
    card.append(el("p", "cc-specs", Y.specText(cat, p) || "Specs not entered yet"));
    if (Y.missingSpecs(cat.key, p).length) card.append(el("span", "row-status verify", "Needs verification"));
    const st = stockText(p);
    const meta = el("div", "cc-meta");
    meta.append(priceBlock(p), el("span", `stock ${st.cls}`, st.text));
    card.append(meta);
    const actions = el("div", "cc-actions");
    const add = withIcon(el("button", inBuild ? "ghost" : "primary", inBuild ? "Remove" : "Add to build"), inBuild ? "remove" : "plus");
    add.addEventListener("click", () => {
      if (inBuild) { state.ids[cat.key] = undefined; toast(`Removed the ${p.name}.`); }
      else { state.ids[cat.key] = p.id; delete state.conditions[cat.key]; Y.setJustPicked(cat.key); toast(`Added to your build: ${p.name}.`); }
      Y.update(); drawComp();
    });
    const cmpLab = el("label", "chk cmp");
    const cmp = el("input"); cmp.type = "checkbox"; cmp.checked = compareSel.includes(p.id);
    cmp.addEventListener("change", () => {
      const i = compareSel.indexOf(p.id);
      if (cmp.checked) { if (compareSel.length >= 3) { cmp.checked = false; toast("Compare up to 3 parts at a time."); return; } compareSel.push(p.id); }
      else if (i >= 0) compareSel.splice(i, 1);
      drawTray();
    });
    cmpLab.append(cmp, " Compare");
    actions.append(add, cmpLab);
    card.append(actions);
    return card;
  }
  function toggleWish(id) {
    const w = wish();
    const i = w.indexOf(id);
    if (i >= 0) w.splice(i, 1); else w.unshift(id);
    store.set("pcb-wish", w.slice(0, 50));
    toast(i >= 0 ? "Removed from your wishlist." : "Saved to your wishlist.");
    if (!$("comp-grid").closest("[hidden]")) { drawComp(); drawSideLists(); }
  }
  const findPart = (id) => { for (const c of CATEGORIES) { const p = partOf(c.key, id); if (p) return { key: c.key, p }; } return null; };
  function drawSideLists() {
    for (const [boxId, ids, empty] of [["wishlist", wish(), "Tap the heart on any part to save it here."], ["recent", recent(), "Parts you open will show here."]]) {
      const box = $(boxId);
      box.innerHTML = "";
      const found = ids.map(findPart).filter(Boolean).slice(0, 8);
      if (!found.length) { box.append(el("p", "muted small", empty)); continue; }
      for (const { key, p } of found) {
        const b = el("button", "mini");
        b.append(Y.partVisual(key, p, "sm"), el("span", null, p.name));
        b.addEventListener("click", () => openPart(key, p.id));
        box.append(b);
      }
    }
  }
  function drawTray() {
    const tray = $("compare-tray");
    for (let i = compareSel.length - 1; i >= 0; i--) if (!partOf(comp.cat, compareSel[i])) compareSel.splice(i, 1);
    tray.hidden = !compareSel.length;
    tray.innerHTML = "";
    if (!compareSel.length) return;
    tray.append(el("span", null, `${compareSel.length} of 3 picked to compare`));
    const go = withIcon(el("button", "primary", "Compare"), "compare");
    go.disabled = compareSel.length < 2;
    go.addEventListener("click", openPartCompare);
    const clear = el("button", "link", "Clear");
    clear.addEventListener("click", () => { compareSel.length = 0; drawComp(); });
    tray.append(go, clear);
  }
  function openPartCompare() {
    const cat = catBy[comp.cat];
    const ps = compareSel.map((id) => partOf(cat.key, id));
    const box = $("part-detail");
    box.innerHTML = "";
    const head = el("div", "dlg-head");
    head.append(el("h3", null, `Compare ${cat.label.toLowerCase()}`), closeBtn("part-dialog"));
    box.append(head);
    const wrap = el("div", "table-wrap");
    const t = el("table", "spec-table compare-table");
    const hr = el("tr"); hr.append(el("th"));
    for (const p of ps) { const th = el("th"); th.append(Y.partVisual(cat.key, p, "sm"), el("div", null, p.name)); hr.append(th); }
    t.append(hr);
    const fields = { brand: "Brand", ...cat.fields, ...(ps.some((p) => p.gamingScore != null) ? { gamingScore: "Gaming score (higher is faster)" } : {}) };
    const fmt = (p, k) => { const v = k === "brand" ? brandOf(p) : p[k]; return v == null ? "Unknown" : Array.isArray(v) ? v.join(", ") : v === true ? "Yes" : v === false ? "No" : String(v); };
    const priceRow = ["Price", ...ps.map((p) => { const n = priceFor(p.id, "new"); const u = usedRange(p.id); return [n != null && `${gbp(n)} new`, u && usedLabel(p.id)].filter(Boolean).join(" / ") || "No live price yet"; })];
    t.append(rowOf(priceRow));
    for (const [k, label] of Object.entries(fields)) {
      const vals = ps.map((p) => fmt(p, k));
      const tr = rowOf([label, ...vals]);
      tr.firstChild.className = "rl";
      if (new Set(vals).size > 1) tr.classList.add("diff");
      vals.forEach((v, i) => { if (v === "Unknown") tr.children[i + 1].classList.add("verify"); });
      if (k === "gamingScore") { const best = Math.max(...ps.map((p) => p.gamingScore ?? -1)); ps.forEach((p, i) => { if (p.gamingScore === best && new Set(vals).size > 1) { tr.children[i + 1].classList.add("best"); tr.children[i + 1].append(el("span", "badge", "Fastest")); } }); }
      t.append(tr);
    }
    wrap.append(t);
    box.append(wrap, el("p", "muted small", "\"Unknown\" means we don't have that spec yet, so check the maker's page."));
    $("part-dialog").showModal();
  }

  // Part detail
  function openPart(key, id) {
    const cat = catBy[key], p = partOf(key, id);
    if (!p) return;
    store.set("pcb-recent", [id, ...recent().filter((x) => x !== id)].slice(0, 12));
    const box = $("part-detail");
    box.innerHTML = "";
    const head = el("div", "dlg-head");
    head.append(el("h3", null, p.name), closeBtn("part-dialog"));
    box.append(head);
    const hero = el("div", "pd-hero");
    hero.append(Y.partVisual(key, p, "lg"));
    const info = el("div");
    info.append(el("small", "brand-name", `${brandOf(p)} · ${cat.label}`), el("p", null, Y.GUIDES[key]?.what || ""));
    if (isGeneric(p)) info.append(el("p", "muted small", "This is any card with this chip. Exact length and power vary by brand, so check the listing."));
    info.append(priceBlock(p));
    const st = stockText(p);
    info.append(el("span", `stock ${st.cls}`, st.text));
    hero.append(info);
    box.append(hero);
    const perf = key === "gpu" && p.gamingScore != null ? Y.perfOf({ gpu: p }) : null;
    if (perf) box.append(el("p", "perf-line", `Performance: ${perf.label} (a rough guide, not a benchmark).`));
    if (key === "cpu" && p.gamingScore != null) box.append(el("p", "perf-line", `Gaming score ${p.gamingScore} on our scale (the fastest gaming CPUs score about 11). A rough guide, not a benchmark.`));
    box.append(el("h4", null, "Specifications"));
    const t = el("table", "spec-table");
    for (const [k, label] of Object.entries(cat.fields)) {
      const v = p[k];
      const tr = rowOf([label, v == null ? "Unknown, needs verification" : Array.isArray(v) ? v.join(", ") : v === true ? "Yes" : v === false ? "No" : String(v)]);
      tr.firstChild.className = "rl";
      if (v == null) tr.lastChild.classList.add("verify");
      t.append(tr);
    }
    box.append(t);
    box.append(el("p", "muted small", p.verified ? "Specs checked against the maker's page." : "Specs entered by hand or read from shop listings. Spotted a mistake? Use \"Report a wrong spec\" in the builder."));
    box.append(el("h4", null, "Where to buy"));
    const offers = (p.offers || []);
    if (offers.length) {
      const ot = el("table", "spec-table");
      ot.append(rowOf(["Shop", "Price", "Delivery", "Stock", "Updated", ""], "th"));
      for (const o of [...offers].sort((a, b) => a.total - b.total)) {
        const a = el("a", "chip", "Go to shop"); a.href = o.url; a.target = "_blank"; a.rel = "noopener sponsored";
        ot.append(rowOf([o.shop, gbp(o.price ?? o.total), o.delivery != null ? (o.delivery ? gbp(o.delivery) : "Free") : "Unknown", o.inStock ? "In stock" : "Out of stock", Y.catalog.updatedAt ? fmtDate(Y.catalog.updatedAt) : "–", a]));
      }
      box.append(ot);
    } else box.append(el("p", "muted", "No live shop prices yet. They switch on once our UK shop feeds are approved. Meanwhile you can search these sites:"));
    box.append(Y.amazonButton(p));
    const links = el("div", "search-links");
    const q = encodeURIComponent(p.name.replace(/\(any brand\)/i, "").trim());
    for (const [name, url] of Y.SEARCH_SITES) { const a = el("a", "chip", name); a.href = url(q); a.target = "_blank"; a.rel = "noopener sponsored"; links.append(a); }
    box.append(links);
    const u = Y.usedInfo[p.usedKey];
    if (u?.listings?.length) {
      box.append(el("h4", null, u.count === 1 ? `Used on eBay: 1 listing at ${gbp(u.low)}` : u.low === u.high ? `Used on eBay: about ${gbp(u.low)}` : `Used on eBay: typically ${gbp(u.low)}–${gbp(u.high)}`));
      const ul = el("ul", "used-list");
      for (const l of u.listings) { const li = el("li"); const a = el("a", null, `${gbp(l.price)} · ${l.title}`); a.href = l.url; a.target = "_blank"; a.rel = "noopener"; li.append(a); ul.append(li); }
      box.append(ul);
    }
    box.append(el("p", "muted small", "Ratings and reviews will come from real buyers once accounts are live. We don't show made-up ones."));
    const actions = el("div", "dialog-actions");
    const inBuild = state.ids[key] === id;
    const add = withIcon(el("button", inBuild ? "ghost" : "primary", inBuild ? "In your build" : "Add to build"), inBuild ? "ok" : "plus");
    add.disabled = inBuild;
    add.addEventListener("click", () => { state.ids[key] = id; delete state.conditions[key]; Y.update(); $("part-dialog").close(); toast(`Added to your build: ${p.name}.`); if (document.body.dataset.route === "components") drawComp(); });
    const w = withIcon(el("button", "ghost", wish().includes(id) ? "In wishlist" : "Add to wishlist"), "heart");
    w.addEventListener("click", () => { toggleWish(id); w.lastChild.textContent = wish().includes(id) ? "In wishlist" : "Add to wishlist"; });
    actions.append(w, add);
    box.append(actions);
    $("part-dialog").showModal();
    if (document.body.dataset.route === "components") drawSideLists();
  }
  Y.openPart = openPart;

  // ---------- Assistant ----------
  // A rules-based helper: every answer comes from our parts data and the compatibility checker.
  // It never invents specs or prices; when data is missing, it says so.
  const SUGGEST = ["Build me a gaming PC for £1,000", "What GPU should I pair with this CPU?", "Find a cheaper alternative to this motherboard", "Will this build run modern games well?", "How can I reduce the price without losing much performance?", "Is my power supply sufficient?", "What should I upgrade first?"];
  const norm = (s) => s.toLowerCase().replace(/\(any brand\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // Finds parts named in the question, e.g. "9800x3d" or "rtx 4070 super".
  function mentioned(text, onlyKey) {
    const q = " " + norm(text) + " ";
    const hits = [];
    for (const cat of CATEGORIES) {
      if (onlyKey && cat.key !== onlyKey) continue;
      for (const p of partsIn(cat.key)) {
        const n = norm(p.chipset || p.name);
        const tokens = n.split(" ").filter((t) => /\d/.test(t));
        if (!tokens.length) continue;
        if (tokens.every((t) => q.includes(" " + t + " ") || q.includes(" " + t))) {
          const rest = n.split(" ").filter((t) => !/\d/.test(t) && !["amd", "intel", "nvidia", "geforce", "radeon", "core", "ryzen"].includes(t));
          const score = tokens.join("").length * 2 + rest.filter((t) => q.includes(" " + t + " ")).length * 3 - rest.filter((t) => !q.includes(" " + t + " ")).length;
          hits.push({ key: cat.key, p, score });
        }
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return hits;
  }
  const CAT_WORDS = { cpu: /\b(cpu|processor|chip)\b/, motherboard: /\b(motherboard|mobo|board)\b/, memory: /\b(ram|memory)\b/, gpu: /\b(gpu|graphics|video card)\b/, cooler: /\bcooler\b/, storage: /\b(ssd|storage|drive)\b/, psu: /\b(psu|power supply)\b/, case: /\bcase\b/ };
  const catIn = (t) => Object.keys(CAT_WORDS).find((k) => CAT_WORDS[k].test(t));

  function gpuBand(cs) {
    const hi = cs <= 4 ? 9 : cs <= 6 ? 13 : cs <= 9 ? 18 : 99;
    const lo = cs >= 10 ? 10 : cs >= 7 ? 6 : Math.max(2, cs - 1);
    return [lo, hi];
  }
  const modern = (p) => /RTX 50|RX 90|Arc B|RTX 40|RX 7/.test(p.chipset || p.name);
  function fitsWith(key, p, ids = state.ids) { return Y.errorCount({ ...ids, [key]: p.id }) <= Y.errorCount({ ...ids, [key]: undefined }); }

  // Common typos and other words for the same thing, so the rules understand more questions.
  const FIXES = [[/\bprocess?or?e?r\b|\bproccess?or\b|\bprocesser\b/g, "processor"], [/\bgraphic(s)? ?card\b|\bvideo ?card\b|\bgfx\b|\bgrapics\b/g, "graphics card gpu"],
    [/\bpower ?suppl?y\b|\bpower ?suply\b/g, "power supply psu"], [/\bmotherbaord\b|\bmobo\b|\bmother board\b/g, "motherboard"], [/\bupgarde\b|\bupgrad\b/g, "upgrade"],
    [/\bcompatable\b|\bcompatiable\b|\bcompatibile\b/g, "compatible"], [/\bbottle ?neck(s|ing)?\b/g, "bottleneck"], [/\bmemmory\b|\bmemery\b/g, "memory"], [/\bwattage\b/g, "watt wattage"]];
  const normQ = (q) => FIXES.reduce((t, [re, to]) => t.replace(re, to), q.toLowerCase());
  const answers = [
    { test: (t) => /\b(what is|what's|whats|what are|what does|explain|meaning of|define|mean)\b/.test(t) && !/\b(should|best|for my|which|recommend|good)\b/.test(t) && !!termIn(t), run: explainAnswer },
    { test: (t) => /\b(vs|versus|compare|difference|better|or the)\b/.test(t) && twoParts(t)?.same, run: compareAnswer },
    { test: (t) => /\b(work with|compatible with|fit|go in|support|run on|with a|with an|with the)\b/.test(t) && twoParts(t) && !twoParts(t).same, run: pairCheckAnswer },
    { test: (t) => /\bhow much (ram|memory)\b|\b(16|32|64) ?gb\b.*\b(enough|need)\b/.test(t), run: ramAnswer },
    { test: (t) => /\bhow much (storage|space|ssd)\b|\b(1|2|4) ?tb\b.*\b(enough|need)\b/.test(t), run: storageAnswer },
    { test: (t) => /\b(missing|what else|still need|what do i need|left to (pick|buy)|finish)\b/.test(t), run: missingAnswer },
    { test: (t) => /(£|\bbudget\b|\bfor\s+\d|\d+\s*(pounds|quid|gbp|k\b))/.test(t) && /\b(build|pc|computer|rig|budget)\b/.test(t), run: budgetAnswer },
    { test: (t) => /\bbottleneck|hold(s|ing)? back|balanced?\b/.test(t), run: bottleneckAnswer },
    { test: (t) => /\b(pair|match|go with|goes with)\b/.test(t) || /\b(gpu|graphics|cpu|processor)\b.*\bfor (my|this|the|a|an)\b.*\b(cpu|processor|gpu|graphics|card|rtx|rx)\b/.test(t) || /\b(what|which)\s+(cpu|processor|gpu|graphics card)\b/.test(t) || (/\b(which|what)\b/.test(t) && /\b(gpu|graphics)\b/.test(t) && /\b(cpu|processor)\b/.test(t)), run: pairAnswer },
    { test: (t) => /\b(power supply|psu|watt|wattage)\b/.test(t), run: psuAnswer },
    { test: (t) => /\b(reduce|lower|cut|save money|cheaper build|less money|bring.*down)\b/.test(t), run: saveAnswer },
    { test: (t) => /\b(cheaper|alternative|instead of|replace|swap)\b/.test(t), run: altAnswer },
    { test: (t) => /\bupgrade/.test(t), run: upgradeAnswer },
    { test: (t) => /\b(run|games?|fps|1080p|1440p|4k|perform)/.test(t), run: perfAnswer },
    { test: (t) => /\b(compatib|work together|fit|issues?|problems?|wrong)\b/.test(t), run: compatAnswer },
  ];
  let lastIntent = null, lastText = "";
  function ask(q) {
    let t = normQ(q);
    if (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening))\b[!. ]*$/.test(t)) return { text: ["Hi! Tell me your budget and what you'll use the PC for, or ask about any part in your build."] };
    if (/^(thanks|thank you|cheers|ta)\b/.test(t)) return { text: ["You're welcome! Anything else about your build?"] };
    let a = answers.find((x) => x.test(t));
    // Follow-ups like "what about used?" or "and for 1440p?" reuse the last topic.
    if ((!a || /^(what about|how about|and |what if|instead|ok |okay |but )/.test(t)) && lastIntent && t.split(/\s+/).length <= 8) {
      const merged = `${lastText} ${t}`;
      if (!a || lastIntent.test(merged)) { a = lastIntent; t = merged; }
    }
    if (!a) {
      if (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening))\b/.test(t)) return { text: ["Hi! Tell me your budget and what you'll use the PC for, or ask about any part in your build."] };
      if (/\b(thanks|thank you|cheers|ta)\b/.test(t)) return { text: ["You're welcome! Anything else about your build?"] };
      return { text: ["I'm not sure I understood that. I can help with budgets, pairing a CPU and graphics card, power supplies, cheaper alternatives, upgrades, compatibility, and explaining terms like AM5 or DDR5. Try one of the questions below."] };
    }
    lastIntent = a; lastText = t;
    return a.run(t, q);
  }
  function termIn(t) {
    for (const k of Object.keys(Y.TERMS || {}).sort((a, b) => b.length - a.length)) if (t.includes(k.toLowerCase())) return { term: k, text: Y.TERMS[k] };
    const key = catIn(t);
    return key ? { cat: key } : null;
  }
  function explainAnswer(t) {
    const hit = termIn(t);
    if (hit.term) return { text: [`${hit.term}: ${hit.text}`] };
    const g = Y.GUIDES[hit.cat];
    return { text: [g.what, ...g.check.map((c) => "- " + c), g.spend] };
  }
  function twoParts(t) {
    const hits = mentioned(t);
    if (!hits.length) return null;
    const a = hits[0];
    const sig = (h) => norm(h.p.chipset || h.p.name).split(" ").filter((x) => /\d/.test(x)).join(" ");
    const b = hits.find((h) => sig(h) !== sig(a) && !sig(a).includes(sig(h)) && !sig(h).includes(sig(a)));
    if (!b) return null;
    return { a, b, same: a.key === b.key };
  }
  function compareAnswer(t) {
    const { a, b } = twoParts(t);
    const cat = catBy[a.key];
    const lines = [`${a.p.name} vs ${b.p.name}:`];
    for (const [k, label] of Object.entries(cat.fields)) {
      const va = a.p[k], vb = b.p[k];
      if (va == null && vb == null) continue;
      const f = (v) => (v == null ? "unknown" : Array.isArray(v) ? v.join(", ") : v === true ? "yes" : v === false ? "no" : v);
      lines.push(`- ${label}: ${f(va)} vs ${f(vb)}`);
    }
    if (a.p.gamingScore != null && b.p.gamingScore != null) {
      const [fast, slow] = a.p.gamingScore >= b.p.gamingScore ? [a.p, b.p] : [b.p, a.p];
      const pct = Math.round(((fast.gamingScore - slow.gamingScore) / slow.gamingScore) * 100);
      lines.push(pct < 8 ? "For gaming they're roughly level on our scores." : `For gaming the ${fast.name} is clearly faster on our rough scores (about ${pct}% higher). That's a guide, not a benchmark.`);
    }
    const pa = cheapest(a.p), pb = cheapest(b.p);
    if (pa < Infinity && pb < Infinity) lines.push(`Cheapest today: ${gbp(pa)} vs ${gbp(pb)}.`);
    else if (!hasPrices()) lines.push("Live prices aren't switched on yet, so I can't compare prices.");
    return { text: lines, parts: partChips([a, b].map((h) => ({ key: h.key, p: h.p }))) };
  }
  function pairCheckAnswer(t) {
    const { a, b } = twoParts(t);
    const ids = { [a.key]: a.p.id, [b.key]: b.p.id };
    const res = Y.checkBuild(Y.toBuild(ids));
    const bad = res.issues.filter((i) => i.severity === "error" || i.severity === "warning");
    const relevant = bad.filter((i) => !/no-cooler|no-display-output|maybe-no-cooler/.test(i.rule));
    const unknown = [...Y.missingSpecs(a.key, a.p), ...Y.missingSpecs(b.key, b.p)];
    if (relevant.length) return { text: [`No, not without changes:`, ...relevant.map((i) => `- ${i.message} ${i.why}`)] };
    const checks = { "cpu+motherboard": "socket", "motherboard+cpu": "socket", "memory+motherboard": "memory type", "motherboard+memory": "memory type", "gpu+case": "card length", "case+gpu": "card length", "cooler+case": "cooler height", "case+cooler": "cooler height", "cooler+cpu": "socket support", "cpu+cooler": "socket support", "motherboard+case": "board size", "case+motherboard": "board size", "cpu+memory": "memory type", "memory+cpu": "memory type", "psu+case": "power supply size", "case+psu": "power supply size" };
    const what = checks[`${a.key}+${b.key}`];
    if (!what) return { text: [`Those two parts don't depend on each other directly, so there's nothing to clash. Add them to a full build and I'll check everything together.`] };
    if (unknown.length) return { text: [`We don't have every spec for these yet (${unknown.join(", ")}), so this needs verification on the makers' pages. Nothing we do know clashes.`] };
    return { text: [`Yes: the ${a.p.name} and ${b.p.name} are compatible on ${what}, going by our data.`, "Add the rest of your parts and I'll check the whole build, including power."], parts: partChips([a, b].map((h) => ({ key: h.key, p: h.p }))) };
  }
  function ramAnswer() {
    const cur = Y.toBuild(state.ids).memory[0];
    return { text: ["- 16GB: the minimum for gaming today. Fine for most games, but new titles can use more.", "- 32GB: the comfortable choice for gaming plus Discord, a browser and streaming.", "- 64GB+: only for heavy video editing, 3D work or lots of virtual machines.",
      "Buy one kit of 2 sticks (e.g. 2×16GB) so it runs in dual channel. RAM prices are very high right now, so 16GB now and more later is a sensible way to save.", ...(cur ? [`You've picked ${cur.capacityGB}GB (${cur.name}).`] : [])] };
  }
  function storageAnswer() {
    return { text: ["- 1TB: a good start; Windows plus a handful of big games.", "- 2TB: comfortable if you keep lots of games installed (many are 100GB+).", "- 4TB: for big libraries or video work.", "An NVMe M.2 SSD is the best main drive: fast and no cables. You can add a second drive later. Storage is safer bought new, as SSDs wear out over time."] };
  }
  function missingAnswer() {
    const missing = CATEGORIES.filter((c) => !state.ids[c.key]);
    if (!missing.length) return { text: ["You've picked every part. Check the summary for anything amber or red, then you're ready to buy."] };
    const b = Y.toBuild(state.ids);
    const notes = missing.map((c) => {
      if (c.key === "cooler" && b.cpu?.includesCooler) return `- ${c.label}: optional, your ${b.cpu.name} has one in the box.`;
      if (c.key === "gpu" && b.cpu?.integratedGraphics) return `- ${c.label}: optional for light use (your CPU has built-in graphics), needed for proper gaming.`;
      return `- ${c.label}: ${c.help.charAt(0).toLowerCase() + c.help.slice(1)}.`;
    });
    return { text: [`Still to pick (${missing.length}):`, ...notes] };
  }
  function partChips(list, label = "Add to build") {
    return list.map(({ key, p }) => ({ key, p, label }));
  }
  function budgetAnswer(t) {
    const m = t.replace(/,/g, "").match(/£\s*(\d+(?:\.\d+)?)(k)?|(\d+(?:\.\d+)?)\s*(k)\b|(\d{3,5})/);
    const budget = m ? Math.round(Number(m[1] || m[3] || m[5]) * (m[2] || m[4] ? 1000 : 1)) : null;
    if (!budget) return { text: ["What's your budget? For example: \"Build me a gaming PC for £900\"."] };
    if (budget < 300) return { text: [`${gbp(budget)} is below what a working gaming PC costs, even used. Try at least £300 with used parts allowed.`] };
    const cond = /\bused\b/.test(t) && !/\bnew\b/.test(t) ? "used" : /\bnew only|\bnew\b/.test(t) && !/\bused\b/.test(t) ? "new" : "cheapest";
    if (hasPrices()) {
      const best = Y.pickBuild(parts, Y.prices, budget, cond);
      if (!best) return { text: [`I couldn't fit a complete, compatible PC into ${gbp(budget)} with today's prices. Allowing used parts or adding a little budget usually helps.`] };
      return { text: [`Here's the fastest compatible build I found for ${gbp(budget)}: about ${gbp(best.total)} at typical prices${cond === "used" ? ", using used parts" : cond === "new" ? ", all new" : ", mixing new and used where cheaper"}.`, "Every part passed our compatibility checks. You can swap anything afterwards."], load: { ids: best.ids, conditions: best.conditions, label: "Load this build" } };
    }
    const tier = budget < 900 ? "budget" : budget < 1700 ? "mid" : "high";
    const work = /\b(work|workstation|edit|editing|render|stream|3d|code|productiv)/.test(t);
    const brand = /\bintel\b/.test(t) ? "intel" : /\bamd\b/.test(t) ? "amd" : work && tier === "high" ? "intel" : "amd";
    const tpl = Y.templates.find((x) => x.id === `${brand}-${tier}`) || Y.templates.find((x) => x.id.endsWith(tier));
    const text = [`Live prices aren't switched on yet, so I can't price a ${gbp(budget)} build exactly, and I won't guess.`];
    if (tpl) text.push(`As a starting point, our "${tpl.name}" template is the tier usually aimed at around this kind of budget. Once prices are live I'll pick the fastest build that fits ${gbp(budget)} exactly.`);
    if (work) text.push("For work like editing or rendering, more CPU cores and 32GB+ of RAM matter more than for gaming.");
    return { text, load: tpl ? { ids: tpl.parts, conditions: {}, label: `Load "${tpl.name}"` } : null };
  }
  function cpuFrom(t) { return mentioned(t, "cpu")[0]?.p || Y.toBuild(state.ids).cpu; }
  function gpuFrom(t) { return mentioned(t, "gpu")[0]?.p || Y.toBuild(state.ids).gpu; }
  function pairAnswer(t) {
    const wantsCpu = /\b(cpu|processor)\b.*\b(for|with)\b.*\b(gpu|graphics|card|rtx|gtx|rx|arc)\b/.test(t) || /\b(what|which) (cpu|processor)/.test(t);
    if (wantsCpu) {
      const g = gpuFrom(t);
      if (!g) return { text: ["Pick a graphics card first (or name one, e.g. \"What CPU for an RTX 5070?\")."] };
      const gs = g.gamingScore;
      const ok = partsIn("cpu").filter((c) => c.gamingScore != null && !((c.gamingScore <= 4 && gs >= 10) || (c.gamingScore <= 6 && gs >= 16)) && !(c.gamingScore >= 10 && gs <= 6));
      const pick = ok.sort((a, b) => a.gamingScore - b.gamingScore).filter((c, i, arr) => i === 0 || c.gamingScore !== arr[i - 1].gamingScore).slice(0, 5);
      return { text: [`For the ${g.name}, these CPUs won't hold it back much in games (from the slowest that's still a good match):`, "Faster CPUs help at 1080p and in CPU-heavy games; at 4K the graphics card does most of the work. This is a rough guide, not a benchmark."], parts: partChips(pick.map((p) => ({ key: "cpu", p }))) };
    }
    const c = cpuFrom(t);
    if (!c) return { text: ["Pick a CPU first, or name one, e.g. \"What GPU should I pair with a Ryzen 5 7600?\"."] };
    if (c.gamingScore == null) return { text: [`I don't have a gaming score for the ${c.name}, so I can't judge the pairing reliably.`] };
    const [lo, hi] = gpuBand(c.gamingScore);
    let list = partsIn("gpu").filter((g) => g.gamingScore >= lo && g.gamingScore <= hi);
    const modernList = list.filter(modern);
    if (modernList.length >= 3) list = modernList;
    list = list.sort((a, b) => b.gamingScore - a.gamingScore);
    const pick = [];
    for (const g of list) if (!pick.some((x) => x.chipset === g.chipset || x.gamingScore === g.gamingScore)) pick.push(g);
    const text = [`The ${c.name} is a good match for graphics cards from about "${Y.perfOf({ gpu: { gamingScore: lo } }).label}" up to "${Y.perfOf({ gpu: { gamingScore: Math.min(hi, 30) } }).label}". Good options:`];
    const b = Y.toBuild(state.ids);
    if (b.case || b.psu) text.push("Each one below also fits your case and power supply, as far as our data shows.");
    const fits = b.case || b.psu ? pick.filter((g) => fitsWith("gpu", g)) : pick;
    text.push("This is a rough guide, not a benchmark: games vary a lot.");
    return { text, parts: partChips(fits.slice(0, 6).map((p) => ({ key: "gpu", p }))) };
  }
  function bottleneckAnswer(t) {
    const c = cpuFrom(t), g = gpuFrom(t);
    if (!c || !g) return { text: ["I need both a CPU and a graphics card, picked in your build or named in the question, e.g. \"Will a Ryzen 5 5600 bottleneck an RTX 5070?\"."] };
    if (c.gamingScore == null || g.gamingScore == null) return { text: ["I don't have performance data for one of those parts, so I can't say."] };
    const cs = c.gamingScore, gs = g.gamingScore;
    let verdict;
    if ((cs <= 4 && gs >= 10) || (cs <= 6 && gs >= 16)) verdict = `The ${c.name} will likely hold back the ${g.name} in many games, especially at 1080p. A faster gaming CPU (an X3D chip is best) would let the card stretch its legs.`;
    else if (cs >= 10 && gs <= 6) verdict = `The ${c.name} is much stronger than the ${g.name}. For gaming, moving budget from the CPU to the graphics card usually gives more FPS.`;
    else verdict = `The ${c.name} and ${g.name} are a sensible pairing. Neither should badly hold the other back in typical games.`;
    return { text: [verdict, "This is an estimate from our rough performance scores, not a measurement. Results depend on the game, resolution and settings: at 4K the graphics card matters most; at 1080p high refresh the CPU matters more."] };
  }
  function psuAnswer() {
    const b = Y.toBuild(state.ids);
    const pw = Y.estimatePower(b);
    if (!b.cpu && !b.gpu) return { text: ["Pick at least a CPU and graphics card and I'll work out how much power the build needs."] };
    const text = [`Your parts draw about ${pw.estimatedW}W at full load (CPU ${pw.breakdown.cpuW}W, graphics ${pw.breakdown.gpuW || 0}W, the rest ${pw.estimatedW - pw.breakdown.cpuW - (pw.breakdown.gpuW || 0)}W). We recommend at least ${pw.recommendedPsuW}W so it runs cool and quiet with headroom.`];
    let parts_ = [];
    if (!b.psu) text.push("You haven't picked a power supply yet.");
    else if (b.psu.wattage < pw.estimatedW) text.push(`Your ${b.psu.name} (${b.psu.wattage}W) is NOT enough. The PC could shut off under load.`);
    else if (b.psu.wattage < pw.recommendedPsuW) text.push(`Your ${b.psu.name} (${b.psu.wattage}W) will run, but with little headroom. A ${pw.recommendedPsuW}W unit is safer.`);
    else text.push(`Your ${b.psu.name} (${b.psu.wattage}W) is enough.`);
    if (!b.psu || b.psu.wattage < pw.recommendedPsuW) {
      parts_ = partsIn("psu").filter((p) => p.wattage >= pw.recommendedPsuW && fitsWith("psu", p)).sort((a, b) => a.wattage - b.wattage || cheapest(a) - cheapest(b)).slice(0, 4).map((p) => ({ key: "psu", p }));
      if (parts_.length) text.push("These fit your build and have enough power:");
    }
    text.push("Estimates use the makers' rated power, not measurements. Graphics cards can briefly spike higher, which the headroom covers.");
    return { text, parts: partChips(parts_) };
  }
  function altAnswer(t) {
    const named = mentioned(t)[0];
    const key = named?.key || catIn(t);
    if (!key) return { text: ["Which part? For example: \"Find a cheaper alternative to this motherboard\"."] };
    const cur = named?.p || (state.ids[key] && partOf(key, state.ids[key]));
    if (!cur) return { text: [`You haven't picked a ${catBy[key].label.toLowerCase()} yet. Pick one first, or name it in the question.`] };
    const same = (p) => key === "motherboard" ? p.socket === cur.socket && p.memoryType === cur.memoryType
      : key === "cpu" ? p.socket === cur.socket : key === "memory" ? p.type === cur.type && p.capacityGB >= (cur.capacityGB || 0) / 2
      : key === "gpu" ? Math.abs((p.gamingScore ?? 0) - (cur.gamingScore ?? 0)) <= 2 : key === "psu" ? p.wattage >= Y.estimatePower(Y.toBuild(state.ids)).recommendedPsuW : true;
    let alts = partsIn(key).filter((p) => p.id !== cur.id && same(p) && fitsWith(key, p));
    if (hasPrices() && cheapest(cur) < Infinity) {
      alts = alts.filter((p) => cheapest(p) < cheapest(cur)).sort((a, b) => cheapest(a) - cheapest(b));
      if (!alts.length) return { text: [`I couldn't find anything cheaper than the ${cur.name} that still fits your build.`] };
      return { text: [`These fit your build and cost less than the ${cur.name} today:`], parts: partChips(alts.slice(0, 5).map((p) => ({ key, p }))) };
    }
    const text = ["Live prices aren't switched on yet, so I can't tell you which is cheaper today."];
    if (alts.length) text.push(`These are compatible alternatives to the ${cur.name} with similar specs, so you can compare them on the shop links once you find them:`);
    else text.push(`I couldn't find a compatible alternative to the ${cur.name} in our database.`);
    if (key === "gpu" || key === "cpu" || key === "case") text.push("Tip: buying this part used is usually the biggest saving.");
    return { text, parts: partChips(alts.slice(0, 5).map((p) => ({ key, p }))) };
  }
  function saveAnswer() {
    const b = Y.toBuild(state.ids);
    if (!Object.values(state.ids).some(Boolean)) return { text: ["Pick some parts first (or a template), then ask me again and I'll look for savings."] };
    const tips = [];
    const pw = Y.estimatePower(b);
    if (b.gpu || b.cpu || b.case) tips.push("Buy the graphics card, CPU or case used. These rarely wear out, and used prices are often much lower. Power supplies and SSDs are safer new.");
    if (b.cooler && b.cpu?.includesCooler) tips.push(`The ${b.cpu.name} comes with a cooler in the box, so you could drop the ${b.cooler.name}.`);
    if (b.cooler?.type === "liquid" && (b.cpu?.tdpW ?? 0) <= 120) tips.push("A good air cooler (around £30–£40) keeps this CPU cool just as well as a liquid cooler.");
    if (b.memory[0]?.capacityGB >= 64) tips.push("64GB of RAM is far more than games need. 32GB is plenty, and RAM is very expensive right now.");
    if (b.storage[0]?.capacityGB >= 4000) tips.push("Start with a 2TB SSD; you can add another later.");
    if (b.psu && b.psu.wattage >= pw.recommendedPsuW + 250) tips.push(`Your power supply (${b.psu.wattage}W) is much bigger than needed. About ${pw.recommendedPsuW}W is enough.`);
    if (b.cpu?.gamingScore >= 10 && b.gpu?.gamingScore != null && b.gpu.gamingScore <= 9) tips.push("For gaming, a slightly cheaper CPU loses very little FPS; the graphics card matters more.");
    if (/X$/.test(b.cpu?.name || "") && partsIn("cpu").some((c) => c.name === b.cpu.name.replace(/X$/, ""))) tips.push(`The ${b.cpu.name.replace(/X$/, "")} (non-X) performs almost the same and is usually cheaper.`);
    tips.push("Mark anything you already own as \"I own it\" and it counts as £0.");
    return { text: ["Here's where your build could save money without losing much performance:", ...tips.map((x) => "• " + x)] };
  }
  function upgradeAnswer() {
    const b = Y.toBuild(state.ids);
    if (!b.cpu && !b.gpu) return { text: ["Add your current parts (use \"I own it\" so they count as £0), then ask again and I'll suggest the best upgrade."] };
    const out = [], chips = [];
    const cs = b.cpu?.gamingScore, gs = b.gpu?.gamingScore;
    const gpuFirst = gs == null || (cs != null && gs < cs + 2);
    if (b.gpu && gs != null) {
      const better = partsIn("gpu").filter((g) => g.gamingScore >= gs + 3 && fitsWith("gpu", g) && (cs == null || !((cs <= 4 && g.gamingScore >= 10) || (cs <= 6 && g.gamingScore >= 16))))
        .sort((a, b) => a.gamingScore - b.gamingScore);
      const pick = []; for (const g of better.filter(modern).concat(better)) if (pick.length < 3 && !pick.some((x) => x.gamingScore === g.gamingScore)) pick.push(g);
      if (pick.length) { out.push(`${gpuFirst ? "Best first upgrade: the graphics card. These are" : "Graphics card options: these are"} clearly faster than your ${b.gpu.name}, fit your case and power supply, and your CPU can keep up:`); chips.push(...pick.map((p) => ({ key: "gpu", p }))); }
    }
    if (b.cpu && cs != null) {
      const better = partsIn("cpu").filter((c) => c.socket === b.cpu.socket && c.gamingScore >= cs + 2 && fitsWith("cpu", c)).sort((a, b) => b.gamingScore - a.gamingScore).slice(0, 3);
      if (better.length) { out.push(`CPU upgrades that drop straight into your ${b.cpu.socket} motherboard:`); chips.push(...better.map((p) => ({ key: "cpu", p }))); }
      else out.push(`There isn't a much faster CPU for your ${b.cpu.socket} motherboard in our data, so a CPU upgrade would also mean a new motherboard${b.cpu.socket === "AM4" ? " and DDR5 memory" : ""}.`);
    }
    const ram = b.memory[0]?.capacityGB;
    if (ram && ram < 32) out.push(`Going from ${ram}GB to 32GB of RAM helps in newer games and with lots of browser tabs.`);
    out.push("These are suggestions from our rough performance scores, not benchmarks.");
    return { text: out, parts: partChips(chips) };
  }
  function perfAnswer(t) {
    const g = mentioned(t, "gpu")[0]?.p;
    const b = g ? { gpu: g } : Y.toBuild(state.ids);
    const p = Y.perfOf(b);
    if (!p) return { text: ["Pick a graphics card (or name one) and I'll tell you roughly what it can run."] };
    const text = [`${g ? `The ${g.name}` : "Your build"}: ${p.label}.`];
    if (!g) {
      const pi = Y.pairingIssues();
      for (const i of pi) text.push(`${i.message} ${i.why}`);
      const ram = b.memory?.[0]?.capacityGB;
      if (!ram) text.push("You haven't picked any RAM yet; 16GB is the minimum for modern games, 32GB is comfortable.");
    }
    text.push("This is a rough guide from our performance scores, not a benchmark. Demanding new games, ray tracing and very high refresh rates need more.");
    return { text };
  }
  function compatAnswer() {
    const issues = Y.issues();
    if (!Object.values(state.ids).some(Boolean)) return { text: ["Your build is empty. Pick some parts and I'll check them."] };
    const errs = issues.filter((i) => i.severity === "error"), warns = issues.filter((i) => i.severity === "warning");
    const text = [errs.length ? `I found ${plural(errs.length, "problem")} that will stop this build working:` : warns.length ? "No hard problems, but check these:" : "Everything we could check is compatible."];
    for (const i of [...errs, ...warns]) text.push(`• ${i.message} ${i.why}`);
    const unk = issues.find((i) => i.rule === "unchecked-sizes");
    if (unk) text.push(`• ${unk.message} ${unk.why}`);
    const chips = [];
    for (const i of errs) for (const a of Y.alternativesFor(i.rule, 2)) if (!chips.some((c) => c.p.id === a.part.id)) chips.push({ key: a.key, p: a.part });
    if (chips.length) text.push("These swaps would fix it:");
    return { text, parts: partChips(chips, "Swap in") };
  }

  const log = () => $("chat-log");
  function bubble(who, content) {
    const b = el("div", `bubble ${who}`);
    if (who === "bot") b.prepend(icon("bot", "ic bot-ic"));
    const body = el("div", "bubble-body");
    if (content?.ai) { const tag = el("span", "ai-tag", "AI · checked against our data"); tag.prepend(icon("sparkles")); body.append(tag); }
    if (typeof content === "string") body.append(el("p", null, content));
    else {
      for (const line of content.text) body.append(el("p", null, line));
      if (content.parts?.length) {
        const row = el("div", "chat-parts");
        for (const { key, p, label } of content.parts) {
          const card = el("div", "chat-part");
          const name = el("button", "link", p.name);
          name.addEventListener("click", () => openPart(key, p.id));
          const add = withIcon(el("button", "chip", label), "plus");
          add.addEventListener("click", () => { state.ids[key] = p.id; delete state.conditions[key]; Y.update(); toast(`Added to your build: ${p.name}.`); });
          card.append(Y.partVisual(key, p, "sm"), name, add);
          row.append(card);
        }
        body.append(row);
      }
      if (content.load) {
        const btn = withIcon(el("button", "primary", content.load.label), "wrench");
        btn.addEventListener("click", () => { Y.loadIds(content.load.ids, content.load.conditions || {}); location.hash = "#/"; });
        body.append(btn);
      }
    }
    b.append(body);
    log().append(b);
    log().scrollTop = log().scrollHeight;
  }
  let chatInit = false;
  renderers.assistant = function () {
    if (chatInit) return;
    chatInit = true;
    bubble("bot", { text: ["Hi! I'm the YKpchelper assistant. Ask me anything about building your PC: budgets, which parts go together, power, upgrades or what a term means.", "I look at your current build and our parts database, and every answer is checked against our compatibility rules. I don't make up specs or prices: if I don't know something, I'll say so."] });
    const sug = $("chat-suggest");
    for (const s of SUGGEST) { const b = el("button", "chip", s); b.addEventListener("click", () => send(s)); sug.append(b); }
    $("chat-form").addEventListener("submit", (e) => { e.preventDefault(); const v = $("chat-input").value.trim(); if (v) send(v); });
  };
  // ---- AI layer ----
  // When the site runs on Cloudflare with the Workers AI binding, questions go to /api/assistant along with
  // a CONTEXT block built from our own data. Parts buttons always come from our rule engine, never the model.
  const history = [];
  let aiOff = !/^https?:$/.test(location.protocol);
  const specsOf = (key, p) => {
    const o = {};
    for (const [k, label] of Object.entries(catBy[key].fields)) o[label] = p[k] ?? "unknown";
    if (p.gamingScore != null) o["Gaming score (our rough scale)"] = p.gamingScore;
    return o;
  };
  const priceInfo = (p) => ({ new: priceFor(p.id, "new") != null ? gbp(priceFor(p.id, "new")) : null, used: usedRange(p.id) });
  function contextFor(q, draft) {
    const b = Y.toBuild(state.ids);
    const parts_ = [];
    for (const cat of CATEGORIES) {
      const p = state.ids[cat.key] && partOf(cat.key, state.ids[cat.key]);
      if (p) parts_.push({ category: cat.label, name: p.name, specs: specsOf(cat.key, p), condition: state.conditions[cat.key] || "new", price: priceInfo(p), missingSpecs: Y.missingSpecs(cat.key, p) });
    }
    const pw = Y.estimatePower(b);
    const suggested = new Map();
    for (const x of draft.parts || []) suggested.set(x.p.id, { category: catBy[x.key].label, name: x.p.name, specs: specsOf(x.key, x.p), price: priceInfo(x.p) });
    for (const h of mentioned(normQ(q)).slice(0, 3)) if (!suggested.has(h.p.id)) suggested.set(h.p.id, { category: catBy[h.key].label, name: h.p.name, specs: specsOf(h.key, h.p), price: priceInfo(h.p) });
    return {
      site: "YKpchelper, UK, prices in GBP", livePrices: hasPrices(),
      build: { parts: parts_, missing: CATEGORIES.filter((c) => !state.ids[c.key]).map((c) => c.label), issues: Y.issues().map((i) => ({ severity: i.severity, message: i.message, why: i.why })),
        power: { estimatedW: pw.estimatedW, recommendedPsuW: pw.recommendedPsuW }, performance: Y.perfOf(b)?.label || null },
      engine: draft.text.join("\n"),
      suggestedParts: [...suggested.values()].slice(0, 8),
      templates: Y.templates.map((t) => t.name),
      performanceTiers: Y.TIERS.map(([max, label]) => label),
    };
  }
  async function askAI(q, draft) {
    if (aiOff) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await fetch("api/assistant", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ question: q, history: history.slice(-6), context: contextFor(q, draft) }) });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.answer) return { answer: data.answer };
      if (data.error === "not-configured" || r.status === 404 || r.status === 405) aiOff = true;
      return { error: data.error || "ai-error" };
    } catch { return { error: "network" }; }
    finally { clearTimeout(timer); }
  }
  async function send(q) {
    bubble("me", q);
    $("chat-input").value = "";
    const typing = el("div", "bubble bot typing");
    typing.append(el("span"), el("span"), el("span"));
    log().append(typing);
    log().scrollTop = log().scrollHeight;
    let draft;
    try { draft = ask(q); } catch (err) { console.error(err); draft = { text: ["Sorry, something went wrong working that out. Try asking another way."] }; }
    const ai = await askAI(q, draft);
    if (!ai) await new Promise((r) => setTimeout(r, 300));
    typing.remove();
    if (ai?.answer) {
      bubble("bot", { ...draft, text: ai.answer.split(/\n+/).filter(Boolean), ai: true });
      history.push({ role: "user", content: q }, { role: "assistant", content: ai.answer });
    } else {
      const note = ai?.error === "rate-limited" ? "You're asking quickly, so this answer comes from our built-in rules." : ai?.error === "daily-limit" ? "The AI has hit today's limit, so this answer comes from our built-in rules." : null;
      bubble("bot", note ? { ...draft, text: [...draft.text, note] } : draft);
      history.push({ role: "user", content: q }, { role: "assistant", content: draft.text.join("\n") });
    }
  }
  Y.ask = ask;

  // Row names open the part detail
  document.addEventListener("click", (e) => {
    const n = e.target.closest?.(".row .part-name");
    if (!n || e.target.closest(".row-status")) return;
    const row = n.closest(".row");
    const idx = [...$("rows").querySelectorAll(".row")].indexOf(row);
    const cat = CATEGORIES[idx];
    if (cat && state.ids[cat.key]) openPart(cat.key, state.ids[cat.key]);
  });

  // Saved builds or wishlist changed from the account (another device): redraw.
  window.addEventListener("yk:synced", () => { renderStrip(); renderers[document.body.dataset.route]?.(); });

  renderStrip();
  route();
})();
