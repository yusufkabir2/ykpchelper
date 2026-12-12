// Compatibility checker for a PC build.
// A build is { cpu, motherboard, memory: [..], gpu, psu, case, cooler, storage: [..] }
// where each value is a part object from the data/ files (or missing).
// Returns { issues, power } where each issue has a severity:
//   "error"   - the build will not work or the parts physically won't fit
//   "warning" - it may work, but a beginner should change something
//   "info"    - helpful notes, nothing wrong

const BASE_SYSTEM_POWER_W = 50; // fans, drives, motherboard, USB devices
const PSU_HEADROOM = 1.4; // aim to run the PSU at about 70% load

function issue(severity, rule, message, why) {
  return { severity, rule, message, why };
}

function estimatePower(build) {
  const cpuW = build.cpu ? build.cpu.peakPowerW ?? build.cpu.tdpW : 0;
  const gpuW = build.gpu ? build.gpu.boardPowerW : 0;
  const memoryW = (build.memory ?? []).reduce((sum, kit) => sum + kit.modules * 3, 0);
  const storageW = (build.storage ?? []).length * 6;
  const estimatedW = cpuW + gpuW + memoryW + storageW + BASE_SYSTEM_POWER_W;
  let recommendedPsuW = Math.ceil((estimatedW * PSU_HEADROOM) / 50) * 50;
  if (build.gpu?.recommendedPsuW) {
    recommendedPsuW = Math.max(recommendedPsuW, build.gpu.recommendedPsuW);
  }
  return { estimatedW, recommendedPsuW, breakdown: { cpuW, gpuW, memoryW, storageW, baseW: BASE_SYSTEM_POWER_W } };
}

