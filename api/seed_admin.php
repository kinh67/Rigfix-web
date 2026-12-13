<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__ . '/config.php';

$email = strtolower(trim((string)(getenv('RIGIFIX_ADMIN_EMAIL') ?: '')));
$password = (string)(getenv('RIGIFIX_ADMIN_PASSWORD') ?: '');
$name = trim((string)(getenv('RIGIFIX_ADMIN_NAME') ?: 'RigiFix Admin'));
$phone = trim((string)(getenv('RIGIFIX_ADMIN_PHONE') ?: ''));
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 12 || $phone === '') {
    fwrite(STDERR, "Set RIGIFIX_ADMIN_EMAIL, RIGIFIX_ADMIN_PASSWORD (12+ characters), and RIGIFIX_ADMIN_PHONE before running this script.\n");
    exit(1);
}

$db = database();
$lockAcquired = (int)$db->query("SELECT GET_LOCK('rigifix_admin_setup', 5)")->fetchColumn();
if ($lockAcquired !== 1) {
    fwrite(STDERR, "Admin setup is busy. Please try again.\n");
    exit(1);
}

$created = false;
$failure = null;
try {
    $adminCount = (int)$db->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
    if ($adminCount > 0) {
        $failure = "Admin setup has already been completed. No account was changed.\n";
    } else {
        $statement = $db->prepare('SELECT id FROM users WHERE email = ?');
        $statement->execute([$email]);
        if ($statement->fetchColumn()) {
            $failure = "That email already exists. No account was changed.\n";
        } else {
            $statement = $db->prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'admin')");
            $statement->execute([$name, $email, $phone, password_hash($password, PASSWORD_DEFAULT)]);
            $created = true;
        }
    }
} finally {
    $db->query("SELECT RELEASE_LOCK('rigifix_admin_setup')");
}

if (!$created) {
    fwrite(STDERR, $failure);
    exit(1);
}
fwrite(STDOUT, "Administrator account created.\n");
