#!/usr/bin/env node
/**
 * stellarmind-mcp: the command a person types (goose setup, sign-in, version). The MCP servers
 * themselves are the stellarmind-yield, datapro-desktop-mcp and ymspro-mcp commands goose starts.
 */
const HELP = `stellarmind-mcp: set up and sign in for the Stellarmind MCP servers for goose.

  stellarmind-mcp setup       add Stellarmind Yield, DataPro Desktop and YMSPro to goose (setup --help)
  stellarmind-mcp login       sign in to YMSPro / DataPro Web in the dedicated browser window
  stellarmind-mcp --version`;

const sub = process.argv[2];
if (sub === "setup") {
  const { runSetup } = await import("./setup/goose.js");
  process.exit(await runSetup(process.argv.slice(3)));
} else if (sub === "login") {
  const { runLogin } = await import("./login.js");
  process.exit(await runLogin(process.argv[3], Number(process.argv[4] ?? 10)));
} else if (sub === "--version" || sub === "-v") {
  const { PACKAGE_VERSION } = await import("./config.js");
  console.log(PACKAGE_VERSION);
  process.exit(0);
} else {
  const help = sub === undefined || sub === "--help" || sub === "-h" || sub === "help";
  if (!help) console.error(`Unknown command "${sub}".\n`);
  (help ? console.log : console.error)(HELP);
  process.exit(help ? 0 : 1);
}
