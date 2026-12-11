import type { ApiCall, OpenPage, YmsDriver } from "./driver.js";

type Source = "WAT" | "Metrology";
export interface ImpactArgs {
  target: "cp" | "sp_ws" | "ft" | "ft_sp" | "wat";
  level?: "wafer" | "zone" | "site_zone";
  product_family?: string;
  test_type?: string;
  lot?: string;
  configure_only?: boolean;
  page_id?: string;
  limit?: number;
}

const levels = { wafer: "Wafer Level", zone: "Zone Level", site_zone: "Site Zone Correlation" };
const targets = { cp: "CP", sp_ws: "SP/WS", ft: "FT", ft_sp: "FT SP", wat: "WAT" };
const metTables = new Set([
  "/api/v1/prd/metrology/dashboard/impactYield/getImpactYieldTable",
  "/api/v1/prd/metrology/dashboard/impactYield/impactYieldTableByZone",
  "/api/v1/prd/metrology/dashboard/impactSp/getMetImpactSpTable",
  "/api/v1/prd/metrology/dashboard/impactwat/getImpactCorrelationTable",
]);

export function impactTableResult(call: ApiCall, limit: number) {
  if (call.failed || call.status !== 200) throw new Error("YMSPro impact table request failed: " + (call.failed ?? call.status));
  if (!call.response) return null; // A large response may exceed the driver's recording limit.
  const response = JSON.parse(call.response);
  if (response.code !== 0 && response.code !== 200) throw new Error(response.message || "YMSPro impact table error " + response.code);
  const rows = response.data ?? [];
  if (!Array.isArray(rows)) return null;
  return { status: rows.length ? "ok" : "no_data", message: response.message || undefined, rows: rows.slice(0,limit), total: rows.length,
    filter_request: call.request ? JSON.parse(call.request) : undefined, table_call_id: call.id };
}

async function selectFilter(op: OpenPage, name: string, value: string) {
  const label = op.page.locator(".column__lists--scroll:visible").getByText(name, { exact: true }).filter({ visible: true });
  const column = label.locator("xpath=ancestor::*[descendant::*[contains(@class, 'columnListScroll')]][1]").locator(".columnListScroll.filter-list:visible");
  if (await column.count() !== 1) return false;
  const item = column.getByTitle(value,{exact:true});
  if (await item.count() !== 1) return false;
  if (!await item.evaluate(el => el.classList.contains("active"))) await item.click({timeout:5000});
  const active = await column.locator(".columnsItem.active").evaluateAll(els => els.map(el => el.getAttribute("title")));
  return active.length === 1 && active[0] === value;
}

/** Advance the page's own wizard using its current selections. Keep it open for manual choices and captures. */
export async function impactWizard(d: YmsDriver, source: Source, a: ImpactArgs) {
  const target = source === "WAT" && a.target === "sp_ws" ? "CP SP/WS" : targets[a.target];
  const trail = [source, "Impact on " + target, levels[a.level ?? "wafer"]].join(" > ");
  const menu = await d.catalog();
  const entry = menu.find(p => p.trail.join(" > ") === trail);
  if (!entry) throw new Error("This account's menu has no " + trail + ". Use ymspro_pages to list available pages.");
  if (a.page_id && (a.product_family || a.test_type || a.lot)) throw new Error("Set filters on the open wizard with ymspro_act before resuming it.");
  const op = a.page_id ? d.get(a.page_id) : await d.open(entry.path);
  if (op.path !== entry.path) throw new Error("page_id belongs to " + op.title + "; select the matching impact page.");
  const base = { page: trail, page_id: op.id };
  const pause = async (reason?: string, status = "selection_required") => ({ ...base, status, message: reason,
    messages: await d.messages(op), snapshot: (await d.snapshot(op, { maxChars: 50_000 })).text });
  const button = (name: string) => op.page.getByRole("button",{ name, exact:true }).filter({visible:true}).last();
  try {
    if (!a.page_id) {
      if (!await button("ALL").isEnabled({timeout:5000})) return pause("Select the time range on the first filter screen.");
      await button("ALL").click({timeout:5000});
      if (!(await d.settle(op)).settled) return pause("YMSPro is still loading filters.", "pending");
      for (const [name,value] of [["ProductFamily",a.product_family],["TestType",a.test_type],["LotID",a.lot]]) {
        if (value && !await selectFilter(op,name!,value)) return pause("Select " + name + " = " + value + " on the open filter screen.");
        if (value && !(await d.settle(op)).settled) return pause("YMSPro is still loading filter candidates.", "pending");
      }
    }
    if (a.configure_only) return pause("Set filters with ymspro_act, then resume with page_id.", "ready");
    let since = 0;
    for (let step = 0; step < 3; step++) {
      const next = button("Next");
      const query = button("Query");
      const action = await next.count() ? next : await query.count() ? query : undefined;
      if (!action) break;
      if (!await action.isEnabled()) return pause("Complete the current filter screen.");
      since = op.calls.at(-1)?.id ?? 0;
      await action.click({timeout:5000});
      if (!(await d.settle(op)).settled) return pause("YMSPro is still processing this step.", "pending");
      const alerts = await op.page.getByRole("alert").allInnerTexts();
      if (alerts.some(t => t.trim())) return pause(alerts.filter(t => t.trim()).join(" ").trim());
      if (action === query) break;
    }
    if (await button("Next").count() || await button("Query").count()) return pause("The filter wizard is waiting for a selection.");
    const calls = op.calls.filter(c => c.id > since);
    const table = calls.filter(c => metTables.has(c.path)).at(-1);
    const result = table ? impactTableResult(table, a.limit ?? 50) : null;
    if (result) return { ...base, ...result };
    const tables = await d.readTables(op, { maxRows: a.limit ?? 50 });
    return { ...base, status: "page_result", tables, messages: await d.messages(op),
      note: "Use ymspro_capture for charts or ymspro_page_api_calls for the underlying request and response." };
  } catch (e) {
    return pause(String((e as Error).message).split("\n")[0], "error");
  }
}
