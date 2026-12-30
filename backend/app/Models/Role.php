<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Cache;

class Role extends Model
{
    use HasFactory, HasUuids;

    protected $table = 'roles';

    protected $fillable = [
        'name',
        'slug',
        'description',
    ];

    /**
     * Canonical default permission baseline per system role.
     * Shared by RolePermissionSeeder and User fallback when roles table is unseeded.
     *
     * @var array<string, array<int, string>>
     */
    public const DEFAULT_PERMISSIONS = [
        'SUPER_ADMIN' => [
            '*',
        ],
        'ADMIN' => [
            'products:*',
            'categories:manage',
            'attributes:manage',
            'inventory:*',
            'suppliers:*',
            'purchase-orders:*',
            'pos:*',
            'sales:*',
            'orders:cancel',
            'transactions:view',
            'settlements:view',
            'settlements:manage',
            'invoices:*',
            'quotations:*',
            'customers:*',
            'delivery:*',
            'payment-methods:*',
            'channels:*',
            'expenses:*',
            'payroll:*',
            'reports:view',
            'reports:export',
            'reports:products',
            'users:*',
            'users:view',
            'users:manage',
            'audit:view',
            'settings:*',
        ],
        'MANAGER' => [
            'products:read',
            'products:create',
            'products:update',
            'categories:manage',
            'attributes:manage',
            'inventory:adjust',
            'inventory:restock',
            'inventory:scan',
            'suppliers:view',
            'purchase-orders:*',
            'pos:*',
            'sales:*',
            'orders:cancel',
            'transactions:view',
            'settlements:view',
            'settlements:manage',
            'invoices:*',
            'quotations:*',
            'customers:*',
            'delivery:view',
            'payment-methods:view',
            'channels:view',
            'expenses:*',
            'payroll:view',
            'users:view',
            'users:manage-sellers',
            'reports:view',
            'reports:export',
        ],
        'SELLER' => [
            'pos:checkout',
            'orders:cancel',
            'inventory:scan',
            'quotations:create',
            'invoices:view',
            'invoices:record-payment',
            'customers:view',
            'transactions:view',
            'delivery:view',
        ],
    ];

    /**
     * The permissions that belong to the role.
     */
    public function permissions(): BelongsToMany
    {
        return $this->belongsToMany(
            Permission::class,
            'permission_role',
            'role_id',
            'permission_id'
        )->using(PermissionRole::class)->withTimestamps();
    }

    /**
     * The users that belong to the role.
     */
    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'role_id');
    }

    /**
     * Evaluate whether a list of granted permission slugs satisfies a requested capability.
     * Supports root wildcard ('*'), exact slug match, and module wildcard ('module:*').
     *
     * @param  array<int, string>  $grantedPermissions
     */
    public static function matchPermissionSlugs(array $grantedPermissions, string $requestedPermission): bool
    {
        if (in_array('*', $grantedPermissions, true)) {
            return true;
        }

        if (in_array($requestedPermission, $grantedPermissions, true)) {
            return true;
        }

        if (str_contains($requestedPermission, ':')) {
            [$module] = explode(':', $requestedPermission, 2);
            if (in_array($module . ':*', $grantedPermissions, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Determine whether the role grants a specific permission.
     */
    public function hasPermission(string $permission): bool
    {
        if ($this->slug === 'SUPER_ADMIN') {
            return true;
        }

        return self::matchPermissionSlugs($this->getPermissionsArray(), $permission);
    }

    /**
     * Get cached permission slugs for a role by ID or slug (60 min TTL).
     * Returns null when no matching Role row exists in DB (allowing caller fallback).
     *
     * @return array<int, string>|null
     */
    public static function getCachedPermissionsFor(?string $roleId, ?string $roleSlug): ?array
    {
        $slugUpper = $roleSlug ? strtoupper(trim($roleSlug)) : null;
        if ($roleId) {
            $cacheKey = "role_perms:id:{$roleId}";
            $sentinel = Cache::remember($cacheKey, 3600, function () use ($roleId) {
                $role = self::with('permissions:id,slug')->find($roleId);
                return $role ? ['found' => true, 'slugs' => $role->getPermissionsArray()] : ['found' => false, 'slugs' => []];
            });
            if (!empty($sentinel['found'])) {
                return $sentinel['slugs'];
            }
        }

        if ($slugUpper) {
            $cacheKey = "role_perms:slug:{$slugUpper}";
            $sentinel = Cache::remember($cacheKey, 3600, function () use ($slugUpper) {
                $role = self::with('permissions:id,slug')->where('slug', $slugUpper)->first();
                return $role ? ['found' => true, 'slugs' => $role->getPermissionsArray()] : ['found' => false, 'slugs' => []];
            });
            if (!empty($sentinel['found'])) {
                return $sentinel['slugs'];
            }
        }

        return null;
    }

    /**
     * Flush cached permissions for a role immediately after permission changes.
     */
    public static function flushPermissionsCache(?string $roleId, ?string $roleSlug): void
    {
        if ($roleId) {
            Cache::forget("role_perms:id:{$roleId}");
        }
        if ($roleSlug) {
            Cache::forget('role_perms:slug:' . strtoupper(trim($roleSlug)));
        }
    }

    /**
     * Get an array of all permission slugs assigned to this role.
     *
     * @return array<int, string>
     */
    public function getPermissionsArray(): array
    {
        if ($this->relationLoaded('permissions')) {
            $slugs = $this->permissions->pluck('slug')->toArray();
        } else {
            $slugs = $this->permissions()->pluck('slug')->toArray();
        }

        if ($this->slug === 'SUPER_ADMIN' && empty($slugs)) {
            return ['*'];
        }

        return $slugs;
    }
}
