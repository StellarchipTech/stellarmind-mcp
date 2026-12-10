import { existsSync, readFileSync } from "node:fs";
import { productFile } from "../config.js";
import type { BinInfo, ProductDefinition } from "./types.js";

export function loadProduct(product: string): ProductDefinition {
  const file = productFile(product);
  if (!file || !existsSync(file)) {
    return { product, passBins: [], bins: {}, binNameSource: "No bin dictionary configured; bins reported by code only." };
  }
  return JSON.parse(readFileSync(file, "utf8")) as ProductDefinition;
}

const CATEGORY_BY_NAME: [RegExp, NonNullable<BinInfo["category"]>][] = [
  [/^pass/i, "pass"],
  [/cont|open|short/i, "contact"],
  [/scan/i, "scan"],
  [/ram|mem|fus/i, "memory"],
  [/leak|iddq|pmu|ldo|vdd|dc|_dc|ac_|analog|param/i, "analog"],
  [/func|speed|bist|usb/i, "functional"],
];

/**
 * Product definition: the configured dictionary if there is one, otherwise the bin legend YMS
 * reports for the product. Categories for legend-only bins are inferred from the bin name and
 * labelled as inferred; they only select which hypotheses to list, never a conclusion.
 */
export function productDefinition(product: string, legend: { bin: string; name: string; pass: boolean }[] = []): ProductDefinition {
  if (productFile(product) || !legend.length) return loadProduct(product);
  const bins: Record<string, BinInfo> = {};
  for (const b of legend) {
    const category = b.pass ? "pass" : (CATEGORY_BY_NAME.find(([re]) => re.test(b.name))?.[1] ?? "other");
    bins[b.bin] = { name: b.name, category };
  }
  return {
    product,
    passBins: legend.filter((b) => b.pass).map((b) => b.bin),
    bins,
    binNameSource: "YMS bin legend (checkBinlist); fail-bin categories inferred from bin names.",
  };
}

export function binLabel(def: ProductDefinition, bin: string): string {
  const name = def.bins[bin]?.name;
  return name ? `Bin ${bin} ${name}` : `Bin ${bin}`;
}

export function binInfo(def: ProductDefinition, bin: string): BinInfo {
  return def.bins[bin] ?? { category: "other" };
}

export function isPassBin(def: ProductDefinition, bin: string): boolean {
  return def.passBins.includes(bin) || def.bins[bin]?.category === "pass";
}

/**
 * What a fail-bin category can and cannot tell us. Every entry is a hypothesis, paired with the
 * evidence that would confirm or reject it. Nothing here is a confirmed physical root cause.
 */
export const CATEGORY_HYPOTHESES: Record<string, { suspected: string; confirmWith: string[] }> = {
  contact: {
    suspected: "Probe-to-pad contact problem (probe card needles, prober chuck/planarity, pad contamination) rather than a die defect.",
    confirmWith: [
      "Wafer map of this bin: touchdown-repeating or edge/sector pattern vs random scatter",
      "Bin rate split by probe site (site-to-site imbalance points to the card)",
      "Probe card and prober IDs for this wafer vs its lot peers, plus card cleaning/maintenance log",
      "Retest or re-probe result: contact fails that recover on retest are test-cell, not silicon",
    ],
  },
  scan: {
    suspected: "Digital logic failures under scan test: either process defects or test marginality, possibly secondary to poor contact.",
    confirmWith: [
      "Wafer map of the scan bins: clustered (process) vs touchdown-repeating (test cell)",
      "Overlap of scan-fail die with contact-fail die on the same wafer map",
      "Scan diagnosis / failing-pattern logs for a sample of die",
      "Same test program and tester on peer wafers in the lot",
    ],
  },
  memory: {
    suspected: "Memory array failures beyond repair capability (process defect density or repair-limit settings).",
    confirmWith: ["Bitmap / repair-analysis data", "Wafer map clustering", "Inline defect data for the lot"],
  },
  analog: {
    suspected: "Analog/DC parametric shift (process window or test limit).",
    confirmWith: ["Parametric value distributions vs limits", "WAT/PCM data for the lot", "Wafer map radial pattern"],
  },
  functional: {
    suspected: "Functional block failure (design-process interaction or test).",
    confirmWith: ["Wafer map clustering", "Failing-test datalog", "Peer comparison across lots"],
  },
  other: {
    suspected: "Unclassified fail bin; meaning not in the configured bin dictionary.",
    confirmWith: ["Bin definition from the test program owner", "Wafer map of this bin"],
  },
};
