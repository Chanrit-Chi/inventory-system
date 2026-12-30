<?php

namespace Tests\Feature;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\SalesChannel;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProductAnalyticsReportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\PermissionSeeder::class);
        $this->seed(\Database\Seeders\RoleSeeder::class);
        $this->seed(\Database\Seeders\RolePermissionSeeder::class);
    }

    private function makeUser(string $roleSlug): User
    {
        $role = Role::where('slug', $roleSlug)->firstOrFail();

        return User::create([
            'name' => $roleSlug . ' Tester',
            'email' => strtolower($roleSlug) . '-' . Str::random(6) . '@test.local',
            'password' => Hash::make('password'),
            'role' => $roleSlug,
            'role_id' => $role->id,
            'is_active' => true,
        ]);
    }

    public function test_only_admin_and_super_admin_can_access_product_analytics(): void
    {
        $manager = $this->makeUser('MANAGER');
        $seller = $this->makeUser('SELLER');
        $admin = $this->makeUser('ADMIN');
        $superAdmin = $this->makeUser('SUPER_ADMIN');

        $this->actingAs($manager, 'sanctum')->getJson('/api/v1/reports/products')->assertStatus(403);
        $this->actingAs($seller, 'sanctum')->getJson('/api/v1/reports/products')->assertStatus(403);
        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/reports/products')->assertStatus(200);
        $this->actingAs($superAdmin, 'sanctum')->getJson('/api/v1/reports/products')->assertStatus(200);
    }

    public function test_computes_top_selling_trending_and_per_size_restock_planner(): void
    {
        $admin = $this->makeUser('ADMIN');
        $channel = SalesChannel::firstOrCreate(['name' => 'Test POS'], ['type' => 'POS', 'is_active' => true]);
        $cat = ProductCategory::firstOrCreate(['name' => 'Apparel'], ['code' => 'APP']);

        $sizeAttr = Attribute::firstOrCreate(['name' => 'Size']);
        $valS = AttributeValue::firstOrCreate(['attribute_id' => $sizeAttr->id, 'value_name' => 'S'], ['sort_order' => 10]);
        $valM = AttributeValue::firstOrCreate(['attribute_id' => $sizeAttr->id, 'value_name' => 'M'], ['sort_order' => 20]);
        $val5XL = AttributeValue::firstOrCreate(['attribute_id' => $sizeAttr->id, 'value_name' => '5XL'], ['sort_order' => 80]);

        $product = Product::create([
            'category_id' => $cat->id,
            'name' => 'C203 Overshirt',
            'purchase_price' => 8.00,
            'selling_price' => 18.00,
            'default_reorder_level' => 5,
            'is_active' => true,
        ]);

        // Deliberately create 5XL before S & M to verify natural sorting
        $v5XL = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'C203-5XL',
            'cost_price' => 8.00,
            'selling_price' => 18.00,
            'quantity_on_hand' => 20,
            'reorder_level' => 5,
            'is_active' => true,
        ]);
        $v5XL->attributeValues()->sync([$val5XL->id]);

        $vM = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'C203-M',
            'cost_price' => 8.00,
            'selling_price' => 18.00,
            'quantity_on_hand' => 2,
            'reorder_level' => 5,
            'is_active' => true,
        ]);
        $vM->attributeValues()->sync([$valM->id]);

        $vS = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'C203-S',
            'cost_price' => 8.00,
            'selling_price' => 18.00,
            'quantity_on_hand' => 12,
            'reorder_level' => 5,
            'is_active' => true,
        ]);
        $vS->attributeValues()->sync([$valS->id]);

        // Current 30d window: 30 units of M (1.0/day -> 2 days left -> order_now)
        $orderNow = Order::create([
            'order_number' => 'ORD-CUR-1',
            'channel_id' => $channel->id,
            'seller_id' => $admin->id,
            'subtotal' => 540.00,
            'total_amount' => 540.00,
            'status' => 'COMPLETED',
        ]);
        $orderNow->forceFill(['created_at' => Carbon::now()->subDays(2)])->save();
        OrderItem::create([
            'order_id' => $orderNow->id,
            'variant_id' => $vM->id,
            'quantity' => 30,
            'unit_price' => 18.00,
            'total_price' => 540.00,
        ]);

        // Previous 30d window: 10 units of M -> +200% growth -> rising
        $orderPrev = Order::create([
            'order_number' => 'ORD-PREV-1',
            'channel_id' => $channel->id,
            'seller_id' => $admin->id,
            'subtotal' => 180.00,
            'total_amount' => 180.00,
            'status' => 'COMPLETED',
        ]);
        $orderPrev->forceFill(['created_at' => Carbon::now()->subDays(40)])->save();
        OrderItem::create([
            'order_id' => $orderPrev->id,
            'variant_id' => $vM->id,
            'quantity' => 10,
            'unit_price' => 18.00,
            'total_price' => 180.00,
        ]);

        // Cancelled order should be ignored
        $cancelled = Order::create([
            'order_number' => 'ORD-CANC-1',
            'channel_id' => $channel->id,
            'seller_id' => $admin->id,
            'subtotal' => 180.00,
            'total_amount' => 180.00,
            'status' => 'CANCELLED',
        ]);
        OrderItem::create([
            'order_id' => $cancelled->id,
            'variant_id' => $vS->id,
            'quantity' => 10,
            'unit_price' => 18.00,
            'total_price' => 180.00,
        ]);

        $res = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/reports/products?period=30d&velocity_days=30&lead_days=7&cover_days=30')
            ->assertStatus(200)
            ->json('data');

        // Product totals: stock = 20 + 2 + 12 = 34, recent_sold = 30 -> 1.0/day -> days_left = 34
        // Cover 30 + Lead 7 = 37 -> suggested_qty = 37 - 34 = 3
        $this->assertEquals(0, $res['summary']['restock_now_count']);
        $this->assertEquals(0, $res['summary']['plan_ahead_count']);
        $this->assertEquals(0, $res['summary']['slow_overstock_count']);
        $this->assertEquals(30, $res['summary']['total_units_sold']);
        $this->assertEquals(540.0, (float) $res['summary']['total_revenue']);
        $this->assertEquals(300.0, (float) $res['summary']['total_gross_profit']);
        $this->assertEquals([['label' => 'M', 'units' => 30]], $res['size_demand']);

        $top = $res['top_selling'][0];
        $this->assertEquals('C203 Overshirt', $top['name']);
        $this->assertEquals('M', $top['top_size']);
        $this->assertEquals('rising', $top['trend_status']);
        $this->assertEquals(200.0, (float) $top['growth_pct']);
        $this->assertSame([], $top['zero_stock_sizes']);

        // Natural size sorting: S -> M -> 5XL
        $labels = array_column($res['restock_planner'][0]['variants'], 'label');
        $this->assertSame(['S', 'M', '5XL'], $labels);

        // Variant M: stock = 2, recent = 30 (1.0/day -> 2d left <= 7 -> restock_now, suggested = 37 - 2 = 35)
        $mRow = $res['restock_planner'][0]['variants'][1];
        $this->assertEquals('restock_now', $mRow['priority']);
        $this->assertEquals(35, $mRow['suggested_qty']);

        // Variant S: stock = 12 (>10), recent = 0 -> slow_overstock
        $sRow = $res['restock_planner'][0]['variants'][0];
        $this->assertEquals('slow_overstock', $sRow['priority']);

        // Variant 5XL: stock = 20 (>10), recent = 0 -> slow_overstock
        $xl5Row = $res['restock_planner'][0]['variants'][2];
        $this->assertEquals('slow_overstock', $xl5Row['priority']);
    }

    public function test_exact_google_sheets_restock_rules_and_velocity_window(): void
    {
        $admin = $this->makeUser('ADMIN');
        $channel = SalesChannel::firstOrCreate(['name' => 'Test POS'], ['type' => 'POS', 'is_active' => true]);
        $cat = ProductCategory::firstOrCreate(['name' => 'Apparel'], ['code' => 'APP']);
        $sizeAttr = Attribute::firstOrCreate(['name' => 'Size']);
        $valM = AttributeValue::firstOrCreate(['attribute_id' => $sizeAttr->id, 'value_name' => 'M'], ['sort_order' => 20]);
        $valL = AttributeValue::firstOrCreate(['attribute_id' => $sizeAttr->id, 'value_name' => 'L'], ['sort_order' => 30]);

        // D12: stock 2, sold 13 in 30d -> 0.433/d -> daysLeft 5 <= 7 (restock_now), suggested 15, zero-stock L
        $d12 = Product::create([
            'category_id' => $cat->id,
            'name' => 'D12',
            'barcode' => 'WCG017',
            'purchase_price' => 4.25,
            'selling_price' => 10.00,
            'is_active' => true,
        ]);
        $d12M = ProductVariant::create(['product_id' => $d12->id, 'sku' => 'D12-M', 'cost_price' => 4.25, 'selling_price' => 10.00, 'quantity_on_hand' => 2, 'is_active' => true]);
        $d12L = ProductVariant::create(['product_id' => $d12->id, 'sku' => 'D12-L', 'cost_price' => 4.25, 'selling_price' => 10.00, 'quantity_on_hand' => 0, 'is_active' => true]);
        $d12M->attributeValues()->sync([$valM->id]);
        $d12L->attributeValues()->sync([$valL->id]);

        $ord = Order::create(['order_number' => 'ORD-D12', 'channel_id' => $channel->id, 'seller_id' => $admin->id, 'subtotal' => 130, 'total_amount' => 130, 'status' => 'COMPLETED']);
        $ord->forceFill(['created_at' => Carbon::now()->subDays(3)])->save();
        OrderItem::create(['order_id' => $ord->id, 'variant_id' => $d12M->id, 'quantity' => 13, 'unit_price' => 10, 'total_price' => 130]);

        // Slow product: stock 11 (>10), 0 sold -> slow_overstock
        $slow = Product::create(['category_id' => $cat->id, 'name' => 'SLOW1', 'purchase_price' => 3.00, 'selling_price' => 8.00, 'is_active' => true]);
        $slowM = ProductVariant::create(['product_id' => $slow->id, 'sku' => 'SLOW1-M', 'cost_price' => 3.00, 'selling_price' => 8.00, 'quantity_on_hand' => 11, 'is_active' => true]);
        $slowM->attributeValues()->sync([$valM->id]);

        // Plan Ahead: stock 3 (<=3), sold 1 (>0) even though daysLeft=90 -> plan_ahead
        $plan = Product::create(['category_id' => $cat->id, 'name' => 'PLAN1', 'purchase_price' => 5.00, 'selling_price' => 12.00, 'is_active' => true]);
        $planM = ProductVariant::create(['product_id' => $plan->id, 'sku' => 'PLAN1-M', 'cost_price' => 5.00, 'selling_price' => 12.00, 'quantity_on_hand' => 3, 'is_active' => true]);
        $planM->attributeValues()->sync([$valM->id]);
        $ord2 = Order::create(['order_number' => 'ORD-PLAN', 'channel_id' => $channel->id, 'seller_id' => $admin->id, 'subtotal' => 12, 'total_amount' => 12, 'status' => 'COMPLETED']);
        $ord2->forceFill(['created_at' => Carbon::now()->subDays(5)])->save();
        OrderItem::create(['order_id' => $ord2->id, 'variant_id' => $planM->id, 'quantity' => 1, 'unit_price' => 12, 'total_price' => 12]);

        // Discontinued ('no long' in description) -> excluded
        $disc = Product::create(['category_id' => $cat->id, 'name' => 'OLD1', 'description' => 'no longer restocking', 'purchase_price' => 3.00, 'selling_price' => 8.00, 'is_active' => true]);
        ProductVariant::create(['product_id' => $disc->id, 'sku' => 'OLD1-M', 'quantity_on_hand' => 20, 'is_active' => true]);

        $res = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/reports/products?period=30d&velocity_days=30&lead_days=7&cover_days=30')
            ->assertStatus(200)
            ->json('data');

        $this->assertEquals(1, $res['summary']['restock_now_count']);
        $this->assertEquals(1, $res['summary']['plan_ahead_count']);
        $this->assertEquals(1, $res['summary']['slow_overstock_count']);

        $byName = collect($res['restock_planner'])->keyBy('name');
        $this->assertFalse($byName->has('OLD1'));

        $d12Row = $byName['D12'];
        $this->assertEquals('WCG017', $d12Row['barcode']);
        $this->assertEquals('restock_now', $d12Row['restock_priority']);
        $this->assertEquals(5, $d12Row['days_left']);
        $this->assertEquals(15, $d12Row['suggested_qty_total']);
        $this->assertEquals(['L'], $d12Row['zero_stock_sizes']);

        $this->assertEquals('slow_overstock', $byName['SLOW1']['restock_priority']);
        $this->assertEquals('plan_ahead', $byName['PLAN1']['restock_priority']);
    }
}
