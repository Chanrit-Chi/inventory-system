<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderReturn extends Model
{
    use HasFactory, HasUuids;

    const UPDATED_AT = null;

    protected $table = 'order_returns';

    protected $fillable = [
        'order_id',
        'order_item_id',
        'product_id',
        'variant_id',
        'product_name',
        'sku',
        'variant_label',
        'quantity_returned',
        'unit_price',
        'line_refund',
        'order_refund_total',
        'discount_before',
        'discount_after',
        'delivery_refunded',
        'tax_refunded',
        'reason',
        'cancelled_by',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'quantity_returned'  => 'integer',
            'unit_price'         => 'decimal:2',
            'line_refund'        => 'decimal:2',
            'order_refund_total' => 'decimal:2',
            'discount_before'    => 'decimal:2',
            'discount_after'     => 'decimal:2',
            'delivery_refunded'  => 'decimal:2',
            'tax_refunded'       => 'decimal:2',
            'created_at'         => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'order_id');
    }

    public function cancelledByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by')->withTrashed();
    }
}
