<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PriceCalculation extends Model
{
    use HasFactory, HasUuids;

    protected $table = 'price_calculations';

    protected $fillable = [
        'style_code',
        'product_name',
        'order_price_cny',
        'exchange_rate',
        'order_price_usd',
        'import_delivery_usd',
        'margin_percent',
        'margin_price_usd',
        'marketing_cost_usd',
        'local_delivery_usd',
        'staffing_cost_usd',
        'calculated_sell_price',
        'total_cost_usd',
        'final_price_1',
        'final_price_2',
        'final_price_3',
        'net_profit_usd',
        'net_profit_margin_pct',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'order_price_cny'       => 'float',
            'exchange_rate'         => 'float',
            'order_price_usd'       => 'float',
            'import_delivery_usd'   => 'float',
            'margin_percent'        => 'float',
            'margin_price_usd'      => 'float',
            'marketing_cost_usd'    => 'float',
            'local_delivery_usd'    => 'float',
            'staffing_cost_usd'     => 'float',
            'calculated_sell_price' => 'float',
            'total_cost_usd'        => 'float',
            'final_price_1'         => 'float',
            'final_price_2'         => 'float',
            'final_price_3'         => 'float',
            'net_profit_usd'        => 'float',
            'net_profit_margin_pct' => 'float',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
