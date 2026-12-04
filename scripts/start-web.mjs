import { execFileSync } from "node:child_process";

execFileSync(process.execPath, [
  "--import",
  "tsx",
  "-e",
  "require('./src/lib/env.ts').validateRuntimeEnv();",
], { stdio: "inherit", cwd: process.cwd() });

await import("../server.js");
