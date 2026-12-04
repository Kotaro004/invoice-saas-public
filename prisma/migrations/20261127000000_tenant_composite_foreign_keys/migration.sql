-- Enforce tenant ownership at the database boundary, not only in application services.
-- Existing records are preserved; PostgreSQL rejects this migration if legacy rows violate tenant ownership.
CREATE UNIQUE INDEX "Customer_id_organizationId_key" ON "Customer"("id", "organizationId");
CREATE UNIQUE INDEX "TaxRate_id_organizationId_key" ON "TaxRate"("id", "organizationId");
CREATE UNIQUE INDEX "Document_id_organizationId_key" ON "Document"("id", "organizationId");
CREATE UNIQUE INDEX "Document_sourceQuoteId_organizationId_key" ON "Document"("sourceQuoteId", "organizationId");

ALTER TABLE "Product" DROP CONSTRAINT "Product_taxRateId_fkey";
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_taxRateId_organizationId_fkey"
  FOREIGN KEY ("taxRateId", "organizationId")
  REFERENCES "TaxRate"("id", "organizationId")
  ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "Document" DROP CONSTRAINT "Document_customerId_fkey";
ALTER TABLE "Document"
  ADD CONSTRAINT "Document_customerId_organizationId_fkey"
  FOREIGN KEY ("customerId", "organizationId")
  REFERENCES "Customer"("id", "organizationId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Document" DROP CONSTRAINT "Document_sourceQuoteId_fkey";
ALTER TABLE "Document"
  ADD CONSTRAINT "Document_sourceQuoteId_organizationId_fkey"
  FOREIGN KEY ("sourceQuoteId", "organizationId")
  REFERENCES "Document"("id", "organizationId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "EmailLog" DROP CONSTRAINT "EmailLog_documentId_fkey";
ALTER TABLE "EmailLog"
  ADD CONSTRAINT "EmailLog_documentId_organizationId_fkey"
  FOREIGN KEY ("documentId", "organizationId")
  REFERENCES "Document"("id", "organizationId")
  ON DELETE CASCADE ON UPDATE CASCADE;
