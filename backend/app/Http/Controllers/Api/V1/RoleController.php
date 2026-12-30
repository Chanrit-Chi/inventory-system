<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RoleController extends BaseApiController
{
    /**
     * GET /api/v1/roles
     * List all roles with assigned permissions and user count.
     */
    public function index(Request $request): JsonResponse
    {
        $roles = Role::with('permissions')
            ->orderBy('name')
            ->get()
            ->map(function (Role $role) {
                $count = \App\Models\User::where('role_id', $role->id)
                    ->orWhere('role', $role->slug)
                    ->count();

                return [
                    'id'          => $role->id,
                    'name'        => $role->name,
                    'slug'        => $role->slug,
                    'description' => $role->description,
                    'permissions' => $role->getPermissionsArray(),
                    'users_count' => (int) $count,
                    'usersCount'  => (int) $count,
                ];
            });

        return $this->successResponse($roles, 'Roles retrieved successfully.');
    }

    /**
     * Helper to find role by id or slug case-insensitively.
     */
    private function findRoleOrFail(string $id): Role
    {
        $upper = strtoupper(trim($id));
        $isUuid = \Illuminate\Support\Str::isUuid($id);

        $role = Role::with('permissions')
            ->where(function ($query) use ($id, $upper, $isUuid) {
                $query->where('slug', $id)
                    ->orWhere('slug', $upper)
                    ->orWhere('name', $id);

                if ($isUuid) {
                    $query->orWhere('id', $id);
                }
            })
            ->first();

        if (! $role) {
            abort(404, "Role '{$id}' not found.");
        }

        return $role;
    }

    /**
     * GET /api/v1/roles/{id}
     * Retrieve single role with its permissions and metadata.
     */
    public function show(string $id): JsonResponse
    {
        $role = $this->findRoleOrFail($id);

        $count = \App\Models\User::where('role_id', $role->id)
            ->orWhere('role', $role->slug)
            ->count();

        return $this->successResponse([
            'id'          => $role->id,
            'name'        => $role->name,
            'slug'        => $role->slug,
            'description' => $role->description,
            'permissions' => $role->getPermissionsArray(),
            'users_count' => (int) $count,
            'usersCount'  => (int) $count,
        ], 'Role retrieved successfully.');
    }

    /**
     * PUT /api/v1/roles/{id}/permissions
     * Update permissions assigned to a role.
     */
    public function updatePermissions(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'permissions'   => ['present', 'array'],
            'permissions.*' => ['string'],
        ]);

        $role = $this->findRoleOrFail($id);

        $permissionInputs = $data['permissions'] ?? [];
        $permissionIds = [];

        if (! empty($permissionInputs)) {
            $uuidInputs = array_values(array_filter($permissionInputs, fn ($val) => \Illuminate\Support\Str::isUuid((string) $val)));
            $slugInputs = array_values(array_filter($permissionInputs, fn ($val) => ! \Illuminate\Support\Str::isUuid((string) $val)));

            $permissions = Permission::query()
                ->where(function ($query) use ($uuidInputs, $slugInputs) {
                    if (! empty($slugInputs)) {
                        $query->whereIn('slug', $slugInputs);
                    }
                    if (! empty($uuidInputs)) {
                        if (! empty($slugInputs)) {
                            $query->orWhereIn('id', $uuidInputs);
                        } else {
                            $query->whereIn('id', $uuidInputs);
                        }
                    }
                })
                ->get();

            $permissionIds = $permissions->pluck('id')->toArray();
        }

        // Prohibit removing root bypass wildcard from SUPER_ADMIN role
        if ($role->slug === 'SUPER_ADMIN') {
            $wildcardPerm = Permission::where('slug', '*')->first();
            if ($wildcardPerm && ! in_array($wildcardPerm->id, $permissionIds, true)) {
                $permissionIds[] = $wildcardPerm->id;
            }
        }

        DB::transaction(function () use ($role, $permissionIds) {
            $role->permissions()->sync($permissionIds);
        });

        Role::flushPermissionsCache((string) $role->id, (string) $role->slug);
        $role->load('permissions');

        return $this->successResponse([
            'id'          => $role->id,
            'name'        => $role->name,
            'slug'        => $role->slug,
            'description' => $role->description,
            'permissions' => $role->getPermissionsArray(),
        ], 'Role permissions updated successfully.');
    }
}
