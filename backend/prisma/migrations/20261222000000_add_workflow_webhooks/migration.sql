-- AlterTable
ALTER TABLE `workflows`
    ADD COLUMN `webhookId` VARCHAR(191) NULL,
    ADD COLUMN `webhookEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `webhookCreatedAt` DATETIME(3) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `workflows_webhookId_key` ON `workflows`(`webhookId`);
