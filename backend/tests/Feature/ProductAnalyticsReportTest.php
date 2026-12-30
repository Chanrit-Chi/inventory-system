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
            ->getJson('/api/v1/reports/products?period=30d&lead_days=7&cover_days=21')
            ->assertStatus(200)
            ->json('data');

        $this->assertEquals(1, $res['summary']['order_now_count']);
        $this->assertEquals(2, $res['summary']['dead_stock_count']); // 5XL & S both have 0 completed sales and >0 stock
        $this->assertEquals(30, $res['summary']['total_units_sold']);
        $this->assertEquals(540.0, (float) $res['summary']['total_revenue']);
        $this->assertEquals(300.0, (float) $res['summary']['total_gross_profit']);

        $top = $res['top_selling'][0];
        $this->assertEquals('C203 Overshirt', $top['name']);
        $this->assertEquals('M', $top['top_size']);
        $this->assertEquals('rising', $top['trend_status']);
        $this->assertEquals(200.0, (float) $top['growth_pct']);

        // Natural size sorting: S -> M -> 5XL
        $labels = array_column($res['restock_planner'][0]['variants'], 'label');
        $this->assertSame(['S', 'M', '5XL'], $labels);

        $mRow = $res['restock_planner'][0]['variants'][1];
        $this->assertEquals('order_now', $mRow['priority']);
        // velocity = 1/day, (7 + 21) - 2 = 26 suggested
        $this->assertEquals(26, $mRow['suggested_qty']);
    }
}
