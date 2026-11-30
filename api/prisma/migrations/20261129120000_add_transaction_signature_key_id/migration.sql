-- B-28: key that signed the transfer confirmation (RFC 7638 thumbprint, as in GET /public/keys).
-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "signatureKeyId" TEXT;
