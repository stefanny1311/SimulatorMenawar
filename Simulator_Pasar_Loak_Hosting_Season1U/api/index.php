<?php
declare(strict_types=1);

/**
 * SIMULATOR PASAR LOAK - REST API USER & SAVE GAME (api/index.php)
 * ------------------------------------------------------------------
 * Endpoint:
 *   GET  ?action=status
 *   POST ?action=register      { username, nama_lengkap, password }
 *   POST ?action=login         { username, password }
 *   POST ?action=logout
 *   GET  ?action=list_slots
 *   GET  ?action=load_slot&slot=1..3
 *   POST ?action=save_slot     { slot: 1..3, state: {...} }
 *   POST ?action=delete_slot   { slot: 1..3 }
 *   POST ?action=set_tutorial  { done: 1 }
 */

require_once __DIR__ . '/config.php';

startAppSession();

$action = (string)($_GET['action'] ?? 'status');

try {
    $pdo = getDbConnection();
} catch (Throwable $e) {
    sendJson([
        'ok' => false,
        'dbOnline' => false,
        'pesan' => 'Tidak dapat terhubung ke MySQL XAMPP. Pastikan MySQL sudah di-Start di XAMPP Control Panel.',
        'detail' => $e->getMessage(),
    ], 503);
}

/**
 * Ambil data user yang sedang login dari session
 */
