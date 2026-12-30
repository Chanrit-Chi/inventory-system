<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('order_returns')) {
            return;
        }

        Schema::create('order_returns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id')->index();
            $table->uuid('order_item_id')->nullable();
            $table->uuid('product_id')->nullable();
            $table->uuid('variant_id')->nullable()->index();
            $table->string('product_name');
            $table->string('sku')->nullable();
            $table->string('variant_label')->nullable();
            $table->integer('quantity_returned');
            $table->decimal('unit_price', 12, 2)->default(0);
            $table->decimal('line_refund', 12, 2)->default(0);
            $table->decimal('order_refund_total', 12, 2)->default(0);
            $table->decimal('discount_before', 12, 2)->default(0);
            $table->decimal('discount_after', 12, 2)->default(0);
            $table->decimal('delivery_refunded', 12, 2)->default(0);
            $table->decimal('tax_refunded', 12, 2)->default(0);
            $table->string('reason', 500);
            $table->uuid('cancelled_by')->nullable()->index();
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('order_id')
                ->references('id')
                ->on('orders')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_returns');
    }
};
