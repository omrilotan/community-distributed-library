/**
 * `npm run languages`: every language built here, how much of it is
 * translated, and what is missing.
 */
import { report } from "./src/coverage.ts";
import { packs } from "./src/index.ts";

// A command's output, not a Worker's log.
process.stdout.write(`${report(packs).join("\n")}\n`);