function getCurrentUser(PDO $pdo): ?array {
    $uid = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : 0;
    if ($uid <= 0) {
        return null;
    }
    $stmt = $pdo->prepare('SELECT id, username, nama_lengkap, last_slot, tutorial_done, created_at FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$uid]);
    $u = $stmt->fetch();
    if (!$u) {
        unset($_SESSION['user_id']);
        return null;
    }
    return [
        'id' => (int)$u['id'],
        'username' => (string)$u['username'],
        'nama_lengkap' => (string)($u['nama_lengkap'] ?? ''),
        'last_slot' => $u['last_slot'] !== null ? (int)$u['last_slot'] : null,
        'tutorial_done' => (bool)$u['tutorial_done'],
    ];
}

/**
 * Ambil ringkasan 3 slot save milik seorang user
 */
function fetchUserSlots(PDO $pdo, int $userId): array {
    $stmt = $pdo->prepare('
        SELECT slot_number, hari, waktu_menit, uang, utang, reputasi, katalog_count, status_akhir,
               UNIX_TIMESTAMP(saved_at) * 1000 AS saved_at_ms
        FROM game_saves
        WHERE user_id = ? AND slot_number BETWEEN 1 AND 3
    ');
    $stmt->execute([$userId]);
    $bySlot = [];
    foreach ($stmt->fetchAll() as $row) {
        $bySlot[(int)$row['slot_number']] = $row;
    }

    $slots = [];
    for ($i = 1; $i <= 3; $i++) {
        if (isset($bySlot[$i])) {
            $r = $bySlot[$i];
            $slots[] = [
                'slot' => $i,
                'empty' => false,
                'summary' => [
                    'hari' => (int)$r['hari'],
                    'waktuMenit' => (int)$r['waktu_menit'],
                    'uang' => (int)$r['uang'],
                    'utang' => (int)$r['utang'],
                    'reputasi' => (int)$r['reputasi'],
                    'katalogCount' => (int)$r['katalog_count'],
                    'statusAkhir' => $r['status_akhir'],
                    'savedAt' => (int)$r['saved_at_ms'],
                ],
            ];
        } else {
            $slots[] = [
                'slot' => $i,
                'empty' => true,
                'summary' => null,
            ];
        }
    }
    return $slots;
}

/**
 * Hitung last_slot yang valid (memilih slot berisi jika last_slot kosong)
 */
function resolveLastSlot(array $slots, ?int $preferred): ?int {
    if ($preferred !== null && $preferred >= 1 && $preferred <= 3) {
        foreach ($slots as $s) {
            if ($s['slot'] === $preferred && !$s['empty']) {
                return $preferred;
            }
        }
    }
    foreach ($slots as $s) {
        if (!$s['empty']) {
            return (int)$s['slot'];
        }
    }
    return null;
}

try {
    switch ($action) {
        case 'status': {
            $user = getCurrentUser($pdo);
            $slots = $user ? fetchUserSlots($pdo, $user['id']) : [];
            if ($user) {
                $user['last_slot'] = resolveLastSlot($slots, $user['last_slot']);
            }
            sendJson([
                'ok' => true,
                'dbOnline' => true,
                'user' => $user,
                'slots' => $slots,
            ]);
        }

        case 'register': {
            $body = readJsonBody();
            $username = trim((string)($body['username'] ?? ''));
            $nama = trim((string)($body['nama_lengkap'] ?? ''));
            $password = (string)($body['password'] ?? '');

            if (!preg_match('/^[a-zA-Z0-9_]{3,30}$/', $username)) {
                sendJson(['ok' => false, 'pesan' => 'Username harus 3–30 karakter (huruf, angka, atau garis bawah _).'], 400);
            }
            if (strlen($password) < 4) {
                sendJson(['ok' => false, 'pesan' => 'Password minimal 4 karakter.'], 400);
            }

            $cek = $pdo->prepare('SELECT id FROM users WHERE username = ? LIMIT 1');
            $cek->execute([$username]);
            if ($cek->fetch()) {
                sendJson(['ok' => false, 'pesan' => 'Username tersebut sudah dipakai, silakan pilih yang lain.'], 409);
            }

            $hash = password_hash($password, PASSWORD_BCRYPT);
            $ins = $pdo->prepare('INSERT INTO users (username, nama_lengkap, password_hash, last_login_at) VALUES (?, ?, ?, NOW())');
            $ins->execute([$username, $nama !== '' ? $nama : $username, $hash]);
            $newId = (int)$pdo->lastInsertId();

            session_regenerate_id(true);
            $_SESSION['user_id'] = $newId;

            $user = getCurrentUser($pdo);
            $slots = fetchUserSlots($pdo, $newId);
            sendJson([
                'ok' => true,
                'pesan' => "Akun @{$username} berhasil dibuat!",
                'user' => $user,
                'slots' => $slots,
            ]);
        }

        case 'login': {
            $body = readJsonBody();
            $username = trim((string)($body['username'] ?? ''));
            $password = (string)($body['password'] ?? '');

            if ($username === '' || $password === '') {
                sendJson(['ok' => false, 'pesan' => 'Masukkan username dan password.'], 400);
            }

            $stmt = $pdo->prepare('SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1');
            $stmt->execute([$username]);
            $row = $stmt->fetch();

            if (!$row || !password_verify($password, (string)$row['password_hash'])) {
                sendJson(['ok' => false, 'pesan' => 'Username atau password salah.'], 401);
            }

            $uid = (int)$row['id'];
            $pdo->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?')->execute([$uid]);

            session_regenerate_id(true);
            $_SESSION['user_id'] = $uid;

            $user = getCurrentUser($pdo);
            $slots = fetchUserSlots($pdo, $uid);
            if ($user) {
                $user['last_slot'] = resolveLastSlot($slots, $user['last_slot']);
            }
            sendJson([
                'ok' => true,
                'pesan' => "Selamat datang kembali, @{$row['username']}!",
                'user' => $user,
                'slots' => $slots,
            ]);
        }

        case 'logout': {
            $_SESSION = [];
            if (ini_get('session.use_cookies')) {
                $p = session_get_cookie_params();
                setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'] ?? '', (bool)$p['secure'], (bool)$p['httponly']);
            }
            session_destroy();
            sendJson(['ok' => true, 'pesan' => 'Berhasil keluar dari akun.']);
        }

        case 'list_slots': {
            $user = getCurrentUser($pdo);
            if (!$user) {
                sendJson(['ok' => false, 'pesan' => 'Silakan login terlebih dahulu.'], 401);
            }
            $slots = fetchUserSlots($pdo, $user['id']);
            $lastSlot = resolveLastSlot($slots, $user['last_slot']);
            sendJson(['ok' => true, 'slots' => $slots, 'lastSlot' => $lastSlot]);
        }

        case 'load_slot': {
            $user = getCurrentUser($pdo);
            if (!$user) {
                sendJson(['ok' => false, 'pesan' => 'Silakan login terlebih dahulu.'], 401);
            }
            $slot = (int)($_GET['slot'] ?? 0);
            if ($slot < 1 || $slot > 3) {
                sendJson(['ok' => false, 'pesan' => 'Nomor slot harus 1 sampai 3.'], 400);
            }

            $stmt = $pdo->prepare('SELECT state_json, UNIX_TIMESTAMP(saved_at) * 1000 AS saved_at_ms FROM game_saves WHERE user_id = ? AND slot_number = ? LIMIT 1');
            $stmt->execute([$user['id'], $slot]);
            $row = $stmt->fetch();
            if (!$row) {
                sendJson(['ok' => false, 'pesan' => "Slot {$slot} masih kosong."], 404);
            }

            $state = json_decode((string)$row['state_json'], true);
            if (!is_array($state)) {
                sendJson(['ok' => false, 'pesan' => 'Data save rusak atau tidak valid.'], 500);
            }
            $state['savedAt'] = (int)$row['saved_at_ms'];

            $pdo->prepare('UPDATE users SET last_slot = ? WHERE id = ?')->execute([$slot, $user['id']]);
            sendJson([
                'ok' => true,
                'slot' => $slot,
                'state' => $state,
                'pesan' => "Slot {$slot} berhasil dimuat dari database.",
            ]);
        }

        case 'save_slot': {
            $user = getCurrentUser($pdo);
            if (!$user) {
                sendJson(['ok' => false, 'pesan' => 'Silakan login terlebih dahulu untuk menyimpan ke database.'], 401);
            }
            $body = readJsonBody();
            $slot = (int)($body['slot'] ?? 0);
            $state = $body['state'] ?? null;

            if ($slot < 1 || $slot > 3 || !is_array($state)) {
                sendJson(['ok' => false, 'pesan' => 'Data slot atau state permainan tidak valid.'], 400);
            }

            $hari = max(1, (int)($state['hari'] ?? 1));
            $waktuMenit = max(0, min(1440, (int)($state['waktuMenit'] ?? 360)));
            $uang = (int)($state['uang'] ?? 0);
            $utang = (int)($state['utang'] ?? 0);
            $reputasi = (int)($state['reputasi'] ?? 0);
            $katalogCount = isset($state['katalog']) && is_array($state['katalog']) ? count($state['katalog']) : 0;
            $statusAkhir = isset($state['statusAkhir']) && is_string($state['statusAkhir']) ? substr($state['statusAkhir'], 0, 20) : null;

            $nowMs = (int)round(microtime(true) * 1000);
            $state['savedAt'] = $nowMs;
            $json = json_encode($state, JSON_UNESCAPED_UNICODE);
            if ($json === false) {
                sendJson(['ok' => false, 'pesan' => 'Gagal mengenkode JSON state.'], 500);
            }

            $upsert = $pdo->prepare('
                INSERT INTO game_saves
                  (user_id, slot_number, hari, waktu_menit, uang, utang, reputasi, katalog_count, status_akhir, state_json, saved_at)
                VALUES
                  (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE
                  hari = VALUES(hari),
                  waktu_menit = VALUES(waktu_menit),
                  uang = VALUES(uang),
                  utang = VALUES(utang),
                  reputasi = VALUES(reputasi),
                  katalog_count = VALUES(katalog_count),
                  status_akhir = VALUES(status_akhir),
                  state_json = VALUES(state_json),
                  saved_at = NOW()
            ');
            $upsert->execute([
                $user['id'], $slot, $hari, $waktuMenit, $uang, $utang, $reputasi, $katalogCount, $statusAkhir, $json,
            ]);

            $pdo->prepare('UPDATE users SET last_slot = ? WHERE id = ?')->execute([$slot, $user['id']]);
            $slots = fetchUserSlots($pdo, $user['id']);

            sendJson([
                'ok' => true,
                'slot' => $slot,
                'savedAt' => $nowMs,
                'slots' => $slots,
                'pesan' => "Tersimpan ke database (Slot {$slot}).",
            ]);
        }

        case 'delete_slot': {
            $user = getCurrentUser($pdo);
            if (!$user) {
                sendJson(['ok' => false, 'pesan' => 'Silakan login terlebih dahulu.'], 401);
            }
            $body = readJsonBody();
            $slot = (int)($body['slot'] ?? 0);
            if ($slot < 1 || $slot > 3) {
                sendJson(['ok' => false, 'pesan' => 'Nomor slot tidak valid.'], 400);
            }

            $pdo->prepare('DELETE FROM game_saves WHERE user_id = ? AND slot_number = ?')->execute([$user['id'], $slot]);
            $slots = fetchUserSlots($pdo, $user['id']);
            $nextLast = resolveLastSlot($slots, $user['last_slot'] === $slot ? null : $user['last_slot']);
            $pdo->prepare('UPDATE users SET last_slot = ? WHERE id = ?')->execute([$nextLast, $user['id']]);

            sendJson([
                'ok' => true,
                'slots' => $slots,
                'lastSlot' => $nextLast,
                'pesan' => "Save di Slot {$slot} berhasil dihapus dari database.",
            ]);
        }

        case 'set_tutorial': {
            $user = getCurrentUser($pdo);
            if (!$user) {
                sendJson(['ok' => false, 'pesan' => 'Belum login.'], 401);
            }
            $body = readJsonBody();
            $done = !empty($body['done']) ? 1 : 0;
            $pdo->prepare('UPDATE users SET tutorial_done = ? WHERE id = ?')->execute([$done, $user['id']]);
            sendJson(['ok' => true, 'tutorial_done' => (bool)$done]);
        }

        default:
            sendJson(['ok' => false, 'pesan' => 'Action API tidak dikenali.'], 404);
    }
} catch (Throwable $e) {
    sendJson([
        'ok' => false,
        'pesan' => 'Terjadi kesalahan pada server database.',
        'detail' => $e->getMessage(),
    ], 500);
}
