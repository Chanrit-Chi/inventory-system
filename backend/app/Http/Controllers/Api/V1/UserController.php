<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Models\User;
use App\Models\UserSalary;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class UserController extends BaseApiController
{
    private function actorHasFullUserManagement(?User $actor): bool
    {
        return $actor !== null && (
            strtoupper(trim((string) $actor->role)) === 'SUPER_ADMIN'
            || $actor->hasPermission('users:manage')
            || $actor->hasPermission('users:*')
        );
    }

    private function actorCanViewSalaries(?User $actor): bool
    {
        return $actor !== null && (
            strtoupper(trim((string) $actor->role)) === 'SUPER_ADMIN'
            || $actor->hasPermission('users:manage')
            || $actor->hasPermission('payroll:manage')
        );
    }

    private function actorIsSellerOnlyManager(?User $actor): bool
    {
        return $actor !== null
            && !$this->actorHasFullUserManagement($actor)
            && $actor->hasPermission('users:manage-sellers');
    }

    /**
     * GET /api/v1/users
     * List staff users (Admin / Manager with users:view). Salary fields redacted unless actor can view salaries.
     */
    public function index(Request $request): JsonResponse
    {
        $canViewSalaries = $this->actorCanViewSalaries($request->user());
        $query = User::whereNull('deleted_at');

        if ($request->has('type')) {
            $type = strtolower(trim($request->query('type')));
            if ($type === 'operational') {
                $query->where('is_test_account', false)
                    ->where(function ($q) {
                        $q->whereNull('role')
                          ->orWhereRaw("UPPER(TRIM(role)) NOT IN ('SUPER_ADMIN', 'SUPERADMIN')");
                    });
            } elseif ($type === 'test') {
                $query->where('is_test_account', true);
            }
        } elseif ($request->has('is_test_account')) {
            $query->where('is_test_account', filter_var($request->query('is_test_account'), FILTER_VALIDATE_BOOLEAN));
        }

        $users = $query->orderBy('name')
            ->get()
            ->map(fn (User $u) => $this->formatUser($u, true, $canViewSalaries));

        return $this->successResponse($users);
    }

    /**
     * GET /api/v1/staff-members
     * List all active staff users for sales attribution (accessible to all authenticated staff).
     */
    public function staffList(Request $request): JsonResponse
    {
        $users = User::operational()
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => [
                'id'              => $u->id,
                'name'            => $u->name,
                'email'           => $u->email,
                'role'            => $u->role,
                'department'      => $u->department,
                'is_active'       => (bool) $u->is_active,
                'is_test_account' => (bool) $u->is_test_account,
            ]);

        return $this->successResponse($users);
    }

    /**
     * Helper to resolve canonical role slug and role_id from various input forms.
     */
    private function normalizeRoleAndId(?string $role, ?string $roleId = null): array
    {
        if (empty($role) && empty($roleId)) {
            return [null, null];
        }

        // 1. If roleId is passed, look up in Role table first
        if (!empty($roleId)) {
            $found = \App\Models\Role::find($roleId);
            if ($found) {
                return [$found->slug, $found->id];
            }
        }

        if (!empty($role)) {
            $trimmed = trim($role);
            $upper = strtoupper($trimmed);

            // Canonical standard mappings & aliases
            $aliases = [
                'SUPERADMIN'    => 'SUPER_ADMIN',
                'SUPER-ADMIN'   => 'SUPER_ADMIN',
                'SUPER_ADMIN'   => 'SUPER_ADMIN',
                'ROOT'          => 'SUPER_ADMIN',
                'ADMIN'         => 'ADMIN',
                'ADMINISTRATOR' => 'ADMIN',
                'MANAGER'       => 'MANAGER',
                'STORE_MANAGER' => 'MANAGER',
                'STORE-MANAGER' => 'MANAGER',
                'SELLER'        => 'SELLER',
                'CASHIER'       => 'SELLER',
                'SALES'         => 'SELLER',
                'STAFF'         => 'SELLER',
            ];

            if (isset($aliases[$upper])) {
                $canonical = $aliases[$upper];
                $matched = \App\Models\Role::where('slug', $canonical)->first();
                return [$canonical, $matched?->id];
            }

            // Look up dynamically in roles table by slug, name, or UUID
            $isUuid = \Illuminate\Support\Str::isUuid($trimmed);
            $matched = \App\Models\Role::where('slug', $trimmed)
                ->orWhere('slug', $upper)
                ->orWhere('name', $trimmed)
                ->when($isUuid, fn ($q) => $q->orWhere('id', $trimmed))
                ->first();

            if ($matched) {
                return [$matched->slug, $matched->id];
            }

            return [$upper, null];
        }

        return [null, null];
    }

    /**
     * POST /api/v1/users
     * Create a new staff user.
     */
    public function store(Request $request): JsonResponse
    {
        $validRoles = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SELLER', 'CASHIER', 'SALES', 'STAFF', 'INVENTORY'];
        try {
            $dbRoles = \App\Models\Role::pluck('slug')->map(fn($s) => strtoupper($s))->toArray();
            $validRoles = array_unique(array_merge($validRoles, $dbRoles));
        } catch (\Throwable $e) {}

        if ($request->has('role') || $request->has('role_id')) {
            [$resolvedRole, $resolvedRoleId] = $this->normalizeRoleAndId(
                $request->input('role'),
                $request->input('role_id')
            );
            if ($resolvedRole && in_array($resolvedRole, $validRoles, true)) {
                $request->merge(['role' => $resolvedRole]);
            }
            if ($resolvedRoleId) {
                $request->merge(['role_id' => $resolvedRoleId]);
            }
        }

        $data = $request->validate([
            'name'             => ['required', 'string', 'max:100'],
            'email'            => ['required', 'email', 'unique:users,email'],
            'phone'            => ['nullable', 'string', 'max:30'],
            'hire_date'        => ['nullable', 'date'],
            'probation_exempt' => ['nullable', 'boolean'],
            'department'       => ['nullable', 'string', 'max:50'],
            'role'             => ['required', 'string', Rule::in($validRoles)],
            'role_id'          => ['nullable', 'string'],
            'password'         => ['nullable', 'string', 'min:8'],
            'permission_group' => ['nullable', 'string'],
            'notes'            => ['nullable', 'string'],
            'is_test_account'  => ['nullable', 'boolean'],
            'isTestAccount'    => ['nullable', 'boolean'],
            'base_salary'      => ['nullable', 'numeric', 'min:0'],
            'salary_reason'    => ['nullable', 'string', 'max:255'],
        ]);

        [$finalRole, $finalRoleId] = $this->normalizeRoleAndId($data['role'] ?? null, $data['role_id'] ?? null);
        $finalRole = $finalRole ?: 'SELLER';

        $actor = $request->user();
        $actorIsSuperAdmin = $actor && strtoupper(trim((string) $actor->role)) === 'SUPER_ADMIN';

        if ($finalRole === 'SUPER_ADMIN' && !$actorIsSuperAdmin) {
            return $this->errorResponse('Only Super Admins can create Super Admin accounts.', null, 403);
        }

        if ($this->actorIsSellerOnlyManager($actor)) {
            if ($finalRole !== 'SELLER') {
                return $this->errorResponse('Managers can only create Seller accounts.', null, 403);
            }
            if ($request->filled('base_salary') && (float) $request->input('base_salary') > 0) {
                return $this->errorResponse('Unauthorized to configure staff salaries.', null, 403);
            }
        }

        $plainPassword = !empty($data['password']) ? $data['password'] : Str::random(10);
        $isTestAccount = filter_var($request->input('is_test_account', $request->input('isTestAccount', false)), FILTER_VALIDATE_BOOLEAN);
        $probationExempt = filter_var($request->input('probation_exempt', false), FILTER_VALIDATE_BOOLEAN);

        $user = User::create([
            'name'                 => $data['name'],
            'email'                => $data['email'],
            'phone'                => $data['phone'] ?? null,
            'hire_date'            => $data['hire_date'] ?? null,
            'probation_exempt'     => $probationExempt,
            'department'           => $data['department'] ?? null,
            'role'                 => $finalRole,
            'role_id'              => $finalRoleId,
            'password'             => Hash::make($plainPassword),
            'is_active'            => true,
            'is_test_account'      => $isTestAccount,
            'must_change_password' => true,
            'permission_group'     => $data['permission_group'] ?? null,
            'notes'                => $data['notes'] ?? null,
        ]);

        $canViewSalaries = $this->actorCanViewSalaries($actor);
        if ($canViewSalaries && isset($data['base_salary']) && is_numeric($data['base_salary']) && (float) $data['base_salary'] > 0) {
            UserSalary::create([
                'user_id'        => $user->id,
                'base_salary'    => round((float) $data['base_salary'], 2),
                'effective_from' => $data['hire_date'] ?? now()->toDateString(),
                'reason'         => $data['salary_reason'] ?? 'Initial Starting Salary Package',
                'created_by'     => auth()->id() ?? $user->id,
            ]);
        }

        $formatted = $this->formatUser($user, false, $canViewSalaries);
        $formatted['temporary_password'] = $plainPassword;

        return $this->createdResponse($formatted, 'User created successfully.');
    }

    /**
     * GET /api/v1/users/{id}
     */
    public function show(Request $request, string $id): JsonResponse
    {
        $user = User::findOrFail($id);
        $canViewSalaries = $this->actorCanViewSalaries($request->user());
        return $this->successResponse($this->formatUser($user, true, $canViewSalaries));
    }

    /**
     * PATCH /api/v1/users/{id}
     * Update a staff user's profile and role.
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $user = User::findOrFail($id);
        $actor = $request->user();
        $actorIsSuperAdmin = $actor && strtoupper(trim((string) $actor->role)) === 'SUPER_ADMIN';

        if (strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN' && !$actorIsSuperAdmin) {
            return $this->errorResponse('Only Super Admins can modify Super Admin accounts.', null, 403);
        }

        if ($this->actorIsSellerOnlyManager($actor) && strtoupper(trim((string) $user->role)) !== 'SELLER') {
            return $this->errorResponse('Managers can only edit Seller accounts.', null, 403);
        }

        $validRoles = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SELLER', 'CASHIER', 'SALES', 'STAFF', 'INVENTORY'];
        try {
            $dbRoles = \App\Models\Role::pluck('slug')->map(fn($s) => strtoupper($s))->toArray();
            $validRoles = array_unique(array_merge($validRoles, $dbRoles));
        } catch (\Throwable $e) {}

        if ($request->has('role') || $request->has('role_id')) {
            [$resolvedRole, $resolvedRoleId] = $this->normalizeRoleAndId(
                $request->input('role'),
                $request->input('role_id')
            );
            if ($resolvedRole && in_array($resolvedRole, $validRoles, true)) {
                $request->merge(['role' => $resolvedRole]);
            }
            if ($resolvedRoleId) {
                $request->merge(['role_id' => $resolvedRoleId]);
            }
        }

        $data = $request->validate([
            'name'             => ['sometimes', 'string', 'max:100'],
            'email'            => ['sometimes', 'email', Rule::unique('users', 'email')->ignore($user->id)],
            'phone'            => ['sometimes', 'nullable', 'string', 'max:30'],
            'hire_date'        => ['sometimes', 'nullable', 'date'],
            'probation_exempt' => ['sometimes', 'boolean'],
            'department'       => ['sometimes', 'nullable', 'string', 'max:50'],
            'role'             => ['sometimes', 'string', Rule::in($validRoles)],
            'role_id'          => ['sometimes', 'nullable', 'string'],
            'isActive'         => ['sometimes', 'boolean'],
            'is_active'        => ['sometimes', 'boolean'],
            'password'         => ['sometimes', 'nullable', 'string', 'min:8'],
            'permission_group' => ['sometimes', 'nullable', 'string'],
            'notes'            => ['sometimes', 'nullable', 'string'],
            'is_test_account'  => ['sometimes', 'boolean'],
            'isTestAccount'    => ['sometimes', 'boolean'],
            'base_salary'      => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'salary_reason'    => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        $updateData = [];
        if ($request->has('name')) $updateData['name'] = $data['name'];
        if ($request->has('email')) $updateData['email'] = $data['email'];
        if ($request->has('phone')) $updateData['phone'] = $data['phone'];
        if ($request->has('hire_date')) $updateData['hire_date'] = $data['hire_date'];
        if ($request->has('probation_exempt')) $updateData['probation_exempt'] = (bool) $request->input('probation_exempt');
        if ($request->has('department')) $updateData['department'] = $data['department'];

        if ($request->has('role') || $request->has('role_id')) {
            [$finalRole, $finalRoleId] = $this->normalizeRoleAndId(
                $request->input('role'),
                $request->input('role_id')
            );
            if ($finalRole === 'SUPER_ADMIN' && !$actorIsSuperAdmin) {
                return $this->errorResponse('Only Super Admins can assign the Super Admin role.', null, 403);
            }
            if ($this->actorIsSellerOnlyManager($actor) && $finalRole && $finalRole !== 'SELLER') {
                return $this->errorResponse('Managers can only assign the Seller role.', null, 403);
            }
            if ($finalRole) {
                $updateData['role'] = $finalRole;
            }
            if ($finalRoleId) {
                $updateData['role_id'] = $finalRoleId;
            }
        }

        if ($this->actorIsSellerOnlyManager($actor) && $request->has('base_salary') && $request->input('base_salary') !== null && $request->input('base_salary') !== '') {
            return $this->errorResponse('Unauthorized to modify staff salaries.', null, 403);
        }

        if ($request->has('is_active')) {
            $updateData['is_active'] = (bool) $request->input('is_active');
        } elseif ($request->has('isActive')) {
            $updateData['is_active'] = (bool) $request->input('isActive');
        }
        if ($request->has('is_test_account')) {
            $updateData['is_test_account'] = (bool) $request->input('is_test_account');
        } elseif ($request->has('isTestAccount')) {
            $updateData['is_test_account'] = (bool) $request->input('isTestAccount');
        }
        if ($request->has('password') && !empty($data['password'])) {
            $updateData['password'] = Hash::make($data['password']);
            $updateData['must_change_password'] = true;
        }
        if ($request->has('permission_group')) $updateData['permission_group'] = $data['permission_group'];
        if ($request->has('notes')) $updateData['notes'] = $data['notes'];

        if (!empty($updateData)) {
            $user->update($updateData);
        }

        $canViewSalaries = $this->actorCanViewSalaries($actor);
        if ($canViewSalaries && isset($data['base_salary']) && is_numeric($data['base_salary'])) {
            $newSalary = round((float) $data['base_salary'], 2);
            $latestSalary = UserSalary::where('user_id', $user->id)
                ->orderByDesc('effective_from')
                ->first();

            if (!$latestSalary || (float) $latestSalary->base_salary !== $newSalary) {
                UserSalary::create([
                    'user_id'        => $user->id,
                    'base_salary'    => $newSalary,
                    'effective_from' => now()->toDateString(),
                    'reason'         => $data['salary_reason'] ?? 'Salary Adjustment',
                    'created_by'     => auth()->id() ?? $user->id,
                ]);
            }
        }

        return $this->successResponse($this->formatUser($user->fresh(), true, $canViewSalaries), 'User updated successfully.');
    }

    /**
     * PATCH /api/v1/users/{id}/status
     * Toggle user active/inactive status.
     */
    public function updateStatus(Request $request, string $id): JsonResponse
    {
        $user = User::findOrFail($id);
        $actor = $request->user();

        // Protect super admin accounts
        if ($user->role === 'SUPER_ADMIN') {
            return $this->errorResponse('Super Admin accounts cannot be deactivated.', null, 403);
        }

        if ($this->actorIsSellerOnlyManager($actor) && strtoupper(trim((string) $user->role)) !== 'SELLER') {
            return $this->errorResponse('Managers can only manage Seller accounts.', null, 403);
        }

        $data = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        $user->update(['is_active' => $data['is_active']]);

        $status = $data['is_active'] ? 'activated' : 'deactivated';
        return $this->successResponse($this->formatUser($user->fresh(), false, $this->actorCanViewSalaries($actor)), "User {$status} successfully.");
    }

    /**
     * DELETE /api/v1/users/{id}
     * Soft-delete a user.
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $user = User::findOrFail($id);
        $actor = $request->user();

        if ($user->role === 'SUPER_ADMIN') {
            return $this->errorResponse('Super Admin accounts cannot be deleted.', null, 403);
        }

        if ($this->actorIsSellerOnlyManager($actor) && strtoupper(trim((string) $user->role)) !== 'SELLER') {
            return $this->errorResponse('Managers can only manage Seller accounts.', null, 403);
        }

        $user->delete();

        return $this->successResponse(null, 'User deleted successfully.');
    }

    private function formatUser(User $user, bool $detailed = false, bool $includeSalaries = true): array
    {
        $latestSalary = $includeSalaries
            ? UserSalary::where('user_id', $user->id)->orderByDesc('effective_from')->first()
            : null;

        $attrs = $user->getAttributes();
        $isActive = array_key_exists('is_active', $attrs) ? (bool) $attrs['is_active'] : true;
        $mustChange = array_key_exists('must_change_password', $attrs) ? (bool) $attrs['must_change_password'] : false;

        $roleSlug = strtoupper($user->role ?: 'SELLER');

        $formatted = [
            'id'                   => $user->id,
            'name'                 => $user->name,
            'email'                => $user->email,
            'phone'                => array_key_exists('phone', $attrs) ? $attrs['phone'] : null,
            'hire_date'            => $user->hire_date?->toDateString(),
            'probation_exempt'     => (bool) ($user->probation_exempt ?? false),
            'is_on_probation'      => $user->isOnProbation(),
            'seniority_months'     => $user->getSeniorityMonths(),
            'department'           => array_key_exists('department', $attrs) ? $attrs['department'] : null,
            'notes'                => array_key_exists('notes', $attrs) ? $attrs['notes'] : null,
            'role'                 => $roleSlug,
            'role_id'              => array_key_exists('role_id', $attrs) ? $attrs['role_id'] : $user->role_id,
            'is_active'            => $isActive,
            'isActive'             => $isActive,
            'status'               => $isActive ? 'ACTIVE' : 'INACTIVE',
            'is_test_account'      => (bool) ($user->is_test_account ?? false),
            'isTestAccount'        => (bool) ($user->is_test_account ?? false),
            'must_change_password' => $mustChange,
            'mustChangePassword'   => $mustChange,
            'base_salary'          => $includeSalaries ? ($latestSalary ? (float) $latestSalary->base_salary : 0) : null,
            'salary_reason'        => $includeSalaries ? $latestSalary?->reason : null,
            'permissionGroup'      => array_key_exists('permission_group', $attrs) ? $attrs['permission_group'] : null,
            'permissions'          => $user->getPermissionsArray(),
            'lastActive'           => $user->updated_at?->toDateTimeString(),
            'createdAt'            => $user->created_at?->toDateTimeString(),
            'created_at'           => $user->created_at?->toDateTimeString(),
        ];

        if ($detailed) {
            $totalOrders = \App\Models\Order::where(function ($q) use ($user) {
                $q->where('seller_id', $user->id)
                  ->orWhere(function ($q2) use ($user) {
                      $q2->where('user_id', $user->id)->whereNull('seller_id');
                  });
            })->count();

            $totalSales = (float) \App\Models\Order::where(function ($q) use ($user) {
                $q->where('seller_id', $user->id)
                  ->orWhere(function ($q2) use ($user) {
                      $q2->where('user_id', $user->id)->whereNull('seller_id');
                  });
            })
            ->whereRaw("UPPER(TRIM(status)) = 'COMPLETED'")
            ->sum('total_amount');

            $stats = [
                'total_orders' => $totalOrders,
                'total_sales'  => round($totalSales, 2),
            ];

            if ($includeSalaries) {
                $totalNetPaid = (float) \App\Models\Payroll::where('user_id', $user->id)
                    ->where('status', 'PAID')
                    ->sum('total_net_pay');
                $stats['total_net_paid'] = round($totalNetPaid, 2);
            }

            $formatted['stats'] = $stats;
        }

        return $formatted;
    }
}
