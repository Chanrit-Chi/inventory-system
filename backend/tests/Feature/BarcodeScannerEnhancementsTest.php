<?php

namespace Tests\Feature;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\TelegramChat;
use App\Models\User;
use App\Models\VariantAttributeValue;
use App\Services\TelegramNotificationService;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class BarcodeScannerEnhancementsTest extends TestCase
{
    use DatabaseMigrations;

    private User $user;
    private ProductCategory $category;
    private Attribute $sizeAttribute;
    private Attribute $colorAttribute;

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::getDriverName() === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = ON;');
        }

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $this->user = User::create([
            'name'      => 'Scanner Tester',
            'email'     => 'scanner@pos.local',
            'password'  => Hash::make('Secret123!'),
            'role'      => 'ADMIN',
            'is_active' => true,
        ]);

        $this->category = ProductCategory::create([
            'name' => 'Apparel',
            'code' => 'APP',
        ]);

        $this->sizeAttribute = Attribute::create([
            'name'      => 'Size',
            'code'      => 'SIZE',
            'is_active' => true,
        ]);

        $this->colorAttribute = Attribute::create([
            'name'      => 'Color',
            'code'      => 'COLOR',
            'is_active' => true,
        ]);
    }

    private function createProductWithVariants(array $productAttrs, array $variantsSpec): array
    {
        $product = Product::create(array_merge([
            'category_id'    => $this->category->id,
            'name'           => 'Test Product',
            'sku'            => 'SKU-' . uniqid(),
            'barcode'        => null,
            'purchase_price' => 10.00,
            'selling_price'  => 20.00,
            'is_active'      => true,
        ], $productAttrs));

        $variants = [];
        foreach ($variantsSpec as $spec) {
            $attrSpecs = $spec['attributes'] ?? [];
            unset($spec['attributes']);

            $variant = ProductVariant::create(array_merge([
                'product_id'       => $product->id,
                'name'             => 'Variant',
                'sku'              => 'VSKU-' . uniqid(),
                'barcode'          => null,
                'quantity_on_hand' => 10,
                'reorder_level'    => 2,
                'is_active'        => true,
            ], $spec));

            foreach ($attrSpecs as $attrSpec) {
                /** @var Attribute $attribute */
                $attribute = $attrSpec['attribute'];
                $valText = $attrSpec['value'];
                $sortOrder = $attrSpec['sort_order'] ?? 0;

                $attrVal = AttributeValue::firstOrCreate(
                    [
                        'attribute_id' => $attribute->id,
                        'value_name'   => $valText,
                    ],
                    [
                        'value'      => $valText,
                        'code'       => strtoupper($valText),
                        'sort_order' => $sortOrder,
                        'is_active'  => true,
                    ]
                );

                if ($attrVal->sort_order !== $sortOrder) {
                    $attrVal->update(['sort_order' => $sortOrder]);
                }

                VariantAttributeValue::create([
                    'variant_id'         => $variant->id,
                    'attribute_value_id' => $attrVal->id,
                ]);
            }

            $variants[] = $variant;
        }

        return [$product, $variants];
    }

    // =========================================================================
    // 1. CASE-INSENSITIVE STEPS 1-4 MATCHING
    // =========================================================================

    public function test_case_insensitive_direct_variant_and_master_product_match(): void
    {
        Sanctum::actingAs($this->user);

        [$product, $variants] = $this->createProductWithVariants(
            ['name' => 'Boxy Tee', 'sku' => 'PROD-BX62002', 'barcode' => 'BX62002'],
            [
                ['name' => 'Boxy Tee M', 'sku' => 'BX62002-BLK-M', 'barcode' => 'VAR62002M'],
                ['name' => 'Boxy Tee L', 'sku' => 'BX62002-BLK-L', 'barcode' => 'VAR62002L'],
            ]
        );

        // Step 1: lowercase variant barcode
        $resVarBarcode = $this->getJson('/api/v1/inventory/scan?code=var62002m');
        $resVarBarcode->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'variant',
                    'variant' => ['id' => $variants[0]->id],
                ],
            ]);

        // Step 1: lowercase variant SKU
        $resVarSku = $this->getJson('/api/v1/inventory/scan?code=bx62002-blk-l');
        $resVarSku->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'variant',
                    'variant' => ['id' => $variants[1]->id],
                ],
            ]);

        // Step 2: lowercase master product barcode
        $resMaster = $this->getJson('/api/v1/inventory/scan?code=bx62002');
        $resMaster->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'product',
                    'product' => ['id' => $product->id],
                ],
            ]);
        $this->assertCount(2, $resMaster->json('data.variants'));
    }

    public function test_case_insensitive_delimiter_and_longest_prefix_longer_code_matches(): void
    {
        Sanctum::actingAs($this->user);

        [$shorterProduct] = $this->createProductWithVariants(
            ['name' => 'Short Prefix Item', 'sku' => 'PROD-BX62', 'barcode' => 'BX62'],
            [['name' => 'One Size', 'sku' => 'BX62-OS', 'barcode' => null]]
        );

        [$product, $variants] = $this->createProductWithVariants(
            ['name' => 'Factory Jacket', 'sku' => 'PROD-BX62002', 'barcode' => 'BX62002'],
            [
                ['name' => 'Size L', 'sku' => 'JKT-L', 'barcode' => null, 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'L']]],
                ['name' => 'Size S', 'sku' => 'JKT-S', 'barcode' => null, 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'S']]],
            ]
        );

        // Step 3: Delimiter match case-insensitive (bx62002-blk-m -> BX62002)
        $resDelim = $this->getJson('/api/v1/inventory/scan?code=bx62002-blk-m');
        $resDelim->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'product',
                    'product' => ['id' => $product->id],
                ],
            ]);
        // Variants returned should be pre-sorted (S before L)
        $this->assertEquals(
            [$variants[1]->id, $variants[0]->id],
            array_column($resDelim->json('data.variants'), 'id')
        );

        // Step 4a: Longest prefix match (BX6200201 / bx6200201 -> BX62002 beats BX62)
        $resLongest = $this->getJson('/api/v1/inventory/scan?code=bx6200201');
        $resLongest->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'product',
                    'product' => ['id' => $product->id],
                ],
            ]);
        $this->assertNotEquals($shorterProduct->id, $resLongest->json('data.product.id'));

        // Step 4b: Variant longest prefix match preferring barcode over sku on equal length
        [$varProd, $varList] = $this->createProductWithVariants(
            ['name' => 'Cap', 'sku' => 'PROD-CAP', 'barcode' => null],
            [
                ['name' => 'Cap A', 'sku' => 'CAP9999', 'barcode' => null],
                ['name' => 'Cap B', 'sku' => 'CAP-B-SKU', 'barcode' => 'CAP9999'],
            ]
        );

        $resVarPrefix = $this->getJson('/api/v1/inventory/scan?code=cap999901');
        $resVarPrefix->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'    => 'variant',
                    'variant' => ['id' => $varList[1]->id],
                ],
            ]);
    }

    public function test_unicode_case_insensitive_exact_and_delimiter_matching(): void
    {
        Sanctum::actingAs($this->user);

        [$cafeProduct, $cafeVariants] = $this->createProductWithVariants(
            ['name' => 'Café Apron', 'sku' => 'SKU-CAFE', 'barcode' => 'CAFÉ'],
            [
                ['name' => 'Café Apron M', 'sku' => 'CAFE-SKU-M', 'barcode' => 'CAFÉ-M'],
                ['name' => 'Café Apron Short', 'sku' => 'É01-SKU', 'barcode' => 'É01'],
            ]
        );

        // Repro 1: "café-m" and "CAFÉ-M" must hit Step 1 variant ("CAFÉ-M"), NOT Step 4a master product ("CAFÉ")
        foreach (['café-m', 'CAFÉ-M'] as $code) {
            $res = $this->getJson('/api/v1/inventory/scan?code=' . urlencode($code));
            $res->assertStatus(200)
                ->assertJson([
                    'success' => true,
                    'data'    => [
                        'type'    => 'variant',
                        'variant' => ['id' => $cafeVariants[0]->id],
                        'product' => ['id' => $cafeProduct->id],
                    ],
                ]);
        }

        // Repro 2: 3-char Unicode variant barcode "É01" scanned as "é01" and "É01" must hit Step 1 variant
        foreach (['é01', 'É01'] as $code) {
            $res = $this->getJson('/api/v1/inventory/scan?code=' . urlencode($code));
            $res->assertStatus(200)
                ->assertJson([
                    'success' => true,
                    'data'    => [
                        'type'    => 'variant',
                        'variant' => ['id' => $cafeVariants[1]->id],
                    ],
                ]);
        }

        // Step 2: Master product Unicode barcode ("café" / "CAFÉ")
        foreach (['café', 'CAFÉ'] as $code) {
            $res = $this->getJson('/api/v1/inventory/scan?code=' . urlencode($code));
            $res->assertStatus(200)
                ->assertJson([
                    'success' => true,
                    'data'    => [
                        'type'    => 'product',
                        'product' => ['id' => $cafeProduct->id],
                    ],
                ]);
        }

        // Step 3: Unicode delimiter prefix ("café-blk-xl" / "CAFÉ-BLK-XL" -> "CAFÉ")
        foreach (['café-blk-xl', 'CAFÉ-BLK-XL'] as $code) {
            $res = $this->getJson('/api/v1/inventory/scan?code=' . urlencode($code));
            $res->assertStatus(200)
                ->assertJson([
                    'success' => true,
                    'data'    => [
                        'type'    => 'product',
                        'product' => ['id' => $cafeProduct->id],
                    ],
                ]);
        }
    }

    // =========================================================================
    // 2. STEP 5 SUGGESTIONS (SHORTER CODE & NEAR-MATCH)
    // =========================================================================

    public function test_shorter_code_returns_suggestions_with_sorted_variants(): void
    {
        Sanctum::actingAs($this->user);

        [$product] = $this->createProductWithVariants(
            ['name' => 'Boxer Briefs', 'sku' => 'SKU-BX62002', 'barcode' => 'BX62002'],
            [
                ['name' => 'Size XL', 'sku' => 'BX-XL', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'XL']]],
                ['name' => 'Size S', 'sku' => 'BX-S', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'S']]],
                ['name' => 'Size M', 'sku' => 'BX-M', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'M']]],
            ]
        );

        $response = $this->getJson('/api/v1/inventory/scan?code=bx620');

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'type'  => 'suggestions',
                    'query' => 'bx620',
                ],
            ]);

        $suggestions = $response->json('data.suggestions');
        $this->assertCount(1, $suggestions);
        $this->assertEquals('product', $suggestions[0]['type']);
        $this->assertEquals($product->id, $suggestions[0]['product']['id']);
        $this->assertNull($suggestions[0]['variant']);

        $variantSkus = array_column($suggestions[0]['variants'], 'sku');
        $this->assertEquals(['BX-S', 'BX-M', 'BX-XL'], $variantSkus);
    }

    public function test_near_match_shared_prefix_and_tier_ranking_with_cap_and_grouping(): void
    {
        Sanctum::actingAs($this->user);

        // Near-match Tier 3: BX62099 shares 5-char prefix "bx620" with BX62002 and BX62003
        [$p1] = $this->createProductWithVariants(
            ['name' => 'Model 002', 'sku' => 'SKU-002', 'barcode' => 'BX62002'],
            [['name' => 'M', 'sku' => 'M-002']]
        );
        [$p2] = $this->createProductWithVariants(
            ['name' => 'Model 003', 'sku' => 'SKU-003', 'barcode' => 'BX62003'],
            [['name' => 'M', 'sku' => 'M-003']]
        );
        // Stronger LCP = 6 ("bx6209") should rank ahead of LCP = 5 ("bx620")
        [$p3] = $this->createProductWithVariants(
            ['name' => 'Model 091', 'sku' => 'SKU-091', 'barcode' => 'BX62091'],
            [['name' => 'M', 'sku' => 'M-091']]
        );
        // Product with 0 active variants must be excluded
        $zeroVariantProduct = Product::create([
            'category_id'    => $this->category->id,
            'name'           => 'Empty Product BX62098',
            'sku'            => 'BX62098',
            'barcode'        => 'BX62098',
            'purchase_price' => 5.00,
            'selling_price'  => 10.00,
            'is_active'      => true,
        ]);

        $resNear = $this->getJson('/api/v1/inventory/scan?code=BX62099');
        $resNear->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => ['type' => 'suggestions', 'query' => 'BX62099'],
            ]);

        $nearIds = array_map(fn ($s) => $s['product']['id'], $resNear->json('data.suggestions'));
        $this->assertEquals($p3->id, $nearIds[0]); // LCP 6 beats LCP 5
        $this->assertContains($p1->id, $nearIds);
        $this->assertContains($p2->id, $nearIds);
        $this->assertNotContains($zeroVariantProduct->id, $nearIds);

        // Tier ordering: Tier 1 (starts-with code -> starts-with name) -> Tier 2 (contains code -> contains name)
        [$t1Code] = $this->createProductWithVariants(
            ['name' => 'Alpha', 'sku' => 'Z999-A', 'barcode' => 'FINDME-01'],
            [['name' => 'S', 'sku' => 'S-1']]
        );
        [$t1Name] = $this->createProductWithVariants(
            ['name' => 'FINDME Tee', 'sku' => 'Z999-B', 'barcode' => 'Z9990002'],
            [['name' => 'S', 'sku' => 'S-2']]
        );
        [$t2Code] = $this->createProductWithVariants(
            ['name' => 'Beta', 'sku' => 'PRE-FINDME', 'barcode' => 'Z9990003'],
            [['name' => 'S', 'sku' => 'S-3']]
        );
        [$t2Name] = $this->createProductWithVariants(
            ['name' => 'Classic FINDME Hoodie', 'sku' => 'Z999-D', 'barcode' => 'Z9990004'],
            [['name' => 'S', 'sku' => 'S-4']]
        );

        $resTier = $this->getJson('/api/v1/inventory/scan?code=FINDME');
        $resTier->assertStatus(200);
        $tierIds = array_map(fn ($s) => $s['product']['id'], $resTier->json('data.suggestions'));
        $this->assertEquals([$t1Code->id, $t1Name->id, $t2Code->id, $t2Name->id], $tierIds);
    }

    public function test_suggestions_single_variant_vs_multi_variant_grouping_and_cap_of_10(): void
    {
        Sanctum::actingAs($this->user);

        // Parent does NOT contain "UNIQX", only 1 variant does -> type: 'variant'
        [$singleMatchParent, $singleVariants] = $this->createProductWithVariants(
            ['name' => 'Plain Pants', 'sku' => 'PNT-01', 'barcode' => '900001'],
            [
                ['name' => 'Special Edition', 'sku' => 'UNIQX-BLUE', 'barcode' => '800001'],
                ['name' => 'Regular Edition', 'sku' => 'REG-BLACK', 'barcode' => '800002'],
            ]
        );

        $resSingleVar = $this->getJson('/api/v1/inventory/scan?code=UNIQX');
        $resSingleVar->assertStatus(200);
        $sug = $resSingleVar->json('data.suggestions');
        $this->assertCount(1, $sug);
        $this->assertEquals('variant', $sug[0]['type']);
        $this->assertEquals($singleVariants[0]->id, $sug[0]['variant']['id']);
        $this->assertEquals($singleMatchParent->id, $sug[0]['product']['id']);
        $this->assertSame([], $sug[0]['variants']);

        // 12 matching products -> capped at 10
        for ($i = 1; $i <= 12; $i++) {
            $num = str_pad((string) $i, 2, '0', STR_PAD_LEFT);
            $this->createProductWithVariants(
                ['name' => "Cap Item {$num}", 'sku' => "CAPTEST-{$num}", 'barcode' => "CAPTEST{$num}"],
                [['name' => 'Default', 'sku' => "CAP-DEF-{$num}"]]
            );
        }

        $resCap = $this->getJson('/api/v1/inventory/scan?code=CAPTEST');
        $resCap->assertStatus(200);
        $this->assertCount(10, $resCap->json('data.suggestions'));
    }

    // =========================================================================
    // 3. NONEXISTENT / SHORT / INACTIVE / DELETED -> 404
    // =========================================================================

    public function test_nonexistent_short_and_inactive_or_deleted_records_return_404(): void
    {
        Sanctum::actingAs($this->user);

        // Active product for short-code test
        $this->createProductWithVariants(
            ['name' => 'Boxer', 'sku' => 'BX62002', 'barcode' => 'BX62002'],
            [['name' => 'M', 'sku' => 'BX62002-M']]
        );

        // Inactive product
        $this->createProductWithVariants(
            ['name' => 'Inactive Item', 'sku' => 'INACT-001', 'barcode' => 'INACT001', 'is_active' => false],
            [['name' => 'M', 'sku' => 'INACT001-M', 'barcode' => 'INACT001-M']]
        );

        // Soft-deleted product
        [$deletedProduct] = $this->createProductWithVariants(
            ['name' => 'Deleted Item', 'sku' => 'DEL-001', 'barcode' => 'DEL001'],
            [['name' => 'M', 'sku' => 'DEL001-M', 'barcode' => 'DEL001-M']]
        );
        $deletedProduct->delete();

        // Active product with only an inactive variant
        $this->createProductWithVariants(
            ['name' => 'Active With Inactive Var', 'sku' => 'ACT-INACTV', 'barcode' => 'ACTINACTV'],
            [['name' => 'Dead Var', 'sku' => 'DEADVAR-01', 'barcode' => 'DEADVAR01', 'is_active' => false]]
        );

        // 1. Truly nonexistent
        $this->getJson('/api/v1/inventory/scan?code=UNKNOWN-999999999')
            ->assertStatus(404)
            ->assertJson(['success' => false, 'message' => 'Product not found.']);

        // 2. Less than 3 chars (no exact match, suggestions disabled)
        $this->getJson('/api/v1/inventory/scan?code=BX')
            ->assertStatus(404)
            ->assertJson(['success' => false, 'message' => 'Product not found.']);

        // 3. Inactive product & its variant
        $this->getJson('/api/v1/inventory/scan?code=INACT001')->assertStatus(404);
        $this->getJson('/api/v1/inventory/scan?code=INACT001-M')->assertStatus(404);

        // 4. Soft-deleted product & its variant
        $this->getJson('/api/v1/inventory/scan?code=DEL001')->assertStatus(404);
        $this->getJson('/api/v1/inventory/scan?code=DEL001-M')->assertStatus(404);

        // 5. Inactive variant directly & via suggestions
        $this->getJson('/api/v1/inventory/scan?code=DEADVAR01')->assertStatus(404);
        $this->getJson('/api/v1/inventory/scan?code=ACTINAC')->assertStatus(404);
    }

    // =========================================================================
    // 4. VARIANT / SIZE SORTING (SECTION 4)
    // =========================================================================

    public function test_variant_sorting_priority_1_sort_order_and_size_attribute_precedence(): void
    {
        Sanctum::actingAs($this->user);

        [$product] = $this->createProductWithVariants(
            ['name' => 'Sort Order Shirt', 'sku' => 'SORT-01', 'barcode' => 'SORT001'],
            [
                [
                    'name'       => 'Third',
                    'sku'        => 'SORT-A',
                    'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'Custom-3', 'sort_order' => 30]],
                ],
                [
                    'name'       => 'First',
                    'sku'        => 'SORT-Z',
                    'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'Custom-1', 'sort_order' => 10]],
                ],
                [
                    'name'       => 'Second',
                    'sku'        => 'SORT-M',
                    'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'Custom-2', 'sort_order' => 20]],
                ],
            ]
        );

        $res = $this->getJson('/api/v1/inventory/scan?code=SORT001');
        $res->assertStatus(200);

        $topLevelSkus = array_column($res->json('data.variants'), 'sku');
        $nestedSkus = array_column($res->json('data.product.variants'), 'sku');
        $this->assertEquals(['SORT-Z', 'SORT-M', 'SORT-A'], $topLevelSkus);
        $this->assertEquals(['SORT-Z', 'SORT-M', 'SORT-A'], $nestedSkus);
    }

    public function test_variant_sorting_priority_2_natural_clothing_and_numeric_sizes_and_model_code_guard(): void
    {
        Sanctum::actingAs($this->user);

        // Clothing sizes: XL, S, L, M, 3XL, XXS, 2XL, XS, XXL
        $this->createProductWithVariants(
            ['name' => 'Hoodie', 'sku' => 'HOODIE-01', 'barcode' => 'HOODIE01'],
            [
                ['name' => 'Hoodie XL', 'sku' => 'HD-XL', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'XL', 'sort_order' => 0]]],
                ['name' => 'Hoodie S', 'sku' => 'HD-S', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'S', 'sort_order' => 0]]],
                ['name' => 'Hoodie 3XL', 'sku' => 'HD-3XL', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => '3XL', 'sort_order' => 0]]],
                ['name' => 'Hoodie L', 'sku' => 'HD-L', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'L', 'sort_order' => 0]]],
                ['name' => 'Hoodie XXS', 'sku' => 'HD-XXS', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'XXS', 'sort_order' => 0]]],
                ['name' => 'Hoodie XXL', 'sku' => 'HD-XXL', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'XXL', 'sort_order' => 0]]],
                ['name' => 'Hoodie 2XL', 'sku' => 'HD-2XL', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => '2XL', 'sort_order' => 0]]],
                ['name' => 'Hoodie M', 'sku' => 'HD-M', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'M', 'sort_order' => 0]]],
                ['name' => 'Hoodie XS', 'sku' => 'HD-XS', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'XS', 'sort_order' => 0]]],
            ]
        );

        $resClothing = $this->getJson('/api/v1/inventory/scan?code=HOODIE01');
        $resClothing->assertStatus(200);
        $this->assertEquals(
            ['HD-XXS', 'HD-XS', 'HD-S', 'HD-M', 'HD-L', 'HD-XL', 'HD-2XL', 'HD-XXL', 'HD-3XL'],
            array_column($resClothing->json('data.variants'), 'sku')
        );

        // Numeric shoe sizes (42, 36, 40.5, 40) + variant.name/sku tokenization fallback
        $this->createProductWithVariants(
            ['name' => 'Sneaker', 'sku' => 'SHOE-01', 'barcode' => 'SHOE001'],
            [
                ['name' => 'Sneaker BX62002 - 42', 'sku' => 'SHOE-42'],
                ['name' => 'Sneaker BX62002 - 36', 'sku' => 'SHOE-36'],
                ['name' => 'Sneaker BX62002 - EU 40.5', 'sku' => 'SHOE-405'],
                ['name' => 'Sneaker BX62002 - 40', 'sku' => 'SHOE-40'],
            ]
        );

        $resShoes = $this->getJson('/api/v1/inventory/scan?code=SHOE001');
        $resShoes->assertStatus(200);
        $this->assertEquals(
            ['SHOE-36', 'SHOE-40', 'SHOE-405', 'SHOE-42'],
            array_column($resShoes->json('data.variants'), 'sku')
        );

        // Guard: model code BX62002 without standalone numeric size must NOT parse 62002 as size
        $this->createProductWithVariants(
            ['name' => 'Model Guard', 'sku' => 'MG-01', 'barcode' => 'MGUARD01'],
            [
                ['name' => 'Model BX62002', 'sku' => 'BX62002-Z'],
                ['name' => 'Model BX100', 'sku' => 'BX100-A'],
            ]
        );

        $resGuard = $this->getJson('/api/v1/inventory/scan?code=MGUARD01');
        $resGuard->assertStatus(200);
        // BX100 comes before BX62002 alphabetically (Priority 3), not numerically 100 vs 62002 (same here, check reverse model vs size):
        $this->createProductWithVariants(
            ['name' => 'Model Guard 2', 'sku' => 'MG-02', 'barcode' => 'MGUARD02'],
            [
                ['name' => 'Alpha BX999', 'sku' => 'BX999-A'],
                ['name' => 'Beta 36', 'sku' => 'SHOE-B36'],
            ]
        );
        $resGuard2 = $this->getJson('/api/v1/inventory/scan?code=MGUARD02');
        $resGuard2->assertStatus(200);
        // "Beta 36" has valid size 36 (rank 136 < INF), while "Alpha BX999" has rank INF -> Beta 36 sorts FIRST!
        $this->assertEquals(
            ['SHOE-B36', 'BX999-A'],
            array_column($resGuard2->json('data.variants'), 'sku')
        );
    }

    public function test_variant_sorting_priority_3_alphabetical_and_sku_fallback(): void
    {
        Sanctum::actingAs($this->user);

        $this->createProductWithVariants(
            ['name' => 'Color Scarf', 'sku' => 'SCARF-01', 'barcode' => 'SCARF01'],
            [
                ['name' => 'Red', 'sku' => 'SCF-RED', 'attributes' => [['attribute' => $this->colorAttribute, 'value' => 'Red', 'sort_order' => 0]]],
                ['name' => 'Blue B', 'sku' => 'SCF-BLU-2', 'attributes' => [['attribute' => $this->colorAttribute, 'value' => 'Blue', 'sort_order' => 0]]],
                ['name' => 'Blue A', 'sku' => 'SCF-BLU-1', 'attributes' => [['attribute' => $this->colorAttribute, 'value' => 'Blue', 'sort_order' => 0]]],
                ['name' => 'Green', 'sku' => 'SCF-GRN', 'attributes' => [['attribute' => $this->colorAttribute, 'value' => 'Green', 'sort_order' => 0]]],
            ]
        );

        $res = $this->getJson('/api/v1/inventory/scan?code=SCARF01');
        $res->assertStatus(200);
        $this->assertEquals(
            ['SCF-BLU-1', 'SCF-BLU-2', 'SCF-GRN', 'SCF-RED'],
            array_column($res->json('data.variants'), 'sku')
        );
    }

    // =========================================================================
    // 5. TELEGRAM MINI APP SUGGESTIONS HANDLING
    // =========================================================================

    public function test_telegram_miniapp_scan_handles_suggestions_with_404_and_product_with_200(): void
    {
        TelegramChat::create([
            'user_id'   => $this->user->id,
            'chat_id'   => '123456789',
            'username'  => 'scanner_tg',
            'type'      => 'private',
            'is_active' => true,
        ]);

        $tgMock = Mockery::mock(TelegramNotificationService::class)->makePartial();
        $tgMock->shouldReceive('validateWebAppData')
            ->with('valid_init_data')
            ->andReturn([
                'user_data' => ['id' => 123456789, 'username' => 'scanner_tg'],
            ]);
        $this->app->instance(TelegramNotificationService::class, $tgMock);

        $this->createProductWithVariants(
            ['name' => 'TG Boxer', 'sku' => 'PROD-BX62002', 'barcode' => 'BX62002'],
            [
                ['name' => 'Size L', 'sku' => 'TG-L', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'L']]],
                ['name' => 'Size S', 'sku' => 'TG-S', 'attributes' => [['attribute' => $this->sizeAttribute, 'value' => 'S']]],
            ]
        );

        // Suggestions result must return 404 JSON cleanly without crashing
        $resSuggest = $this->postJson('/api/v1/telegram/miniapp/scan', [
            'init_data' => 'valid_init_data',
            'code'      => 'BX620',
        ]);
        $resSuggest->assertStatus(404)
            ->assertExactJson([
                'success' => false,
                'message' => "No exact product match found for code: 'BX620'.",
            ]);

        // Exact product match still works and returns sorted variants
        $resProduct = $this->postJson('/api/v1/telegram/miniapp/scan', [
            'init_data' => 'valid_init_data',
            'code'      => 'bx62002',
        ]);
        $resProduct->assertStatus(200)
            ->assertJson([
                'success' => true,
                'type'    => 'product',
            ]);
        $this->assertEquals(['TG-S', 'TG-L'], array_column($resProduct->json('data.variants'), 'sku'));
    }
}
