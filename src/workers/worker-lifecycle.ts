type ClosableWorker = { close(): Promise<unknown> };
type RedisConnection = { quit(): Promise<unknown> };
type PrismaConnection = { $disconnect(): Promise<unknown> };
type HttpServer = { close(callback: (error?: Error) => void): unknown };

export const WORKER_SHUTDOWN_TIMEOUT_MS = 25_000;

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("WORKER_SHUTDOWN_TIMEOUT")), timeoutMs);
      timer.unref();
    }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

export async function shutdownWorkerResources(
  resources: { worker: ClosableWorker; connection: RedisConnection; prisma: PrismaConnection; server: HttpServer },
  timeoutMs = WORKER_SHUTDOWN_TIMEOUT_MS,
) {
  await withTimeout((async () => {
    await resources.worker.close();
    await resources.connection.quit();
    await resources.prisma.$disconnect();
    await new Promise<void>((resolve, reject) => resources.server.close((error) => error ? reject(error) : resolve()));
  })(), timeoutMs);
}

export function installShutdownHandlers(shutdown: () => Promise<void>, target: Pick<NodeJS.Process, "once" | "exit"> = process) {
  let closing: Promise<void> | undefined;
  const handle = () => {
    closing ??= shutdown().then(() => { target.exit(0); }).catch((error) => {
      console.error(error instanceof Error && error.message === "WORKER_SHUTDOWN_TIMEOUT"
        ? "Worker shutdown exceeded the 25-second grace period"
        : "Worker shutdown failed");
      target.exit(1);
    });
    return closing;
  };
  target.once("SIGTERM", handle);
  target.once("SIGINT", handle);
  return handle;
}
