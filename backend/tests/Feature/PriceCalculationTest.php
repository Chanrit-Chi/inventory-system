<?php

namespace Tests\Feature;

use App\Models\PriceCalculation;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PriceCalculationTest extends TestCase
{
    use DatabaseMigrations;

    private User $superAdmin;
    private User $admin;
    private User $manager;
    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::getDriverName() === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = ON;');
        }

        $this->superAdmin = User::create([
            'name'      => 'Super Admin',
            'email'     => 'superadmin.calc@pos.test',
            'password'  => Hash::make('Password123!'),
            'role'      => 'SUPER_ADMIN',
            'is_active' => true,
        ]);

        $this->admin = User::create([
            'name'      => 'Store Admin',
            'email'     => 'admin.calc@pos.test',
            'password'  => Hash::make('Password123!'),
            'role'      => 'ADMIN',
            'is_active' => true,
        ]);

        $this->manager = User::create([
            'name'      => 'Floor Manager',
            'email'     => 'manager.calc@pos.test',
            'password'  => Hash::make('Password123!'),
            'role'      => 'MANAGER',
            'is_active' => true,
        ]);

        $this->seller = User::create([
            'name'      => 'Cashier Seller',
            'email'     => 'seller.calc@pos.test',
            'password'  => Hash::make('Password123!'),
            'role'      => 'SELLER',
            'is_active' => true,
        ]);
    }

    public function test_stores_and_calculates_exact_workbook_formula_for_d26(): void
    {
        $payload = [
            'style_code'          => 'd26',
            'product_name'        => 'ខោជើងស្ទើរប៉ាត់',
            'order_price_cny'     => 33.12,
            'exchange_rate'       => 6.52,
            'import_delivery_usd' => 0.20,
            'margin_percent'      => 90,
            'marketing_cost_usd'  => 0.30,
            'local_delivery_usd'  => 0.70,
            'staffing_cost_usd'   => 0.32,
            'final_price_1'       => 11.00,
            'final_price_2'       => 21.50,
            'final_price_3'       => 32.00,
        ];

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/price-calculations', $payload);

        $response->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.style_code', 'd26')
            ->assertJsonPath('data.order_price_usd', 5.08)
            ->assertJsonPath('data.margin_price_usd', 9.66)
            ->assertJsonPath('data.calculated_sell_price', 10.66)
            ->assertJsonPath('data.total_cost_usd', 5.9)
            ->assertJsonPath('data.net_profit_usd', 5.1)
            ->assertJsonPath('data.final_price_1', 11);
    }

    public function test_calculates_exact_margin_without_ieee754_over_roundup(): void
    {
        // DWZ225605: 54.28 / 6.58 = 8.24924..., * 2 = 16.49848 -> 16.50, sell = 17.50
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/price-calculations', [
                'style_code'          => 'DWZ225605',
                'order_price_cny'     => 54.28,
                'exchange_rate'       => 6.58,
                'import_delivery_usd' => 0.20,
                'margin_percent'      => 100,
                'marketing_cost_usd'  => 0.30,
                'local_delivery_usd'  => 0.70,
                'staffing_cost_usd'   => 0.32,
            ]);

        $response->assertCreated()
            ->assertJsonPath('data.order_price_usd', 8.25)
            ->assertJsonPath('data.margin_price_usd', 16.5)
            ->assertJsonPath('data.calculated_sell_price', 17.5)
            ->assertJsonPath('data.total_cost_usd', 9.07);
    }

    public function test_admin_can_list_search_update_and_delete_price_calculations(): void
    {
        $first = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/price-calculations', [
                'style_code'          => 'd27',
                'product_name'        => 'Long Sleeve Top',
                'order_price_cny'     => 27.14,
                'exchange_rate'       => 6.52,
                'import_delivery_usd' => 0.20,
                'margin_percent'      => 90,
                'marketing_cost_usd'  => 0.30,
                'local_delivery_usd'  => 0.70,
                'staffing_cost_usd'   => 0.32,
            ])->assertCreated();

        $id = $first->json('data.id');

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/price-calculations', [
                'style_code'          => 'K122',
                'product_name'        => 'Summer Dress',
                'order_price_cny'     => 40.00,
                'exchange_rate'       => 6.52,
                'import_delivery_usd' => 0.20,
                'margin_percent'      => 90,
                'marketing_cost_usd'  => 0.30,
                'local_delivery_usd'  => 0.70,
                'staffing_cost_usd'   => 0.32,
            ])->assertCreated();

        $list = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/price-calculations?search=d27')
            ->assertOk();

        $this->assertCount(1, $list->json('data'));
        $this->assertEquals('d27', $list->json('data.0.style_code'));

        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/price-calculations/{$id}", [
                'style_code'          => 'd27',
                'product_name'        => 'Long Sleeve Top',
                'order_price_cny'     => 27.14,
                'exchange_rate'       => 6.52,
                'import_delivery_usd' => 0.20,
                'margin_percent'      => 100,
                'marketing_cost_usd'  => 0.30,
                'local_delivery_usd'  => 0.70,
                'staffing_cost_usd'   => 0.32,
                'final_price_1'       => 10.00,
            ])
            ->assertOk()
            ->assertJsonPath('data.margin_percent', 100)
            ->assertJsonPath('data.final_price_1', 10);

        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/v1/price-calculations/{$id}")
            ->assertOk();

        $this->assertDatabaseMissing('price_calculations', ['id' => $id]);
    }

    public function test_manager_and_seller_are_forbidden_from_price_calculator_endpoints(): void
    {
        $existing = PriceCalculation::create([
            'style_code'            => 'REF-1',
            'order_price_cny'       => 30,
            'exchange_rate'         => 6.52,
            'order_price_usd'       => 4.60,
            'import_delivery_usd'   => 0.20,
            'margin_percent'        => 90,
            'margin_price_usd'      => 8.75,
            'marketing_cost_usd'    => 0.30,
            'local_delivery_usd'    => 0.70,
            'staffing_cost_usd'     => 0.32,
            'calculated_sell_price' => 9.75,
            'total_cost_usd'        => 5.42,
            'net_profit_usd'        => 4.33,
            'net_profit_margin_pct' => 44.4,
            'created_by'            => $this->admin->id,
        ]);

        $payload = [
            'order_price_cny'     => 33.12,
            'exchange_rate'       => 6.52,
            'import_delivery_usd' => 0.20,
            'margin_percent'      => 90,
            'marketing_cost_usd'  => 0.30,
            'local_delivery_usd'  => 0.70,
            'staffing_cost_usd'   => 0.32,
        ];

        foreach ([$this->manager, $this->seller] as $restrictedUser) {
            $this->actingAs($restrictedUser, 'sanctum')
                ->getJson('/api/v1/price-calculations')
                ->assertForbidden();

            $this->actingAs($restrictedUser, 'sanctum')
                ->postJson('/api/v1/price-calculations', $payload)
                ->assertForbidden();

            $this->actingAs($restrictedUser, 'sanctum')
                ->putJson("/api/v1/price-calculations/{$existing->id}", $payload)
                ->assertForbidden();

            $this->actingAs($restrictedUser, 'sanctum')
                ->deleteJson("/api/v1/price-calculations/{$existing->id}")
                ->assertForbidden();
        }
    }
}
