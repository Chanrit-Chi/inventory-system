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

class PartialCancelOrderTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;
    private ProductVariant $variantA;
    private ProductVariant $variantB;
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
        $sellerRole = Role::firstOrCreate(
            ['slug' => 'SELLER'],
            ['name' => 'Seller']
        );
        $sellerRole->permissions()->syncWithoutDetaching([$cancelPerm->id]);

        $this->seller = User::create([
            'name'             => 'Dara Seller',
            'email'            => 'dara-partial@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'role_id'          => $sellerRole->id,
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);

        $cat = ProductCategory::create(['name' => 'Apparel', 'code' => 'APP']);
        $prod = Product::create([
            'name'           => 'D22 Shorts',
            'sku'            => 'D22',
            'barcode'        => 'D22',
            'category_id'    => $cat->id,
            'purchase_price' => 5.00,
            'selling_price'  => 11.00,
            'is_active'      => true,
        ]);

        $this->variantA = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'M',
            'sku'              => 'D22-M',
            'cost_price'       => 5.00,
            'selling_price'    => 11.00,
            'quantity_on_hand' => 4,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);
        $this->variantB = ProductVariant::create([
            'product_id'       => $prod->id,
            'name'             => 'L',
            'sku'              => 'D22-L',
            'cost_price'       => 5.00,
            'selling_price'    => 11.00,
            'quantity_on_hand' => 5,
            'reorder_level'    => 2,
            'is_active'        => true,
        ]);

        $this->customer = Customer::create([
            'name'            => 'Srey Nich',
            'phone'           => '012345678',
            'total_purchased' => 1,
            'total_spent'     => 21.50,
        ]);
    }

    public function test_seller_can_partially_cancel_bundle_order_and_remove_discount(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyPartialOrderCancelled')
            ->once()
            ->withArgs(function (
                $order, $items, $oldTotal, $newTotal, $refundTotal, $discBefore, $discAfter, $delivRefunded, $actorName, $reason
            ) {
                return $order->order_number === 'ORD-2026-90001'
                    && count($items) === 1
                    && $items[0]['sku'] === 'D22-M'
                    && abs($oldTotal - 21.50) < 0.01
                    && abs($newTotal - 12.50) < 0.01
                    && abs($refundTotal - 9.00) < 0.01
                    && abs($discBefore - 2.00) < 0.01
                    && abs($discAfter - 0.00) < 0.01
                    && abs($delivRefunded - 0.00) < 0.01
                    && $actorName === 'Dara Seller'
                    && $reason === 'Customer rejected on delivery';
            })
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-90001',
            'client_mutation_id' => 'MUT-PARTIAL-01',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 22.00,
            'discount'           => 2.00, // 2 for $20 bundle promo
            'delivery_cost'      => 1.50,
            'total_amount'       => 21.50,
        ]);

        $itemA = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantA->product_id,
            'variant_id'  => $this->variantA->id,
            'quantity'    => 1,
            'unit_price'  => 11.00,
            'total_price' => 11.00,
        ]);
        OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantB->product_id,
            'variant_id'  => $this->variantB->id,
            'quantity'    => 1,
            'unit_price'  => 11.00,
            'total_price' => 11.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'Cash',
            'amount'         => 21.50,
            'status'         => 'completed',
        ]);

        // Cancel D22-M (1 of 1), REMOVE bundle discount so kept item is full price $11 + $1.50 delivery = $12.50
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/partial-cancel", [
                'items'           => [['order_item_id' => $itemA->id, 'quantity' => 1]],
                'discount_mode'   => 'remove',
                'refund_delivery' => false,
                'reason'          => 'Customer rejected on delivery',
            ]);

        $res->assertStatus(200);
        $this->assertSame('COMPLETED', $res->json('data.status'));
        $this->assertEquals(11.00, (float) $res->json('data.subtotal'));
        $this->assertEquals(0.00, (float) $res->json('data.discount'));
        $this->assertEquals(1.50, (float) $res->json('data.delivery_cost'));
        $this->assertEquals(12.50, (float) $res->json('data.total_amount'));
        $this->assertCount(1, $res->json('data.items'));
        $this->assertCount(1, $res->json('data.returns'));

        // Stock restored for D22-M only (+1 -> 5)
        $this->assertSame(5, $this->variantA->fresh()->quantity_on_hand);
        $this->assertSame(5, $this->variantB->fresh()->quantity_on_hand);
        $this->assertDatabaseHas('stock_movements', [
            'variant_id'      => $this->variantA->id,
            'movement_type'   => 'RETURN',
            'quantity_change' => 1,
            'reference_id'    => 'ORD-2026-90001',
        ]);

        // Payment updated & customer spend reduced by $9.00 (still 1 purchased order)
        $this->assertEquals(12.50, (float) $payment->fresh()->amount);
        $this->assertSame(1, $this->customer->fresh()->total_purchased);
        $this->assertEquals(12.50, (float) $this->customer->fresh()->total_spent);

        // Return audit record preserved even though order_item was deleted
        $this->assertDatabaseMissing('order_items', ['id' => $itemA->id]);
        $this->assertDatabaseHas('order_returns', [
            'order_id'          => $order->id,
            'sku'               => 'D22-M',
            'quantity_returned' => 1,
            'reason'            => 'Customer rejected on delivery',
            'cancelled_by'      => $this->seller->id,
        ]);
    }

    public function test_prorate_and_full_cancel_when_all_items_selected(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyPartialOrderCancelled')->never();
        $mockTelegram->shouldReceive('notifyOrderStatusChanged')->zeroOrMoreTimes()->andReturn(['sent' => 0, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-90002',
            'client_mutation_id' => 'MUT-PARTIAL-02',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 22.00,
            'discount'           => 2.00,
            'delivery_cost'      => 1.50,
            'total_amount'       => 21.50,
        ]);
        $itemA = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantA->product_id,
            'variant_id'  => $this->variantA->id,
            'quantity'    => 2,
            'unit_price'  => 11.00,
            'total_price' => 22.00,
        ]);

        // Return 2 of 2 -> transitions full order to CANCELLED
        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/partial-cancel", [
                'items'         => [['order_item_id' => $itemA->id, 'quantity' => 2]],
                'discount_mode' => 'prorate',
                'reason'        => 'Customer changed mind',
            ]);

        $res->assertStatus(200);
        $this->assertSame('CANCELLED', $res->json('data.status'));
        $this->assertSame('CANCELLED', $res->json('data.payment_status'));
        $this->assertSame(6, $this->variantA->fresh()->quantity_on_hand);
        $this->assertSame(0, $this->customer->fresh()->total_purchased);
        $this->assertEquals(0.00, (float) $this->customer->fresh()->total_spent);
        $this->assertSame(1, OrderReturn::where('order_id', $order->id)->count());
    }

    public function test_seller_can_update_and_remove_discount_directly_on_order(): void
    {
        $order = Order::create([
            'order_number'       => 'ORD-2026-90003',
            'client_mutation_id' => 'MUT-DISC-01',
            'customer_id'        => $this->customer->id,
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 22.00,
            'tax_rate'           => 0.00,
            'tax_amount'         => 0.00,
            'discount'           => 2.00,
            'discount_amount'    => 2.00,
            'delivery_cost'      => 1.50,
            'total_amount'       => 21.50,
        ]);
        OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantA->product_id,
            'variant_id'  => $this->variantA->id,
            'quantity'    => 2,
            'unit_price'  => 11.00,
            'total_price' => 22.00,
        ]);
        $payment = Payment::create([
            'order_id'       => $order->id,
            'payment_method' => 'ABA QR',
            'amount'         => 21.50,
            'status'         => 'completed',
        ]);

        // Update discount to $5.00 -> total becomes $22 - $5 + $1.50 = $18.50
        $res = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'discount' => 5.00,
            ]);

        $res->assertStatus(200);
        $this->assertEquals(5.00, (float) $res->json('data.discount'));
        $this->assertEquals(5.00, (float) $res->json('data.discount_amount'));
        $this->assertEquals(18.50, (float) $res->json('data.total_amount'));
        $this->assertEquals(18.50, (float) $payment->fresh()->amount);
        $this->assertEquals(18.50, (float) $this->customer->fresh()->total_spent);

        // Remove discount ($0) -> total becomes $23.50
        $resRemove = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'discount' => 0,
            ]);

        $resRemove->assertStatus(200);
        $this->assertEquals(0.00, (float) $resRemove->json('data.discount'));
        $this->assertEquals(0.00, (float) $resRemove->json('data.discount_amount'));
        $this->assertEquals(23.50, (float) $resRemove->json('data.total_amount'));
        $this->assertEquals(23.50, (float) $payment->fresh()->amount);
        $this->assertEquals(23.50, (float) $this->customer->fresh()->total_spent);

        // Reject discount exceeding subtotal
        $resInvalid = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'discount' => 99.00,
            ]);
        $resInvalid->assertStatus(422);
    }

    public function test_cannot_edit_discount_on_cancelled_order(): void
    {
        $order = Order::create([
            'order_number'       => 'ORD-2026-90004',
            'client_mutation_id' => 'MUT-DISC-02',
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'CANCELLED',
            'payment_status'     => 'CANCELLED',
            'subtotal'           => 22.00,
            'discount'           => 0.00,
            'total_amount'       => 22.00,
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->patchJson("/api/v1/orders/{$order->id}", [
                'discount' => 2.00,
            ]);

        $res->assertStatus(422);
    }

    public function test_partial_cancel_uses_legacy_discount_amount_fallback(): void
    {
        $mockTelegram = Mockery::mock(TelegramNotificationService::class);
        $mockTelegram->shouldReceive('notifyPartialOrderCancelled')
            ->once()
            ->withArgs(function (
                $order, $items, $oldTotal, $newTotal, $refundTotal, $discBefore, $discAfter
            ) {
                return abs($discBefore - 4.00) < 0.01 && abs($discAfter - 2.00) < 0.01;
            })
            ->andReturn(['sent' => 1, 'failed' => 0]);
        $this->app->instance(TelegramNotificationService::class, $mockTelegram);

        $order = Order::create([
            'order_number'       => 'ORD-2026-90005',
            'client_mutation_id' => 'MUT-DISC-03',
            'seller_id'          => $this->seller->id,
            'user_id'            => $this->seller->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 22.00,
            'discount'           => 0.00,
            'discount_amount'    => 4.00,
            'total_amount'       => 18.00,
        ]);
        $itemA = OrderItem::create([
            'order_id'    => $order->id,
            'product_id'  => $this->variantA->product_id,
            'variant_id'  => $this->variantA->id,
            'quantity'    => 2,
            'unit_price'  => 11.00,
            'total_price' => 22.00,
        ]);

        $res = $this->actingAs($this->seller, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/partial-cancel", [
                'items'         => [['order_item_id' => $itemA->id, 'quantity' => 1]],
                'discount_mode' => 'prorate',
                'reason'        => 'Customer changed mind',
            ]);

        $res->assertStatus(200);
        $this->assertEquals(2.00, (float) $res->json('data.discount'));
        $this->assertEquals(2.00, (float) $res->json('data.discount_amount'));
        $this->assertEquals(9.00, (float) $res->json('data.total_amount'));
    }
}
