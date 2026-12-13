# RigiFix Web

RigiFix is a responsive React/Vite single-page app backed by a PHP 8 REST API and MySQL. The frontend and API are intentionally separate so the React dev server can run alongside XAMPP's Apache/PHP server.

## Requirements

- Node.js 18+ and npm
- XAMPP with PHP 8, Apache, MySQL, PDO MySQL, and `mbstring`

## Local setup (Windows/XAMPP)

1. Copy the project into `C:\xampp\htdocs\Rigifx_web`.
2. Start Apache and MySQL from the XAMPP Control Panel.
3. In phpMyAdmin, import `api\schema.sql`. It creates the `rigifix` database, its tables, and starter repair services.
4. Configure database access. Defaults are MySQL at `127.0.0.1:3306`, database `rigifix`, user `root`, and an empty password. For non-default credentials, set `RIGIFIX_DB_HOST`, `RIGIFIX_DB_PORT`, `RIGIFIX_DB_NAME`, `RIGIFIX_DB_USER`, and `RIGIFIX_DB_PASSWORD` in the Apache/PHP environment.
5. Copy `.env.example` to `.env`. For this XAMPP path the example `VITE_API_URL=http://localhost/Rigifx_web/api` is ready to use.
6. In PowerShell, from the project directory, run:

   ```powershell
   npm.cmd install
   npm.cmd run dev
   ```

   Open the Vite URL shown in the terminal (normally `http://localhost:5174`). The server listens on all network interfaces for phone testing.

The PHP API is available at `http://localhost/Rigifx_web/api/index.php?route=services`. For production, set `RIGIFIX_ALLOWED_ORIGIN` in the Apache environment to the exact frontend origin and serve both frontend and API over HTTPS.

If upgrading a database created before repair-linked notifications were added, run `api\migrations\2026_12_09_link_notifications_to_repairs.sql` once in phpMyAdmin.

If upgrading a database created before repair feedback history was added, run `api\migrations\2026_12_09_repair_feedback_history.sql` once in phpMyAdmin.

If upgrading a database created before one-time additional admin creation was added, run `api\migrations\2026_12_09_one_time_admin_provision.sql` once in phpMyAdmin.

The signed-in admin can create one additional admin from **Profile**. This is separate from first-run setup, requires a password of at least 12 characters for the new account, and permanently closes after its first successful use.

Password recovery currently has no configured email transport. The request page reports this explicitly; configure an email provider before enabling email-based password resets.

## Test on a phone

1. Connect the phone and PC to the same Wi-Fi network.
2. Find the PC's Wi-Fi IPv4 address with `ipconfig`. Update `VITE_API_URL` in `.env` to `http://<PC-WI-FI-IP>/Rigifx_web/api` if the address changes.
3. Keep Apache and MySQL running in XAMPP. From this project folder, start Vite with `npm.cmd run dev -- --host 0.0.0.0 --port 5174 --strictPort`.
4. Open `http://<PC-WI-FI-IP>:5174` on the phone. For example, with this machine's current Wi-Fi address, use `http://192.168.230.87:5174`.

The API permits the Vite development origin on the same host for LAN testing. If Windows Firewall prompts for Node.js, allow access on private networks. The PC's Wi-Fi address can change, so update `.env` and restart Vite when it does.

## Initial administrator account

On a fresh database, open `/setup-admin` in the frontend or select the first-time setup link on the sign-in page. The setup form creates the first admin with a password of at least 10 characters, then signs them in. A MySQL advisory lock ensures only one setup request can succeed at a time. Once an admin exists, the setup link is hidden and the API refuses further public admin creation.

The CLI seeder is an alternative for initial provisioning. Set `RIGIFIX_ADMIN_EMAIL`, `RIGIFIX_ADMIN_PASSWORD` (at least 12 characters), and `RIGIFIX_ADMIN_PHONE`, plus any non-default database variables, in the shell that launches PHP. For example, in PowerShell:

```powershell
$env:RIGIFIX_ADMIN_EMAIL = "admin@example.com"
$env:RIGIFIX_ADMIN_PASSWORD = "use-a-unique-long-password"
$env:RIGIFIX_ADMIN_PHONE = "+1 555 0100"
& C:\xampp\php\php.exe api\seed_admin.php
```

The seeder also refuses to create an admin if setup is already complete or the email is already in use. Customer accounts are created through the registration page.

## API and implementation notes

- API routes are dispatched through `api\index.php?route=...`; frontend requests go through `src\lib\api.js`.
- The bearer token is stored in browser local storage; only its SHA-256 hash is stored in MySQL. Tokens expire after 30 days.
- Signed-in users can change their password from Profile; the API verifies the current password, hashes the replacement, and revokes their other active sessions.
- Admin feedback is appended to `repair_feedback` for an audit trail; `repairs.admin_note` remains the latest-feedback value for compatibility.
- Repair status values are `0` (Request received), `1` (Diagnosing), `2` (In repair), `3` (Ready for pickup), and `4` (Completed). Admin actions advance exactly one stage, append repair history, and notify the customer. Marking a device ready sends a pickup-specific notification.
- Password reset currently returns a privacy-preserving confirmation response. Actual password-reset delivery and token-based password replacement require an email provider and reset-token flow, neither of which is part of the specified endpoint contract.
- Before production, serve the SPA and API over HTTPS, restrict CORS to the real frontend origin, and configure database credentials through the hosting environment rather than source files.
