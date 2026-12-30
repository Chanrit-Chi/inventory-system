<?php

namespace Tests\Feature;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class ProductExportTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $superAdmin;
    private User $manager;
    private User $seller;
    private ProductCategory $apparel;

    protected function setUp(): void
    {
        parent::setUp();

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $this->superAdmin = User::create([
            'name'             => 'Super Admin',
            'email'            => 'superadmin-exp@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SUPER_ADMIN',
            'is_active'        => true,
            'permission_group' => 'Super Admin',
        ]);
        $this->admin = User::create([
            'name'             => 'Admin User',
            'email'            => 'admin-exp@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'ADMIN',
            'is_active'        => true,
            'permission_group' => 'Admin',
        ]);
        $this->manager = User::create([
            'name'             => 'Manager User',
            'email'            => 'manager-exp@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'MANAGER',
            'is_active'        => true,
            'permission_group' => 'Manager',
        ]);
        $this->seller = User::create([
            'name'             => 'Seller User',
            'email'            => 'seller-exp@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);

        $this->apparel = ProductCategory::create([
            'name' => 'Apparel',
            'code' => 'APP',
        ]);
    }

    public function test_non_admins_are_forbidden_from_exporting_products(): void
    {
        $this->actingAs($this->seller, 'sanctum')
            ->get('/api/v1/products/export')
            ->assertStatus(403);

        $this->actingAs($this->manager, 'sanctum')
            ->get('/api/v1/products/export')
            ->assertStatus(403);
    }

    public function test_admin_can_export_xlsx_with_import_compatible_columns_and_sorted_variants(): void
    {
        $sizeAttr = Attribute::create(['name' => 'Size']);
        $valS     = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'S', 'sort_order' => 0]);
        $valM     = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'M', 'sort_order' => 0]);
        $val2XL   = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => '2XL', 'sort_order' => 0]);

        $activeProduct = Product::create([
            'name'                  => '=Formula Safe Tee',
            'sku'                   => 'TEE-PARENT',
            'barcode'               => '00123456',
            'category_id'           => $this->apparel->id,
            'purchase_price'        => 4.50,
            'selling_price'         => 9.99,
            'default_reorder_level' => 3,
            'description'           => 'Soft cotton tee',
            'is_active'             => true,
        ]);

        // Insert out of order (2XL, M, S) to confirm natural size sort (S, M, 2XL)
        $v2xl = ProductVariant::create([
            'product_id'       => $activeProduct->id,
            'name'             => '2XL',
            'sku'              => 'TEE-2XL',
            'barcode'          => '00123456-2XL',
            'cost_price'       => 5.00,
            'selling_price'    => 11.99,
            'quantity_on_hand' => 2,
            'reorder_level'    => 3,
            'is_active'        => true,
        ]);
        $v2xl->attributeValues()->attach($val2XL->id);

        $vm = ProductVariant::create([
            'product_id'       => $activeProduct->id,
            'name'             => 'M',
            'sku'              => 'TEE-M',
            'barcode'          => '00123456-M',
            'cost_price'       => 4.50,
            'selling_price'    => 9.99,
            'quantity_on_hand' => 10,
            'reorder_level'    => 3,
            'is_active'        => true,
        ]);
        $vm->attributeValues()->attach($valM->id);

        $vs = ProductVariant::create([
            'product_id'       => $activeProduct->id,
            'name'             => 'S',
            'sku'              => 'TEE-S',
            'barcode'          => '00123456-S',
            'cost_price'       => 4.50,
            'selling_price'    => 9.99,
            'quantity_on_hand' => 6,
            'reorder_level'    => 3,
            'is_active'        => true,
        ]);
        $vs->attributeValues()->attach($valS->id);

        // Inactive product with no variants (should be excluded by default filtered active export, included when scope=all)
        Product::create([
            'name'           => 'Archived Hat',
            'sku'            => 'HAT-OLD',
            'barcode'        => '00999888',
            'purchase_price' => 2.00,
            'selling_price'  => 5.00,
            'is_active'      => false,
        ]);

        // 1. Filtered (active only) export by ADMIN
        $response = $this->actingAs($this->admin, 'sanctum')
            ->get('/api/v1/products/export?scope=filtered&is_active=true');

        $response->assertStatus(200);
        $this->assertStringContainsString(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            (string) $response->headers->get('Content-Type')
        );
        $this->assertStringContainsString(
            'products_export_',
            (string) $response->headers->get('Content-Disposition')
        );

        $tmpFile = tempnam(sys_get_temp_dir(), 'prod_exp_') . '.xlsx';
        file_put_contents($tmpFile, $response->streamedContent());

        try {
            $spreadsheet = IOFactory::load($tmpFile);
            $sheet       = $spreadsheet->getActiveSheet();
            $rows        = $sheet->toArray(null, true, false, false);

            // Exact 14 import-compatible headers
            $this->assertSame([
                'NAME', 'SKU', 'BARCODE', 'CATEGORY', 'PURCHASE_PRICE',
                'SELLING_PRICE', 'QUANTITY', 'REORDER_LEVEL', 'DESCRIPTION',
                'IS_ACTIVE', 'VARIANT_NAME', 'ATTRIBUTES', 'PARENT_SKU', 'IMAGE_URL',
            ], $rows[0]);

            // Header + 3 variants (inactive product excluded)
            $this->assertCount(4, $rows);

            // Sorted S -> M -> 2XL
            $this->assertSame('TEE-S', $rows[1][1]);
            $this->assertSame('TEE-M', $rows[2][1]);
            $this->assertSame('TEE-2XL', $rows[3][1]);

            // Formula-injection safe string cell + leading zero barcode preserved
            $this->assertSame('=Formula Safe Tee', $sheet->getCell('A2')->getValue());
            $this->assertSame('s', $sheet->getCell('A2')->getDataType());
            $this->assertSame('00123456-S', $sheet->getCell('C2')->getValue());
            $this->assertSame('s', $sheet->getCell('C2')->getDataType());

            // Attributes & Parent SKU match ImportService format
            $this->assertSame('Size: S', $rows[1][11]);
            $this->assertSame('TEE-PARENT', $rows[1][12]);
            $this->assertEquals(11.99, $rows[3][5]);
            $this->assertEquals(2, $rows[3][6]);
        } finally {
            @unlink($tmpFile);
        }

        // 2. Scope=all export by SUPER_ADMIN includes inactive 0-variant fallback row
        $allResponse = $this->actingAs($this->superAdmin, 'sanctum')
            ->get('/api/v1/products/export?scope=all');

        $allResponse->assertStatus(200);
        $this->assertStringContainsString(
            'products_export_all_',
            (string) $allResponse->headers->get('Content-Disposition')
        );

        $tmpAll = tempnam(sys_get_temp_dir(), 'prod_exp_all_') . '.xlsx';
        file_put_contents($tmpAll, $allResponse->streamedContent());

        try {
            $sheetAll = IOFactory::load($tmpAll)->getActiveSheet();
            $rowsAll  = $sheetAll->toArray(null, true, false, false);

            // Header + 3 variants + 1 inactive fallback row
            $this->assertCount(5, $rowsAll);
            $names = array_column(array_slice($rowsAll, 1), 0);
            $this->assertContains('Archived Hat', $names);
        } finally {
            @unlink($tmpAll);
        }
    }
}
