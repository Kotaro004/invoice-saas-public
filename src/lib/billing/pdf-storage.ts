import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type PdfStorage = {
  read(key: string): Promise<Buffer | null>;
  writeIfAbsent(key: string, contents: Buffer): Promise<void>;
};

export class LocalPdfStorage implements PdfStorage {
  private root = path.resolve(process.cwd(), process.env.PDF_STORAGE_DIR || ".data/pdfs");

  private resolveKey(key: string) {
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) throw new Error("INVALID_PDF_STORAGE_KEY");
    return target;
  }

  async read(key: string) {
    try {
      return await readFile(this.resolveKey(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async writeIfAbsent(key: string, contents: Buffer) {
    const target = this.resolveKey(key);
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await writeFile(target, contents, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export class R2PdfStorage implements PdfStorage {
  private client: S3Client;
  private bucket: string;

  constructor(config: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; endpoint?: string; region?: string }) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      // Cloudflare R2 defaults to "auto"; local S3-compatible smoke tests
      // can explicitly request their provider's signing region.
      region: config.region ?? "auto",
      endpoint: config.endpoint ?? `https://${config.accountId}.r2.cloudflarestorage.com`,
      forcePathStyle: Boolean(config.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async read(key: string) {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!result.Body) return null;
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      const response = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (response.name === "NoSuchKey" || response.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async writeIfAbsent(key: string, contents: Buffer) {
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: contents,
        ContentType: "application/pdf",
        IfNoneMatch: "*",
      }));
    } catch (error) {
      const response = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (response.name !== "PreconditionFailed" && response.$metadata?.httpStatusCode !== 412) throw error;
    }
  }
}

export function createPdfStorage(): PdfStorage {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const endpoint = process.env.R2_ENDPOINT;

  const configured = [accountId, accessKeyId, secretAccessKey, bucket].filter(Boolean).length;
  if (process.env.NODE_ENV === "production" && configured !== 4) throw new Error("PRODUCTION_REQUIRES_R2_PDF_STORAGE");
  if (configured === 0) return new LocalPdfStorage();
  if (configured !== 4) throw new Error("R2_CONFIGURATION_INCOMPLETE");

  return new R2PdfStorage({ accountId: accountId!, accessKeyId: accessKeyId!, secretAccessKey: secretAccessKey!, bucket: bucket!, endpoint });
}
