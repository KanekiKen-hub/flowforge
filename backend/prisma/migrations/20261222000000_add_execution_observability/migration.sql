-- AlterTable
ALTER TABLE `executions`
    ADD COLUMN `input` JSON NULL,
    ADD COLUMN `output` JSON NULL,
    ADD COLUMN `error` JSON NULL;

UPDATE `executions`
SET `input` = CAST('{}' AS JSON)
WHERE `input` IS NULL;

ALTER TABLE `executions`
    MODIFY COLUMN `input` JSON NOT NULL;

-- CreateTable
CREATE TABLE `execution_logs` (
    `id` VARCHAR(191) NOT NULL,
    `executionId` VARCHAR(191) NOT NULL,
    `nodeId` VARCHAR(191) NULL,
    `level` VARCHAR(191) NOT NULL,
    `message` VARCHAR(191) NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `execution_logs_executionId_createdAt_idx`(`executionId`, `createdAt`),
    INDEX `execution_logs_nodeId_idx`(`nodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `execution_logs`
    ADD CONSTRAINT `execution_logs_executionId_fkey`
    FOREIGN KEY (`executionId`) REFERENCES `executions`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
