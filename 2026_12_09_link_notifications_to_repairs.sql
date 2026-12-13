USE rigifix;

ALTER TABLE notifications
    ADD COLUMN repair_id BIGINT UNSIGNED NULL AFTER user_id,
    ADD INDEX idx_notifications_repair (repair_id),
    ADD CONSTRAINT fk_notifications_repair
        FOREIGN KEY (repair_id) REFERENCES repairs(id) ON DELETE SET NULL;
