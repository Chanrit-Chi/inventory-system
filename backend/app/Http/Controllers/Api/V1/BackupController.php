<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\AuditLogService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\Process\Process;

class BackupController extends BaseApiController
{
    /**
     * GET /api/v1/admin/backups/download
     * Stream a compressed manual database backup (.sql.gz via pg_dump on Postgres, or .json.gz).
     * Restricted strictly to ADMIN and SUPER_ADMIN roles via route middleware.
     */
    public function download(Request $request, AuditLogService $auditLog)
    {
        $user = $request->user();
        $driver = DB::getDriverName();
        $requested = strtolower(trim((string) $request->query('format', $driver === 'pgsql' ? 'sql' : 'json')));

        if (!in_array($requested, ['sql', 'json'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid backup format. Use sql or json.',
            ], 422);
        }

        if ($requested === 'sql' && $driver !== 'pgsql') {
            $requested = 'json';
        }

        $timestamp = now()->setTimezone('Asia/Phnom_Penh')->format('Y-m-d_His');

        try {
            if ($requested === 'sql') {
                [$tmpPath, $filename] = $this->createPgDumpGzip($timestamp);
            } else {
                [$tmpPath, $filename] = $this->createJsonGzip($driver, $timestamp);
            }
        } catch (\Throwable $e) {
            Log::error('[BackupController] Failed to create database backup: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate database backup. Please verify server pg_dump availability and try again.',
            ], 500);
        }

        $sizeBytes = @filesize($tmpPath) ?: 0;

        try {
            $auditLog->log(
                'system',
                (string) ($user?->id ?? 'system'),
                'BACKUP_DOWNLOADED',
                'System',
                $filename,
                $user?->name ?? 'Admin',
                $user?->role ?? 'ADMIN',
                sprintf('Downloaded manual %s backup (%s KB)', strtoupper($requested), number_format($sizeBytes / 1024, 1)),
                ['format' => $requested, 'size_bytes' => $sizeBytes]
            );
        } catch (\Throwable) {
            // Never block backup download on audit log failure
        }

        $response = new BinaryFileResponse($tmpPath, 200, [
            'Content-Type' => 'application/gzip',
            'Content-Disposition' => 'attachment; filename="' . $filename . '"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store, no-cache, must-revalidate, max-age=0',
            'X-Backup-Format' => $requested,
        ]);
        $response->deleteFileAfterSend(true);

