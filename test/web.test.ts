import { describe, expect, it } from "vitest";
import { webPath } from "../src/web/app.js";
import { webText } from "../src/tools/web-text.js";

describe("DataPro Web runs the DataPro Desktop backend calls", () => {
  const ws = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
  it("puts the workspace after the path, as DataPro Web's own front end does", () => {
    expect(webPath("/api/v1/g/data/tables", ws)).toBe(`/api/v1/yms/drilldown/data/tables/${ws}`);
    expect(webPath("/api/v1/g/stats/spc/run", ws)).toBe(`/api/v1/yms/drilldown/stats/spc/run/${ws}`);
    expect(webPath("/api/v1/g/table/data/queryByIndex", ws)).toBe(`/api/v1/yms/drilldown/table/data/queryByIndex/${ws}`);
  });
  it("keeps ids after the workspace", () => {
    expect(webPath("/api/v1/g/table/getTotalRows/T1", ws)).toBe(`/api/v1/yms/drilldown/table/getTotalRows/${ws}/T1`);
  });
  it("leaves the workspace out where DataPro Web does", () => {
    expect(webPath("/api/v1/g/plugin/parser", ws)).toBe("/api/v1/yms/drilldown/plugin/parser");
    expect(webPath("/api/v1/g/stats/doe/run", ws)).toBe("/api/v1/yms/drilldown/stats/doe/run");
  });
  it("passes portal paths through", () => {
    expect(webPath("/api/v1/yms/drilldown/workbook/list", ws)).toBe("/api/v1/yms/drilldown/workbook/list");
  });
});

describe("DataPro Web tool texts", () => {
  it("names the Web tools and app", () => {
    expect(webText("Call datapro_desktop_import_formats in DataPro Desktop's list")).toBe("Call datapro_web_import_formats in DataPro Web's list");
    expect(webText("Picture of the DataPro Desktop window")).toBe("Picture of the DataPro Web workbook");
  });
});
