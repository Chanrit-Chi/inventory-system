<?php

namespace Tests\Feature;

use App\Events\LowStockDetected;
use App\Events\OrderPlaced;
use App\Events\OrderStatusChanged;
use App\Models\Attribute;
use App\Models\AttributeValue;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\SalesChannel;
use App\Models\TelegramChat;
use App\Models\User;
use App\Services\AuditLogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class TelegramNotificationWiringTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;
    private User $otherSeller;

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.telegram.bot_token' => 'test-bot-token']);
        Http::fake([
            'https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 1]], 200),
        ]);

        $this->admin = User::create(['name' => 'Branch Admin', 'email' => 'admin@test.local', 'password' => bcrypt('password'), 'role' => 'ADMIN', 'is_active' => true]);
        $this->seller = User::create(['name' => 'Dara', 'email' => 'dara@test.local', 'password' => bcrypt('password'), 'role' => 'SELLER', 'is_active' => true]);
        $this->otherSeller = User::create(['name' => 'Other Seller', 'email' => 'other@test.local', 'password' => bcrypt('password'), 'role' => 'SELLER', 'is_active' => true]);

        TelegramChat::create(['user_id' => $this->admin->id, 'chat_id' => '1001', 'type' => 'private', 'is_active' => true]);
        TelegramChat::create(['user_id' => $this->seller->id, 'chat_id' => '1002', 'type' => 'private', 'is_active' => true]);
        TelegramChat::create(['user_id' => $this->otherSeller->id, 'chat_id' => '1003', 'type' => 'private', 'is_active' => true]);
    }

    public function test_low_stock_event_fires_detailed_telegram_alert(): void
    {
        $product = Product::create([
            'name' => 'Polo Shirt C203',
            'barcode' => 'BX62002',
            'purchase_price' => 5,
            'selling_price' => 12,
            'is_active' => true,
        ]);
        $sizeAttr = Attribute::create(['name' => 'Size', 'is_active' => true]);
        $sizeM = AttributeValue::create(['attribute_id' => $sizeAttr->id, 'value_name' => 'M', 'sort_order' => 20, 'is_active' => true]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'C203-M',
            'quantity_on_hand' => 0,
            'reorder_level' => 5,
            'is_active' => true,
        ]);
        $variant->attributeValues()->attach($sizeM->id);

        LowStockDetected::dispatch($variant, 0, 5);

        Http::assertSent(function ($request) {
            $text = $request->data()['text'] ?? '';
            return str_contains($text, 'Out of Stock Alert')
                && str_contains($text, 'Polo Shirt C203')
                && str_contains($text, 'C203-M')
                && str_contains($text, 'BX62002')
                && str_contains($text, '0 units (Threshold: 5)');
        });
    }

    public function test_completed_order_placed_sends_single_completed_message_no_double_spam(): void
    {
        $channel = SalesChannel::create(['name' => 'Main Store POS', 'code' => 'POS-1', 'type' => 'POS', 'is_active' => true]);
        $product = Product::create(['name' => 'Polo C203', 'purchase_price' => 5, 'selling_price' => 12, 'is_active' => true]);
        $variant = ProductVariant::create(['product_id' => $product->id, 'sku' => 'C203-S', 'quantity_on_hand' => 10, 'is_active' => true]);
        $order = Order::create([
            'order_number' => 'ORD-TEST-001',
            'channel_id' => $channel->id,
            'seller_id' => $this->seller->id,
            'user_id' => $this->seller->id,
            'status' => 'COMPLETED',
            'payment_status' => 'PAID',
            'subtotal' => 24,
            'total_amount' => 24,
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'variant_id' => $variant->id,
            'quantity' => 2,
            'unit_price' => 12,
            'total_price' => 24,
            'options' => ['Color' => 'Black'],
        ]);
        Payment::create(['order_id' => $order->id, 'payment_method' => 'ABA_QR', 'amount' => 24, 'status' => 'completed']);

        OrderPlaced::dispatch($order);

        // Sent to Admin (1001) + matching Seller (1002), NOT otherSeller (1003), and ONLY Completed (not Placed)
        $sent = Http::recorded();
        $this->assertCount(2, $sent);
        $chatIds = collect($sent)->map(fn ($pair) => $pair[0]->data()['chat_id'])->sort()->values()->all();
        $this->assertSame(['1001', '1002'], $chatIds);

        $text = $sent[0][0]->data()['text'];
        $this->assertStringContainsString('Order #ORD-TEST-001 Completed', $text);
        $this->assertStringNotContainsString('New Order #', $text);
        $this->assertStringContainsString('C203-S', $text);
        $this->assertStringContainsString('Color: Black', $text);
        $this->assertStringContainsString('Dara', $text);
        $this->assertStringContainsString('ABA QR', $text);
    }

    public function test_pending_order_placed_and_status_changed_send_detailed_messages(): void
    {
        $customer = Customer::create(['name' => 'Sokha Chan', 'phone' => '012345678']);
        $order = Order::create([
            'order_number' => 'ORD-PEND-002',
            'customer_id' => $customer->id,
            'seller_id' => $this->seller->id,
            'status' => 'PENDING',
            'subtotal' => 35.50,
            'total_amount' => 35.50,
        ]);

        OrderPlaced::dispatch($order);
        Http::assertSent(fn ($req) => $req->data()['chat_id'] === '1001' && str_contains($req->data()['text'], 'New Order #ORD-PEND-002 Placed'));

        $order->status = 'CANCELLED';
        $order->save();
        OrderStatusChanged::dispatch($order, 'PENDING', 'CANCELLED');

        Http::assertSent(fn ($req) => $req->data()['chat_id'] === '1002' && str_contains($req->data()['text'], 'PENDING → <b>CANCELLED</b>'));
    }

    public function test_security_event_alerts_admins_only_and_ignores_routine_logs(): void
    {
        $auditService = app(AuditLogService::class);

        $auditService->log('AUTH', 'tok-1', 'LOGIN', 'AUTH', 'Dara', 'Dara', 'SELLER', 'Logged in');
        Http::assertNothingSent();

        $auditService->log('USER', $this->seller->id, 'ROLE_CHANGED', 'USERS', 'Dara', 'Super Admin', 'SUPER_ADMIN', 'Changed role from SELLER to MANAGER');

        $sent = Http::recorded();
        $this->assertCount(1, $sent);
        $this->assertSame('1001', $sent[0][0]->data()['chat_id']);
        $this->assertStringContainsString('Security Event: Role Changed', $sent[0][0]->data()['text']);
        $this->assertStringContainsString('Changed role from SELLER to MANAGER', $sent[0][0]->data()['text']);
    }
}
