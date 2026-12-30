-- CreateTable
CREATE TABLE `outbox_events` (
    `id` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(191) NOT NULL,
    `executionId` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` TEXT NULL,
    `claimedBy` VARCHAR(191) NULL,
    `claimedAt` DATETIME(3) NULL,
    `claimExpiresAt` DATETIME(3) NULL,
    `availableAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `outbox_events_status_availableAt_idx`(`status`, `availableAt`),
    INDEX `outbox_events_status_claimExpiresAt_idx`(`status`, `claimExpiresAt`),
    INDEX `outbox_events_executionId_idx`(`executionId`),
    INDEX `outbox_events_createdAt_idx`(`createdAt`),
    UNIQUE INDEX `outbox_events_executionId_eventType_key`(`executionId`, `eventType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `outbox_events` ADD CONSTRAINT `outbox_events_executionId_fkey` FOREIGN KEY (`executionId`) REFERENCES `executions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
