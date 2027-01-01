-- BARY-330: mark provider addresses nothing ever confirmed.
ALTER TABLE "User" ADD COLUMN "emailLegacyUnproven" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: before BARY-329 every provider login created an account with
-- its provider's address as is — verified by the provider or not — and
-- `emailSelfAdded = false`. Nothing tells them apart now, so every such
-- address that was never confirmed (no magic link set "emailVerified") is
-- marked. Later provider logins set "emailSelfAdded" (unverified) or
-- "emailVerified" (verified, since BARY-330) instead, so this is only for
-- old rows. A flag of its own, not the "Account" rows: those can be
-- disconnected.
--
-- Also an account whose provider login is already gone but that kept a
-- passkey: disconnecting needs another way in. A passkey alone never brings
-- an address (BARY-248 marked those that typed one in), so an unconfirmed,
-- not self-added address beside a passkey came from a provider. Left out:
-- an invitation's untouched shadow account (no login of any kind yet).
UPDATE "User" u
SET "emailLegacyUnproven" = true
WHERE u."email" IS NOT NULL
  AND u."emailVerified" IS NULL
  AND u."emailSelfAdded" = false
  AND (
    EXISTS (SELECT 1 FROM "Account" acc WHERE acc."userId" = u."id")
    OR EXISTS (SELECT 1 FROM "Authenticator" a WHERE a."userId" = u."id")
  );
