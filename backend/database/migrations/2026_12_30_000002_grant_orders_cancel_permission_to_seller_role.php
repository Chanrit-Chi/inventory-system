<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        $perm = Permission::where('slug', 'orders:cancel')->first();
        if (! $perm) {
            $perm = Permission::create([
                'name'        => 'Cancel Orders',
                'slug'        => 'orders:cancel',
                'module'      => 'sales',
                'description' => 'Cancel or partially cancel orders and return items to stock',
            ]);
        }

        $sellerRole = Role::where('slug', 'SELLER')->first();
        if ($sellerRole && ! $sellerRole->permissions()->where('permissions.id', $perm->id)->exists()) {
            $sellerRole->permissions()->attach($perm->id);
        }
    }

    public function down(): void
    {
        $perm = Permission::where('slug', 'orders:cancel')->first();
        if ($perm) {
            $sellerRole = Role::where('slug', 'SELLER')->first();
            if ($sellerRole) {
                $sellerRole->permissions()->detach($perm->id);
            }
        }
    }
};
