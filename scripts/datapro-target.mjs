// Which DataPro the batch checks run against: DataPro Desktop (default) or, with DATAPRO_APP=web,
// DataPro Web through the same tools (datapro_web_*). Usage: set DATAPRO_APP=web, then run a batch script.
export const WEB = process.env.DATAPRO_APP === "web";
export const SERVER = WEB ? "web-server.js" : "desktop-server.js";
export const tool = (name) => (WEB ? name.replace(/^datapro_desktop_/, "datapro_web_") : name);
