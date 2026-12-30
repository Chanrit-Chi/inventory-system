<?php

namespace Tests\Feature;

use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\TelegramChat;
use App\Models\User;
use App\Services\TelegramNotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Mockery;
use Tests\TestCase;

class TelegramMiniAppTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;
    private Product $product;
    private ProductVariant $varS;
    private ProductVariant $varM;
    private ProductVariant $varL;
    private Customer $customer;
    private string $activeChatId = '100001';

    protected function setUp(): void
    {
        parent::setUp();

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $cancelPerm = Permission::firstOrCreate(['slug' => 'orders:cancel'], ['name' => 'Cancel Orders', 'module' => 'sales']);
        $prodRepPerm = Permission::firstOrCreate(['slug' => 'reports:products'], ['name' => 'Product Reports', 'module' => 'reports']);

        $adminRole = Role::firstOrCreate(['slug' => 'ADMIN'], ['name' => 'Admin']);
        $adminRole->permissions()->syncWithoutDetaching([$cancelPerm->id, $prodRepPerm->id]);

        $sellerRole = Role::firstOrCreate(['slug' => 'SELLER'], ['name' => 'Seller']);
        $sellerRole->permissions()->syncWithoutDetaching([$cancelPerm->id]);

        $this->admin = User::create([
            'name' => 'Admin Mini',
            'email' => 'admin-mini@inventory.local',
            'password' => Hash::make('Secret123!'),
            'role' => 'ADMIN',
            'role_id' => $adminRole->id,
            'is_active' => true,
            'permission_group' => 'Admin',
        ]);
        $this->seller = User::create([
            'name' => 'Seller Mini',
            'email' => 'seller-mini@inventory.local',
            'password' => Hash::make('Secret123!'),
            'role' => 'SELLER',
            'role_id' => $sellerRole->id,
            'is_active' => true,
            'permission_group' => 'Seller',
        ]);

        TelegramChat::create(['user_id' => $this->admin->id, 'chat_id' => '100001', 'type' => 'private', 'is_active' => true]);
        TelegramChat::create(['user_id' => $this->seller->id, 'chat_id' => '100002', 'type' => 'private', 'is_active' => true]);

        $mock = Mockery::mock(TelegramNotificationService::class)->makePartial();
        $mock->shouldReceive('validateWebAppData')
            ->andReturnUsing(fn () => ['user_data' => ['id' => (int) $this->activeChatId, 'first_name' => 'Test']]);
        $mock->shouldReceive('notifyPaymentMethodChanged')->zeroOrMoreTimes()->andReturn(['sent' => 0, 'failed' => 0]);
        $mock->shouldReceive('notifyOrderItemSwapped')->zeroOrMoreTimes()->andReturn(['sent' => 0, 'failed' => 0]);
        $mock->shouldReceive('notifyPartialOrderCancelled')->zeroOrMoreTimes()->andReturn(['sent' => 0, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mock);

        $cat = ProductCategory::create(['name' => 'Apparel', 'code' => 'APP']);
        $sizeAttr = Attribute::create(['name' => 'Size', 'code' => 'SIZE']);
        $valS = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'S', 'sort_order' => 1]);
        $valM = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'M', 'sort_order' => 2]);
        $valL = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'L', 'sort_order' => 3]);

        $this->product = Product::create([
            'name' => 'D17 Polo',
            'sku' => 'D17',
            'barcode' => 'BX62002',
            'category_id' => $cat->id,
            'purchase_price' => 5.00,
            'selling_price' => 10.50,
            'image_url' => 'https://cdn.example.com/d17.jpg',
            'is_active' => true,
        ]);

        $this->varL = ProductVariant::create([
            'product_id' => $this->product->id, 'name' => 'L', 'sku' => 'D17-L',
            'cost_price' => 5.00, 'selling_price' => 10.50, 'quantity_on_hand' => 0, 'reorder_level' => 2, 'is_active' => true,
        ]);
        $this->varM = ProductVariant::create([
            'product_id' => $this->product->id, 'name' => 'M', 'sku' => 'D17-M',
            'cost_price' => 5.00, 'selling_price' => 10.50, 'quantity_on_hand' => 4, 'reorder_level' => 2, 'is_active' => true,
        ]);
        $this->varS = ProductVariant::create([
            'product_id' => $this->product->id, 'name' => 'S', 'sku' => 'D17-S',
            'cost_price' => 5.00, 'selling_price' => 10.50, 'quantity_on_hand' => 3, 'reorder_level' => 2, 'is_active' => true,
        ]);
        $this->varS->attributeValues()->sync([$valS->id]);
        $this->varM->attributeValues()->sync([$valM->id]);
        $this->varL->attributeValues()->sync([$valL->id]);

        $this->customer = Customer::create([
            'name' => 'Srey Leak',
            'phone' => '012 345 678',
            'address' => 'Phnom Penh, Toul Kork',
            'total_purchased' => 6,
            'total_spent' => 520.00,
        ]);
    }

    private function mockTgAuth(string $chatId): void
    {
        $this->activeChatId = $chatId;
    }

    public function test_dashboard_returns_payment_breakdown_and_redacts_profit_for_seller(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-TG-001',
            'client_mutation_id' => 'MUT-TG-01',
            'customer_id' => $this->customer->id,
            'seller_id' => $this->seller->id,
            'user_id' => $this->seller->id,
            'status' => 'COMPLETED',
            'payment_status' => 'PAID',
            'subtotal' => 21.00,
            'discount' => 1.00,
            'total_amount' => 20.00,
        ]);
        OrderItem::create([
            'order_id' => $order->id, 'product_id' => $this->product->id, 'variant_id' => $this->varM->id,
            'quantity' => 2, 'unit_price' => 10.50, 'total_price' => 21.00,
        ]);
        Payment::create(['order_id' => $order->id, 'payment_method' => 'ABA QR', 'amount' => 20.00, 'status' => 'completed']);

        // Admin sees profit ($21 - $10 cost - $1 discount = $10)
        $this->mockTgAuth('100001');
        $adminRes = $this->postJson('/api/v1/telegram/miniapp/dashboard', ['init_data' => 'signed', 'period' => 'today']);
        $adminRes->assertStatus(200);
        $this->assertEquals(20.00, (float) $adminRes->json('data.net_revenue'));
        $this->assertEquals(10.00, (float) $adminRes->json('data.est_profit'));
        $this->assertTrue($adminRes->json('data.can_see_restock'));
        $methods = collect($adminRes->json('data.payment_breakdown'))->keyBy('method');
        $this->assertEquals(20.00, (float) $methods->get('ABA QR')['total']);
        $this->assertArrayHasKey('ACLEDA', $methods->all());

        // Seller sees whole-store revenue & payment breakdown, NO profit
        $this->mockTgAuth('100002');
        $sellerRes = $this->postJson('/api/v1/telegram/miniapp/dashboard', ['init_data' => 'signed', 'period' => 'today']);
        $sellerRes->assertStatus(200);
        $this->assertEquals(20.00, (float) $sellerRes->json('data.net_revenue'));
        $this->assertNull($sellerRes->json('data.est_profit'));
        $this->assertFalse($sellerRes->json('data.can_see_restock'));
    }

    public function test_scan_returns_all_sorted_sizes_and_image_and_partial_match(): void
    {
        $this->mockTgAuth('100002');

        $res = $this->postJson('/api/v1/telegram/miniapp/scan', ['init_data' => 'signed', 'code' => 'BX620']);
        $res->assertStatus(200);
        $this->assertSame('product', $res->json('type'));
        $this->assertSame('https://cdn.example.com/d17.jpg', $res->json('data.image_url'));
        $labels = collect($res->json('data.variants'))->pluck('label')->all();
        $this->assertSame(['S', 'M', 'L'], $labels);
        $this->assertNull($res->json('data.variants.0.cost_price')); // Seller cannot see cost
    }

    public function test_orders_swap_payment_restock_guard_and_customer_lookup(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-TG-002',
            'client_mutation_id' => 'MUT-TG-02',
            'customer_id' => $this->customer->id,
            'seller_id' => $this->seller->id,
            'user_id' => $this->seller->id,
            'status' => 'COMPLETED',
            'payment_status' => 'PAID',
            'subtotal' => 10.50,
            'total_amount' => 10.50,
        ]);
        $item = OrderItem::create([
            'order_id' => $order->id, 'product_id' => $this->product->id, 'variant_id' => $this->varM->id,
            'quantity' => 1, 'unit_price' => 10.50, 'total_price' => 10.50,
        ]);
        Payment::create(['order_id' => $order->id, 'payment_method' => 'Cash', 'amount' => 10.50, 'status' => 'completed']);

        $this->mockTgAuth('100002');

        // Orders tab
        $ordRes = $this->postJson('/api/v1/telegram/miniapp/orders', ['init_data' => 'signed', 'period' => 'today']);
        $ordRes->assertStatus(200);
        $this->assertSame('ORD-TG-002', $ordRes->json('data.orders.0.order_number'));
        $this->assertStringContainsString('/api/v1/orders/' . $order->id . '/receipt', $ordRes->json('data.orders.0.receipt_url'));

        // Same-day payment swap by Seller
        $pmRes = $this->postJson("/api/v1/telegram/miniapp/orders/{$order->id}/payment-method", [
            'init_data' => 'signed', 'payment_method' => 'ABA QR',
        ]);
        $pmRes->assertStatus(200);
        $this->assertSame('ABA QR', $order->fresh()->payments->first()->payment_method);

        // Size swap M -> S
        $swapRes = $this->postJson("/api/v1/telegram/miniapp/orders/{$order->id}/items/{$item->id}/swap", [
            'init_data' => 'signed', 'new_variant_id' => $this->varS->id, 'quantity' => 1, 'reason' => 'Wrong size tapped at POS',
        ]);
        $swapRes->assertStatus(200);
        $this->assertSame($this->varS->id, $item->fresh()->variant_id);

        // Restock blocked for Seller (403)
        $rstBlocked = $this->postJson('/api/v1/telegram/miniapp/restock', ['init_data' => 'signed']);
        $rstBlocked->assertStatus(403);

        // Customer lookup returns Gold tier + recent order
        $crmRes = $this->postJson('/api/v1/telegram/miniapp/customers', ['init_data' => 'signed', 'search' => '012345']);
        $crmRes->assertStatus(200);
        $this->assertSame('Gold', $crmRes->json('data.0.loyalty_tier'));
        $this->assertCount(1, $crmRes->json('data.0.recent_orders'));

        // Restock allowed for Admin
        $this->mockTgAuth('100001');
        $rstOk = $this->postJson('/api/v1/telegram/miniapp/restock', ['init_data' => 'signed']);
        $rstOk->assertStatus(200);
        $this->assertArrayHasKey('restock_planner', $rstOk->json('data'));
    }
}
