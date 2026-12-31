<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\ImageOptimizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class MediaController extends BaseApiController
{
    /**
     * POST /api/v1/media/upload
     * Resize & convert image uploads to WebP (max 1000px) and store in Supabase/R2/public storage.
     */
    public function upload(Request $request, ImageOptimizationService $optimizer): JsonResponse
    {
        $request->validate([
            'image' => 'required|file|image|mimes:jpeg,png,jpg,webp,gif|max:10240', // 10MB max
            'folder' => 'nullable|string|max:50',
        ]);

        $file = $request->file('image');
        $folder = trim((string) $request->input('folder', 'products'), '/ ');
        if ($folder === '') {
            $folder = 'products';
        }

        // Check if Supabase or Cloudflare R2 credentials are configured
        $useSupabase = !empty(config('filesystems.disks.supabase.key'))
            && !empty(config('filesystems.disks.supabase.secret'))
            && !empty(config('filesystems.disks.supabase.bucket'));

        $useR2 = !empty(config('filesystems.disks.r2.key'))
            && !empty(config('filesystems.disks.r2.secret'))
            && !empty(config('filesystems.disks.r2.bucket'));

        $rawBytes = file_get_contents($file->getRealPath());
        $origExt = $file->getClientOriginalExtension() ?: ($file->guessExtension() ?: 'jpg');
        $optimized = $optimizer->optimizeToWebp(
            $rawBytes === false ? '' : $rawBytes,
            $origExt,
            $folder,
            1000,
            78
        );

        $extension = $optimized['extension'];
        $filename = Str::uuid() . '.' . $extension;
        $storagePath = $folder . '/' . $filename;
        $options = [
            'ContentType' => $optimized['mime'],
            'CacheControl' => 'public, max-age=31536000, immutable',
        ];

        if ($useSupabase) {
            try {
                Storage::disk('supabase')->put($storagePath, $optimized['bytes'], $options);
                $baseUrl = config('filesystems.disks.supabase.url');
                $url = $baseUrl ? rtrim($baseUrl, '/') . '/' . ltrim($storagePath, '/') : Storage::disk('supabase')->url($storagePath);
                $disk = 'supabase';
            } catch (\Throwable $e) {
                // Fallback to local public disk if connection to cloud fails
                Storage::disk('public')->put($storagePath, $optimized['bytes']);
                $url = Storage::disk('public')->url($storagePath);
                $disk = 'public';
            }
        } elseif ($useR2) {
            try {
                Storage::disk('r2')->put($storagePath, $optimized['bytes'], $options);
                $baseUrl = config('filesystems.disks.r2.url');
                $url = $baseUrl ? rtrim($baseUrl, '/') . '/' . ltrim($storagePath, '/') : Storage::disk('r2')->url($storagePath);
                $disk = 'r2';
            } catch (\Throwable $e) {
                // Fallback to local public disk if connection to cloud fails
                Storage::disk('public')->put($storagePath, $optimized['bytes']);
                $url = Storage::disk('public')->url($storagePath);
                $disk = 'public';
            }
        } else {
            Storage::disk('public')->put($storagePath, $optimized['bytes']);
            $url = Storage::disk('public')->url($storagePath);
            $disk = 'public';
        }

        return $this->successResponse([
            'url' => $url,
            'path' => $storagePath,
            'disk' => $disk,
            'filename' => $filename,
            'mime_type' => $optimized['mime'],
            'original_size' => $optimized['original_size'],
            'compressed_size' => $optimized['final_size'],
            'optimized' => $optimized['compressed'],
        ], 'Image uploaded successfully.');
    }
}
