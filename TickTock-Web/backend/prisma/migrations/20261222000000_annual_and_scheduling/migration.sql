-- Existing countdowns keep their target date. Only annual events require an annual rule.
ALTER TABLE `countdown_events` ADD COLUMN `annual` JSON NULL;

-- Keep existing enum positions. Existing schedules retain their current behavior.
ALTER TABLE `tasks`
    MODIFY COLUMN `repeat` ENUM('NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'COMPLETION') NOT NULL DEFAULT 'NONE',
    ADD COLUMN `completedAt` DATETIME(3) NULL,
    ADD COLUMN `repeatInterval` INTEGER NOT NULL DEFAULT 7,
    ADD COLUMN `repeatUnit` VARCHAR(5) NOT NULL DEFAULT 'day',
    ADD COLUMN `repeatPristine` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `repeatChildId` VARCHAR(191) NULL,
    ADD COLUMN `repeatMonth` INTEGER NULL,
    ADD COLUMN `legalWorkday` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `restPolicy` VARCHAR(8) NOT NULL DEFAULT 'none';
