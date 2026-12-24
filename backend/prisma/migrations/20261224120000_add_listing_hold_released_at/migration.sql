-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "listingHoldReleasedAt" TIMESTAMP(3);

UPDATE "Transaction" AS t
SET "listingHoldReleasedAt" = CURRENT_TIMESTAMP
FROM "Listing" AS l
WHERE t."listingId" = l."id"
  AND t."orderStatus" IN ('CANCELLED', 'EXPIRED', 'REFUNDED')
  AND l."status" NOT IN ('PENDING_PAYMENT', 'RESERVED')
  AND t."listingHoldReleasedAt" IS NULL;
