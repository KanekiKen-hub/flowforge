CREATE TABLE `workflow_schedules` (
    `id` VARCHAR(191) NOT NULL,
    `workflowId` VARCHAR(191) NOT NULL,
    `scheduleType` VARCHAR(32) NOT NULL,
    `cronExpression` VARCHAR(191) NULL,
    `configuration` JSON NOT NULL,
    `timezone` VARCHAR(64) NOT NULL DEFAULT 'UTC',
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `nextRunAt` DATETIME(3) NULL,
    `lastRunAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `workflow_schedules_workflowId_key`(`workflowId`),
    INDEX `workflow_schedules_enabled_nextRunAt_idx`(`enabled`, `nextRunAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `workflow_schedule_occurrences` (
    `id` VARCHAR(191) NOT NULL,
    `scheduleId` VARCHAR(191) NOT NULL,
    `scheduledFor` DATETIME(3) NOT NULL,
    `executionId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `workflow_schedule_occurrences_scheduleId_scheduledFor_key`(`scheduleId`, `scheduledFor`),
    UNIQUE INDEX `workflow_schedule_occurrences_executionId_key`(`executionId`),
    INDEX `workflow_schedule_occurrences_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `workflow_schedules`
    ADD CONSTRAINT `workflow_schedules_workflowId_fkey`
    FOREIGN KEY (`workflowId`) REFERENCES `workflows`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `workflow_schedule_occurrences`
    ADD CONSTRAINT `workflow_schedule_occurrences_scheduleId_fkey`
    FOREIGN KEY (`scheduleId`) REFERENCES `workflow_schedules`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `workflow_schedule_occurrences_executionId_fkey`
    FOREIGN KEY (`executionId`) REFERENCES `executions`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
