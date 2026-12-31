<?php

namespace Tests\Feature;

use App\Models\BankAccount;
use App\Models\Product;
use App\Models\ProductCategory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CompressExistingImagesToWebpTest extends TestCase
{
    use RefreshDatabase;

    private function makeNoisyPngBytes(int $w = 1400, int $h = 1000): string
    {
        $img = imagecreatetruecolor($w, $h);
        for ($y = 0; $y < $h; $y += 20) {
            for ($x = 0; $x < $w; $x += 20) {
                $color = imagecolorallocate($img, ($x * 7) % 256, ($y * 13) % 256, (($x + $y) * 5) % 256);
                imagefilledrectangle($img, $x, $y, $x + 19, $y + 19, $color);
            }
        }
        ob_start();
        imagepng($img, null, 0);
        $bytes = ob_get_clean();
        imagedestroy($img);
        return (string) $bytes;
    }

    public function test_dry_run_and_apply_compress_product_png_and_skip_qr(): void
    {
        if (!function_exists('imagewebp')) {
            $this->markTestSkipped('GD WebP support unavailable.');
        }

        $baseUrl = 'https://storage.test/inventory-assets';
        config()->set('filesystems.disks.supabase.url', $baseUrl);
        Storage::fake('supabase');

        $pngBytes = $this->makeNoisyPngBytes();
        Storage::disk('supabase')->put('products/shirt.png', $pngBytes);
        Storage::disk('supabase')->put('qr/aba.png', $pngBytes);
        Storage::disk('supabase')->put('products/anim.gif', 'GIF89aFAKE');

        $cat = ProductCategory::create(['name' => 'Apparel', 'code' => 'APP']);
        $prod = Product::create([
            'name'           => 'Shirt A',
            'sku'            => 'SA-1',
            'category_id'    => $cat->id,
            'purchase_price' => 5,
            'selling_price'  => 10,
            'image_url'      => "{$baseUrl}/products/shirt.png",
            'is_active'      => true,
        ]);
        $gifProd = Product::create([
            'name'           => 'GIF Item',
            'sku'            => 'GIF-1',
            'category_id'    => $cat->id,
            'purchase_price' => 5,
            'selling_price'  => 10,
            'image_url'      => "{$baseUrl}/products/anim.gif",
            'is_active'      => true,
        ]);
        $bank = BankAccount::create([
            'bank_name'      => 'ABA',
            'account_name'   => 'Shop',
            'account_number' => '000111222',
            'qr_image_url'   => "{$baseUrl}/qr/aba.png",
            'currency'       => 'USD',
            'is_active'      => true,
        ]);

        // Dry run leaves DB and storage untouched
        $dryCode = Artisan::call('images:compress-webp');
        $this->assertSame(0, $dryCode);
        $this->assertSame("{$baseUrl}/products/shirt.png", $prod->fresh()->image_url);
        $this->assertFalse(Storage::disk('supabase')->exists('products/shirt.webp'));

        // Apply converts product PNG, keeps original by default, skips QR and GIF
        $applyCode = Artisan::call('images:compress-webp', [
            '--apply'    => true,
            '--manifest' => '/tmp/test_webp_manifest.json',
        ]);
        $this->assertSame(0, $applyCode);
        $this->assertSame("{$baseUrl}/products/shirt.webp", $prod->fresh()->image_url);
        $this->assertTrue(Storage::disk('supabase')->exists('products/shirt.webp'));
        $this->assertTrue(Storage::disk('supabase')->exists('products/shirt.png'));
        $this->assertSame("{$baseUrl}/qr/aba.png", $bank->fresh()->qr_image_url);
        $this->assertFalse(Storage::disk('supabase')->exists('qr/aba.webp'));
        $this->assertSame("{$baseUrl}/products/anim.gif", $gifProd->fresh()->image_url);

        @unlink('/tmp/test_webp_manifest.json');
    }
}
