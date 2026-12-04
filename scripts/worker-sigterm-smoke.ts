import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

async function main() {
  const port = 18_081;
  const child = spawn(process.execPath, ["--import", "tsx", "src/workers/email-worker.ts"], {
    env: { ...process.env, PORT: String(port), WORKER_HEALTH_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });

  async function waitForReady() {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`Worker exited before readiness (code ${child.exitCode}):\n${output}`);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health/ready`);
        if (response.ok) return;
      } catch { /* process is still starting */ }
      await delay(250);
    }
    throw new Error(`Worker did not become ready within 20 seconds:\n${output}`);
  }

  try {
    await waitForReady();
    child.kill("SIGTERM");
    let timeout: NodeJS.Timeout | undefined;
    const exit = await Promise.race([
      new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
        child.once("exit", (code, signal) => resolve({ code, signal }));
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`Worker did not exit after SIGTERM:\n${output}`)), 30_000);
      }),
    ]).finally(() => { if (timeout) clearTimeout(timeout); });
    if (exit.code !== 0) throw new Error(`Worker exited unexpectedly after SIGTERM: ${JSON.stringify(exit)}\n${output}`);
    console.log("Worker SIGTERM smoke passed: real child process became ready and exited cleanly after SIGTERM.");
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
