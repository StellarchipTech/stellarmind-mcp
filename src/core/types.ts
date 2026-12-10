/** One wafer-test record: one test of one wafer at one stage (a retest is a separate record). */
export interface WaferTest {
  recordId: string; // YMS logID: keeps repeat tests of the same wafer distinguishable
  productFamily: string;
  stage: string; // TestType, e.g. CP1 / CP2
  lotId: string;
  waferId: string; // always text
  waferNo: string;
  testTime: string; // "YYYY-MM-DD HH:mm:ss" as reported by YMS
  testProgram: string | null;
  yieldPct: number; // hard-bin yield, 0–100
  ymsLowYieldFlag: number | null; // preserved exactly as YMS reported it
  sourceScreenFlag: number | null; // a screen flag carried in the source file (e.g. BelowStageP05)
  bins: Record<string, number>; // bin code → % of tested die (blank source cells counted as 0)
  equipment: Partial<Record<EquipmentField, string>>;
}

export type EquipmentField = "Tester" | "TesterType" | "Prober" | "ProbeCard" | "Facility" | "TestProgram" | "ProbeSite";

export const EQUIPMENT_FIELDS: EquipmentField[] = ["Tester", "TesterType", "Prober", "ProbeCard", "Facility", "TestProgram", "ProbeSite"];

export type RetestPolicy = "all_records" | "latest_per_wafer_stage" | "first_per_wafer_stage";

export interface DateWindow {
  start: string; // inclusive, YYYY-MM-DD
  end: string; // inclusive, YYYY-MM-DD
  basis: "test_time";
}

export interface BinInfo {
  name?: string;
  category?: "pass" | "contact" | "scan" | "memory" | "analog" | "functional" | "other";
}

export interface ProductDefinition {
  product: string;
  passBins: string[];
  bins: Record<string, BinInfo>;
  binNameSource: string;
}
