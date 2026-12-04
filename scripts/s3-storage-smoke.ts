import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  CreateBucketCommand,
  ListBucketsCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { R2PdfStorage } from "../src/lib/billing/pdf-storage";

async function main() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_ENDPOINT) {
    throw new Error("S3 smoke test requires complete R2-compatible endpoint configuration");
  }

  const client = new S3Client({
    region: "us-east-1",
    endpoint: R2_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      try {
        await client.send(new ListBucketsCommand({}));
        ready = true;
        break;
      } catch (error) {
        if (attempt === 29) throw error;
        await delay(1_000);
      }
    }
    if (!ready) throw new Error("MinIO did not become ready for the S3 smoke test");

    try {
      await client.send(new CreateBucketCommand({ Bucket: R2_BUCKET }));
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw error;
    }
  } finally {
    client.destroy();
  }

  const storage = new R2PdfStorage({
    accountId: R2_ACCOUNT_ID,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    bucket: R2_BUCKET,
    endpoint: R2_ENDPOINT,
    region: "us-east-1",
  });
  const key = `smoke/${randomUUID()}.pdf`;
  const original = Buffer.from("%PDF-1.7\nS3 smoke original payload\n");
  const replacement = Buffer.from("%PDF-1.7\nS3 smoke replacement payload\n");

  await storage.writeIfAbsent(key, original);
  await storage.writeIfAbsent(key, replacement);

  const actual = await storage.read(key);
  if (!actual?.equals(original)) {
    throw new Error("S3 conditional write failed: second write replaced the original object");
  }

  const missing = await storage.read(`smoke/missing-${randomUUID()}.pdf`);
  if (missing !== null) {
    throw new Error("S3 missing-object read must return null");
  }

  console.log("S3 smoke passed: bucket init, write, duplicate-key no-overwrite, read-back and missing-key null.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
