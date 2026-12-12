// Prints the compatibility report for a sample build: node src/demo.js
const { loadParts, buildFromIds } = require("./parts");
const { checkBuild } = require("./compatibility");

const db = loadParts();
const build = buildFromIds(db, {
  cpu: "ryzen7-7800x3d",
  motherboard: "msi-b550-a-pro",
  memory: ["corsair-vengeance-ddr5-32-6000"],
  gpu: "nvidia-rtx4090-fe",
  psu: "corsair-cx550",
  case: "cm-masterbox-q300l",
  storage: ["samsung-990-pro-1tb"],
});
const result = checkBuild(build);
const icon = { error: "✖", warning: "⚠", info: "ℹ" };
console.log(`Compatible: ${result.compatible ? "yes" : "no"}`);
console.log(`Estimated power: ${result.power.estimatedW}W, recommended PSU: ${result.power.recommendedPsuW}W\n`);
for (const i of result.issues) console.log(`${icon[i.severity]} ${i.message}\n   ${i.why}\n`);
