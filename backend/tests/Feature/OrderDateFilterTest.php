<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class OrderDateFilterTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        if (!Schema::hasTable('personal_access_tokens')) {
            $this->artisan('migrate', ['--path' => 'vendor/laravel/sanctum/database/migrations']);
        }

        $role = Role::firstOrCreate(['slug' => 'SUPER_ADMIN'], ['name' => 'Super Admin']);
        $this->admin = User::create([
            'name'             => 'Admin Tester',
            'email'            => 'admin-date@inventory.local',
            'password'         => Hash::make('Secret123!'),
            'role'             => 'SUPER_ADMIN',
            'role_id'          => $role->id,
            'is_active'        => true,
            'permission_group' => 'Super Admin',
        ]);
    }

    public function test_orders_date_filter_uses_cambodia_timezone_and_scopes_kpis(): void
    {
        // Order A: 2026-12-31 01:00 AM Phnom Penh = 2026-12-30 18:00 UTC (must appear on Dec 31, NOT Dec 30!)
        $orderEarlyKh = Order::create([
            'order_number'       => 'ORD-TZ-01',
            'client_mutation_id' => 'MUT-TZ-01',
            'user_id'            => $this->admin->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 25.00,
            'total_amount'       => 25.00,
        ]);
        Order::where('id', $orderEarlyKh->id)->update([
            'created_at' => Carbon::create(2026, 12, 30, 18, 0, 0, 'UTC'),
        ]);
        Payment::create([
            'order_id'       => $orderEarlyKh->id,
            'payment_method' => 'Cash',
            'amount'         => 25.00,
            'status'         => 'completed',
        ]);

        // Order B: 2026-12-31 10:00 AM Phnom Penh (PENDING)
        $orderPendingKh = Order::create([
            'order_number'       => 'ORD-TZ-02',
            'client_mutation_id' => 'MUT-TZ-02',
            'user_id'            => $this->admin->id,
            'status'             => 'PENDING',
            'payment_status'     => 'PENDING',
            'subtotal'           => 15.00,
            'total_amount'       => 15.00,
        ]);
        Order::where('id', $orderPendingKh->id)->update([
            'created_at' => Carbon::create(2026, 12, 31, 3, 0, 0, 'UTC'),
        ]);
        Payment::create([
            'order_id'       => $orderPendingKh->id,
            'payment_method' => 'ABA QR',
            'amount'         => 15.00,
            'status'         => 'pending',
        ]);

        // Order C: 2026-12-30 10:00 AM Phnom Penh (yesterday)
        $orderYesterday = Order::create([
            'order_number'       => 'ORD-TZ-03',
            'client_mutation_id' => 'MUT-TZ-03',
            'user_id'            => $this->admin->id,
            'status'             => 'COMPLETED',
            'payment_status'     => 'PAID',
            'subtotal'           => 100.00,
            'total_amount'       => 100.00,
        ]);
        Order::where('id', $orderYesterday->id)->update([
            'created_at' => Carbon::create(2026, 12, 30, 3, 0, 0, 'UTC'),
        ]);
        Payment::create([
            'order_id'       => $orderYesterday->id,
            'payment_method' => 'Cash',
            'amount'         => 100.00,
            'status'         => 'completed',
        ]);

        // Filter Dec 31 (Cambodia): includes A ($25 COMPLETED) + B ($15 PENDING) = $40 gross
        $resDec31 = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/orders?date_from=2026-12-31&date_to=2026-12-31');

        $resDec31->assertStatus(200);
        $ids31 = collect($resDec31->json('data'))->pluck('order_number')->all();
        $this->assertContains('ORD-TZ-01', $ids31);
        $this->assertContains('ORD-TZ-02', $ids31);
        $this->assertNotContains('ORD-TZ-03', $ids31);
        $this->assertEquals(40.00, (float) $resDec31->json('meta.gross_sales'));
        $this->assertSame(1, (int) $resDec31->json('meta.completed_orders'));
        $this->assertSame(1, (int) $resDec31->json('meta.pending_orders'));

        // Filtering by status=COMPLETED keeps date-scoped pending_orders accurate!
        $resCompletedOnly = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/orders?date_from=2026-12-31&date_to=2026-12-31&status=COMPLETED');
        $resCompletedOnly->assertStatus(200);
        $this->assertSame(1, (int) $resCompletedOnly->json('meta.total'));
        $this->assertEquals(40.00, (float) $resCompletedOnly->json('meta.gross_sales'));
        $this->assertSame(1, (int) $resCompletedOnly->json('meta.pending_orders'));

        // Filter Dec 30 (Cambodia): ONLY C ($100) — does NOT leak early Dec 31 order!
        $resDec30 = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/orders?date_from=2026-12-30&date_to=2026-12-30');
        $resDec30->assertStatus(200);
        $this->assertSame(['ORD-TZ-03'], collect($resDec30->json('data'))->pluck('order_number')->all());
        $this->assertEquals(100.00, (float) $resDec30->json('meta.gross_sales'));

        // daily-payment-summary matches Dec 31 ($40) AND supports all_time=1 ($140)
        $sumDec31 = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/orders/daily-payment-summary?date_from=2026-12-31&date_to=2026-12-31');
        $sumDec31->assertStatus(200);
        $this->assertEquals(40.00, (float) $sumDec31->json('data.total_amount'));

        $sumAll = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/orders/daily-payment-summary?all_time=1');
        $sumAll->assertStatus(200);
        $this->assertEquals(140.00, (float) $sumAll->json('data.total_amount'));
        $this->assertSame(3, (int) $sumAll->json('data.total_orders'));

        // Report analytics matches Cambodia timezone: Dec 31 COMPLETED = $25 (ORD-TZ-01); Dec 30 = $100 (ORD-TZ-03)
        $rep31 = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/reports/analytics?period=custom&date_from=2026-12-31&date_to=2026-12-31');
        $rep31->assertStatus(200);
        $this->assertEquals(25.00, (float) $rep31->json('data.revenue'));
        $this->assertSame(1, (int) $rep31->json('data.ordersCount'));

        $rep30 = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/reports/analytics?period=custom&date_from=2026-12-30&date_to=2026-12-30');
        $rep30->assertStatus(200);
        $this->assertEquals(100.00, (float) $rep30->json('data.revenue'));
        $this->assertSame(1, (int) $rep30->json('data.ordersCount'));
    }
}
