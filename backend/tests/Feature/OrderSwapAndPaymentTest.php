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

class OrderSwapAndPaymentTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;
    private User $manager;
    private ProductVariant $variantM;
    private ProductVariant $variantL;
    private ProductVariant $variantXL;
    private ProductVariant $variantOos;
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

        $managerRole = Role::firstOrCreate(['slug' => 'MANAGER'], ['name' => 'Manager']);
        $managerRole->permissions()->syncWithoutDetaching([$cancelPerm->id]);

        $this->seller = User::create([
            'name'             => 'Dara Seller',
            'email'            => 'dara-swap@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'role_id'          => $sellerRole->id,
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);

        $this->manager = User::create([
            'name'             => 'Mina Manager',
            'email'            => 'mina-swap@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'MANAGER',
            'role_id'          => $managerRole->id,
            'is_active'        => true,
            'permission_group' => 'Manager',
        ]);

        $cat = ProductCategory::create(['name' => 'Apparel', 'code' => 'APP']);
        $prod = Product::create([
            'name'           => 'B14 Shirt',
            'sku'            => 'B14',
            'barcode'        => 'B14',
            'category_id'    => $cat->id,
            'purchase_price' => 5.00,
            'selling_price'  => 10.00,
            'is_active'      => true,
            'custom_options' => [['name' => 'Color', 'values' => ['Black', 'White']]],
        ]);

        $this->variantM = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'M',
            'sku'              => 'B14-M',
            'cost_price'       => 5.00,
            'selling_price'    => 10.00,
            'quantity_on_hand' => 3,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);
        $this->variantL = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'L',
            'sku'              => 'B14-L',
            'cost_price'       => 5.00,
            'selling_price'    => 10.00,
            'quantity_on_hand' => 4,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);
        $this->variantXL = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'XL',
            'sku'              => 'B14-XL',
            'cost_price'       => 6.00,
            'selling_price'    => 12.00,
            'quantity_on_hand' => 2,
            'reorder_level'    => 1,
            'is_active'        => true,
        ]);
        $this->variantOos = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => '2XL',
            'sku'              => 'B14-2XL',
            'cost_price'       => 6.00,
            'selling_price'    => 12.00,
            'quantity_on_hand' => 0,
            'reorder_level'    => 1,
            'is_active'        => true,
        ]);

        $this->customer = Customer::create([
            'name'            => 'Sokha',
            'phone'           => '012999888',
            'total_purchased' => 1,
            'total_spent'     => 20.00,
        ]);
    }

    public function test_seller_can_swap_payment_method_within_3_days_and_blocked_after(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyPaymentMethodChanged')
            ->once()
            ->withArgs(fn ($order, $old, $new, $actor) => $old === 'Cash' && $new === 'ABA QR' && $actor === 'Dara Seller')
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $mockTelegram->shouldReceive('notifyPaymentMethodChanged')
            ->once()
            ->withArgs(fn ($order, $old, $new, $actor) => $old === 'ABA QR' && $new === 'Wing' && $actor === 'Dara Seller')
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $mockTelegram->shouldReceive('notifyPaymentMethodChanged')
            ->once()
            ->withArgs(fn ($order, $old, $new, $actor) => $old === 'Wing' && $new === 'ACLEDA' && $actor === 'Mina Manager')
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-91001',
            'client_mutation_id' => 'MUT-PM-01',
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

        // Same-day seller swap allowed
        $res = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'payment_method' => 'ABA QR',
            ]);
        $res->assertStatus(200);
        $this->assertSame('ABA QR', $payment->fresh()->payment_method);
        $this->assertStringContainsString('[Payment: Cash → ABA QR by Dara Seller', (string) $order->fresh()->notes);

        // Verify orders index eager-loads payments so mobile shows payment method picker
        $listRes = $this->actingAs($this->seller, 'sanctum')->getJson('/api/v1/orders');
        $listRes->assertStatus(200);
        $listedOrder = collect($listRes->json('data'))->firstWhere('id', $order->id);
        $this->assertNotEmpty($listedOrder['payments'] ?? []);
        $this->assertSame('ABA QR', $listedOrder['payments'][0]['payment_method']);

        // Move order to 2 days ago (still within 3-day window: today + previous 2 days) — seller allowed
        Order::where('id', $order->id)->update(['created_at' => now()->setTimezone('Asia/Phnom_Penh')->subDays(2)->utc()]);
        $resDay2 = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'payment_method' => 'Wing',
            ]);
        $resDay2->assertStatus(200);
        $this->assertSame('Wing', $payment->fresh()->payment_method);

        // Move order to 3 days ago (outside 3-day window) — seller blocked (403)
        Order::where('id', $order->id)->update(['created_at' => now()->setTimezone('Asia/Phnom_Penh')->subDays(3)->utc()]);
        $resBlocked = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'payment_method' => 'Card',
            ]);
        $resBlocked->assertStatus(403);
        $this->assertSame('Wing', $payment->fresh()->payment_method);

        // Manager can still update older order anytime
        $resManager = $this->actingAs($this->manager, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'payment_method' => 'ACLEDA',
            ]);
        $resManager->assertStatus(200);
        $this->assertSame('ACLEDA', $payment->fresh()->payment_method);
    }

    public function test_seller_can_swap_size_atomically_and_adjust_stock_and_audit(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderItemSwapped')
            ->once()
            ->withArgs(function ($order, $name, $oldLabel, $newLabel, $qty, $oldTotal, $newTotal, $actor) {
                return $order->order_number === 'ORD-2026-91002'
                    && $name === 'B14 Shirt'
                    && str_contains($oldLabel, 'M')
                    && str_contains($newLabel, 'L')
                    && $qty === 1
                    && $actor === 'Dara Seller';
            })
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-91002',
            'client_mutation_id' => 'MUT-SWAP-01',
            'customer_id'        => $this->customer->id,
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
            'options'     => ['Color' => 'Black'],
        ]);
        Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'ABA QR',
            'amount'         => 10.00,
            'status'         => 'completed',
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/items/{$item->id}/swap", [
                'new_variant_id' => $this->variantL->id,
                'quantity'       => 1,
                'new_options'    => ['Color' => 'White'],
                'reason'         => 'Wrong size tapped at POS',
            ]);

        $res->assertStatus(200);
        $this->assertSame($this->variantL->id, $item->fresh()->variant_id);
        $this->assertSame(['Color' => 'White'], $item->fresh()->options);
        $this->assertSame(4, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(3, $this->variantL->fresh()->quantity_on_hand);

        $this->assertDatabaseHas('stock_movements', [
            'variant_id'      => $this->variantM->id,
            'movement_type'   => 'RETURN',
            'quantity_change' => 1,
            'reference_id'    => 'ORD-2026-91002',
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'variant_id'      => $this->variantL->id,
            'movement_type'   => 'SALE',
            'quantity_change' => -1,
            'reference_id'    => 'ORD-2026-91002',
        ]);
        $this->assertSame(1, OrderReturn::where('order_id', $order->id)->count());
    }

    public function test_partial_swap_with_price_difference_and_out_of_stock_guard(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderItemSwapped')->once()->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-91003',
            'client_mutation_id' => 'MUT-SWAP-02',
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
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 20.00,
            'status'         => 'completed',
        ]);

        // Out-of-stock blocked
        $resOos = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/items/{$item->id}/swap", [
                'new_variant_id' => $this->variantOos->id,
                'quantity'       => 1,
                'reason'         => 'Customer exchanged size',
            ]);
        $resOos->assertStatus(422);

        // Partial swap 1 of 2 M ($10) -> XL ($12): new total $22
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/items/{$item->id}/swap", [
                'new_variant_id' => $this->variantXL->id,
                'quantity'       => 1,
                'reason'         => 'Customer exchanged size',
            ]);
        $res->assertStatus(200);
        $this->assertCount(2, $res->json('data.items'));
        $this->assertEquals(22.00, (float) $res->json('data.total_amount'));
        $this->assertEquals(22.00, (float) $payment->fresh()->amount);
        $this->assertEquals(22.00, (float) $this->customer->fresh()->total_spent);
        $this->assertSame(4, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(1, $this->variantXL->fresh()->quantity_on_hand);
    }

    public function test_color_only_swap_does_not_move_stock(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyOrderItemSwapped')->once()->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-91004',
            'client_mutation_id' => 'MUT-SWAP-03',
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
            'options'     => ['Color' => 'Black'],
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/items/{$item->id}/swap", [
                'new_variant_id' => $this->variantM->id,
                'quantity'       => 1,
                'new_options'    => ['Color' => 'White'],
                'reason'         => 'Wrong color option',
            ]);

        $res->assertStatus(200);
        $this->assertSame(['Color' => 'White'], $item->fresh()->options);
        $this->assertSame(3, $this->variantM->fresh()->quantity_on_hand);
        $this->assertSame(0, StockMovement::where('reference_id', 'ORD-2026-91004')->count());
        $this->assertSame(1, OrderReturn::where('order_id', $order->id)->count());
    }
}
