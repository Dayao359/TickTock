-- CreateTable
CREATE TABLE `habit_cards` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `color` VARCHAR(191) NOT NULL,
    `icon` VARCHAR(191) NOT NULL,
    `countMode` VARCHAR(191) NOT NULL,
    `dayMode` VARCHAR(191) NOT NULL,
    `targetCount` INTEGER NOT NULL,
    `targetDays` INTEGER NOT NULL,
    `reward` VARCHAR(191) NOT NULL,
    `timeZone` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `claimedAt` DATETIME(3) NULL,

    UNIQUE INDEX `habit_cards_userId_requestId_key`(`userId`, `requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `habit_entries` (
    `id` VARCHAR(191) NOT NULL,
    `cardId` VARCHAR(191) NOT NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `day` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `habit_entries_cardId_requestId_key`(`cardId`, `requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `habit_cards` ADD CONSTRAINT `habit_cards_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `habit_entries` ADD CONSTRAINT `habit_entries_cardId_fkey` FOREIGN KEY (`cardId`) REFERENCES `habit_cards`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
