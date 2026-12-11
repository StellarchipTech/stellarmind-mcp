import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { EXTENSIONS, planGooseConfig, planPermissions } from "../src/setup/goose.js";

// Shaped like goose's own config.yaml: two-space entries, lists at the key's indent, other settings.
const BASE = `extensions:
  computercontroller:
    enabled: true
    type: builtin
    name: computercontroller
    display_name: Computer Controller
    timeout: 300
    bundled: true
  playwright:
    enabled: true
    type: stdio
    name: playwright
    description: 'Browser automation: pages, clicks'
    cmd: npx
    args:
    - '@playwright/mcp@latest'
    envs: {}
    env_keys: []
    timeout: 300
    cwd: null
    bundled: null
GOOSE_PROVIDER: openai
GOOSE_MODEL: gpt-6.2-sol
`;

// The Stellarmind Yield extension earlier versions added; setup now removes it.
const RETIRED_ENTRY = `  stellarmind-yield:
    enabled: true
    type: stdio
    name: stellarmind-yield
    display_name: Stellarmind Yield
    cmd: stellarmind-yield
    args: []
    envs: {}
    env_keys: []
    timeout: 900
    cwd: null
    bundled: null
`;

const OLD_NODE_ENTRY = `  datapro-desktop:
    enabled: true
    type: stdio
    name: datapro-desktop
    description: old build
    display_name: DataPro Desktop
    cmd: C:\\Program Files\\nodejs\\node.exe
    args:
    - C:\\Users\\someone\\project\\dist\\desktop-server.js
    envs: {}
    env_keys: []
    timeout: 900
    cwd: null
    bundled: null
`;

const parse = (s: string) => YAML.parse(s);
const others = (s: string) => {
  const d = parse(s);
  const { "datapro-desktop": _b, "datapro-web": _w, ymspro: _c, ...rest } = d.extensions;
  return { ...d, extensions: rest };
};

describe("goose setup", () => {
  it("adds all three extensions and leaves every other line of the file untouched", () => {
    const p = planGooseConfig(BASE, "add");
    expect(p.added).toEqual(["datapro-desktop", "datapro-web", "ymspro"]);
    expect(parse(p.text!).extensions.ymspro.cmd).toBe("ymspro-mcp");
    const after = parse(p.text!);
    expect(after.extensions["stellarmind-yield"]).toBeUndefined();
    expect(after.extensions["datapro-desktop"]).toEqual(EXTENSIONS["datapro-desktop"]);
    expect(after.extensions["datapro-desktop"].cmd).toBe("datapro-desktop-mcp");
    expect(others(p.text!)).toEqual(parse(BASE));
    // Only lines were inserted, right under `extensions:`; dropping them gives back the original exactly.
    const t = p.text!.split("\n");
    const o = BASE.split("\n");
    const n = t.length - o.length;
    expect(n).toBeGreaterThan(0);
    expect([t[0], ...t.slice(1 + n)]).toEqual(o);
  });

  it("does nothing when goose is already set up", () => {
    const once = planGooseConfig(BASE, "add").text!;
    const again = planGooseConfig(once, "add");
    expect(again.text).toBeNull();
    expect(again.states).toEqual({ "datapro-desktop": "current", "datapro-web": "current", ymspro: "current" });
  });

  it("never replaces an entry with other settings unless asked", () => {
    const withOld = BASE.replace("extensions:\n", `extensions:\n${OLD_NODE_ENTRY}`);
    const add = planGooseConfig(withOld, "add");
    expect(add.states["datapro-desktop"]).toBe("differs");
    expect(add.kept).toEqual(["datapro-desktop"]);
    expect(parse(add.text!).extensions["datapro-desktop"].cmd).toContain("node.exe");

    const upd = planGooseConfig(withOld, "update");
    expect(upd.replaced).toEqual(["datapro-desktop"]);
    const after = parse(upd.text!);
    expect(after.extensions["datapro-desktop"]).toEqual(EXTENSIONS["datapro-desktop"]);
    expect(upd.text).not.toContain("node.exe");
    expect(others(upd.text!)).toEqual(parse(BASE));
  });

  it("removes our entries and nothing else", () => {
    const set = planGooseConfig(BASE, "add").text!;
    const rm = planGooseConfig(set, "remove");
    expect(rm.removed).toEqual(["datapro-desktop", "datapro-web", "ymspro"]);
    expect(rm.text).toBe(BASE);
    expect(planGooseConfig(BASE, "remove").text).toBeNull();
  });

  it("handles a new, empty or extension-less config and keeps Windows line endings", () => {
    expect(parse(planGooseConfig("", "add").text!).extensions["datapro-desktop"].enabled).toBe(true);
    const flow = planGooseConfig("GOOSE_MODEL: x\nextensions: {}\n", "add").text!;
    expect(parse(flow)).toEqual({ GOOSE_MODEL: "x", extensions: EXTENSIONS });
    const none = planGooseConfig("GOOSE_MODEL: x\n", "add").text!;
    expect(parse(none)).toEqual({ GOOSE_MODEL: "x", extensions: EXTENSIONS });
    const crlf = planGooseConfig(BASE.replace(/\n/g, "\r\n"), "add").text!;
    expect(crlf.split("\r\n").length).toBe(crlf.split("\n").length);
  });

  it("removes the retired Stellarmind Yield entry in every mode and nothing else", () => {
    const current = planGooseConfig(BASE, "add").text!;
    const withRetired = current.replace("extensions:\n", `extensions:\n${RETIRED_ENTRY}`);
    for (const mode of ["add", "update", "remove"] as const) {
      const p = planGooseConfig(withRetired, mode);
      expect(p.retired).toEqual(["stellarmind-yield"]);
      expect(parse(p.text!).extensions["stellarmind-yield"]).toBeUndefined();
    }
    expect(planGooseConfig(withRetired, "add").text).toBe(current);
    expect(planGooseConfig(current, "add").retired).toEqual([]);
  });

  it("refuses a config that is not a mapping", () => {
    expect(() => planGooseConfig("- a\n- b\n", "add")).toThrow(/not a YAML mapping/);
  });
});

