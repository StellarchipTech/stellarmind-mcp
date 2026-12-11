#!/usr/bin/env node
/**
 * DataPro Desktop MCP server (stdio): drives the APX-DataPro window the engineer has open. See datapro-server.ts.
 */
if (process.argv[2] === "--version") {
  const { PACKAGE_VERSION } = await import("./config.js");
  console.log(PACKAGE_VERSION);
  process.exit(0);
}
const { runDataProServer } = await import("./datapro-server.js");
await runDataProServer("desktop");
