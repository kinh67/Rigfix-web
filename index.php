<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
$allowedOrigin = getenv('RIGIFIX_ALLOWED_ORIGIN');
$requestOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
$originAllowed = $allowedOrigin !== false && $allowedOrigin !== ''
    ? hash_equals($allowedOrigin, $requestOrigin)
    : in_array($requestOrigin, [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:5174',
        'http://127.0.0.1:5174',
    ], true);

if (!$originAllowed && ($allowedOrigin === false || $allowedOrigin === '') && $requestOrigin !== '') {
    $origin = parse_url($requestOrigin);
    $requestHost = strtolower((string)($origin['host'] ?? ''));
    $serverHost = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    $originPort = (int)($origin['port'] ?? 0);
    $originAllowed = ($origin['scheme'] ?? '') === 'http'
        && in_array($originPort, [5173, 5174], true)
        && $requestHost !== ''
        && hash_equals($serverHost, $requestHost);
}

if ($originAllowed) {
    header('Access-Control-Allow-Origin: ' . $requestOrigin);
}
header('Vary: Origin');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respond(array $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(['error' => 'Request body must be valid JSON.'], 400);
    }
    return $data;
}

function requiredString(array $data, string $key, int $maxLength): string
{
    $value = trim((string)($data[$key] ?? ''));
    if ($value === '' || mb_strlen($value) > $maxLength) {
        respond(['error' => ucfirst(str_replace('_', ' ', $key)) . ' is required and must be no longer than ' . $maxLength . ' characters.'], 422);
    }
    return $value;
}

function currentUser(PDO $db): array
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+(.+)$/i', $header, $matches)) {
        respond(['error' => 'Please sign in to continue.'], 401);
    }
    $tokenHash = hash('sha256', trim($matches[1]));
    $statement = $db->prepare(
        'SELECT u.id, u.name, u.email, u.phone, u.role
         FROM auth_tokens t JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.expires_at > NOW()'
    );
    $statement->execute([$tokenHash]);
    $user = $statement->fetch();
    if (!$user) {
        respond(['error' => 'Your session is invalid or has expired.'], 401);
    }
    return $user;
}

function requireAdmin(array $user): void
{
    if ($user['role'] !== 'admin') {
        respond(['error' => 'Administrator access is required.'], 403);
    }
}

function publicUser(array $user): array
{
    return [
        'id' => (int)$user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'phone' => $user['phone'],
        'role' => $user['role'],
        'created_at' => $user['created_at'] ?? null,
    ];
}

function statusLabel(int $status): string
{
    return ['Request received', 'Diagnosing', 'In repair', 'Ready for pickup', 'Completed'][$status] ?? 'Request received';
}

function repairRecord(PDO $db, int $id): array
{
    $statement = $db->prepare(
        'SELECT r.*, s.name AS service_name, u.email AS customer_email FROM repairs r
         JOIN services s ON s.id = r.service_id
         JOIN users u ON u.id = r.user_id
         WHERE r.id = ?'
    );
    $statement->execute([$id]);
    $repair = $statement->fetch();
    if (!$repair) {
        respond(['error' => 'Repair request was not found.'], 404);
    }
    $history = $db->prepare('SELECT status, note, created_at FROM repair_history WHERE repair_id = ? ORDER BY created_at ASC, id ASC');
    $history->execute([$id]);
    $repair['id'] = (int)$repair['id'];
    $repair['status'] = (int)$repair['status'];
    $repair['service'] = $repair['service_name'];
    $repair['history'] = array_map(static function (array $item): array {
        return ['status' => (int)$item['status'], 'label' => statusLabel((int)$item['status']), 'note' => $item['note'], 'created_at' => $item['created_at']];
    }, $history->fetchAll());
    $lastHistoryEntry = $repair['history'][count($repair['history']) - 1] ?? null;
    $repair['status_updated_at'] = $lastHistoryEntry['created_at'] ?? $repair['created_at'];
    $feedback = $db->prepare('SELECT feedback, created_at FROM repair_feedback WHERE repair_id = ? ORDER BY created_at ASC, id ASC');
    $feedback->execute([$id]);
    $repair['feedback_history'] = $feedback->fetchAll();
    $repair['status_note'] = $repair['admin_note'] ?: 'We will keep you updated as your repair progresses.';
    unset($repair['service_name'], $repair['user_id'], $repair['service_id']);
    return $repair;
}

