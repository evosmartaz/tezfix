-- Email login (2026-12-07): users sign in with a code sent to their email; the phone number becomes an optional,
-- unverified contact field. Existing phone-only accounts keep their phone and have no email.

ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

ALTER TABLE "otp_challenges" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "otp_challenges" ADD COLUMN "email" TEXT;
CREATE INDEX "otp_challenges_email_createdAt_idx" ON "otp_challenges"("email", "createdAt");