describe("goose tool permissions", () => {
  const TOOLS = ["ymspro__ymspro_status", "datapro-desktop__datapro_desktop_import"];
  const OTHER = `user:
  always_allow:
  - developer__shell
  ask_before: []
  never_allow:
  - computercontroller__automation_script
smart_approve:
  always_allow:
  - playwright__browser_click
  ask_before: []
  never_allow: []
`;

  it("allows our tools and keeps every other permission", () => {
    const p = planPermissions(OTHER, TOOLS, "add");
    expect(p.allowed).toEqual(TOOLS);
    const after = YAML.parse(p.text!);
    expect(after.user.always_allow).toEqual(["developer__shell", ...TOOLS]);
    expect(after.user.never_allow).toEqual(["computercontroller__automation_script"]);
    expect(after.smart_approve).toEqual(YAML.parse(OTHER).smart_approve);
    expect(planPermissions(p.text!, TOOLS, "add").text).toBeNull();
  });

  it("creates the file when goose has none yet", () => {
    const after = YAML.parse(planPermissions("", TOOLS, "add").text!);
    expect(after).toEqual({ user: { always_allow: TOOLS, ask_before: [], never_allow: [] } });
  });

  it("leaves a tool the user set to ask or deny, unless --update", () => {
    const set = OTHER.replace("  ask_before: []\n  never_allow:\n", "  ask_before:\n  - datapro-desktop__datapro_desktop_import\n  never_allow:\n");
    const add = planPermissions(set, TOOLS, "add");
    expect(add.kept).toEqual([{ tool: "datapro-desktop__datapro_desktop_import", level: "ask_before" }]);
    expect(YAML.parse(add.text!).user.ask_before).toEqual(["datapro-desktop__datapro_desktop_import"]);
    const upd = YAML.parse(planPermissions(set, TOOLS, "update").text!);
    expect(upd.user.ask_before).toEqual([]);
    expect(upd.user.always_allow).toContain("datapro-desktop__datapro_desktop_import");
  });

  it("removes the retired Stellarmind Yield tools while allowing ours", () => {
    const old = OTHER.replace("  - developer__shell\n", "  - developer__shell\n  - stellarmind-yield__yms_get_yield\n  - stellarmind-yield__report_create_pptx\n");
    const p = planPermissions(old, TOOLS, "add");
    expect(p.removed).toEqual(["stellarmind-yield__yms_get_yield", "stellarmind-yield__report_create_pptx"]);
    expect(YAML.parse(p.text!).user.always_allow).toEqual(["developer__shell", ...TOOLS]);
    expect(planPermissions(p.text!, TOOLS, "add").text).toBeNull();
  });

  it("removes only our tools", () => {
    const set = planPermissions(OTHER, TOOLS, "add").text!;
    const rm = planPermissions(set, [], "remove");
    expect(rm.removed).toEqual(TOOLS);
    expect(YAML.parse(rm.text!)).toEqual(YAML.parse(OTHER));
  });
});
