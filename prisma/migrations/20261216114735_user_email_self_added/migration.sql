-- BARY-248: mark an address the person added themselves without confirming it.
ALTER TABLE "User" ADD COLUMN "emailSelfAdded" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: until now `addEmail` was the only way an address reached an
-- existing account without proof. Such an account signs in with a passkey
-- only — an invitation's shadow account gets its address from the invite and
-- proves it with a magic link (sets "emailVerified") or a provider login
-- (adds an "Account" row); a magic-link registration is verified from the
-- start; an OAuth account has its provider's address. So: an address, never
-- verified, a passkey, no connected provider.
UPDATE "User" u
SET "emailSelfAdded" = true
WHERE u."email" IS NOT NULL
  AND u."emailVerified" IS NULL
  AND EXISTS (SELECT 1 FROM "Authenticator" a WHERE a."userId" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "Account" acc WHERE acc."userId" = u."id");
