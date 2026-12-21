<?php
declare(strict_types=1);

/**
 * SIMULATOR PASAR LOAK - KONFIGURASI DATABASE (api/config.php)
 * ------------------------------------------------------------------
 * Koneksi PDO MySQL/MariaDB (XAMPP) + pembuatan database & tabel otomatis
 * jika belum ada, sehingga langsung siap dipakai tanpa takut error tabel hilang.
 */

const DB_HOST = '127.0.0.1';
const DB_PORT = 3306;
const DB_NAME = 'db_simulator_pasar_loak';
const DB_USER = 'root';
const DB_PASS = ''; // Default XAMPP kosong

function startAppSession(): void {
    if (session_status() === PHP_SESSION_NONE) {
        session_set_cookie_params([
            'lifetime' => 60 * 60 * 24 * 14, // 14 hari
            'path' => '/',
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
    }
}

function getDbConnection(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    // Koneksi ke server MySQL lalu pastikan database & tabel sudah tersedia
    $dsnServer = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', DB_HOST, DB_PORT);
    $pdo = new PDO($dsnServer, DB_USER, DB_PASS, $options);

    $dbNameQuoted = '`' . str_replace('`', '``', DB_NAME) . '`';
    $pdo->exec("CREATE DATABASE IF NOT EXISTS {$dbNameQuoted} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE {$dbNameQuoted}");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `users` (
          `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          `username` VARCHAR(50) NOT NULL,
          `nama_lengkap` VARCHAR(100) DEFAULT NULL,
          `password_hash` VARCHAR(255) NOT NULL,
          `last_slot` TINYINT UNSIGNED DEFAULT NULL,
          `tutorial_done` TINYINT(1) NOT NULL DEFAULT 0,
          `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          `last_login_at` DATETIME DEFAULT NULL,
          PRIMARY KEY (`id`),
          UNIQUE KEY `uq_users_username` (`username`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `game_saves` (
          `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          `user_id` INT UNSIGNED NOT NULL,
          `slot_number` TINYINT UNSIGNED NOT NULL,
          `hari` INT UNSIGNED NOT NULL DEFAULT 1,
          `waktu_menit` SMALLINT UNSIGNED NOT NULL DEFAULT 360,
          `uang` BIGINT NOT NULL DEFAULT 500000,
          `utang` BIGINT NOT NULL DEFAULT 10000000,
          `reputasi` INT NOT NULL DEFAULT 10,
          `katalog_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          `status_akhir` VARCHAR(20) DEFAULT NULL,
          `state_json` LONGTEXT NOT NULL,
          `saved_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (`id`),
          UNIQUE KEY `uq_user_slot` (`user_id`, `slot_number`),
          KEY `idx_saves_saved_at` (`saved_at`),
          CONSTRAINT `fk_game_saves_user`
            FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
            ON DELETE CASCADE
            ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    return $pdo;
}

function sendJson(array $payload, int $statusCode = 200): never {
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return $_POST ?: [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}
