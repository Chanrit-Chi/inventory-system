<?php

namespace App\Services;

class ImageOptimizationService
{
    /**
     * Folders where lossy resizing/WebP conversion must be skipped (e.g., QR codes must stay razor sharp).
     */
    private const SKIP_FOLDERS = ['qr', 'bank_qrs', 'receipts'];

    /**
     * Resize & convert an uploaded or imported image to WebP (max 1000px longest side).
     * Safely returns the original bytes/extension if WebP/GD is unavailable, folder is excluded,
     * format is GIF, or input bytes cannot be decoded as a raster image.
     *
     * @return array{bytes: string, extension: string, mime: string, compressed: bool, original_size: int, final_size: int}
     */
    public function optimizeToWebp(
        string $bytes,
        string $originalExt = 'jpg',
        string $folder = 'products',
        int $maxDimension = 1000,
        int $quality = 78
    ): array {
        $ext = strtolower(ltrim(trim($originalExt), '.'));
        if ($ext === 'jpeg' || $ext === '') {
            $ext = 'jpg';
        }
        $originalSize = strlen($bytes);
        $originalMime = $this->extToMime($ext);

        $passthrough = [
            'bytes' => $bytes,
            'extension' => $ext,
            'mime' => $originalMime,
            'compressed' => false,
            'original_size' => $originalSize,
            'final_size' => $originalSize,
        ];

        $folderNorm = strtolower(trim($folder, '/ '));
        if (
            in_array($folderNorm, self::SKIP_FOLDERS, true)
            || $ext === 'gif'
            || !function_exists('imagecreatefromstring')
            || !function_exists('imagewebp')
            || $originalSize < 128
        ) {
            return $passthrough;
        }

        $src = @imagecreatefromstring($bytes);
        if (!$src) {
            return $passthrough;
        }

        try {
            // Respect JPEG EXIF orientation so phone photos never rotate sideways.
            if ($ext === 'jpg' && function_exists('exif_read_data')) {
                $src = $this->applyExifOrientation($src, $bytes);
            }

            $origW = imagesx($src);
            $origH = imagesy($src);
            if ($origW <= 0 || $origH <= 0) {
                return $passthrough;
            }

            $targetW = $origW;
            $targetH = $origH;
            $resized = false;

            if ($maxDimension > 0 && ($origW > $maxDimension || $origH > $maxDimension)) {
                $ratio = min($maxDimension / $origW, $maxDimension / $origH);
                $targetW = max(1, (int) round($origW * $ratio));
                $targetH = max(1, (int) round($origH * $ratio));
                $resized = true;
            }

            if (function_exists('imagepalettetotruecolor')) {
                @imagepalettetotruecolor($src);
            }

            $dst = imagecreatetruecolor($targetW, $targetH);
            if (!$dst) {
                return $passthrough;
            }

            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            $transparent = imagecolorallocatealpha($dst, 0, 0, 0, 127);
            imagefilledrectangle($dst, 0, 0, $targetW, $targetH, $transparent);

            imagecopyresampled($dst, $src, 0, 0, 0, 0, $targetW, $targetH, $origW, $origH);

            ob_start();
            $ok = @imagewebp($dst, null, max(1, min(100, $quality)));
            $webpBytes = ob_get_clean();

            imagedestroy($dst);

            if (!$ok || !is_string($webpBytes) || strlen($webpBytes) === 0) {
                return $passthrough;
            }

            // Keep original only if it was already WebP AND already smaller (never bloat an optimized WebP).
            if ($ext === 'webp' && !$resized && strlen($webpBytes) >= $originalSize) {
                return $passthrough;
            }
            // For non-WebP files that were not resized, keep original only if WebP somehow ended up larger.
            if (!$resized && strlen($webpBytes) >= $originalSize) {
                return $passthrough;
            }

            return [
                'bytes' => $webpBytes,
                'extension' => 'webp',
                'mime' => 'image/webp',
                'compressed' => true,
                'original_size' => $originalSize,
                'final_size' => strlen($webpBytes),
            ];
        } finally {
            if (is_resource($src) || $src instanceof \GdImage) {
                imagedestroy($src);
            }
        }
    }

    private function applyExifOrientation(\GdImage $img, string $bytes): \GdImage
    {
        $tmp = @tmpfile();
        if (!$tmp) {
            return $img;
        }
        try {
            fwrite($tmp, $bytes);
            $meta = stream_get_meta_data($tmp);
            $path = $meta['uri'] ?? null;
            if (!$path) {
                return $img;
            }
            $exif = @exif_read_data($path);
            $orientation = (int) ($exif['Orientation'] ?? 1);
            $rotated = match ($orientation) {
                3 => @imagerotate($img, 180, 0),
                6 => @imagerotate($img, -90, 0),
                8 => @imagerotate($img, 90, 0),
                default => false,
            };
            if ($rotated instanceof \GdImage) {
                imagedestroy($img);
                return $rotated;
            }
        } catch (\Throwable) {
            // Ignore malformed EXIF metadata
        } finally {
            fclose($tmp);
        }

        return $img;
    }

    private function extToMime(string $ext): string
    {
        return match ($ext) {
            'png' => 'image/png',
            'webp' => 'image/webp',
            'gif' => 'image/gif',
            default => 'image/jpeg',
        };
    }
}
