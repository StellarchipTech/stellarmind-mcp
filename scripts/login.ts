/**
 * Open the dedicated browser profile for an environment and wait for the user to sign in.
 * Usage: npx tsx scripts/login.ts [environment] [timeoutMinutes]   (installed: stellarmind-yield login ...)
 */
import { runLogin } from "../src/login.js";

process.exit(await runLogin(process.argv[2], Number(process.argv[3] ?? 10)));
