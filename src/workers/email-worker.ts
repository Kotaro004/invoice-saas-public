import "dotenv/config";
import { createServer } from "node:http";
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { prisma } from "@/lib/prisma";
import { sendDocumentEmail } from "@/lib/email/send-document";
import type { DocumentEmailJob } from "@/lib/email/queue";
import { validateRuntimeEnv } from "@/lib/env";
import { installShutdownHandlers, shutdownWorkerResources } from "./worker-lifecycle";

validateRuntimeEnv();
const connection = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null, enableReadyCheck: true });
let ready = false;
const worker = new Worker<DocumentEmailJob>("document-email", async (job) => {
  const log = await prisma.emailLog.findUnique({ where: { id: job.data.emailLogId } });
  if (!log) throw new Error("EMAIL_LOG_NOT_FOUND");
  if (log.status === "SENT") return { skipped: true };
  try { return await sendDocumentEmail(log.id); }
  catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_EMAIL_ERROR";
    await prisma.emailLog.updateMany({ where: { id: log.id, status: { not: "SENT" } }, data: { status: "FAILED", error: message.slice(0, 2000) } });
    throw new Error("DOCUMENT_EMAIL_DELIVERY_FAILED");
  }
}, {
  connection,
  concurrency: 5,
  // This is the recovery window for a crashed worker, not a hard job runtime cap.
  lockDuration: 60_000,
  maxStalledCount: 1,
});
worker.on("completed", (job) => console.info("Document email completed", job.id));
worker.on("failed", (job) => console.error("Document email failed", job?.id));

const server = createServer(async (request, response) => {
  const live = request.url === "/health/live";
  const isReady = request.url === "/health/ready";
  if (!live && !isReady) { response.writeHead(404).end(); return; }
  let healthy = live;
  if (isReady && ready) {
    try {
      await Promise.all([prisma.$queryRaw`SELECT 1`, connection.ping()]);
      healthy = true;
    } catch { healthy = false; }
  }
  response.writeHead(healthy ? 200 : 503, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify({ status: healthy ? (live ? "ok" : "ready") : "unavailable" }));
});
server.listen(Number(process.env.PORT ?? process.env.WORKER_HEALTH_PORT ?? 8081), "0.0.0.0");

async function shutdown() {
  ready = false;
  await shutdownWorkerResources({ worker, connection, prisma, server });
}
installShutdownHandlers(shutdown);

async function start() {
  await worker.waitUntilReady();
  await prisma.$queryRaw`SELECT 1`;
  await connection.ping();
  ready = true;
}
void start().catch(() => {
  console.error("Worker failed to initialize dependencies");
  process.exitCode = 1;
  void shutdown();
});
