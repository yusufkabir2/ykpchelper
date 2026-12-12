const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { loadParts, buildFromIds } = require("../src/parts");
const { checkBuild } = require("../src/compatibility");
const { pickBuild } = require("../src/budget");

const db = loadParts();
const prices = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "sample-prices.json"), "utf8"));

for (const [budget, condition] of [[600, "cheapest"], [800, "new"], [1200, "used"], [3000, "new"]]) {
  test(`£${budget} ${condition} build fits budget and is compatible`, () => {
    const best = pickBuild(db, prices, budget, condition);
    assert.ok(best, "found a build");
    assert.ok(best.total <= budget);
    const r = checkBuild(buildFromIds(db, best.ids));
    assert.deepStrictEqual(r.issues.filter((i) => i.severity !== "info"), []);
    if (condition !== "cheapest") assert.ok(Object.values(best.conditions).every((c) => c === condition));
  });
}

test("more budget never gives a worse build", () => {
  assert.ok(pickBuild(db, prices, 1500).score >= pickBuild(db, prices, 800).score);
});

test("impossible budget returns null", () => {
  assert.strictEqual(pickBuild(db, prices, 100), null);
});
