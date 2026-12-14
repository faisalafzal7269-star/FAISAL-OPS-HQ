-- Additive columns the app started selecting in the Gmail sync deploy.
-- Missing columns made every Store read fail, and the app then showed
-- empty preview connections. These statements do not update Connection
-- or SharedSecret.

ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailHistoryId" TEXT;
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailPageToken" TEXT;
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailSyncedAt" TIMESTAMP(3);
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailSyncError" TEXT;

ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "snippet" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "unread" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "labels" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "rfcMessageId" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachments" JSONB NOT NULL DEFAULT '[]';
