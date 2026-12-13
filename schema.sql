CREATE DATABASE IF NOT EXISTS rigifix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE rigifix;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    phone VARCHAR(40) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_account_provisions (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    created_admin_id BIGINT UNSIGNED NULL,
    created_by_admin_id BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_admin_provision_created_admin FOREIGN KEY (created_admin_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_admin_provision_creator FOREIGN KEY (created_by_admin_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS services (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    category ENUM('Phones', 'Computers', 'Networking', 'Other') NOT NULL,
    detail VARCHAR(255) NOT NULL,
    icon VARCHAR(20) NOT NULL DEFAULT '🔧',
    active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS repairs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ticket VARCHAR(24) NOT NULL UNIQUE,
    user_id BIGINT UNSIGNED NOT NULL,
    service_id BIGINT UNSIGNED NOT NULL,
    device VARCHAR(180) NOT NULL,
    issue TEXT NOT NULL,
    customer_name VARCHAR(120) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    status TINYINT UNSIGNED NOT NULL DEFAULT 0,
    admin_note TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_repairs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_repairs_service FOREIGN KEY (service_id) REFERENCES services(id),
    INDEX idx_repairs_user_created (user_id, created_at),
    INDEX idx_repairs_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS repair_feedback (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    repair_id BIGINT UNSIGNED NOT NULL,
    admin_id BIGINT UNSIGNED NULL,
    feedback TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_feedback_repair FOREIGN KEY (repair_id) REFERENCES repairs(id) ON DELETE CASCADE,
    CONSTRAINT fk_feedback_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_feedback_repair_created (repair_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS repair_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    repair_id BIGINT UNSIGNED NOT NULL,
    status TINYINT UNSIGNED NOT NULL,
    note VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_history_repair FOREIGN KEY (repair_id) REFERENCES repairs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    repair_id BIGINT UNSIGNED NULL,
    title VARCHAR(160) NOT NULL,
    message VARCHAR(500) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_repair FOREIGN KEY (repair_id) REFERENCES repairs(id) ON DELETE SET NULL,
    INDEX idx_notifications_user_read (user_id, is_read, created_at),
    INDEX idx_notifications_repair (repair_id)
) ENGINE=InnoDB;

INSERT IGNORE INTO services (name, category, detail, icon, sort_order) VALUES
('Phone screen repair', 'Phones', 'Cracked screens and touch issues, repaired with care.', '▣', 1),
('Phone battery replacement', 'Phones', 'Restore battery life and dependable all-day use.', '◉', 2),
('Phone diagnostics', 'Phones', 'Find the cause of charging, audio, or performance issues.', '⌕', 3),
('Computer repair', 'Computers', 'Hardware and software support for laptops and desktops.', '▤', 4),
('Laptop screen repair', 'Computers', 'Display, hinge, and screen replacement service.', '▱', 5),
('Data recovery', 'Computers', 'Help recovering important files from unresponsive devices.', '↗', 6),
('Wi-Fi setup and repair', 'Networking', 'Reliable home and small office Wi-Fi troubleshooting.', '⌁', 7),
('Router configuration', 'Networking', 'Secure setup and optimization for your network.', '⌘', 8),
('Other device repair', 'Other', 'Tell us what you need help with and we will take a look.', '✳', 9);
