-- MySQL DDL commits each statement. Resume safely if an earlier run stopped partway.
SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='avatar'), 'SELECT 1', 'ALTER TABLE users ADD COLUMN avatar VARCHAR(191) NULL');
PREPARE change_schema FROM @ddl;
EXECUTE change_schema;
DEALLOCATE PREPARE change_schema;

SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tasks' AND COLUMN_NAME='attachments'), 'SELECT 1', 'ALTER TABLE tasks ADD COLUMN attachments TEXT NULL');
PREPARE change_schema FROM @ddl;
EXECUTE change_schema;
DEALLOCATE PREPARE change_schema;

SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tasks' AND COLUMN_NAME='sortOrder'), 'SELECT 1', 'ALTER TABLE tasks ADD COLUMN sortOrder INTEGER NULL');
PREPARE change_schema FROM @ddl;
EXECUTE change_schema;
DEALLOCATE PREPARE change_schema;

-- Foreign-key character columns must match the deployed users.id collation.
SELECT CHARACTER_SET_NAME, COLLATION_NAME INTO @user_charset, @user_collation
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='id';

SET @ddl = CONCAT('CREATE TABLE IF NOT EXISTS local_sync_receipts (
 id VARCHAR(191) NOT NULL PRIMARY KEY,
 userId VARCHAR(191) NOT NULL,
 revision VARCHAR(191) NOT NULL,
 digest VARCHAR(191) NOT NULL,
 INDEX local_sync_receipts_userId_idx(userId),
 FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET ', @user_charset, ' COLLATE ', @user_collation);
PREPARE change_schema FROM @ddl;
EXECUTE change_schema;
DEALLOCATE PREPARE change_schema;

SET @ddl = CONCAT('CREATE TABLE IF NOT EXISTS local_images (
 id VARCHAR(191) NOT NULL,
 userId VARCHAR(191) NOT NULL,
 mime VARCHAR(191) NOT NULL,
 bytes LONGBLOB NOT NULL,
 PRIMARY KEY(userId,id),
 FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET ', @user_charset, ' COLLATE ', @user_collation);
PREPARE change_schema FROM @ddl;
EXECUTE change_schema;
DEALLOCATE PREPARE change_schema;
