import IORedis from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: IORedis };
export const redis = globalForRedis.redis ?? new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
  lazyConnect: true,
});
if (process.env.NODE_ENV !== "production") globalForRedis.redis = redis;
