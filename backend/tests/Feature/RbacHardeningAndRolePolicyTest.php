<?php

namespace Tests\Feature;

use App\Models\Invoice;
use App\Models\Order;
use App\Models\Payroll;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\ProductVariant;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\User;
use App\Models\UserSalary;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class RbacHardeningAndRolePolicyTest extends TestCase
{
    use DatabaseMigrations;

    private User $superAdmin;
    private User $admin;
    private User $manager;
    private User $seller;
    private User $secondSeller;
    private Role $managerRole;
    private Role $sellerRole;
    private Product $product;
    private ProductVariant $variant;
    private ProductCategory $category;
    private Order $order;
    private Invoice $invoice;
    private Quotation $quotation;
    private Payroll $payroll;

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::getDriverName() === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = ON;');
        }

        $this->seed(DatabaseSeeder::class);

        $this->superAdmin = User::where('email', 'admin@inventory.local')->firstOrFail();
        $this->admin = User::where('email', 'branch@inventory.local')->firstOrFail();
        $this->manager = User::where('email', 'manager@inventory.local')->firstOrFail();
        $this->seller = User::where('email', 'cashier1@inventory.local')->firstOrFail();
        $this->secondSeller = User::create([
            'name'      => 'Second Seller',
            'email'     => 'seller2@inventory.local',
            'password'  => bcrypt('Password123!'),
            'role'      => 'SELLER',
            'is_active' => true,
        ]);

        UserSalary::create([
            'user_id'        => $this->seller->id,
            'base_salary'    => 350.00,
            'effective_from' => '2026-01-01',
            'reason'         => 'Initial Package',
            'created_by'     => $this->admin->id,
        ]);

        $this->managerRole = Role::where('slug', 'MANAGER')->firstOrFail();
        $this->sellerRole = Role::where('slug', 'SELLER')->firstOrFail();
        $this->product = Product::with('variants')->firstOrFail();
        $this->variant = $this->product->variants->firstOrFail();
        $this->category = ProductCategory::firstOrFail();
        $this->order = Order::firstOrFail();
        $this->invoice = Invoice::firstOrFail();
        $this->quotation = Quotation::firstOrFail();

        $this->payroll = Payroll::create([
            'user_id'                      => $this->seller->id,
            'period_month'                 => 11,
            'period_year'                  => 2026,
            'base_salary'                  => 350.00,
            'working_days'                 => 26,
            'incentive_amount'             => 10.00,
            'thirteenth_month_contribution'=> 29.17,
            'total_net_pay'                => 360.00,
            'status'                       => 'DRAFT',
        ]);
    }

    public function test_reverse_wildcard_bug_is_fixed_for_seller(): void
    {
        $this->actingAs($this->seller, 'sanctum');

        $this->postJson('/api/v1/products', [
            'category_id'    => $this->category->id,
            'name'           => 'Unauthorized Product',
            'purchase_price' => 5,
            'selling_price'  => 10,
        ])->assertStatus(403);

        $this->deleteJson("/api/v1/products/{$this->product->id}")->assertStatus(403);

        $this->postJson('/api/v1/inventory/adjust', [
            'variant_id'   => $this->variant->id,
            'new_quantity' => 999,
            'reason'       => 'Audit',
        ])->assertStatus(403);

        $this->postJson('/api/v1/inventory/restock', [
            'items' => [['product_variant_id' => $this->variant->id, 'quantity' => 5, 'cost_price' => 5]],
        ])->assertStatus(403);

        $this->postJson('/api/v1/expenses', [
            'title' => 'Fake Expense',
            'amount' => 100,
            'category' => 'Other',
        ])->assertStatus(403);

        $this->postJson('/api/v1/bank-accounts', [
            'bank_name' => 'Test Bank',
            'account_name' => 'Test',
            'account_number' => '12345',
        ])->assertStatus(403);

        $this->postJson('/api/v1/settings/branding', ['store_name' => 'Hacked'])->assertStatus(403);

        $this->deleteJson("/api/v1/invoices/{$this->invoice->id}")->assertStatus(403);
        $this->deleteJson("/api/v1/quotations/{$this->quotation->id}")->assertStatus(403);

        $this->getJson('/api/v1/reports/analytics')->assertStatus(403);
        $this->getJson('/api/v1/reports/inventory')->assertStatus(403);
        $this->getJson('/api/v1/dashboard/summary')->assertStatus(403);
        $this->getJson('/api/v1/dashboard/staff-performance')->assertStatus(403);
        $this->getJson('/api/v1/seller-settlements/team-daily')->assertStatus(403);
    }

    public function test_seller_allowed_flows_with_cost_redaction_and_order_reassignment(): void
    {
        $this->actingAs($this->seller, 'sanctum');

        $productsRes = $this->getJson('/api/v1/products')->assertStatus(200);
        $firstProduct = $productsRes->json('data.0');
        $this->assertNotNull($firstProduct);
        $this->assertNull($firstProduct['purchase_price']);
        if (!empty($firstProduct['variants'])) {
            $this->assertNull($firstProduct['variants'][0]['cost_price']);
        }

        $variantsRes = $this->getJson('/api/v1/variants')->assertStatus(200);
        $firstVariant = $variantsRes->json('data.0');
        $this->assertNotNull($firstVariant);
        $this->assertNull($firstVariant['cost_price']);

        $this->getJson('/api/v1/categories')->assertStatus(200);
        $this->getJson('/api/v1/attributes')->assertStatus(200);

        $this->postJson('/api/v1/seller-settlements/reassign-order', [
            'order_id'      => $this->order->id,
            'new_seller_id' => $this->secondSeller->id,
            'reason'        => 'Colleague assisted customer',
        ])->assertStatus(403);

        $this->patchJson("/api/v1/orders/{$this->order->id}", [
            'seller_id' => $this->secondSeller->id,
        ])->assertStatus(403);

        $admin = \App\Models\User::where('role', 'ADMIN')->first() ?? \App\Models\User::where('role', 'SUPER_ADMIN')->first();
        if ($admin) {
            $this->actingAs($admin, 'sanctum')
                ->patchJson("/api/v1/orders/{$this->order->id}", [
                    'seller_id' => $this->secondSeller->id,
                ])->assertStatus(200);
        }
    }

    public function test_manager_can_view_staff_without_salaries_and_manage_only_sellers(): void
    {
        $this->actingAs($this->manager, 'sanctum');

        $indexRes = $this->getJson('/api/v1/users')->assertStatus(200);
        $sellerEntry = collect($indexRes->json('data'))->firstWhere('id', $this->seller->id);
        $this->assertNotNull($sellerEntry);
        $this->assertNull($sellerEntry['base_salary']);
        $this->assertNull($sellerEntry['salary_reason']);
        $this->assertArrayNotHasKey('total_net_paid', $sellerEntry['stats']);

        $showRes = $this->getJson("/api/v1/users/{$this->seller->id}")->assertStatus(200);
        $this->assertNull($showRes->json('data.base_salary'));
        $this->assertNull($showRes->json('data.salary_reason'));
        $this->assertArrayNotHasKey('total_net_paid', $showRes->json('data.stats'));

        // Performance & incentives allowed, salary endpoints blocked
        $this->getJson("/api/v1/users/{$this->seller->id}/performance")->assertStatus(200);
        $this->getJson("/api/v1/users/{$this->seller->id}/incentives")->assertStatus(200);
        $this->getJson("/api/v1/users/{$this->seller->id}/salary")->assertStatus(403);
        $this->getJson("/api/v1/users/{$this->seller->id}/salary-history")->assertStatus(403);

        // Manager can create a SELLER without salary
        $created = $this->postJson('/api/v1/users', [
            'name'     => 'Floor Associate',
            'email'    => 'floor.assoc@inventory.local',
            'password' => 'Pass123456!',
            'role'     => 'SELLER',
        ])->assertStatus(201);
        $createdId = $created->json('data.id');
        $this->assertNull($created->json('data.base_salary'));

        // Manager cannot create SELLER with salary, or create MANAGER/ADMIN/SUPER_ADMIN
        $this->postJson('/api/v1/users', [
            'name'        => 'Paid Seller',
            'email'       => 'paid.seller@inventory.local',
            'password'    => 'Pass123456!',
            'role'        => 'SELLER',
            'base_salary' => 400,
        ])->assertStatus(403);

        $this->postJson('/api/v1/users', [
            'name'     => 'Peer Manager',
            'email'    => 'peer.mgr@inventory.local',
            'password' => 'Pass123456!',
            'role'     => 'MANAGER',
        ])->assertStatus(403);

        $this->postJson('/api/v1/users', [
            'name'     => 'Peer Admin',
            'email'    => 'peer.admin@inventory.local',
            'password' => 'Pass123456!',
            'role'     => 'ADMIN',
        ])->assertStatus(403);

        // Manager can update/toggle/delete SELLER, blocked from setting salary or promoting
        $this->patchJson("/api/v1/users/{$createdId}", ['name' => 'Updated Associate'])->assertStatus(200);
        $this->patchJson("/api/v1/users/{$createdId}", ['role' => 'ADMIN'])->assertStatus(403);
        $this->patchJson("/api/v1/users/{$createdId}", ['base_salary' => 500])->assertStatus(403);
        $this->patchJson("/api/v1/users/{$createdId}/status", ['is_active' => false])->assertStatus(200);
        $this->deleteJson("/api/v1/users/{$createdId}")->assertStatus(200);

        // Manager cannot mutate ADMIN or SUPER_ADMIN
        $this->patchJson("/api/v1/users/{$this->admin->id}", ['name' => 'Nope'])->assertStatus(403);
        $this->patchJson("/api/v1/users/{$this->admin->id}/status", ['is_active' => false])->assertStatus(403);
        $this->deleteJson("/api/v1/users/{$this->admin->id}")->assertStatus(403);
    }

    public function test_manager_products_and_payroll_boundaries(): void
    {
        $this->actingAs($this->manager, 'sanctum');

        // Products: read + create + update allowed (with cost visible); delete blocked
        $listRes = $this->getJson('/api/v1/products')->assertStatus(200);
        $this->assertNotNull($listRes->json('data.0.purchase_price'));

        $createRes = $this->postJson('/api/v1/products', [
            'category_id'    => $this->category->id,
            'name'           => 'Manager Product',
            'purchase_price' => 12.00,
            'selling_price'  => 25.00,
        ])->assertStatus(201);
        $prodId = $createRes->json('data.id');

        $this->patchJson("/api/v1/products/{$prodId}", ['name' => 'Manager Product Updated'])->assertStatus(200);
        $this->deleteJson("/api/v1/products/{$prodId}")->assertStatus(403);

        // Payroll: read allowed; all mutations blocked
        $this->getJson('/api/v1/payrolls')->assertStatus(200);
        $this->getJson('/api/v1/payrolls/reserves')->assertStatus(200);

        $this->postJson('/api/v1/payrolls/generate', [
            'user_id' => $this->seller->id,
            'month'   => 12,
            'year'    => 2026,
        ])->assertStatus(403);

        $this->patchJson("/api/v1/payrolls/{$this->payroll->id}", ['status' => 'FINALIZED'])->assertStatus(403);
        $this->deleteJson("/api/v1/payrolls/{$this->payroll->id}")->assertStatus(403);
        $this->postJson("/api/v1/users/{$this->seller->id}/salary", ['base_salary' => 500])->assertStatus(403);
        $this->postJson("/api/v1/users/{$this->seller->id}/savings/payout", ['amount' => 10])->assertStatus(403);

        // Settings, Audit, Roles blocked for Manager
        $this->getJson('/api/v1/audit-logs')->assertStatus(403);
        $this->getJson('/api/v1/roles')->assertStatus(403);
        $this->postJson('/api/v1/settings/branding', ['store_name' => 'No'])->assertStatus(403);
        $this->postJson('/api/v1/bank-accounts', ['bank_name' => 'X', 'account_name' => 'Y', 'account_number' => '1'])->assertStatus(403);
    }

    public function test_admin_cannot_access_roles_or_escalate_super_admin(): void
    {
        $adminPerms = $this->admin->getPermissionsArray();
        $this->assertNotContains('roles:manage', $adminPerms);

        $this->actingAs($this->admin, 'sanctum');

        $this->getJson('/api/v1/roles')->assertStatus(403);
        $this->getJson('/api/v1/permissions')->assertStatus(403);

        // Admin cannot create SUPER_ADMIN
        $this->postJson('/api/v1/users', [
            'name'     => 'Rogue Root',
            'email'    => 'rogue.root@inventory.local',
            'password' => 'Pass123456!',
            'role'     => 'SUPER_ADMIN',
        ])->assertStatus(403);

        // Admin cannot promote a user to SUPER_ADMIN
        $this->patchJson("/api/v1/users/{$this->seller->id}", [
            'role' => 'SUPER_ADMIN',
        ])->assertStatus(403);

        // Admin cannot modify or reset password on SUPER_ADMIN
        $this->patchJson("/api/v1/users/{$this->superAdmin->id}", [
            'password' => 'NewHackPass123!',
        ])->assertStatus(403);
    }

    public function test_cross_module_isolation_and_dynamic_revocation(): void
    {
        // Grant only audit:view to SELLER -> can read /audit-logs, still 403 on /users
        $auditPerm = Permission::where('slug', 'audit:view')->firstOrFail();
        $this->sellerRole->permissions()->syncWithoutDetaching([$auditPerm->id]);

        $this->actingAs($this->seller->fresh(), 'sanctum');
        $this->getJson('/api/v1/audit-logs')->assertStatus(200);
        $this->getJson('/api/v1/users')->assertStatus(403);
        $this->postJson('/api/v1/users', [
            'name'     => 'Nope',
            'email'    => 'nope@inventory.local',
            'password' => 'Pass123456!',
            'role'     => 'SELLER',
        ])->assertStatus(403);

        // Revoke products:create from MANAGER -> immediately blocked with 403 on POST /products
        $createProdPerm = Permission::where('slug', 'products:create')->firstOrFail();
        $this->managerRole->permissions()->detach($createProdPerm->id);

        $this->actingAs($this->manager->fresh(), 'sanctum');
        $this->postJson('/api/v1/products', [
            'category_id'    => $this->category->id,
            'name'           => 'Revoked Product',
            'purchase_price' => 10,
            'selling_price'  => 20,
        ])->assertStatus(403);
    }
}
