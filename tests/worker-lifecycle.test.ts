import { describe, expect, it, vi } from "vitest";
import { installShutdownHandlers, shutdownWorkerResources } from "@/workers/worker-lifecycle";

describe("worker lifecycle", () => {
  it("closes the BullMQ worker before Redis, Prisma and the health server", async () => {
    const order: string[] = [];
    const resources = {
      worker: { close: vi.fn(async () => { order.push("worker"); }) },
      connection: { quit: vi.fn(async () => { order.push("redis"); }) },
      prisma: { $disconnect: vi.fn(async () => { order.push("prisma"); }) },
      server: { close: (callback: (error?: Error) => void) => { order.push("http"); callback(); } },
    };
    await shutdownWorkerResources(resources);
    expect(order).toEqual(["worker", "redis", "prisma", "http"]);
  });

  it("fails shutdown when BullMQ does not drain before the configured deadline", async () => {
    const resources = {
      worker: { close: vi.fn(() => new Promise<void>(() => undefined)) },
      connection: { quit: vi.fn(async () => undefined) },
      prisma: { $disconnect: vi.fn(async () => undefined) },
      server: { close: (callback: (error?: Error) => void) => callback() },
    };
    await expect(shutdownWorkerResources(resources, 10)).rejects.toThrow("WORKER_SHUTDOWN_TIMEOUT");
    expect(resources.connection.quit).not.toHaveBeenCalled();
    expect(resources.prisma.$disconnect).not.toHaveBeenCalled();
  });

  it("runs graceful shutdown on SIGTERM exactly once", async () => {
    const handlers = new Map<string, () => void>();
    const fakeProcess = {
      once: (event: string, handler: () => void) => { handlers.set(event, handler); },
      exit: vi.fn(),
    } as unknown as Pick<NodeJS.Process, "once" | "exit">;
    const shutdown = vi.fn(async () => undefined);
    installShutdownHandlers(shutdown, fakeProcess);
    handlers.get("SIGTERM")?.();
    await new Promise((resolve) => setImmediate(resolve));
    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(fakeProcess.exit).toHaveBeenCalledWith(0);
  });
});
