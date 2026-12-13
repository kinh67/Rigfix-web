USE rigifix;

CREATE TABLE IF NOT EXISTS admin_account_provisions (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    created_admin_id BIGINT UNSIGNED NULL,
    created_by_admin_id BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_admin_provision_created_admin FOREIGN KEY (created_admin_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_admin_provision_creator FOREIGN KEY (created_by_admin_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