function checkBuild(build) {
  const issues = [];
  const { cpu, motherboard: mb, gpu, psu, cooler } = build;
  const pcCase = build.case;
  const memory = build.memory ?? [];
  const storage = build.storage ?? [];

  // CPU <-> motherboard socket
  if (cpu && mb && cpu.socket !== mb.socket) {
    issues.push(issue("error", "cpu-socket",
      `${cpu.name} won't fit in the ${mb.name}.`,
      `The CPU uses the ${cpu.socket} socket but the motherboard has the ${mb.socket} socket. They must match, so pick a motherboard with the ${cpu.socket} socket, or a CPU made for ${mb.socket}.`));
  }

  // Memory type
  for (const kit of memory) {
    if (mb && kit.type !== mb.memoryType) {
      issues.push(issue("error", "memory-type",
        `${kit.name} won't work with the ${mb.name}.`,
        `The motherboard only takes ${mb.memoryType} memory, and this kit is ${kit.type}. The slots are physically different, so it won't even go in.`));
    }
    if (cpu && !cpu.memoryTypes.includes(kit.type)) {
      issues.push(issue("error", "cpu-memory-type",
        `${cpu.name} doesn't support ${kit.type} memory.`,
        `This CPU works with ${cpu.memoryTypes.join(" or ")} only.`));
    }
  }

  // Memory slot count
  const modules = memory.reduce((sum, kit) => sum + kit.modules, 0);
  if (mb && modules > mb.memorySlots) {
    issues.push(issue("error", "memory-slots",
      `Too many memory sticks: ${modules} sticks but the ${mb.name} has ${mb.memorySlots} slots.`,
      "Each stick needs its own slot. Choose a kit with fewer, bigger sticks."));
  }
  if (memory.length > 1) {
    issues.push(issue("warning", "mixed-memory-kits",
      "You've picked more than one memory kit.",
      "Mixing kits can make the PC unstable or run memory slower. One kit with all the sticks you need is safer."));
  }

  // Motherboard <-> case size
  if (mb && pcCase && !pcCase.supportedFormFactors.includes(mb.formFactor)) {
    issues.push(issue("error", "case-motherboard-size",
      `The ${mb.name} is too big for the ${pcCase.name}.`,
      `This motherboard is ${mb.formFactor} size, but the case only fits ${pcCase.supportedFormFactors.join(", ")}.`));
  }

  // Older boards that need a BIOS update (or won't work) with newer CPUs
  if (cpu && mb && cpu.socket === mb.socket && mb.chipset) {
    if (cpu.socket === "AM4" && cpu.generation === 5 && /^(A320|B350|X370|B450|X470)$/.test(mb.chipset)) {
      issues.push(issue("warning", "bios-update",
        `The ${mb.name} may need a BIOS update before it works with the ${cpu.name}.`,
        "Older AM4 boards only support Ryzen 5000 CPUs after an update. Ask the seller if it's been updated, or look for a board with \"BIOS Flashback\", which lets you update it without a working CPU."));
    }
    if (cpu.socket === "LGA1200" && cpu.generation === 11 && /^(H410|B460)$/.test(mb.chipset)) {
      issues.push(issue("error", "chipset-generation",
        `The ${mb.name} doesn't support 11th gen Intel CPUs like the ${cpu.name}.`,
        "H410 and B460 boards only work with 10th gen. Pick a 500-series board (like B560) or a 10th gen CPU."));
    }
  }

  // Sizes we couldn't confirm (common for parts from shop feeds)
  const unknown = [];
  if (gpu && pcCase && (gpu.lengthMm == null || pcCase.maxGpuLengthMm == null)) unknown.push("graphics card length");
  const liquid = cooler?.type === "liquid";
  if (cooler && pcCase && !liquid && (cooler.heightMm == null || pcCase.maxCoolerHeightMm == null)) unknown.push("cooler height");
  if (liquid && pcCase && (cooler.radiatorMm == null || pcCase.radiatorSizes == null)) unknown.push("radiator fit");
  if (cooler && cpu && cooler.sockets == null) unknown.push("cooler socket support");
  if (unknown.length) {
    issues.push(issue("info", "unchecked-sizes",
      `We couldn't check: ${unknown.join(", ")}.`,
      "We don't have exact measurements for one of these parts yet. Compare the sizes on the product pages before buying."));
  }

  // Liquid cooler radiator must have a mounting spot in the case
  if (liquid && pcCase && cooler.radiatorMm != null && pcCase.radiatorSizes != null && !pcCase.radiatorSizes.includes(cooler.radiatorMm)) {
    issues.push(issue("error", "radiator-fit",
      `The ${cooler.name}'s ${cooler.radiatorMm}mm radiator doesn't fit in the ${pcCase.name}.`,
      `This case has room for ${pcCase.radiatorSizes.length ? pcCase.radiatorSizes.map((r) => r + "mm").join(", ") + " radiators" : "no radiators"}. Pick a smaller liquid cooler, an air cooler, or a bigger case.`));
  }

  // GPU length
  if (gpu && pcCase && gpu.lengthMm != null && pcCase.maxGpuLengthMm != null && gpu.lengthMm > pcCase.maxGpuLengthMm) {
    issues.push(issue("error", "gpu-length",
      `The ${gpu.name} is too long for the ${pcCase.name}.`,
      `The card is ${gpu.lengthMm}mm long and the case fits cards up to ${pcCase.maxGpuLengthMm}mm.`));
  }

  // Cooler
  if (cooler && cpu && cooler.sockets && !cooler.sockets.includes(cpu.socket)) {
    issues.push(issue("error", "cooler-socket",
      `The ${cooler.name} doesn't mount on ${cpu.socket} CPUs.`,
      `This cooler supports ${cooler.sockets.join(", ")} only.`));
  }
  if (cooler && pcCase && !liquid && cooler.heightMm != null && pcCase.maxCoolerHeightMm != null && cooler.heightMm > pcCase.maxCoolerHeightMm) {
    issues.push(issue("error", "cooler-height",
      `The ${cooler.name} is too tall for the ${pcCase.name}.`,
      `The cooler is ${cooler.heightMm}mm tall and the case fits coolers up to ${pcCase.maxCoolerHeightMm}mm, so the side panel won't close.`));
  }
  if (cooler && cpu && cooler.maxTdpW && cpu.tdpW > cooler.maxTdpW) {
    issues.push(issue("warning", "cooler-capacity",
      `The ${cooler.name} may struggle to keep the ${cpu.name} cool.`,
      `The CPU is rated at ${cpu.tdpW}W but the cooler is rated for about ${cooler.maxTdpW}W. Expect it to run hot and loud.`));
  }
  if (cpu && !cooler) {
    if (cpu.includesCooler) {
      issues.push(issue("info", "stock-cooler",
        `The ${cpu.name} comes with a cooler in the box, so you don't need to buy one.`,
        "The included cooler is fine for normal use. A better one is quieter, but optional."));
    } else if (cpu.includesCooler == null) {
      issues.push(issue("warning", "maybe-no-cooler",
        `Check whether the ${cpu.name} comes with a cooler.`,
        "Some versions come with one in the box and some don't (\"tray\" or used CPUs usually don't). If the listing doesn't mention a cooler, add one."));
    } else {
      issues.push(issue("error", "no-cooler",
        `The ${cpu.name} doesn't come with a cooler. You need to add one.`,
        "Without a cooler the CPU overheats and shuts down within seconds."));
    }
  }

  // Display output
  if (cpu && !gpu && cpu.integratedGraphics === false) {
    issues.push(issue("error", "no-display-output",
      `The ${cpu.name} has no built-in graphics, so you need a graphics card.`,
      "Without one, there's nothing to plug your monitor into. CPUs with an \"F\" at the end never have built-in graphics."));
  }

  // Power
  const power = estimatePower(build);
  if (psu) {
    if (psu.wattage < power.estimatedW) {
      issues.push(issue("error", "psu-too-small",
        `The ${psu.name} is too weak for this build.`,
        `The parts can draw about ${power.estimatedW}W but the power supply only gives ${psu.wattage}W. The PC would shut off under load. Get at least ${power.recommendedPsuW}W.`));
    } else if (psu.wattage < power.recommendedPsuW) {
      issues.push(issue("warning", "psu-low-headroom",
        `The ${psu.name} is cutting it close.`,
        `The build draws about ${power.estimatedW}W. We recommend ${power.recommendedPsuW}W or more so the power supply isn't pushed to its limit.`));
    }
    if (pcCase && !pcCase.psuFormFactors.includes(psu.formFactor)) {
      if (psu.formFactor === "SFX" && pcCase.psuFormFactors.includes("ATX")) {
        issues.push(issue("info", "psu-sfx-in-atx",
          "Your SFX power supply is smaller than the case expects.",
          "It will fit, but you may need an SFX-to-ATX bracket (often in the PSU box)."));
      } else {
        issues.push(issue("error", "psu-size",
          `The ${psu.name} won't fit in the ${pcCase.name}.`,
          `The case takes ${pcCase.psuFormFactors.join(", ")} power supplies, and this is ${psu.formFactor}.`));
      }
    }
  }

  // Storage
  const m2Drives = storage.filter((d) => d.interface === "M.2").length;
  if (mb && mb.m2Slots != null && m2Drives > mb.m2Slots) {
    issues.push(issue("error", "m2-slots",
      `Too many M.2 drives: ${m2Drives} picked but the ${mb.name} has ${mb.m2Slots} M.2 slots.`,
      "Swap one for a SATA SSD, or pick a motherboard with more M.2 slots."));
  }

  // Missing parts
  const required = { cpu: "CPU", motherboard: "motherboard", psu: "power supply", case: "case" };
  const missing = Object.entries(required).filter(([key]) => !build[key]).map(([, label]) => label);
  if (memory.length === 0) missing.push("memory (RAM)");
  if (storage.length === 0) missing.push("storage (SSD)");
  if (missing.length) {
    issues.push(issue("info", "missing-parts",
      `Still needed: ${missing.join(", ")}.`,
      "Every PC needs these before it can turn on."));
  }

  return { compatible: !issues.some((i) => i.severity === "error"), issues, power };
}

// Works in Node (require) and in the browser (window.Compatibility).
if (typeof module !== "undefined" && module.exports) {
  module.exports = { checkBuild, estimatePower };
} else {
  window.Compatibility = { checkBuild, estimatePower };
}
