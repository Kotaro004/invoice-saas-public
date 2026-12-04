import { afterAll, describe, expect, it } from "vitest";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { randomUUID } from "node:crypto";

describe("document email queue with Redis", () => {
  const suffix = randomUUID();
  const queueName = `email-test-${suffix}`;
  const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
  const queue = new Queue(queueName, { connection });
  let worker: Worker | undefined;

  afterAll(async () => {
    await worker?.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await connection.quit();
  });

  it("deduplicates a job by its stable email log id and processes it", async () => {
    const emailLogId = randomUUID();
    const first = await queue.add("send-document", { emailLogId }, { jobId: emailLogId, attempts: 5 });
    const duplicate = await queue.add("send-document", { emailLogId }, { jobId: emailLogId, attempts: 5 });
    expect(duplicate.id).toBe(first.id);

    worker = new Worker(queueName, async (job) => ({ processed: job.data.emailLogId }), { connection });
    const result = await new Promise<{ processed: string }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("QUEUE_TEST_TIMEOUT")), 10_000);
      worker?.on("completed", (_job, value) => { clearTimeout(timeout); resolve(value as { processed: string }); });
      worker?.on("failed", (_job, error) => { clearTimeout(timeout); reject(error); });
    });
    expect(result.processed).toBe(emailLogId);
  });
});
