-- CreateTable
CREATE TABLE `execution_nodes` (
    `id` VARCHAR(191) NOT NULL,
    `executionId` VARCHAR(191) NOT NULL,
    `nodeId` VARCHAR(191) NOT NULL,
    `nodeType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `durationMs` INTEGER NULL,
    `error` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `execution_nodes_executionId_status_idx`(`executionId`, `status`),
    INDEX `execution_nodes_nodeId_idx`(`nodeId`),
    UNIQUE INDEX `execution_nodes_executionId_nodeId_key`(`executionId`, `nodeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `execution_idempotency` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `workflowId` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `executionId` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `execution_idempotency_expiresAt_idx`(`expiresAt`),
    UNIQUE INDEX `execution_idempotency_userId_workflowId_key_key`(`userId`, `workflowId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `execution_nodes`
    ADD CONSTRAINT `execution_nodes_executionId_fkey`
    FOREIGN KEY (`executionId`) REFERENCES `executions`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `execution_idempotency`
    ADD CONSTRAINT `execution_idempotency_executionId_fkey`
    FOREIGN KEY (`executionId`) REFERENCES `executions`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
