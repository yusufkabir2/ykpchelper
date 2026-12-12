const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { loadParts, buildFromIds } = require("../src/parts");
const { checkBuild } = require("../src/compatibility");

const db = loadParts();
const templates = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "templates.json"), "utf8"));
const rules = (result, severity) => result.issues.filter((i) => !severity || i.severity === severity).map((i) => i.rule);
const check = (ids) => checkBuild(buildFromIds(db, ids));

for (const t of templates) {
  test(`template "${t.name}" has no errors or warnings`, () => {
    const result = check(t.parts);
    assert.deepStrictEqual(rules(result, "error"), []);
    assert.deepStrictEqual(rules(result, "warning"), []);
    assert.ok(result.compatible);
  });
}

const good = templates.find((t) => t.id === "amd-mid").parts;

test("AM4 CPU on AM5 board is an error", () => {
  const r = check({ ...good, cpu: "ryzen5-5600" });
  assert.ok(rules(r, "error").includes("cpu-socket"));
  assert.strictEqual(r.compatible, false);
});

test("DDR4 kit on DDR5 board is an error", () => {
  assert.ok(rules(check({ ...good, memory: ["kingston-fury-beast-ddr4-16-3200"] }), "error").includes("memory-type"));
});

test("ATX board in mini-ITX case is an error", () => {
  const r = check({ ...good, motherboard: "msi-b650-gaming-plus-wifi", case: "fractal-terra", cooler: "noctua-nh-l9a-am5", psu: "corsair-sf750", gpu: "nvidia-rtx4070super-fe" });
  assert.deepStrictEqual(rules(r, "error"), ["case-motherboard-size"]);
});

test("tall cooler in small case is an error", () => {
  const r = check({ ...good, motherboard: "asus-rog-strix-b650e-i", case: "fractal-terra", psu: "corsair-sf750", gpu: "nvidia-rtx4070super-fe" });
  assert.deepStrictEqual(rules(r, "error"), ["cooler-height"]);
});

test("ATX PSU in SFX-only case is an error", () => {
  const r = check({ ...good, motherboard: "asus-rog-strix-b650e-i", case: "fractal-terra", cooler: "noctua-nh-l9a-am5", gpu: "nvidia-rtx4070super-fe" });
  assert.ok(rules(r, "error").includes("psu-size"));
});

test("SFX PSU in ATX case is just a note", () => {
  const r = check({ ...good, psu: "corsair-sf750" });
  assert.ok(rules(r, "info").includes("psu-sfx-in-atx"));
  assert.ok(r.compatible);
});

test("RTX 4090 on a 550W PSU is an error, 750W is a warning", () => {
  assert.ok(rules(check({ ...good, gpu: "nvidia-rtx4090-fe", psu: "corsair-cx550" }), "error").includes("psu-too-small"));
  assert.ok(rules(check({ ...good, gpu: "nvidia-rtx4090-fe", psu: "corsair-rm750e" }), "warning").includes("psu-low-headroom"));
  assert.ok(check({ ...good, gpu: "nvidia-rtx4090-fe", psu: "bequiet-pure-power-12m-850" }).compatible);
});

test("F-series CPU with no GPU has no display output", () => {
  const intel = templates.find((t) => t.id === "intel-budget").parts;
  assert.ok(rules(check({ ...intel, gpu: undefined }), "error").includes("no-display-output"));
});

test("CPU with built-in graphics is fine without a GPU", () => {
  assert.ok(check({ ...good, gpu: undefined }).compatible);
});

test("CPU without a boxed cooler needs one", () => {
  assert.ok(rules(check({ ...good, cpu: "ryzen7-7800x3d", cooler: undefined }), "error").includes("no-cooler"));
  assert.ok(rules(check({ ...good, cooler: undefined }), "info").includes("stock-cooler"));
});

test("low-profile AM5 cooler on Intel is an error, and weak for a 120W CPU", () => {
  const intel = templates.find((t) => t.id === "intel-mid").parts;
  assert.ok(rules(check({ ...intel, cooler: "noctua-nh-l9a-am5" }), "error").includes("cooler-socket"));
  assert.ok(rules(check({ ...good, cpu: "ryzen7-7800x3d", cooler: "noctua-nh-l9a-am5" }), "warning").includes("cooler-capacity"));
});

test("too many sticks / M.2 drives", () => {
  const r = check({ ...good, motherboard: "asus-rog-strix-b650e-i", case: "nzxt-h5-flow",
    memory: ["corsair-vengeance-ddr5-32-6000", "gskill-flare-x5-32-6000"],
    storage: ["samsung-990-pro-1tb", "wd-blue-sn580-1tb", "samsung-990-pro-1tb"] });
  assert.ok(rules(r, "error").includes("memory-slots"));
  assert.ok(rules(r, "error").includes("m2-slots"));
  assert.ok(rules(r, "warning").includes("mixed-memory-kits"));
});

test("power estimate is shown and sensible", () => {
  const r = check(good);
  assert.strictEqual(r.power.estimatedW, 88 + 304 + 6 + 6 + 50);
  assert.strictEqual(r.power.recommendedPsuW, 750);
});

test("empty build lists what's missing", () => {
  const r = check({});
  assert.ok(rules(r, "info").includes("missing-parts"));
});

test("liquid cooler radiator must fit the case", () => {
  const cpu = { name: "CPU", socket: "AM5", tdpW: 120 };
  const aio = { name: "AIO 360", type: "liquid", radiatorMm: 360, heightMm: null, sockets: ["AM5"] };
  const small = { name: "Small case", supportedFormFactors: ["Micro-ATX"], maxCoolerHeightMm: 150, radiatorSizes: [120, 240] };
  const big = { ...small, name: "Big case", radiatorSizes: [240, 360] };
  const { checkBuild } = require("../src/compatibility");
  assert.ok(checkBuild({ cpu, cooler: aio, case: small }).issues.some((i) => i.rule === "radiator-fit"));
  const ok = checkBuild({ cpu, cooler: aio, case: big }).issues;
  assert.ok(!ok.some((i) => ["radiator-fit", "cooler-height"].includes(i.rule)));
  assert.ok(!ok.some((i) => i.rule === "unchecked-sizes"));
});
