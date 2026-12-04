import { Queue } from "bullmq";
import IORedis from "ioredis";

const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

export const emailQueue = new Queue("document-email", {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 30_000 },
    removeOnComplete: 1000,
    removeOnFail: false,
  },
});

export type DocumentEmailJob = { emailLogId: string };

export async function enqueueDocumentEmail(emailLogId: string) {
  return emailQueue.add("send-document", { emailLogId } satisfies DocumentEmailJob, {
    jobId: emailLogId,
  });
}
