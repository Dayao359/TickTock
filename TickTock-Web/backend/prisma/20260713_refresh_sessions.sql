CREATE TABLE `refresh_sessions` (
  `id` VARCHAR(191) NOT NULL,
  `tokenHash` CHAR(64) NOT NULL,
  `familyId` VARCHAR(36) NOT NULL,
  `subjectType` ENUM('USER', 'ADMIN') NOT NULL,
  `userId` VARCHAR(191) NULL,
  `adminId` VARCHAR(191) NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `revokedAt` DATETIME(3) NULL,
  `replacedByHash` CHAR(64) NULL,
  `lastUsedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `refresh_sessions_tokenHash_key` (`tokenHash`),
  INDEX `refresh_sessions_familyId_idx` (`familyId`),
  INDEX `refresh_sessions_expiresAt_idx` (`expiresAt`),
  INDEX `refresh_sessions_subjectType_userId_revokedAt_idx` (`subjectType`, `userId`, `revokedAt`),
  INDEX `refresh_sessions_subjectType_adminId_revokedAt_idx` (`subjectType`, `adminId`, `revokedAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `refresh_sessions_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `refresh_sessions_adminId_fkey`
    FOREIGN KEY (`adminId`) REFERENCES `admins` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
