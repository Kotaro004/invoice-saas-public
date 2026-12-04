CREATE TYPE "DocumentType" AS ENUM ('QUOTE', 'INVOICE');
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'ISSUED', 'PAID', 'CANCELLED');
CREATE TABLE "Product" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "description" TEXT, "unitPriceCents" INTEGER NOT NULL, "taxRateId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TaxRate" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "percentage" DECIMAL(7,4) NOT NULL, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaxRate_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Document" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "type" "DocumentType" NOT NULL,
  "customerId" TEXT NOT NULL, "customerNameSnapshot" TEXT NOT NULL, "customerEmailSnapshot" TEXT, "series" TEXT NOT NULL, "year" INTEGER NOT NULL,
  "number" INTEGER, "status" "DocumentStatus" NOT NULL, "issueDate" TIMESTAMP(3) NOT NULL,
  "dueDate" TIMESTAMP(3), "currency" TEXT NOT NULL DEFAULT 'EUR', "notes" TEXT,
  "subtotalCents" INTEGER NOT NULL DEFAULT 0, "taxTotalCents" INTEGER NOT NULL DEFAULT 0,
  "totalCents" INTEGER NOT NULL DEFAULT 0, "sourceQuoteId" TEXT, "issuedAt" TIMESTAMP(3),
  "acceptedAt" TIMESTAMP(3), "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "DocumentLine" (
  "id" TEXT NOT NULL, "documentId" TEXT NOT NULL, "position" INTEGER NOT NULL,
  "description" TEXT NOT NULL, "quantity" DECIMAL(12,3) NOT NULL,
  "unitPriceCents" INTEGER NOT NULL, "taxPercentage" DECIMAL(7,4) NOT NULL,
  "lineSubtotalCents" INTEGER NOT NULL, "taxAmountCents" INTEGER NOT NULL,
  "lineTotalCents" INTEGER NOT NULL, CONSTRAINT "DocumentLine_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "DocumentCounter" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "series" TEXT NOT NULL,
  "year" INTEGER NOT NULL, "lastNumber" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "DocumentCounter_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TaxRate_organizationId_name_key" ON "TaxRate"("organizationId","name");
CREATE INDEX "Product_organizationId_createdAt_idx" ON "Product"("organizationId","createdAt");
CREATE INDEX "TaxRate_organizationId_idx" ON "TaxRate"("organizationId");
CREATE UNIQUE INDEX "Document_organizationId_series_year_number_key" ON "Document"("organizationId","series","year","number");
CREATE UNIQUE INDEX "Document_sourceQuoteId_key" ON "Document"("sourceQuoteId");
CREATE INDEX "Document_organizationId_type_status_issueDate_idx" ON "Document"("organizationId","type","status","issueDate");
CREATE UNIQUE INDEX "DocumentLine_documentId_position_key" ON "DocumentLine"("documentId","position");
CREATE INDEX "DocumentLine_documentId_idx" ON "DocumentLine"("documentId");
CREATE UNIQUE INDEX "DocumentCounter_organizationId_series_year_key" ON "DocumentCounter"("organizationId","series","year");
ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_taxRateId_fkey" FOREIGN KEY ("taxRateId") REFERENCES "TaxRate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxRate" ADD CONSTRAINT "TaxRate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_sourceQuoteId_fkey" FOREIGN KEY ("sourceQuoteId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DocumentCounter" ADD CONSTRAINT "DocumentCounter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;