<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderReturn;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\TelegramNotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Mockery;
use Tests\TestCase;

class OrderReviseTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;
    private User $restrictedSeller;
    private User $manager;
    private ProductVariant $variantM;
    private ProductVariant $variantL;
    private ProductVariant $variantXL;
    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $cancelPerm = Permission::firstOrCreate(
            ['slug' => 'orders:cancel'],
            ['name' => 'Cancel Orders', 'module' => 'sales']
        );
        $sellerRole = Role::firstOrCreate(['slug' => 'SELLER'], ['name' => 'Seller']);
        $sellerRole->permissions()->syncWithoutDetaching([$cancelPerm->id]);

        $basicRole = Role::firstOrCreate(['slug' => 'BASIC_STAFF'], ['name' => 'Basic Staff']);

        $managerRole = Role::firstOrCreate(['slug' => 'MANAGER'], ['name' => 'Manager']);
        $managerRole->permissions()->syncWithoutDetaching([$cancelPerm->id]);

        $this->seller = User::create([
            'name'             => 'Dara Seller',
            'email'            => 'dara-revise@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'role_id'          => $sellerRole->id,
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);

        $this->restrictedSeller = User::create([
            'name'             => 'No Perm Staff',
            'email'            => 'noperm-revise@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'BASIC_STAFF',
            'role_id'          => $basicRole->id,
            'is_active'        => true,
            'permission_group' => 'Basic Staff',
        ]);

        $this->manager = User::create([
            'name'             => 'Mina Manager',
            'email'            => 'mina-revise@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'MANAGER',
            'role_id'          => $managerRole->id,
            'is_active'        => true,
            'permission_group' => 'Manager',
        ]);

        $cat = ProductCategory::create(['name' => 'Apparel', 'code' => 'APP']);
        $prod = Product::create([
            'name'           => 'B11 Jacket',
            'sku'            => 'B11',
            'barcode'        => 'B11',
            'category_id'    => $cat->id,
            'purchase_price' => 5.00,
            'selling_price'  => 10.00,
            'is_active'      => true,
            'custom_options' => [['name' => 'Color', 'values' => ['Black', 'White']]],
        ]);

        $this->variantM = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'M',
            'sku'              => 'B11-M',
            'cost_price'       => 5.00,
            'selling_price'    => 10.00,
            'quantity_on_hand' => 4,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);
        $this->variantL = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'L',
            'sku'              => 'B11-L',
            'cost_price'       => 5.00,
            'selling_price'    => 10.00,
            'quantity_on_hand' => 5,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);
        $this->variantXL = ProductVariant::create([
            'product_id'             => $prod->id,
            'name'                   => 'XL',
            'sku'                    => 'B11-XL',
            'cost_price'             => 6.00,
            'selling_price'          => 10.00,
            'selling_price_override' => 12.00,
            'quantity_on_hand'       => 2,
            'reorder_level'          => 1,
            'is_active'              => true,
        ]);

        $this->customer = Customer::create([
            'name'            => 'Sokha',
            'phone'           => '012888777',
            'total_purchased' => 1,
            'total_spent'     => 30.00,
        ]);
    }

    public function test_qty_reduce_same_size_restores_stock_and_logs_return(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')
            ->once()
            ->withArgs(function ($order, $changes, $oldTotal, $newTotal, $actor, $reason) {
                return $order->order_number === 'ORD-2026-95001'
                    && abs($oldTotal - 30.00) < 0.01
                    && abs($newTotal - 20.00) < 0.01
                    && $actor === 'Dara Seller'
                    && $reason === 'Customer cancelled item';
            })
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-95001',
            'client_mutation_id' => 'MUT-REV-01',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 30.00,
            'total_amount'       => 30.00,
            'final_amount'       => 30.00,
        ]);
        $item = OrderItem::create([
            'order_id'     => $order->id,
            'product_id'   => $this->variantM->product_id,
            'variant_id'   => $this->variantM->id,
            'quantity'     => 3,
            'unit_price'   => 10.00,
            'total_price'  => 30.00,
            'subtotal'     => 30.00,
            'final_amount' => 30.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 30.00,
            'status'         => 'completed',
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'  => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantM->id,
                    'quantity'      => 2,
                ]],
                'reason' => 'Customer cancelled item',
            ]);

        $res->assertStatus(200);
        $this->assertEquals(20.00, (float) $res->json('data.subtotal'));
        $this->assertEquals(20.00, (float) $res->json('data.total_amount'));
        $this->assertEquals(20.00, (float) $order->fresh()->final_amount);
        $this->assertEquals(20.00, (float) $item->fresh()->subtotal);
        $this->assertEquals(20.00, (float) $item->fresh()->final_amount);
        $this->assertEquals(20.00, (float) $payment->fresh()->amount);
        $this->assertEquals(20.00, (float) $this->customer->fresh()->total_spent);
        $this->assertSame(5, $this->variantM->fresh()->quantity_on_hand);

        $this->assertDatabaseHas('stock_movements', [
            'variant_id'      => $this->variantM->id,
            'movement_type'   => 'RETURN',
            'quantity_change' => 1,
            'reference_id'    => 'ORD-2026-95001',
        ]);
        $this->assertDatabaseHas('order_returns', [
            'order_id'          => $order->id,
            'sku'               => 'B11-M',
            'quantity_returned' => 1,
            'reason'            => 'Customer cancelled item',
        ]);
    }

    public function test_qty_increase_with_stock_deducts_and_updates_totals(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')->once()->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $this->customer->update(['total_spent' => 20.00]);
        $order = Order::create([
            'order_number'       => 'ORD-2026-95002',
            'client_mutation_id' => 'MUT-REV-02',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 20.00,
            'total_amount'       => 20.00,
            'final_amount'       => 20.00,
        ]);
        $item = OrderItem::create([
            'order_id'     => $order->id,
            'product_id'   => $this->variantM->product_id,
            'variant_id'   => $this->variantM->id,
            'quantity'     => 2,
            'unit_price'   => 10.00,
            'total_price'  => 20.00,
            'subtotal'     => 20.00,
            'final_amount' => 20.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'ABA QR',
            'amount'         => 20.00,
            'status'         => 'completed',
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'  => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantM->id,
                    'quantity'      => 3,
                ]],
                'reason' => 'Customer requested change',
            ]);

        $res->assertStatus(200);
        $this->assertSame(3, $this->variantM->fresh()->quantity_on_hand);
        $this->assertEquals(30.00, (float) $res->json('data.total_amount'));
        $this->assertEquals(30.00, (float) $payment->fresh()->amount);
        $this->assertEquals(30.00, (float) $this->customer->fresh()->total_spent);
        $this->assertDatabaseHas('stock_movements', [
            'variant_id'      => $this->variantM->id,
            'movement_type'   => 'SALE',
            'quantity_change' => -1,
            'reference_id'    => 'ORD-2026-95002',
        ]);
        $this->assertSame(0, OrderReturn::where('order_id', $order->id)->count());
    }

    public function test_qty_increase_blocked_when_insufficient_stock_and_rolls_back(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')->never();
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-95003',
            'client_mutation_id' => 'MUT-REV-03',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 20.00,
            'discount'           => 0.00,
            'total_amount'       => 20.00,
        ]);
        $item = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantM->product_id,
            'variant_id'  => $this->variantM->id,
            'quantity'    => 2,
            'unit_price'  => 10.00,
            'total_price' => 20.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 20.00,
            'status'         => 'completed',
        ]);

        // M has 4 on hand, asking to jump 2 -> 8 needs +6 -> blocked (422) and nothing changes
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'          => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantM->id,
                    'quantity'      => 8,
                ]],
                'discount'       => 2.00,
                'payment_method' => 'ABA QR',
                'reason'         => 'Customer requested change',
            ]);

        $res->assertStatus(422);
        $this->assertSame(4, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(2, $item->fresh()->quantity);
        $this->assertEquals(0.00, (float) $order->fresh()->discount);
        $this->assertSame('Cash', $payment->fresh()->payment_method);
        $this->assertSame(0, StockMovement::where('reference_id', 'ORD-2026-95003')->count());
    }

    public function test_combined_swap_qty_discount_delivery_payment_sends_single_telegram_alert(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')
            ->once()
            ->withArgs(function ($order, $changes, $oldTotal, $newTotal) {
                return count($changes) >= 3
                    && abs($oldTotal - 20.00) < 0.01
                    && abs($newTotal - 25.50) < 0.01;
            })
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $this->customer->update(['total_spent' => 20.00]);
        $order = Order::create([
            'order_number'       => 'ORD-2026-95004',
            'client_mutation_id' => 'MUT-REV-04',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 20.00,
            'discount'           => 0.00,
            'delivery_cost'      => 0.00,
            'total_amount'       => 20.00,
            'final_amount'       => 20.00,
        ]);
        $item = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantM->product_id,
            'variant_id'  => $this->variantM->id,
            'quantity'    => 2,
            'unit_price'  => 10.00,
            'total_price' => 20.00,
            'options'     => ['Color' => 'Black'],
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 20.00,
            'status'         => 'completed',
        ]);

        // M x2 ($10) -> XL x2 ($12 override!) = $24 - $1 discount + $2.50 delivery = $25.50, Cash -> ABA QR
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'          => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantXL->id,
                    'quantity'      => 2,
                    'options'       => ['Color' => 'White'],
                ]],
                'discount'       => 1.00,
                'delivery_cost'  => 2.50,
                'payment_method' => 'ABA QR',
                'reason'         => 'Wrong size tapped at POS',
            ]);

        $res->assertStatus(200);
        $this->assertEquals(12.00, (float) $item->fresh()->unit_price);
        $this->assertSame(['Color' => 'White'], $item->fresh()->options);
        $this->assertEquals(24.00, (float) $res->json('data.subtotal'));
        $this->assertEquals(25.50, (float) $res->json('data.total_amount'));
        $this->assertEquals(25.50, (float) $payment->fresh()->amount);
        $this->assertSame('ABA QR', $payment->fresh()->payment_method);
        $this->assertEquals(25.50, (float) $this->customer->fresh()->total_spent);
        $this->assertSame(6, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(0, $this->variantXL->fresh()->quantity_on_hand);
        $this->assertStringContainsString('[Edited:', (string) $order->fresh()->notes);
        $this->assertStringContainsString('[Edited:', (string) $order->fresh()->note);
    }

    public function test_cross_item_swap_uses_net_stock_delta(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')->once()->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        // Zero spare stock on both M and L
        $this->variantM->update(['quantity_on_hand' => 0]);
        $this->variantL->update(['quantity_on_hand' => 0]);

        $order = Order::create([
            'order_number'       => 'ORD-2026-95005',
            'client_mutation_id' => 'MUT-REV-05',
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 30.00,
            'total_amount'       => 30.00,
        ]);
        $itemA = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantM->product_id,
            'variant_id'  => $this->variantM->id,
            'quantity'    => 2,
            'unit_price'  => 10.00,
            'total_price' => 20.00,
        ]);
        $itemB = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantL->product_id,
            'variant_id'  => $this->variantL->id,
            'quantity'    => 1,
            'unit_price'  => 10.00,
            'total_price' => 10.00,
        ]);

        // Swap A (M->L qty 1) and B (L->M qty 2): net delta M=+1, L=0 -> succeeds even with 0 stock!
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'  => [
                    ['order_item_id' => $itemA->id, 'variant_id' => $this->variantL->id, 'quantity' => 1],
                    ['order_item_id' => $itemB->id, 'variant_id' => $this->variantM->id, 'quantity' => 2],
                ],
                'reason' => 'Customer requested change',
            ]);

        $res->assertStatus(200);
        $this->assertSame(0, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(0, $this->variantL->fresh()->quantity_on_hand);
    }

    public function test_seller_blocked_changing_old_order_payment_while_manager_allowed(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')->once()->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-95006',
            'client_mutation_id' => 'MUT-REV-06',
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 10.00,
            'total_amount'       => 10.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 10.00,
            'status'         => 'completed',
        ]);
        Order::where('id', $order->id)->update(['created_at' => now()->setTimezone('Asia/Phnom_Penh')->subDays(3)->utc()]);

        $resBlocked = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'payment_method' => 'ABA QR',
            ]);
        $resBlocked->assertStatus(403);
        $this->assertSame('Cash', $payment->fresh()->payment_method);

        $resManager = $this->actingAs($this->manager, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'payment_method' => 'ABA QR',
            ]);
        $resManager->assertStatus(200);
        $this->assertSame('ABA QR', $payment->fresh()->payment_method);
        $this->assertSame('COMPLETED', $order->fresh()->status);
        $this->assertEquals(10.00, (float) $order->fresh()->total_amount);
    }

    public function test_all_items_zero_cancels_order_and_restores_stock(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderRevised')->never();
        $mockTelegram->shouldReceive('notifyOrderStatusChanged')->zeroOrMoreTimes()->andReturn(['sent' => 0, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $this->customer->update(['total_spent' => 20.00, 'total_purchased' => 1]);
        $order = Order::create([
            'order_number'       => 'ORD-2026-95007',
            'client_mutation_id' => 'MUT-REV-07',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 20.00,
            'total_amount'       => 20.00,
        ]);
        $item = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantM->product_id,
            'variant_id'  => $this->variantM->id,
            'quantity'    => 2,
            'unit_price'  => 10.00,
            'total_price' => 20.00,
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'  => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantM->id,
                    'quantity'      => 0,
                ]],
                'reason' => 'Customer cancelled item',
            ]);

        $res->assertStatus(200);
        $this->assertSame('CANCELLED', $res->json('data.status'));
        $this->assertSame('CANCELLED', $res->json('data.payment_status'));
        $this->assertSame(6, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(0, $this->customer->fresh()->total_purchased);
        $this->assertEquals(0.00, (float) $this->customer->fresh()->total_spent);
        $this->assertSame(1, OrderReturn::where('order_id', $order->id)->count());
    }

    public function test_unauthorized_user_and_missing_reason_guards(): void
    {
        $order = Order::create([
            'order_number'       => 'ORD-2026-95008',
            'client_mutation_id' => 'MUT-REV-08',
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 10.00,
            'total_amount'       => 10.00,
        ]);
        $item = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantM->product_id,
            'variant_id'  => $this->variantM->id,
            'quantity'    => 1,
            'unit_price'  => 10.00,
            'total_price' => 10.00,
        ]);

        // No orders:cancel permission -> 403
        $resForbidden = $this->actingAs($this->restrictedSeller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items'  => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantL->id,
                    'quantity'      => 1,
                ]],
                'reason' => 'Wrong size tapped at POS',
            ]);
        $resForbidden->assertStatus(403);

        // Authorized seller missing reason -> 422
        $resNoReason = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/revise", [
                'items' => [[
                    'order_item_id' => $item->id,
                    'variant_id'    => $this->variantL->id,
                    'quantity'      => 1,
                ]],
            ]);
        $resNoReason->assertStatus(422);
    }
}
