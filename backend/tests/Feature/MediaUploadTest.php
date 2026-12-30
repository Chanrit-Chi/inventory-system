<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MediaUploadTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_admin_can_upload_image(): void
    {
        Storage::fake('public');

        $admin = User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $file = UploadedFile::fake()->image('product_photo.jpg', 600, 600);

        $response = $this->postJson('/api/v1/media/upload', [
            'image' => $file,
            'folder' => 'products',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
            ])
            ->assertJsonStructure([
                'success',
                'data' => [
                    'url',
                    'path',
                    'disk',
                    'filename',
                ],
            ]);

        $path = $response->json('data.path');
        Storage::disk('public')->assertExists($path);
    }

    public function test_rejects_non_image_files(): void
    {
        $admin = User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $file = UploadedFile::fake()->create('document.pdf', 500, 'application/pdf');

        $response = $this->postJson('/api/v1/media/upload', [
            'image' => $file,
        ]);

        $response->assertStatus(422);
    }

    public function test_large_product_image_is_resized_and_converted_to_webp(): void
    {
        if (!function_exists('imagewebp')) {
            $this->markTestSkipped('GD WebP support not available in this PHP build.');
        }

        Storage::fake('public');
        $admin = User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $file = UploadedFile::fake()->image('large_product.jpg', 1600, 1200);

        $response = $this->postJson('/api/v1/media/upload', [
            'image' => $file,
            'folder' => 'products',
        ]);

        $response->assertStatus(200);
        $path = $response->json('data.path');
        $this->assertStringEndsWith('.webp', $path);
        $this->assertSame('image/webp', $response->json('data.mime_type'));
        $this->assertTrue((bool) $response->json('data.optimized'));
        Storage::disk('public')->assertExists($path);

        $stored = Storage::disk('public')->get($path);
        $size = getimagesizefromstring($stored);
        $this->assertNotFalse($size);
        $this->assertLessThanOrEqual(1000, $size[0]);
        $this->assertLessThanOrEqual(1000, $size[1]);
        $this->assertSame(1000, $size[0]);
        $this->assertSame(750, $size[1]);
    }

    public function test_qr_folder_skips_webp_conversion(): void
    {
        Storage::fake('public');
        $admin = User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $file = UploadedFile::fake()->image('aba_qr.png', 800, 800);

        $response = $this->postJson('/api/v1/media/upload', [
            'image' => $file,
            'folder' => 'qr',
        ]);

        $response->assertStatus(200);
        $this->assertStringEndsWith('.png', $response->json('data.path'));
        $this->assertFalse((bool) $response->json('data.optimized'));
        Storage::disk('public')->assertExists($response->json('data.path'));
    }
}