        return $response;
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function createPgDumpGzip(string $timestamp): array
    {
        $cfg = config('database.connections.pgsql', []);
        $host = (string) ($cfg['host'] ?? '');
        $port = (int) ($cfg['port'] ?? 5432);
        $database = (string) ($cfg['database'] ?? '');
        $username = (string) ($cfg['username'] ?? '');
        $password = (string) ($cfg['password'] ?? '');
        $sslmode = (string) ($cfg['sslmode'] ?? 'require');

        // DATABASE_URL takes precedence over Laravel's default DB_* fallback values.
        if (!empty($cfg['url'])) {
            $parts = parse_url((string) $cfg['url']);
            if (is_array($parts)) {
                if (!empty($parts['host'])) {
                    $host = (string) $parts['host'];
                }
                if (!empty($parts['port'])) {
                    $port = (int) $parts['port'];
                }
                if (!empty($parts['path']) && ltrim((string) $parts['path'], '/') !== '') {
                    $database = ltrim((string) $parts['path'], '/');
                }
                if (isset($parts['user']) && $parts['user'] !== '') {
                    $username = urldecode((string) $parts['user']);
                }
                if (isset($parts['pass']) && $parts['pass'] !== '') {
                    $password = urldecode((string) $parts['pass']);
                }
                if (!empty($parts['query'])) {
                    parse_str((string) $parts['query'], $query);
                    if (!empty($query['sslmode'])) {
                        $sslmode = (string) $query['sslmode'];
                    }
                }
            }
        }

        // Supabase transaction pooler (port 6543) breaks pg_dump prepared/cursor state; switch to session port 5432.
        if (str_contains(strtolower($host), 'pooler.supabase.com') && $port === 6543) {
            $port = 5432;
        }

        if ($host === '' || $database === '' || $username === '') {
            throw new \RuntimeException('Incomplete PostgreSQL configuration for backup.');
        }

        $pgDumpBin = $this->findPgDump();
        if (!$pgDumpBin) {
            throw new \RuntimeException('pg_dump binary not found on server.');
        }

        $tmpPath = tempnam(sys_get_temp_dir(), 'kc_bak_');
        if ($tmpPath === false) {
            throw new \RuntimeException('Could not allocate temporary backup file.');
        }

        $gz = gzopen($tmpPath, 'wb6');
        if ($gz === false) {
            @unlink($tmpPath);
            throw new \RuntimeException('Could not open gzip stream for backup.');
        }

        $process = new Process(
            [
                $pgDumpBin,
                '--host=' . $host,
                '--port=' . $port,
                '--username=' . $username,
                '--dbname=' . $database,
                '--schema=public',
                '--no-owner',
                '--no-acl',
                '--clean',
                '--if-exists',
                '--format=plain',
            ],
            null,
            [
                'PATH' => getenv('PATH') ?: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
                'PGPASSWORD' => $password,
                'PGSSLMODE' => in_array($host, ['127.0.0.1', 'localhost'], true) ? 'prefer' : $sslmode,
            ],
            null,
            180
        );

        try {
            $stderr = '';
            $process->run(function (string $type, string $buffer) use ($gz, &$stderr) {
                if ($type === Process::OUT) {
                    gzwrite($gz, $buffer);
                } else {
                    $stderr .= $buffer;
                }
            });
            gzclose($gz);

            if (!$process->isSuccessful()) {
                @unlink($tmpPath);
                throw new \RuntimeException('pg_dump exited with code ' . $process->getExitCode() . ': ' . trim($stderr));
            }

            if ((@filesize($tmpPath) ?: 0) < 64) {
                @unlink($tmpPath);
                throw new \RuntimeException('Generated backup archive is empty.');
            }
        } catch (\Throwable $e) {
            if (is_resource($gz)) {
                @gzclose($gz);
            }
            @unlink($tmpPath);
            throw $e;
        }

        return [$tmpPath, "kc-inventory-backup-{$timestamp}.sql.gz"];
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function createJsonGzip(string $driver, string $timestamp): array
    {
        $tmpPath = tempnam(sys_get_temp_dir(), 'kc_bak_json_');
        if ($tmpPath === false) {
            throw new \RuntimeException('Could not allocate temporary JSON backup file.');
        }

        $gz = gzopen($tmpPath, 'wb6');
        if ($gz === false) {
            @unlink($tmpPath);
            throw new \RuntimeException('Could not open gzip stream for JSON backup.');
        }

        try {
            $tables = $this->listTables($driver);
            $header = json_encode([
                'app' => config('app.name', 'KC Inventory'),
                'driver' => $driver,
                'exported_at' => now()->toIso8601String(),
                'table_count' => count($tables),
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            gzwrite($gz, '{"meta":' . $header . ',"tables":{');

            foreach ($tables as $i => $table) {
                if ($i > 0) {
                    gzwrite($gz, ',');
                }
                gzwrite($gz, json_encode($table) . ':[');

                $firstRow = true;
                foreach (DB::table($table)->cursor() as $row) {
                    if (!$firstRow) {
                        gzwrite($gz, ',');
                    }
                    $firstRow = false;
                    gzwrite($gz, json_encode((array) $row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                }

                gzwrite($gz, ']');
            }

            gzwrite($gz, '}}');
            gzclose($gz);
        } catch (\Throwable $e) {
            if (is_resource($gz)) {
                @gzclose($gz);
            }
            @unlink($tmpPath);
            throw $e;
        }

        return [$tmpPath, "kc-inventory-backup-{$timestamp}.json.gz"];
    }

    /**
     * @return array<int, string>
     */
    private function listTables(string $driver): array
    {
        if ($driver === 'pgsql') {
            $rows = DB::select("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
            return array_values(array_map(fn ($r) => (string) $r->tablename, $rows));
        }

        if ($driver === 'sqlite') {
            $rows = DB::select("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
            return array_values(array_map(fn ($r) => (string) $r->name, $rows));
        }

        return [];
    }

    private function findPgDump(): ?string
    {
        foreach (['/usr/bin/pg_dump', '/usr/local/bin/pg_dump', '/usr/lib/postgresql/17/bin/pg_dump'] as $candidate) {
            if (@is_executable($candidate)) {
                return $candidate;
            }
        }
        $proc = new Process(['which', 'pg_dump']);
        $proc->run();
        if ($proc->isSuccessful()) {
            $found = trim($proc->getOutput());
            if ($found !== '' && @is_executable($found)) {
                return $found;
            }
        }

        return null;
    }
}
