/**
 * DataPro Web reuses the DataPro Desktop tool definitions; these rewrite their names and texts.
 * Only wording that names the app or its tools changes; behaviour comes from the shared code.
 */
const PHRASES: [RegExp, string][] = [
  [/datapro_desktop_/g, "datapro_web_"],
  [/DataPro Desktop's/g, "DataPro Web's"],
  [/DataPro Desktop/g, "DataPro Web"],
  [/the open DataPro Web workbook/g, "the open DataPro Web workbook"],
  [/the DataPro window/g, "the DataPro Web workbook"],
  [/DataPro's window/g, "the DataPro Web workbook"],
  [/the open window/g, "the open workbook"],
  [/in the window/g, "in the workbook"],
  [/Picture of the DataPro Web window/g, "Picture of the DataPro Web workbook"],
  [/: it works while the window is behind other windows and never moves, focuses[^.]*\./g, " in the hidden browser; nothing appears on the user's screen."],
  [/ \(the window is not brought to the front\)/g, " (in the hidden browser)"],
];

export function webText(t: string): string {
  let s = t;
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  return s;
}
