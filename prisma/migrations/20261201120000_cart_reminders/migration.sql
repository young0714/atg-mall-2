-- AlterTable
ALTER TABLE "User" ADD COLUMN     "cartRemindersOptOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "reminderActivityAt" TIMESTAMP(3),
ADD COLUMN     "reminderLastSentAt" TIMESTAMP(3),
ADD COLUMN     "reminderStage" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CartReminderSettings" (
    "id" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "firstAfterHours" INTEGER NOT NULL DEFAULT 3,
    "secondAfterDays" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartReminderSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartReminderLog" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CartReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CartReminderLog_userId_sentAt_idx" ON "CartReminderLog"("userId", "sentAt");

-- CreateIndex
CREATE INDEX "CartReminderLog_sentAt_idx" ON "CartReminderLog"("sentAt");

-- AddForeignKey
ALTER TABLE "CartReminderLog" ADD CONSTRAINT "CartReminderLog_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

