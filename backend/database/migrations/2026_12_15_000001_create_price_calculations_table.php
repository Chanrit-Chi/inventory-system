<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('price_calculations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('style_code', 100)->nullable()->index();
            $table->string('product_name', 255)->nullable();
            $table->decimal('order_price_cny', 12, 3);
            $table->decimal('exchange_rate', 10, 4)->default(6.52);
            $table->decimal('order_price_usd', 12, 2);
            $table->decimal('import_delivery_usd', 10, 2)->default(0.20);
            $table->decimal('margin_percent', 8, 2)->default(90.00);
            $table->decimal('margin_price_usd', 12, 2);
            $table->decimal('marketing_cost_usd', 10, 2)->default(0.30);
            $table->decimal('local_delivery_usd', 10, 2)->default(0.70);
            $table->decimal('staffing_cost_usd', 10, 2)->default(0.32);
            $table->decimal('calculated_sell_price', 12, 2);
            $table->decimal('total_cost_usd', 12, 2);
            $table->decimal('final_price_1', 12, 2)->nullable();
            $table->decimal('final_price_2', 12, 2)->nullable();
            $table->decimal('final_price_3', 12, 2)->nullable();
            $table->decimal('net_profit_usd', 12, 2);
            $table->decimal('net_profit_margin_pct', 8, 2)->default(0);
            $table->text('notes')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('price_calculations');
    }
};
