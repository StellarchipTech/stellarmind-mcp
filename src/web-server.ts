#!/usr/bin/env node
/**
 * DataPro Web MCP server (stdio): works in DataPro Web workbooks in a hidden browser, with the YMSPro sign-in. See datapro-server.ts.
 */
if (process.argv[2] === "--version") {
  const { PACKAGE_VERSION } = await import("./config.js");
  console.log(PACKAGE_VERSION);
  process.exit(0);
}
const { runDataProServer } = await import("./datapro-server.js");
await runDataProServer("web");
