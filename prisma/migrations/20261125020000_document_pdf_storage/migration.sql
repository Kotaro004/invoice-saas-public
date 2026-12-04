ALTER TABLE "Document"
  ADD COLUMN "issuerNameSnapshot" TEXT NOT NULL DEFAULT 'Empresa de demostración',
  ADD COLUMN "pdfStorageKey" TEXT,
  ADD COLUMN "pdfGeneratedAt" TIMESTAMP(3);