function createNotification(PDO $db, int $userId, string $title, string $message, ?int $repairId = null): void
{
    $statement = $db->prepare('INSERT INTO notifications (user_id, repair_id, title, message) VALUES (?, ?, ?, ?)');
    $statement->execute([$userId, $repairId, $title, $message]);
}

$db = null;
try {
    $db = database();
    $route = trim((string)($_GET['route'] ?? ''), '/');
    $method = $_SERVER['REQUEST_METHOD'];
    $data = input();

    if ($route === 'services' && $method === 'GET') {
        $services = $db->query('SELECT id, name, category, detail, icon FROM services WHERE active = 1 ORDER BY sort_order, name')->fetchAll();
        foreach ($services as &$service) {
            $service['id'] = (int)$service['id'];
        }
        respond(['services' => $services]);
    }

    if ($route === 'auth/admin-setup' && $method === 'GET') {
        $adminCount = (int)$db->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
        respond(['available' => $adminCount === 0]);
    }

    if ($route === 'auth/admin-setup' && $method === 'POST') {
        $name = requiredString($data, 'name', 120);
        $email = strtolower(requiredString($data, 'email', 190));
        $phone = requiredString($data, 'phone', 40);
        $password = (string)($data['password'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Enter a valid email address.'], 422);
        if (strlen($password) < 10) respond(['error' => 'Admin password must be at least 10 characters.'], 422);

        $lockAcquired = (int)$db->query("SELECT GET_LOCK('rigifix_admin_setup', 5)")->fetchColumn();
        if ($lockAcquired !== 1) respond(['error' => 'Admin setup is busy. Please try again.'], 503);

        $setupError = null;
        $createdUser = null;
        $token = null;
        try {
            $adminCount = (int)$db->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
            if ($adminCount > 0) {
                $setupError = 'Admin setup has already been completed.';
            } else {
                $statement = $db->prepare('SELECT id FROM users WHERE email = ?');
                $statement->execute([$email]);
                if ($statement->fetchColumn()) {
                    $setupError = 'An account with this email already exists. Sign in with that account instead.';
                } else {
                    $db->beginTransaction();
                    $statement = $db->prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'admin')");
                    $statement->execute([$name, $email, $phone, password_hash($password, PASSWORD_DEFAULT)]);
                    $userId = (int)$db->lastInsertId();
                    $token = bin2hex(random_bytes(32));
                    $statement = $db->prepare('INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))');
                    $statement->execute([$userId, hash('sha256', $token)]);
                    $db->commit();
                    $statement = $db->prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?');
                    $statement->execute([$userId]);
                    $createdUser = publicUser($statement->fetch());
                }
            }
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        } finally {
            $db->query("SELECT RELEASE_LOCK('rigifix_admin_setup')");
        }

        if ($setupError !== null) respond(['error' => $setupError], 409);
        respond(['token' => $token, 'user' => $createdUser], 201);
    }

    if ($route === 'admin/additional-admin' && $method === 'GET') {
        $admin = currentUser($db);
        requireAdmin($admin);
        $provision = $db->query('SELECT id FROM admin_account_provisions WHERE id = 1')->fetchColumn();
        respond(['available' => $provision === false]);
    }

    if ($route === 'admin/additional-admin' && $method === 'POST') {
        $admin = currentUser($db);
        requireAdmin($admin);
        $name = requiredString($data, 'name', 120);
        $email = strtolower(requiredString($data, 'email', 190));
        $phone = requiredString($data, 'phone', 40);
        $password = (string)($data['password'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Enter a valid email address.'], 422);
        if (strlen($password) < 12) respond(['error' => 'Admin password must be at least 12 characters.'], 422);

        $lockAcquired = (int)$db->query("SELECT GET_LOCK('rigifix_admin_setup', 5)")->fetchColumn();
        if ($lockAcquired !== 1) respond(['error' => 'Admin account creation is busy. Please try again.'], 503);

        $creationError = null;
        $createdUser = null;
        try {
            $provision = $db->query('SELECT id FROM admin_account_provisions WHERE id = 1')->fetchColumn();
            if ($provision !== false) {
                $creationError = 'The one-time additional admin account has already been created.';
            } else {
                $statement = $db->prepare('SELECT id FROM users WHERE email = ?');
                $statement->execute([$email]);
                if ($statement->fetchColumn()) {
                    $creationError = 'An account with this email already exists.';
                } else {
                    $db->beginTransaction();
                    $statement = $db->prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'admin')");
                    $statement->execute([$name, $email, $phone, password_hash($password, PASSWORD_DEFAULT)]);
                    $createdAdminId = (int)$db->lastInsertId();
                    $statement = $db->prepare('INSERT INTO admin_account_provisions (id, created_admin_id, created_by_admin_id) VALUES (1, ?, ?)');
                    $statement->execute([$createdAdminId, (int)$admin['id']]);
                    $db->commit();
                    $statement = $db->prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?');
                    $statement->execute([$createdAdminId]);
                    $createdUser = publicUser($statement->fetch());
                }
            }
        } catch (PDOException $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error->getCode() === '23000') {
                $creationError = 'An account with this email already exists.';
            } else {
                throw $error;
            }
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        } finally {
            $db->query("SELECT RELEASE_LOCK('rigifix_admin_setup')");
        }

        if ($creationError !== null) respond(['error' => $creationError], 409);
        respond(['user' => $createdUser], 201);
    }

    if ($route === 'auth/register' && $method === 'POST') {
        $name = requiredString($data, 'name', 120);
        $email = strtolower(requiredString($data, 'email', 190));
        $phone = requiredString($data, 'phone', 40);
        $password = (string)($data['password'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Enter a valid email address.'], 422);
        if (strlen($password) < 8) respond(['error' => 'Password must be at least 8 characters.'], 422);
        try {
            $statement = $db->prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)');
            $statement->execute([$name, $email, $phone, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') respond(['error' => 'An account with this email already exists.'], 409);
            throw $error;
        }
        $statement = $db->prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?');
        $statement->execute([(int)$db->lastInsertId()]);
        respond(['user' => publicUser($statement->fetch())], 201);
    }

    if ($route === 'auth/login' && $method === 'POST') {
        $email = strtolower(requiredString($data, 'email', 190));
        $password = (string)($data['password'] ?? '');
        $statement = $db->prepare('SELECT id, name, email, phone, role, password_hash, created_at FROM users WHERE email = ?');
        $statement->execute([$email]);
        $user = $statement->fetch();
        if (!$user || !password_verify($password, $user['password_hash'])) {
            respond(['error' => 'Email or password is incorrect.'], 401);
        }
        $token = bin2hex(random_bytes(32));
        $statement = $db->prepare('INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))');
        $statement->execute([(int)$user['id'], hash('sha256', $token)]);
        unset($user['password_hash']);
        respond(['token' => $token, 'user' => publicUser($user)]);
    }

    if ($route === 'auth/reset-password' && $method === 'POST') {
        $email = strtolower(requiredString($data, 'email', 190));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Enter a valid email address.'], 422);
        respond(['error' => 'Password reset email delivery is not configured yet. Contact RigiFix support for help.'], 503);
    }

    if ($route === 'auth/me' && $method === 'GET') {
        $user = currentUser($db);
        $statement = $db->prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?');
        $statement->execute([(int)$user['id']]);
        respond(['user' => publicUser($statement->fetch())]);
    }

    if ($route === 'auth/logout' && $method === 'POST') {
        $user = currentUser($db);
        $token = preg_replace('/^Bearer\s+/i', '', $_SERVER['HTTP_AUTHORIZATION'] ?? '');
        $statement = $db->prepare('DELETE FROM auth_tokens WHERE token_hash = ? AND user_id = ?');
        $statement->execute([hash('sha256', trim((string)$token)), (int)$user['id']]);
        respond(['message' => 'Signed out.']);
    }

    if ($route === 'auth/change-password' && $method === 'POST') {
        $user = currentUser($db);
        $currentPassword = (string)($data['current_password'] ?? '');
        $newPassword = (string)($data['new_password'] ?? '');
        if ($currentPassword === '' || strlen($newPassword) < 8) {
            respond(['error' => 'Enter your current password and a new password of at least 8 characters.'], 422);
        }
        $statement = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
        $statement->execute([(int)$user['id']]);
        $passwordHash = $statement->fetchColumn();
        if (!$passwordHash || !password_verify($currentPassword, $passwordHash)) {
            respond(['error' => 'Your current password is incorrect.'], 422);
        }
        if (password_verify($newPassword, $passwordHash)) {
            respond(['error' => 'Choose a new password different from your current password.'], 422);
        }

        $token = trim((string)preg_replace('/^Bearer\s+/i', '', $_SERVER['HTTP_AUTHORIZATION'] ?? ''));
        $tokenHash = hash('sha256', $token);
        $db->beginTransaction();
        $db->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($newPassword, PASSWORD_DEFAULT), (int)$user['id']]);
        $db->prepare('DELETE FROM auth_tokens WHERE user_id = ? AND token_hash <> ?')
            ->execute([(int)$user['id'], $tokenHash]);
        $db->commit();
        respond(['message' => 'Password changed. Other active sessions have been signed out.']);
    }

    if ($route === 'repairs' && $method === 'GET') {
        $user = currentUser($db);
        if ($user['role'] === 'admin') {
            $rows = $db->query('SELECT id FROM repairs ORDER BY created_at DESC')->fetchAll();
        } else {
            $statement = $db->prepare('SELECT id FROM repairs WHERE user_id = ? ORDER BY created_at DESC');
            $statement->execute([(int)$user['id']]);
            $rows = $statement->fetchAll();
        }
        respond(['repairs' => array_map(static fn(array $row): array => repairRecord($db, (int)$row['id']), $rows)]);
    }

    if ($route === 'repairs' && $method === 'POST') {
        $user = currentUser($db);
        $device = requiredString($data, 'device', 180);
        $issue = requiredString($data, 'issue', 4000);
        $customer = requiredString($data, 'customer', 120);
        $phone = requiredString($data, 'phone', 40);
        $serviceValue = $data['service'] ?? '';
        if (is_numeric($serviceValue)) {
            $serviceQuery = $db->prepare('SELECT id FROM services WHERE id = ? AND active = 1');
            $serviceQuery->execute([(int)$serviceValue]);
        } else {
            $serviceQuery = $db->prepare('SELECT id FROM services WHERE name = ? AND active = 1');
            $serviceQuery->execute([trim((string)$serviceValue)]);
        }
        $serviceId = $serviceQuery->fetchColumn();
        if (!$serviceId) respond(['error' => 'Choose a valid repair service.'], 422);
        $ticket = 'RF-' . strtoupper(bin2hex(random_bytes(4)));
        $db->beginTransaction();
        $statement = $db->prepare('INSERT INTO repairs (ticket, user_id, service_id, device, issue, customer_name, phone, status) VALUES (?, ?, ?, ?, ?, ?, ?, 0)');
        $statement->execute([$ticket, (int)$user['id'], (int)$serviceId, $device, $issue, $customer, $phone]);
        $repairId = (int)$db->lastInsertId();
        $history = $db->prepare('INSERT INTO repair_history (repair_id, status, note) VALUES (?, 0, ?)');
        $history->execute([$repairId, 'Your repair request has been received.']);
        $adminIds = $db->query("SELECT id FROM users WHERE role = 'admin'")->fetchAll(PDO::FETCH_COLUMN);
        foreach ($adminIds as $adminId) {
            createNotification($db, (int)$adminId, 'New repair request', $customer . ' submitted a request for ' . $device . ' (' . $ticket . ').', $repairId);
        }
        $db->commit();
        respond(['repair' => repairRecord($db, $repairId)], 201);
    }

    if ($route === 'repairs/status' && $method === 'POST') {
        $admin = currentUser($db);
        requireAdmin($admin);
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        $status = filter_var($data['status'] ?? null, FILTER_VALIDATE_INT);
        if (!$id || $status === false || $status < 1 || $status > 4) respond(['error' => 'A valid repair and next status are required.'], 422);
        $db->beginTransaction();
        $statement = $db->prepare('SELECT user_id, status FROM repairs WHERE id = ? FOR UPDATE');
        $statement->execute([$id]);
        $repair = $statement->fetch();
        if (!$repair) {
            $db->rollBack();
            respond(['error' => 'Repair request was not found.'], 404);
        }
        if ((int)$repair['status'] + 1 !== $status) {
            $db->rollBack();
            respond(['error' => 'Repairs can only advance to the next status. Refresh and try again.'], 409);
        }
        $db->prepare('UPDATE repairs SET status = ? WHERE id = ?')->execute([$status, $id]);
        $label = statusLabel($status);
        $db->prepare('INSERT INTO repair_history (repair_id, status, note) VALUES (?, ?, ?)')->execute([$id, $status, 'Repair status updated to ' . $label . '.']);
        $notificationTitle = $status === 3 ? 'Device ready for pickup' : 'Repair update';
        $notificationMessage = $status === 3
            ? 'Your device has been repaired and is ready for pickup.'
            : 'Your repair is now: ' . $label . '.';
        createNotification($db, (int)$repair['user_id'], $notificationTitle, $notificationMessage, (int)$id);
        $db->commit();
        respond(['repair' => repairRecord($db, (int)$id)]);
    }

    if ($route === 'repairs/feedback' && $method === 'POST') {
        $admin = currentUser($db);
        requireAdmin($admin);
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        $feedback = trim((string)($data['feedback'] ?? ''));
        if (!$id || $feedback === '' || mb_strlen($feedback) > 2000) respond(['error' => 'Feedback is required and must be no longer than 2000 characters.'], 422);
        $statement = $db->prepare('SELECT user_id FROM repairs WHERE id = ?');
        $statement->execute([$id]);
        $ownerId = $statement->fetchColumn();
        if (!$ownerId) respond(['error' => 'Repair request was not found.'], 404);
        $db->beginTransaction();
        $db->prepare('INSERT INTO repair_feedback (repair_id, admin_id, feedback) VALUES (?, ?, ?)')
            ->execute([(int)$id, (int)$admin['id'], $feedback]);
        $db->prepare('UPDATE repairs SET admin_note = ? WHERE id = ?')->execute([$feedback, $id]);
        createNotification($db, (int)$ownerId, 'Message from RigiFix', 'An update has been added to your repair request.', (int)$id);
        $db->commit();
        respond(['repair' => repairRecord($db, (int)$id)]);
    }

    if ($route === 'notifications' && $method === 'GET') {
        $user = currentUser($db);
        $statement = $db->prepare('SELECT id, repair_id, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC');
        $statement->execute([(int)$user['id']]);
        $notifications = $statement->fetchAll();
        foreach ($notifications as &$notification) {
            $notification['id'] = (int)$notification['id'];
            $notification['repair_id'] = $notification['repair_id'] === null ? null : (int)$notification['repair_id'];
            $notification['is_read'] = (bool)$notification['is_read'];
        }
        respond(['notifications' => $notifications]);
    }

    if ($route === 'notifications/read' && $method === 'POST') {
        $user = currentUser($db);
        $db->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([(int)$user['id']]);
        respond(['message' => 'Notifications marked as read.']);
    }

    if ($route === 'admin/customers' && $method === 'GET') {
        $admin = currentUser($db);
        requireAdmin($admin);
        $customers = $db->query("SELECT id, name, email, phone, created_at FROM users WHERE role = 'customer' ORDER BY created_at DESC")->fetchAll();
        foreach ($customers as &$customer) $customer['id'] = (int)$customer['id'];
        respond(['customers' => $customers]);
    }

    respond(['error' => 'Route not found.'], 404);
} catch (Throwable $error) {
    if ($db instanceof PDO && $db->inTransaction()) $db->rollBack();
    error_log('[RigiFix API] ' . $error->getMessage());
    respond(['error' => 'The service could not complete this request. Please try again later.'], 500);
}
