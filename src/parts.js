// Loads the parts database and turns a list of part ids into a build object.
const path = require("node:path");
const fs = require("node:fs");

const DATA_DIR = path.join(__dirname, "..", "data");
const CATEGORIES = ["cpus", "motherboards", "memory", "gpus", "psus", "cases", "coolers", "storage"];

function loadParts() {
  const db = {};
  for (const category of CATEGORIES) {
    db[category] = JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${category}.json`), "utf8"));
  }
  return db;
}

function find(db, category, id) {
  if (!id) return undefined;
  const part = db[category].find((p) => p.id === id);
  if (!part) throw new Error(`Unknown ${category} id: ${id}`);
  return part;
}

// ids: { cpu, motherboard, memory: [..], gpu, psu, case, cooler, storage: [..] }
function buildFromIds(db, ids) {
  return {
    cpu: find(db, "cpus", ids.cpu),
    motherboard: find(db, "motherboards", ids.motherboard),
    memory: (ids.memory ?? []).map((id) => find(db, "memory", id)),
    gpu: find(db, "gpus", ids.gpu),
    psu: find(db, "psus", ids.psu),
    case: find(db, "cases", ids.case),
    cooler: find(db, "coolers", ids.cooler),
    storage: (ids.storage ?? []).map((id) => find(db, "storage", id)),
  };
}

module.exports = { loadParts, buildFromIds, CATEGORIES };
