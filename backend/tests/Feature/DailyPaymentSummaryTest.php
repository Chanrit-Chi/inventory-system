<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DailyPaymentSummaryTest extends TestCase
{
    use RefreshDatabase;

    private User $sellerA;
    private User $sellerB;
    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $viewSettlement = Permission::firstOrCreate(
            ['slug' => 'settlements:view'],
            ['name' => 'View Settlements', 'module' => 'settlements']
        );
        $sellerRole = Role::firstOrCreate(['slug' => 'SELLER'], ['name' => 'Seller']);
        $managerRole = Role::firstOrCreate(['slug' => 'MANAGER'], ['name' => 'Manager']);
        $managerRole->permissions()->syncWithoutDetaching([$viewSettlement->id]);

        $this->sellerA = User::create([
            'name'             => 'Seller One',
            'email'            => 's1-pay@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'role_id'          => $sellerRole->id,
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);
        $this->sellerB = User::create([
            'name'             => 'Seller Two',
            'email'            => 's2-pay@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SELLER',
            'role_id'          => $sellerRole->id,
            'is_active'        => true,
            'permission_group' => 'Seller',
        ]);
        $this->manager = User::create([
            'name'             => 'Manager Pay',
            'email'            => 'mgr-pay@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'MANAGER',
            'role_id'          => $managerRole->id,
            'is_active'        => true,
            'permission_group' => 'Manager',
        ]);
    }

    public function test_seller_receives_whole_store_daily_payment_summary_and_team_daily_matches(): void
    {
        $todayKh = Carbon::now('Asia/Phnom_Penh')->toDateString();

        // Order 1 (Seller A, Cash $25)
        $o1 = Order::create([
            'order_number'       => 'ORD-PAY-001',
            'client_mutation_id' => 'MUT-SUM-01',
            'seller_id'          => $this->sellerA->id,
            'user_id'            => $this->sellerA->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 25.00,
            'total_amount'       => 25.00,
        ]);
        Payment::create(['order_id' => $o1->id, 'payment_method' => 'Cash', 'amount' => 25.00, 'status' => 'completed']);

        // Order 2 (Seller B, ABA QR $50)
        $o2 = Order::create([
            'order_number'       => 'ORD-PAY-002',
            'client_mutation_id' => 'MUT-SUM-02',
            'seller_id'          => $this->sellerB->id,
            'user_id'            => $this->sellerB->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 50.00,
            'total_amount'       => 50.00,
        ]);
        Payment::create(['order_id' => $o2->id, 'payment_method' => 'ABA / KHQR', 'amount' => 50.00, 'status' => 'completed']);

        // Order 3 (Seller B, ACLEDA $25)
        $o3 = Order::create([
            'order_number'       => 'ORD-PAY-003',
            'client_mutation_id' => 'MUT-SUM-03',
            'seller_id'          => $this->sellerB->id,
            'user_id'            => $this->sellerB->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 25.00,
            'total_amount'       => 25.00,
        ]);
        Payment::create(['order_id' => $o3->id, 'payment_method' => 'ACLEDA', 'amount' => 25.00, 'status' => 'completed']);

        // Cancelled order must be excluded
        $o4 = Order::create([
            'order_number'       => 'ORD-PAY-004',
            'client_mutation_id' => 'MUT-SUM-04',
            'seller_id'          => $this->sellerA->id,
            'user_id'            => $this->sellerA->id,
            'status'             => 'CANCELLED',
            'payment_status'     => 'CANCELLED',
            'subtotal'           => 99.00,
            'total_amount'       => 99.00,
        ]);
        Payment::create(['order_id' => $o4->id, 'payment_method' => 'Cash', 'amount' => 99.00, 'status' => 'cancelled']);

        // Seller A sees whole store ($100: ABA QR $50, Cash $25, ACLEDA $25)
        $res = $this->actingAs($this->sellerA, 'sanctum')
            ->getJson("/api/v1/orders/daily-payment-summary?date={$todayKh}");
        $res->assertStatus(200);
        $this->assertEquals(100.00, (float) $res->json('data.total_amount'));
        $this->assertSame(3, $res->json('data.total_orders'));
        $methods = collect($res->json('data.methods'))->keyBy('method');
        $this->assertEquals(50.00, (float) $methods->get('ABA QR')['total']);
        $this->assertEquals(25.00, (float) $methods->get('Cash')['total']);
        $this->assertEquals(25.00, (float) $methods->get('ACLEDA')['total']);

        // Manager's team-daily settlement includes matching payment_breakdown
        $teamRes = $this->actingAs($this->manager, 'sanctum')
            ->getJson("/api/v1/seller-settlements/team-daily?date={$todayKh}");
        $teamRes->assertStatus(200);
        $this->assertEquals(100.00, (float) $teamRes->json('data.total_payments_amount'));
        $teamMethods = collect($teamRes->json('data.payment_breakdown'))->keyBy('method');
        $this->assertEquals(50.00, (float) $teamMethods->get('ABA QR')['total']);
        $this->assertEquals(25.00, (float) $teamMethods->get('Cash')['total']);
        $this->assertEquals(25.00, (float) $teamMethods->get('ACLEDA')['total']);
    }
}
