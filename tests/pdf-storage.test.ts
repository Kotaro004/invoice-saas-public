import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createPdfStorage, LocalPdfStorage, R2PdfStorage } from "../src/lib/billing/pdf-storage";

const keys = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const;
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

describe("PDF storage selection", () => {
  it("uses local storage when R2 is not configured", () => {
    for (const key of keys) delete process.env[key];
    expect(createPdfStorage()).toBeInstanceOf(LocalPdfStorage);
  });

  it("rejects incomplete R2 configuration instead of silently using local storage", () => {
    for (const key of keys) delete process.env[key];
    process.env.R2_ACCOUNT_ID = "test-account";
    expect(() => createPdfStorage()).toThrow("R2_CONFIGURATION_INCOMPLETE");
  });

  it("selects R2 when all required settings are present", () => {
    process.env.R2_ACCOUNT_ID = "test-account";
    process.env.R2_ACCESS_KEY_ID = "test-access-key";
    process.env.R2_SECRET_ACCESS_KEY = "test-secret-key";
    process.env.R2_BUCKET = "invoice-saas-pdfs";
    expect(createPdfStorage()).toBeInstanceOf(R2PdfStorage);
  });
});

describe("local PDF storage", () => {
  it("writes once, reads the PDF and prevents path traversal", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "invoice-saas-storage-"));
    process.env.PDF_STORAGE_DIR = directory;
    const storage = new LocalPdfStorage();
    const contents = Buffer.from("%PDF-demo");

    try {
      await storage.writeIfAbsent("org/document.pdf", contents);
      await storage.writeIfAbsent("org/document.pdf", Buffer.from("different"));
      expect(await storage.read("org/document.pdf")).toEqual(contents);
      await expect(storage.read("../outside.pdf")).rejects.toThrow("INVALID_PDF_STORAGE_KEY");
    } finally {
      await rm(directory, { recursive: true, force: true });
      delete process.env.PDF_STORAGE_DIR;
    }
  });
});
