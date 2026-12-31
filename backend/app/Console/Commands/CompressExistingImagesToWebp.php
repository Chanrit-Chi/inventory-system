<?php

namespace App\Console\Commands;

use App\Services\ImageOptimizationService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class CompressExistingImagesToWebp extends Command
{
    protected $signature = 'images:compress-webp
        {--apply : Actually compress, upload WebP copies, and update DB URLs (default is dry-run)}
        {--delete-old : Delete the original non-WebP file after verified DB update}
        {--limit=0 : Process at most N unique URLs (0 = all)}
        {--max-dim=1000 : Max width/height in pixels}
        {--quality=78 : WebP quality 1-100}
        {--disk=supabase : Filesystem disk to use}
        {--manifest=/tmp/webp_migration_manifest.json : Output path for JSON rollback manifest}';

    protected $description = 'Audit or migrate existing DB-referenced raster images in storage to WebP (skips qr, bank_qrs, receipts, and GIFs).';

    /**
     * @var array<int, array{table: string, column: string}>
     */
    private const URL_TARGETS = [
        ['table' => 'products', 'column' => 'image_url'],
        ['table' => 'sales_channels', 'column' => 'image_url'],
        ['table' => 'store_settings', 'column' => 'logo_url'],
        ['table' => 'bank_accounts', 'column' => 'qr_image_url'],
        ['table' => 'bank_accounts', 'column' => 'logo_icon'],
        ['table' => 'delivery_companies', 'column' => 'logo_icon'],
        ['table' => 'payments', 'column' => 'proof_image_url'],
    ];

    private const SKIP_FOLDERS = ['qr', 'bank_qrs', 'receipts'];

    public function handle(ImageOptimizationService $optimizer): int
    {
        $apply = (bool) $this->option('apply');
        $deleteOld = (bool) $this->option('delete-old');
        $limit = max(0, (int) $this->option('limit'));
        $maxDim = max(100, (int) $this->option('max-dim'));
        $quality = max(1, min(100, (int) $this->option('quality')));
        $diskName = (string) $this->option('disk');
        $manifestPath = (string) $this->option('manifest');

        $baseUrl = rtrim((string) config("filesystems.disks.{$diskName}.url", ''), '/');
        if ($baseUrl === '') {
            $this->error("Disk '{$diskName}' does not have a public URL configured.");
            return self::FAILURE;
        }

        $disk = Storage::disk($diskName);

        /** @var array<string, array{url: string, path: string, folder: string, ext: string, refs: array<int, array{table: string, column: string}>}> $candidates */
        $candidates = [];
        $skippedByReason = ['non_storage' => 0, 'skip_folder' => 0, 'gif' => 0, 'already_webp' => 0];

        foreach (self::URL_TARGETS as $target) {
            $table = $target['table'];
            $column = $target['column'];
            if (!Schema::hasTable($table) || !Schema::hasColumn($table, $column)) {
                continue;
            }

            $urls = DB::table($table)
                ->whereNotNull($column)
                ->where($column, '!=', '')
                ->distinct()
                ->pluck($column);

            foreach ($urls as $rawUrl) {
                $url = trim((string) $rawUrl);
                if (!str_starts_with($url, $baseUrl . '/')) {
                    if (str_starts_with($url, 'http://') || str_starts_with($url, 'https://')) {
                        $skippedByReason['non_storage']++;
                    }
                    continue;
                }

                $relPath = ltrim(explode('?', substr($url, strlen($baseUrl)), 2)[0], '/');
                if ($relPath === '') {
                    continue;
                }

                $folder = str_contains($relPath, '/') ? explode('/', $relPath, 2)[0] : '';
                $folderNorm = strtolower(trim($folder, '/ '));
                $ext = strtolower(pathinfo($relPath, PATHINFO_EXTENSION));

                if (in_array($folderNorm, self::SKIP_FOLDERS, true)) {
                    $skippedByReason['skip_folder']++;
                    continue;
                }
                if ($ext === 'gif') {
                    $skippedByReason['gif']++;
                    continue;
                }
                if ($ext === 'webp') {
                    $skippedByReason['already_webp']++;
                    continue;
                }

                if (!isset($candidates[$url])) {
                    $candidates[$url] = [
                        'url'    => $url,
                        'path'   => $relPath,
                        'folder' => $folder !== '' ? $folder : 'products',
                        'ext'    => $ext ?: 'jpg',
                        'refs'   => [],
                    ];
                }
                $candidates[$url]['refs'][] = ['table' => $table, 'column' => $column];
            }
        }

        $totalFound = count($candidates);
        $list = array_values($candidates);
        if ($limit > 0) {
            $list = array_slice($list, 0, $limit);
        }

        $byFolder = [];
        $byExt = [];
        foreach ($list as $c) {
            $byFolder[$c['folder']] = ($byFolder[$c['folder']] ?? 0) + 1;
            $byExt[$c['ext']] = ($byExt[$c['ext']] ?? 0) + 1;
        }

        $this->info(($apply ? '[APPLY]' : '[DRY-RUN]') . " Disk={$diskName} | Eligible unique URLs: {$totalFound} (processing: " . count($list) . ')');
        $this->line('  Folders: ' . json_encode($byFolder));
        $this->line('  Extensions: ' . json_encode($byExt));
        $this->line('  Skipped refs: ' . json_encode($skippedByReason));

        if (!$apply) {
            foreach (array_slice($list, 0, 10) as $sample) {
                $this->line("  sample: {$sample['path']}");
            }
            return self::SUCCESS;
        }

        $processed = 0;
        $compressed = 0;
        $notSmaller = 0;
        $missing = 0;
        $failed = 0;
        $origBytesTotal = 0;
        $newBytesTotal = 0;
        $manifest = [];

        foreach ($list as $item) {
            $processed++;
            $oldUrl = $item['url'];
            $oldPath = $item['path'];

            try {
                if (!$disk->exists($oldPath)) {
                    $missing++;
                    $this->warn("  [MISSING] {$oldPath}");
                    continue;
                }

                $rawBytes = $disk->get($oldPath);
                if (!is_string($rawBytes) || $rawBytes === '') {
                    $missing++;
                    $this->warn("  [EMPTY] {$oldPath}");
                    continue;
                }

                $origSize = strlen($rawBytes);
                $opt = $optimizer->optimizeToWebp($rawBytes, $item['ext'], $item['folder'], $maxDim, $quality);

                if (!$opt['compressed'] || $opt['extension'] !== 'webp' || $opt['final_size'] >= $origSize) {
                    $notSmaller++;
                    $origBytesTotal += $origSize;
                    $newBytesTotal += $origSize;
                    $this->line("  [KEEP] {$oldPath} (" . number_format($origSize / 1024, 1) . ' KB — WebP not smaller)');
                    continue;
                }

                $stem = preg_replace('/\.[^.]+$/', '', $oldPath) ?: $oldPath;
                $newPath = $stem . '.webp';
                if ($disk->exists($newPath)) {
                    $newPath = $stem . '-' . substr(md5($oldPath . $opt['final_size']), 0, 6) . '.webp';
                }

                $uploaded = $disk->put($newPath, $opt['bytes'], [
                    'ContentType'  => 'image/webp',
                    'CacheControl' => 'public, max-age=31536000, immutable',
                ]);

                if (!$uploaded || !$disk->exists($newPath)) {
                    $failed++;
                    $this->error("  [UPLOAD_FAIL] {$oldPath} -> {$newPath}");
                    continue;
                }

                $newUrl = $baseUrl . '/' . ltrim($newPath, '/');

                DB::transaction(function () use ($item, $oldUrl, $newUrl) {
                    foreach ($item['refs'] as $ref) {
                        DB::table($ref['table'])
                            ->where($ref['column'], $oldUrl)
                            ->update([$ref['column'] => $newUrl]);
                    }
                });

                if ($deleteOld && $oldPath !== $newPath) {
                    $disk->delete($oldPath);
                }

                $compressed++;
                $origBytesTotal += $origSize;
                $newBytesTotal += $opt['final_size'];

                $manifest[] = [
                    'old_path'   => $oldPath,
                    'new_path'   => $newPath,
                    'old_url'    => $oldUrl,
                    'new_url'    => $newUrl,
                    'orig_bytes' => $origSize,
                    'new_bytes'  => $opt['final_size'],
                    'refs'       => $item['refs'],
                ];

                $pct = round((1 - $opt['final_size'] / max(1, $origSize)) * 100, 1);
                $this->line(sprintf(
                    '  [OK %d/%d] %s -> %s (%.1f KB -> %.1f KB, -%.1f%%)',
                    $processed,
                    count($list),
                    $oldPath,
                    $newPath,
                    $origSize / 1024,
                    $opt['final_size'] / 1024,
                    $pct
                ));
            } catch (\Throwable $e) {
                $failed++;
                $this->error("  [ERR] {$oldPath}: {$e->getMessage()}");
            }
        }

        if (!empty($manifest)) {
            @file_put_contents($manifestPath, json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        }

        $savedBytes = max(0, $origBytesTotal - $newBytesTotal);
        $savedPct = $origBytesTotal > 0 ? round(($savedBytes / $origBytesTotal) * 100, 1) : 0.0;

        $this->newLine();
        $this->info('SUMMARY: ' . json_encode([
            'processed'       => $processed,
            'compressed'      => $compressed,
            'kept_original'   => $notSmaller,
            'missing'         => $missing,
            'failed'          => $failed,
            'orig_mb'         => round($origBytesTotal / 1048576, 2),
            'new_mb'          => round($newBytesTotal / 1048576, 2),
            'saved_mb'        => round($savedBytes / 1048576, 2),
            'saved_pct'       => $savedPct,
            'deleted_old'     => $deleteOld,
            'manifest'        => $manifestPath,
        ]));

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }
}
