CREATE TABLE `credentials` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(64) NOT NULL,
    `secretCiphertext` LONGTEXT NOT NULL,
    `secretIv` VARCHAR(24) NOT NULL,
    `secretAuthTag` VARCHAR(24) NOT NULL,
    `encryptionVersion` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `credentials_userId_createdAt_idx`(`userId`, `createdAt`),
    INDEX `credentials_userId_provider_idx`(`userId`, `provider`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `credentials`
    ADD CONSTRAINT `credentials_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
