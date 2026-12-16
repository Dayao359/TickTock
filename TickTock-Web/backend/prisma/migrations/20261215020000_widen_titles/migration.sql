-- Match the 200-character limit accepted by the existing API and sync validators.
ALTER TABLE `tasks` MODIFY COLUMN `title` VARCHAR(200) NOT NULL;
ALTER TABLE `announcements` MODIFY COLUMN `title` VARCHAR(200) NOT NULL;
ALTER TABLE `countdown_events` MODIFY COLUMN `title` VARCHAR(200) NOT NULL;
