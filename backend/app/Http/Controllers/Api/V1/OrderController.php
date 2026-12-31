<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Http\Requests\Api\V1\CheckoutRequest;
use App\Enums\MovementType;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderReturn;
use App\Models\Payment;
use App\Models\ProductVariant;
use App\Services\CheckoutService;
use App\Services\TelegramNotificationService;
use App\Models\StockMovement;
use App\Models\Customer;
use App\Models\StoreSetting;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OrderController extends BaseApiController
{
    public function __construct(
        private readonly CheckoutService $checkoutService,
        private readonly TelegramNotificationService $telegramService
    ) {}

    /**
     * GET /api/v1/orders
     */
    public function index(Request $request): JsonResponse
    {
        $query = Order::with([
            'customer',
            'channel',
            'payments',
            'items.product',
            'items.variant.attributeValues.attribute',
            'returns.cancelledByUser:id,name,role',
            'user:id,name',
            'seller:id,name',
        ])
            ->whereNull('deleted_at');

        if ($request->filled('status')) {
            $query->where('status', strtoupper($request->input('status')));
        }

        if ($request->filled('channel_id')) {
            $query->where('channel_id', $request->input('channel_id'));
        }

        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->input('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->input('date_to'));
        }

        if ($request->filled('search')) {
            $search = '%' . trim($request->input('search')) . '%';
            $query->where(function ($q) use ($search) {
                $q->where('order_number', 'like', $search)
                  ->orWhere('delivery_address', 'like', $search)
                  ->orWhere('note', 'like', $search)
                  ->orWhere('notes', 'like', $search)
                  ->orWhereHas('customer', function ($cq) use ($search) {
                      $cq->where('name', 'like', $search)
                         ->orWhere('phone', 'like', $search)
                         ->orWhere('email', 'like', $search);
                  })
                  ->orWhereHas('user', function ($uq) use ($search) {
                      $uq->where('name', 'like', $search);
                  })
                  ->orWhereHas('seller', function ($sq) use ($search) {
                      $sq->where('name', 'like', $search);
                  })
                  ->orWhereHas('channel', function ($chq) use ($search) {
                      $chq->where('name', 'like', $search);
                  })
                  ->orWhereHas('items', function ($iq) use ($search) {
                      $iq->where('product_name', 'like', $search)
                         ->orWhere('sku', 'like', $search)
                         ->orWhereHas('variant', function ($vq) use ($search) {
                             $vq->where('sku', 'like', $search)
                                ->orWhereHas('product', function ($pq) use ($search) {
                                    $pq->where('name', 'like', $search);
                                });
                         });
                  });
            });
        }

        $perPage = min((int) $request->input('per_page', 15), 100);
        $orders = $query->latest()->paginate($perPage > 0 ? $perPage : 15);

        $stats = [
            'gross_sales'      => (float) Order::whereNull('deleted_at')->whereRaw("UPPER(TRIM(status)) != 'CANCELLED'")->sum('total_amount'),
            'completed_orders' => (int) Order::whereNull('deleted_at')->whereRaw("UPPER(TRIM(status)) = 'COMPLETED'")->count(),
            'pending_orders'   => (int) Order::whereNull('deleted_at')->whereRaw("UPPER(TRIM(status)) IN ('PENDING', 'PROCESSING')")->count(),
        ];

        return $this->paginatedResponse($orders, null, $stats);
    }

    /**
     * POST /api/v1/orders/checkout
     */
    public function checkout(CheckoutRequest $request): JsonResponse
    {
        try {
            $order = $this->checkoutService->checkout(
                $request->validated(),
                $request->user()
            );
            return $this->createdResponse($order, 'Order placed successfully.');
        } catch (\Exception $e) {
            return $this->errorResponse($e->getMessage(), null, 422);
        }
    }

    /**
     * GET /api/v1/orders/daily-payment-summary
     * Whole-store payment method breakdown (Cash, ABA QR, ACLEDA, Wing, Card, etc.)
     * for a date or date range in Cambodia time (Asia/Phnom_Penh).
     * Accessible to all authenticated staff (including Sellers) to reconcile received money.
     */
    public function dailyPaymentSummary(Request $request): JsonResponse
    {
        $tz = 'Asia/Phnom_Penh';
        $todayKh = \Carbon\Carbon::now($tz)->toDateString();

        $dateFrom = $request->input('date_from') ?: $request->input('date') ?: $todayKh;
        $dateTo   = $request->input('date_to') ?: $request->input('date') ?: $dateFrom;

        try {
            $startUtc = \Carbon\Carbon::parse($dateFrom, $tz)->startOfDay()->utc();
            $endUtc   = \Carbon\Carbon::parse($dateTo, $tz)->endOfDay()->utc();
            $normFrom = \Carbon\Carbon::parse($dateFrom, $tz)->toDateString();
            $normTo   = \Carbon\Carbon::parse($dateTo, $tz)->toDateString();
        } catch (\Throwable) {
            return $this->errorResponse('Invalid date parameter.', null, 422);
        }

        $orders = Order::with(['payments'])
            ->whereNull('deleted_at')
            ->whereRaw("UPPER(TRIM(status)) != 'CANCELLED'")
            ->whereBetween('created_at', [$startUtc, $endUtc])
            ->get();

        $breakdown = self::computePaymentBreakdown($orders);

        return $this->successResponse([
            'date_from'    => $normFrom,
            'date_to'      => $normTo,
            'is_today'     => $normFrom === $todayKh && $normTo === $todayKh,
            'total_orders' => $orders->count(),
            'total_amount' => $breakdown['total_amount'],
            'methods'      => $breakdown['methods'],
        ]);
    }

    /**
     * Aggregate payment method totals from a collection of orders with eager-loaded `payments`.
     *
     * @param  \Illuminate\Support\Collection<int, Order>  $orders
     * @return array{total_amount: float, methods: array<int, array{method: string, count: int, total: float, percentage: float}>}
     */
    public static function computePaymentBreakdown($orders): array
    {
        $buckets = [];
        foreach (['Cash', 'ABA QR', 'ACLEDA', 'Wing', 'Card'] as $baseMethod) {
            $baseKey = strtolower($baseMethod);
            $buckets[$baseKey] = ['method' => $baseMethod, 'count' => 0, 'total' => 0.0];
        }
        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('bank_accounts')) {
                $configuredBanks = \App\Models\BankAccount::where('is_active', true)->pluck('bank_name');
                foreach ($configuredBanks as $bankName) {
                    $label = self::normalizePaymentLabel((string) $bankName);
                    $key = strtolower($label);
                    if ($key !== '' && !isset($buckets[$key])) {
                        $buckets[$key] = ['method' => $label, 'count' => 0, 'total' => 0.0];
                    }
                }
            }
        } catch (\Throwable) {
            // Keep baseline methods if bank_accounts table is unavailable
        }
        $grandTotal = 0.0;

        foreach ($orders as $order) {
            $payments = $order->relationLoaded('payments') ? $order->payments : collect();
            $nonZeroPayments = $payments->filter(fn ($p) => (float) ($p->amount ?? 0) > 0);

            if ($nonZeroPayments->isEmpty()) {
                $amt = round((float) ($order->total_amount ?? $order->final_amount ?? 0), 2);
                if ($amt <= 0) {
                    continue;
                }
                $rawMethod = $payments->first()?->payment_method ?: 'Cash';
                $label = self::normalizePaymentLabel((string) $rawMethod);
                $key = strtolower($label);
                if (!isset($buckets[$key])) {
                    $buckets[$key] = ['method' => $label, 'count' => 0, 'total' => 0.0];
                }
                $buckets[$key]['count'] += 1;
                $buckets[$key]['total'] += $amt;
                $grandTotal += $amt;
            } else {
                foreach ($nonZeroPayments as $payment) {
                    $amt = round((float) ($payment->amount ?? 0), 2);
                    $label = self::normalizePaymentLabel((string) ($payment->payment_method ?: 'Cash'));
                    $key = strtolower($label);
                    if (!isset($buckets[$key])) {
                        $buckets[$key] = ['method' => $label, 'count' => 0, 'total' => 0.0];
                    }
                    $buckets[$key]['count'] += 1;
                    $buckets[$key]['total'] += $amt;
                    $grandTotal += $amt;
                }
            }
        }

        $grandTotal = round($grandTotal, 2);
        $methods = array_values(array_map(function (array $row) use ($grandTotal) {
            $total = round((float) $row['total'], 2);
            return [
                'method'     => $row['method'],
                'count'      => (int) $row['count'],
                'total'      => $total,
                'percentage' => $grandTotal > 0 ? round(($total / $grandTotal) * 100, 1) : 0.0,
            ];
        }, $buckets));

        usort($methods, fn ($a, $b) => $b['total'] <=> $a['total']);

        return [
            'total_amount' => $grandTotal,
            'methods'      => $methods,
        ];
    }

    private static function normalizePaymentLabel(string $raw): string
    {
        $clean = trim(str_replace('_', ' ', $raw));
        $lower = strtolower($clean);
        if ($lower === '' || $lower === 'cash') return 'Cash';
        if (str_contains($lower, 'aba') || str_contains($lower, 'khqr')) return 'ABA QR';
        if (str_contains($lower, 'acleda')) return 'ACLEDA';
        if (str_contains($lower, 'wing')) return 'Wing';
        if (str_contains($lower, 'card')) return 'Card';
        return ucwords($clean);
    }

    /**
     * GET /api/v1/orders/{id}
     */
    public function show(string $id): JsonResponse
    {
        $order = Order::with([
            'customer',
            'channel',
            'items.product',
            'items.variant.attributeValues.attribute',
            'returns.cancelledByUser:id,name,role',
            'payments',
            'user:id,name',
            'seller:id,name,role',
        ])->findOrFail($id);

        return $this->successResponse($order);
    }

    /**
     * GET /api/v1/orders/{id}/receipt
     *
     * Serves printable thermal receipt HTML for browser preview or JSON if requested.
     */
    public function receipt(Request $request, string $id)
    {
        $order = Order::with([
            'customer',
            'channel',
            'items.product',
            'items.variant.attributeValues.attribute',
            'returns.cancelledByUser:id,name,role',
            'payments',
            'user:id,name',
            'seller:id,name',
        ])->findOrFail($id);

        $accept = (string) $request->header('Accept', '');
        $wantsJson = $request->query('format') === 'json' ||
            ($accept === 'application/json' || (str_contains($accept, 'application/json') && !str_contains($accept, 'text/html')));
        if ($wantsJson) {
            return $this->successResponse($order);
        }

        $setting = StoreSetting::current();

        return response()->view('receipts.thermal', [
            'order'   => $order,
            'setting' => $setting,
        ])->header('Content-Type', 'text/html; charset=UTF-8');
    }

    /**
     * PATCH /api/v1/orders/{id}/status
     */
    public function updateStatus(Request $request, string $id): JsonResponse
    {
        $request->validate([
            'status' => ['required', 'string', 'in:COMPLETED,PENDING,CANCELLED,completed,pending,cancelled'],
            'payment_method' => ['nullable', 'string'],
            'notes' => ['nullable', 'string'],
        ]);

        return DB::transaction(function () use ($request, $id) {
            $order = Order::where('id', $id)->lockForUpdate()->with(['payments', 'customer'])->findOrFail($id);
            $newStatus = strtolower($request->input('status'));
            $currentStatus = strtolower($order->status instanceof \App\Enums\OrderStatus ? $order->status->value : (string) $order->status);

            // Idempotency: if already in target status, return cleanly without duplicating actions
            if ($currentStatus === $newStatus) {
                return $this->successResponse(
                    $order->loadMissing(['customer', 'channel', 'items.variant.attributeValues.attribute', 'payments', 'user:id,name']),
                    'Order status is already ' . $newStatus . '.'
                );
            }

            // --- Status transition guard ---
            $allowedTransitions = [
                'pending'   => ['completed', 'cancelled'],
                'completed' => ['cancelled'],
                'cancelled' => [],  // terminal state
            ];
            if (!in_array($newStatus, $allowedTransitions[$currentStatus] ?? [], true)) {
                return $this->errorResponse(
                    "Cannot transition from '{$currentStatus}' to '{$newStatus}'.",
                    null,
                    422
                );
            }

            // --- RBAC Cancellation Guard ---
            if ($newStatus === 'cancelled') {
                $user = $request->user();
                $canCancel = $user && (
                    strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
                    || (method_exists($user, 'hasPermission') && (
                        $user->hasPermission('orders:cancel')
                        || $user->hasPermission('orders:*')
                        || $user->hasPermission('sales:*')
                        || $user->hasPermission('*')
                    ))
                );

                if (!$canCancel) {
                    return $this->errorResponse('Unauthorized to cancel orders. Manager or orders:cancel permission required.', null, 403);
                }
            }

            $order->status = strtoupper($newStatus);
            if ($request->filled('notes')) {
                $order->notes = $request->input('notes');
            }

            if ($newStatus === 'completed') {
                $order->payment_status = 'PAID';
                $order->completed_at = now();
                $method = $request->input('payment_method') ?? ($order->payments->first()?->payment_method ?? 'Cash');
                if ($order->payments->isEmpty()) {
                    $order->payments()->create([
                        'payment_method' => $method,
                        'amount' => $order->total_amount ?? $order->final_amount ?? 0,
                        'status' => 'completed',
                    ]);
                } else {
                    $order->payments()->update([
                        'payment_method' => $method,
                        'status' => 'completed',
                    ]);
                }
            } elseif ($newStatus === 'cancelled') {
                $order->payment_status = 'CANCELLED';

                // Restore stock for each order item (only executed once because of the currentStatus !== newStatus guard)
                $order->loadMissing('items.variant');
                foreach ($order->items as $orderItem) {
                    $variant = $orderItem->variant;
                    if (!$variant) continue;

                    $qtyBefore = $variant->quantity_on_hand;
                    $qtyAfter  = $qtyBefore + $orderItem->quantity;
                    $variant->increment('quantity_on_hand', $orderItem->quantity);

                    StockMovement::create([
                        'variant_id'      => $variant->id,
                        'product_id'      => $variant->product_id,
                        'movement_type'   => 'CANCELLATION_REVERSAL',
                        'quantity_change'  => +$orderItem->quantity,
                        'quantity_before' => $qtyBefore,
                        'quantity_after'  => $qtyAfter,
                        'reference_id'    => $order->order_number,
                        'notes'           => "Stock restored — order {$order->order_number} cancelled",
                        'user_id'         => $request->user()?->id,
                    ]);
                }

                // Reverse customer spend
                if ($order->customer_id && $order->total_amount > 0) {
                    $customer = Customer::find($order->customer_id);
                    if ($customer) {
                        $newPurchased = max(0, (int) $customer->total_purchased - 1);
                        $newSpent = max(0.0, round((float) $customer->total_spent - (float) $order->total_amount, 2));
                        $customer->update([
                            'total_purchased' => $newPurchased,
                            'total_spent'     => $newSpent,
                        ]);
                    }
                }
            } elseif ($newStatus === 'pending') {
                $order->payment_status = 'PENDING';
            }

            $order->save();

            \App\Events\OrderStatusChanged::dispatch($order, $currentStatus, $newStatus);
            if ($newStatus === 'cancelled') {
                $reason = $request->input('reason') ?? $request->input('notes');
                \App\Events\OrderCancelled::dispatch($order, $reason, $request->user()?->id);
            }

            return $this->successResponse(
                $order->loadMissing(['customer', 'channel', 'items.variant.attributeValues.attribute', 'payments', 'user:id,name']),
                'Order status updated successfully.'
            );
        });
    }

    /**
     * PATCH/PUT /api/v1/orders/{id}
     */
    /**
     * Resolve effective order discount across legacy `discount_amount` and `discount` columns.
     */
    private function resolveOrderDiscount(Order $order): float
    {
        $discount = (float) ($order->discount ?? 0);
        if ($discount > 0) {
            return round($discount, 2);
        }

        return round((float) ($order->discount_amount ?? 0), 2);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['nullable', 'string', 'in:COMPLETED,PENDING,CANCELLED,completed,pending,cancelled'],
            'payment_method' => ['nullable', 'string'],
            'notes' => ['nullable', 'string'],
            'delivery_address' => ['nullable', 'string'],
            'region' => ['nullable', 'string'],
            'seller_id' => ['nullable', 'string', 'uuid', 'exists:users,id'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        $hasDiscountUpdate = (array_key_exists('discount', $validated) && $validated['discount'] !== null)
            || (array_key_exists('discount_amount', $validated) && $validated['discount_amount'] !== null);

        if ($hasDiscountUpdate) {
            $user = $request->user();
            $canEditDiscount = $user && (
                strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
                || (method_exists($user, 'hasPermission') && (
                    $user->hasPermission('orders:cancel')
                    || $user->hasPermission('orders:*')
                    || $user->hasPermission('sales:*')
                    || $user->hasPermission('*')
                ))
            );

            if (!$canEditDiscount) {
                return $this->errorResponse(
                    'Unauthorized to edit order discount. orders:cancel permission required.',
                    null,
                    403
                );
            }
        }

        $paymentChangeNotice = null;
        $result = DB::transaction(function () use ($request, $id, $validated, $hasDiscountUpdate, &$paymentChangeNotice) {
            $order = Order::where('id', $id)
                ->lockForUpdate()
                ->with(['items', 'payments', 'customer'])
                ->findOrFail($id);

            $currentStatus = strtolower($order->status instanceof \App\Enums\OrderStatus ? $order->status->value : (string) $order->status);

            if ($hasDiscountUpdate && $currentStatus === 'cancelled') {
                return $this->errorResponse('Cannot edit discount on a cancelled order.', null, 422);
            }

            if (isset($validated['status'])) {
                $newStatus = strtolower($validated['status']);

                if ($hasDiscountUpdate && $newStatus === 'cancelled') {
                    return $this->errorResponse('Cannot edit discount while cancelling an order.', null, 422);
                }

                // --- Status transition guard ---
                $allowedTransitions = [
                    'pending'   => ['completed', 'cancelled'],
                    'completed' => ['cancelled'],
                    'cancelled' => [],  // terminal state
                ];
                if (!in_array($newStatus, $allowedTransitions[$currentStatus] ?? [], true)) {
                    return $this->errorResponse(
                        "Cannot transition from '{$currentStatus}' to '{$newStatus}'.",
                        null,
                        422
                    );
                }

                // --- RBAC Cancellation Guard ---
                if ($newStatus === 'cancelled') {
                    $user = $request->user();
                    $canCancel = $user && (
                        strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
                        || (method_exists($user, 'hasPermission') && (
                            $user->hasPermission('orders:cancel')
                            || $user->hasPermission('orders:*')
                            || $user->hasPermission('sales:*')
                            || $user->hasPermission('*')
                        ))
                    );

                    if (!$canCancel) {
                        return $this->errorResponse('Unauthorized to cancel orders. Manager or orders:cancel permission required.', null, 403);
                    }
                }

                $order->status = $newStatus;
                if ($newStatus === 'completed') {
                    $order->payment_status = 'PAID';
                } elseif ($newStatus === 'cancelled') {
                    $order->payment_status = 'CANCELLED';
                } elseif ($newStatus === 'pending') {
                    $order->payment_status = 'PENDING';
                }
            }

            if ($hasDiscountUpdate) {
                $rawDiscount = array_key_exists('discount', $validated) && $validated['discount'] !== null
                    ? (float) $validated['discount']
                    : (float) $validated['discount_amount'];
                $newDiscount = round(max(0.0, $rawDiscount), 2);

                $subtotal = $order->items->isNotEmpty()
                    ? round((float) $order->items->sum(fn ($it) => (float) $it->unit_price * (int) $it->quantity), 2)
                    : round((float) ($order->subtotal ?? 0), 2);

                if ($newDiscount > $subtotal) {
                    return $this->errorResponse(
                        'Discount cannot exceed order subtotal of $' . number_format($subtotal, 2) . '.',
                        null,
                        422
                    );
                }

                $oldTotal = round((float) ($order->total_amount ?? $order->final_amount ?? 0), 2);
                $delivery = round((float) ($order->delivery_cost ?? 0), 2);
                $taxRate = (float) ($order->tax_rate ?? 0);
                $oldTaxAmount = round((float) ($order->tax_amount ?? 0), 2);

                $taxable = max(0.0, round($subtotal - $newDiscount, 2));
                $newTaxAmount = $taxRate > 0
                    ? round($taxable * ($taxRate / 100), 2)
                    : $oldTaxAmount;
                $newTotal = max(0.0, round($taxable + $newTaxAmount + $delivery, 2));

                $order->subtotal        = $subtotal;
                $order->discount        = $newDiscount;
                $order->discount_amount = $newDiscount;
                $order->tax_amount      = $newTaxAmount;
                $order->total_amount    = $newTotal;
                $order->final_amount    = $newTotal;

                if ($order->payments->isNotEmpty()) {
                    $firstPayment = $order->payments->first();
                    if ($firstPayment instanceof Payment) {
                        $firstPayment->update(['amount' => $newTotal]);
                    }
                    if ($order->payments->count() > 1) {
                        $order->payments->slice(1)->each(function ($p) {
                            $p->update(['amount' => 0]);
                        });
                    }
                }

                $totalDelta = round($newTotal - $oldTotal, 2);
                if ($order->customer_id && $totalDelta != 0.0) {
                    $customer = Customer::find($order->customer_id);
                    if ($customer) {
                        $customer->update([
                            'total_spent' => max(0.0, round((float) $customer->total_spent + $totalDelta, 2)),
                        ]);
                    }
                }
            }

            if (array_key_exists('notes', $validated)) {
                $order->notes = $validated['notes'];
            }
            if (array_key_exists('delivery_address', $validated)) {
                $order->delivery_address = $validated['delivery_address'];
            }
            if (array_key_exists('region', $validated)) {
                $order->region = $validated['region'];
            }
            if (array_key_exists('seller_id', $validated)) {
                $oldSellerId = $order->seller_id ?: null;
                $newSellerId = $validated['seller_id'] ?: null;
                if ($newSellerId !== $oldSellerId) {
                    $actorRole = strtoupper(trim((string) ($request->user()?->role ?? '')));
                    if (!in_array($actorRole, ['ADMIN', 'SUPER_ADMIN'], true)) {
                        return $this->errorResponse(
                            'Only Admin or Super Admin can reassign the order seller.',
                            null,
                            403
                        );
                    }
                }
                $order->seller_id = $newSellerId;
                if ($oldSellerId && $oldSellerId !== $newSellerId) {
                    $orderDate = $order->created_at?->toDateString();
                    \App\Models\SellerDailySettlement::where('seller_id', $oldSellerId)
                        ->where('settlement_date', $orderDate)
                        ->update(['status' => 'REVISED']);
                }
            }

            if (!empty($validated['payment_method']) && $order->payments->isNotEmpty()) {
                $newMethod = trim((string) $validated['payment_method']);
                $firstPayment = $order->payments->first();
                if ($firstPayment instanceof Payment) {
                    $oldMethod = trim((string) ($firstPayment->payment_method ?? ''));
                    if (strcasecmp($oldMethod, $newMethod) !== 0) {
                        if ($currentStatus === 'cancelled') {
                            return $this->errorResponse(
                                'Cannot change payment method on a cancelled order.',
                                null,
                                422
                            );
                        }

                        $actor = $request->user();
                        $actorRole = strtoupper(trim((string) ($actor?->role ?? '')));
                        $isPrivileged = in_array($actorRole, ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], true);

                        if (!$isPrivileged) {
                            $orderDay = $order->created_at?->copy()->setTimezone('Asia/Phnom_Penh')->toDateString();
                            // 3-day reconciliation window in Cambodia time: today + previous 2 calendar days
                            $cutoffDay = now()->setTimezone('Asia/Phnom_Penh')->subDays(2)->toDateString();
                            if (!$orderDay || $orderDay < $cutoffDay) {
                                return $this->errorResponse(
                                    'Sellers can only change payment method within 3 days. Please contact a Manager or Admin with a reason for older orders.',
                                    null,
                                    403
                                );
                            }
                        }

                        $firstPayment->update([
                            'payment_method' => $newMethod,
                        ]);

                        $stamp = now()->setTimezone('Asia/Phnom_Penh')->format('d M H:i');
                        $actorName = $actor?->name ?: 'Staff';
                        $auditLine = "[Payment: {$oldMethod} → {$newMethod} by {$actorName} • {$stamp}]";
                        $existingNotes = trim((string) ($order->notes ?? ''));
                        $order->notes = $existingNotes !== '' ? "{$existingNotes}\n{$auditLine}" : $auditLine;

                        $paymentChangeNotice = [
                            'order'      => $order,
                            'old_method' => $oldMethod ?: 'Unknown',
                            'new_method' => $newMethod,
                            'actor_name' => $actor?->name,
                        ];
                    }
                }
            }

            $order->save();

            return $this->successResponse(
                $order->load(['customer', 'channel', 'items.product', 'items.variant.attributeValues.attribute', 'returns.cancelledByUser:id,name,role', 'payments', 'user:id,name', 'seller:id,name,role']),
                'Order updated successfully.'
            );
        });

        if ($paymentChangeNotice !== null) {
            try {
                $this->telegramService->notifyPaymentMethodChanged(
                    $paymentChangeNotice['order'],
                    $paymentChangeNotice['old_method'],
                    $paymentChangeNotice['new_method'],
                    $paymentChangeNotice['actor_name']
                );
            } catch (\Throwable $e) {
                Log::warning('Failed to send Telegram payment method change notification: ' . $e->getMessage());
            }
        }

        return $result;
    }

    /**
     * POST /api/v1/orders/{id}/items/{itemId}/swap
     * Atomically swap an order line item's size/variant (and/or non-stock options like Color)
     * within the same product. Logs RETURN (+qty) and SALE (-qty) stock movements, archives the
     * swapped-out variant in order_returns, recalculates totals if price changed, and sends 1 Telegram alert.
     */
    public function swapItem(Request $request, string $id, string $itemId): JsonResponse
    {
        $user = $request->user();
        $canSwap = $user && (
            strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || (method_exists($user, 'hasPermission') && (
                $user->hasPermission('orders:cancel')
                || $user->hasPermission('orders:*')
                || $user->hasPermission('sales:*')
                || $user->hasPermission('*')
            ))
        );

        if (!$canSwap) {
            return $this->errorResponse(
                'Unauthorized to swap order items. orders:cancel permission required.',
                null,
                403
            );
        }

        $validated = $request->validate([
            'new_variant_id' => ['required', 'string', 'uuid', 'exists:product_variants,id'],
            'quantity'       => ['nullable', 'integer', 'min:1'],
            'new_options'    => ['nullable', 'array'],
            'reason'         => ['required', 'string', 'max:500'],
        ]);

        $reason = trim((string) $validated['reason']);
        if ($reason === '') {
            return $this->errorResponse('A reason is required to swap an item.', null, 422);
        }

        $swapNotice = null;

        $result = DB::transaction(function () use ($id, $itemId, $validated, $reason, $user, &$swapNotice) {
            $order = Order::where('id', $id)
                ->lockForUpdate()
                ->with(['items.product', 'items.variant.attributeValues.attribute', 'payments', 'customer'])
                ->findOrFail($id);

            $currentStatus = strtolower($order->status instanceof \App\Enums\OrderStatus ? $order->status->value : (string) $order->status);
            if (!in_array($currentStatus, ['completed', 'pending'], true)) {
                return $this->errorResponse(
                    "Cannot swap items on an order with status '{$currentStatus}'.",
                    null,
                    422
                );
            }

            /** @var OrderItem|null $orderItem */
            $orderItem = $order->items->firstWhere('id', $itemId);
            if (!$orderItem) {
                return $this->errorResponse('Order line item not found on this order.', null, 404);
            }

            $itemQty = (int) $orderItem->quantity;
            $swapQty = isset($validated['quantity']) ? (int) $validated['quantity'] : $itemQty;
            if ($swapQty > $itemQty) {
                return $this->errorResponse(
                    "Cannot swap {$swapQty} units when only {$itemQty} are on this line item.",
                    null,
                    422
                );
            }

            $oldVariantId = $orderItem->variant_id;
            $newVariantId = $validated['new_variant_id'];

            // Lock variants in deterministic UUID order to prevent deadlocks
            $variantIdsToLock = array_values(array_unique(array_filter([$oldVariantId, $newVariantId])));
            sort($variantIdsToLock);
            $lockedVariants = ProductVariant::whereIn('id', $variantIdsToLock)
                ->lockForUpdate()
                ->with(['attributeValues.attribute', 'product'])
                ->get()
                ->keyBy('id');

            $oldVariant = $oldVariantId ? $lockedVariants->get($oldVariantId) : null;
            $newVariant = $lockedVariants->get($newVariantId);
            if (!$newVariant) {
                return $this->errorResponse('Selected replacement variant was not found.', null, 404);
            }

            $expectedProductId = $orderItem->product_id ?? $oldVariant?->product_id;
            if ($expectedProductId && (string) $newVariant->product_id !== (string) $expectedProductId) {
                return $this->errorResponse(
                    'Can only swap to another size or variant of the same product.',
                    null,
                    422
                );
            }

            $oldOptions = is_array($orderItem->options) ? $orderItem->options : [];
            $hasNewOptions = array_key_exists('new_options', $validated) && $validated['new_options'] !== null;
            $newOptions = $hasNewOptions
                ? array_filter(
                    $validated['new_options'],
                    fn ($v) => $v !== null && trim((string) $v) !== ''
                )
                : $oldOptions;

            $normOpts = static function (array $opts): string {
                ksort($opts);
                return json_encode(array_map('strval', $opts)) ?: '{}';
            };

            $variantChanged = (string) $oldVariantId !== (string) $newVariantId;
            $optionsChanged = $hasNewOptions && $normOpts($newOptions) !== $normOpts($oldOptions);

            if (!$variantChanged && !$optionsChanged) {
                return $this->errorResponse('Select a different size or option to swap.', null, 422);
            }

            $formatLabel = static function (?ProductVariant $variant, array $opts): string {
                $parts = [];
                if ($variant && $variant->relationLoaded('attributeValues') && $variant->attributeValues->isNotEmpty()) {
                    foreach ($variant->attributeValues as $av) {
                        if ($av->value_name) {
                            $parts[] = $av->value_name;
                        }
                    }
                } elseif ($variant?->name) {
                    $parts[] = $variant->name;
                } elseif ($variant?->sku) {
                    $parts[] = $variant->sku;
                }
                foreach ($opts as $k => $v) {
                    $val = trim((string) $v);
                    if ($val !== '') {
                        $parts[] = is_string($k) ? "{$k}: {$val}" : $val;
                    }
                }
                return !empty($parts) ? implode(' / ', $parts) : 'Default';
            };

            $oldLabel = $formatLabel($oldVariant, $oldOptions);
            $newLabel = $formatLabel($newVariant, $newOptions);
            $productName = $orderItem->product?->name
                ?? $oldVariant?->product?->name
                ?? $newVariant->product?->name
                ?? 'Product';

            $oldUnitPrice = round((float) $orderItem->unit_price, 2);
            $newUnitPrice = $variantChanged && (float) ($newVariant->selling_price ?? 0) > 0
                ? round((float) $newVariant->selling_price, 2)
                : $oldUnitPrice;

            if ($variantChanged) {
                if ((int) $newVariant->quantity_on_hand < $swapQty) {
                    return $this->errorResponse(
                        "Not enough stock for {$newLabel} ({$newVariant->quantity_on_hand} available, {$swapQty} needed).",
                        null,
                        422
                    );
                }

                if ($oldVariant) {
                    $oldBefore = (int) $oldVariant->quantity_on_hand;
                    $oldVariant->increment('quantity_on_hand', $swapQty);
                    StockMovement::create([
                        'variant_id'      => $oldVariant->id,
                        'product_id'      => $oldVariant->product_id,
                        'movement_type'   => MovementType::RETURN->value,
                        'quantity_change' => +$swapQty,
                        'quantity_before' => $oldBefore,
                        'quantity_after'  => $oldBefore + $swapQty,
                        'reference_id'    => $order->order_number,
                        'notes'           => "Size swap out — {$swapQty}× {$productName} ({$oldLabel} → {$newLabel}): {$reason}",
                        'user_id'         => $user?->id,
                    ]);
                }

                $newBefore = (int) $newVariant->quantity_on_hand;
                $newVariant->decrement('quantity_on_hand', $swapQty);
                StockMovement::create([
                    'variant_id'      => $newVariant->id,
                    'product_id'      => $newVariant->product_id,
                    'movement_type'   => MovementType::SALE->value,
                    'quantity_change' => -$swapQty,
                    'quantity_before' => $newBefore,
                    'quantity_after'  => $newBefore - $swapQty,
                    'reference_id'    => $order->order_number,
                    'notes'           => "Size swap in — {$swapQty}× {$productName} ({$oldLabel} → {$newLabel}): {$reason}",
                    'user_id'         => $user?->id,
                ]);
            }

            if ($swapQty === $itemQty) {
                $newLineTotal = round($newUnitPrice * $swapQty, 2);
                $orderItem->update([
                    'variant_id'   => $newVariant->id,
                    'product_id'   => $newVariant->product_id,
                    'unit_price'   => $newUnitPrice,
                    'total_price'  => $newLineTotal,
                    'subtotal'     => $newLineTotal,
                    'final_amount' => $newLineTotal,
                    'options'      => !empty($newOptions) ? $newOptions : null,
                ]);
            } else {
                $remainingQty = $itemQty - $swapQty;
                $remainingTotal = round($oldUnitPrice * $remainingQty, 2);
                $orderItem->update([
                    'quantity'     => $remainingQty,
                    'total_price'  => $remainingTotal,
                    'subtotal'     => $remainingTotal,
                    'final_amount' => $remainingTotal,
                ]);

                $newLineTotal = round($newUnitPrice * $swapQty, 2);
                OrderItem::create([
                    'order_id'        => $order->id,
                    'product_id'      => $newVariant->product_id,
                    'variant_id'      => $newVariant->id,
                    'quantity'        => $swapQty,
                    'unit_price'      => $newUnitPrice,
                    'total_price'     => $newLineTotal,
                    'subtotal'        => $newLineTotal,
                    'discount_amount' => 0,
                    'final_amount'    => $newLineTotal,
                    'options'         => !empty($newOptions) ? $newOptions : null,
                ]);
            }

            $oldTotal = round((float) ($order->total_amount ?? $order->final_amount ?? 0), 2);
            $oldDiscount = $this->resolveOrderDiscount($order);
            $freshItems = OrderItem::where('order_id', $order->id)->get();
            $newSubtotal = round((float) $freshItems->sum(fn ($it) => (float) $it->unit_price * (int) $it->quantity), 2);
            $newDiscount = min($oldDiscount, $newSubtotal);
            $delivery = round((float) ($order->delivery_cost ?? 0), 2);
            $taxRate = (float) ($order->tax_rate ?? 0);
            $oldTaxAmount = round((float) ($order->tax_amount ?? 0), 2);
            $taxable = max(0.0, round($newSubtotal - $newDiscount, 2));
            $newTaxAmount = $taxRate > 0 ? round($taxable * ($taxRate / 100), 2) : $oldTaxAmount;
            $newTotal = max(0.0, round($taxable + $newTaxAmount + $delivery, 2));

            $totalDelta = round($newTotal - $oldTotal, 2);
            $refundTotal = $totalDelta < 0 ? round(abs($totalDelta), 2) : 0.0;
            $linePriceDelta = round(($newUnitPrice - $oldUnitPrice) * $swapQty, 2);

            $auditReason = mb_substr("Swapped {$oldLabel} → {$newLabel}: {$reason}", 0, 500);
            OrderReturn::create([
                'order_id'           => $order->id,
                'order_item_id'      => $orderItem->id,
                'product_id'         => $orderItem->product_id ?? $oldVariant?->product_id,
                'variant_id'         => $oldVariantId,
                'product_name'       => $productName,
                'sku'                => $oldVariant?->sku,
                'variant_label'      => $oldLabel,
                'quantity_returned'  => $swapQty,
                'unit_price'         => $oldUnitPrice,
                'line_refund'        => $linePriceDelta < 0 ? round(abs($linePriceDelta), 2) : 0.0,
                'order_refund_total' => $refundTotal,
                'discount_before'    => $oldDiscount,
                'discount_after'     => $newDiscount,
                'delivery_refunded'  => 0.0,
                'tax_refunded'       => max(0.0, round($oldTaxAmount - $newTaxAmount, 2)),
                'reason'             => $auditReason,
                'cancelled_by'       => $user?->id,
                'created_at'         => now(),
            ]);

            if (abs($totalDelta) > 0.001 || abs($newDiscount - $oldDiscount) > 0.001 || abs($newSubtotal - (float) $order->subtotal) > 0.001) {
                $order->subtotal        = $newSubtotal;
                $order->discount        = $newDiscount;
                $order->discount_amount = $newDiscount;
                $order->tax_amount      = $newTaxAmount;
                $order->total_amount    = $newTotal;
                $order->final_amount    = $newTotal;
                $order->save();

                if ($order->payments->isNotEmpty()) {
                    $firstPayment = $order->payments->first();
                    if ($firstPayment instanceof Payment) {
                        $firstPayment->update(['amount' => $newTotal]);
                    }
                    if ($order->payments->count() > 1) {
                        $order->payments->slice(1)->each(function ($p) {
                            $p->update(['amount' => 0]);
                        });
                    }
                }

                if ($order->customer_id && abs($totalDelta) > 0.001) {
                    $customer = Customer::find($order->customer_id);
                    if ($customer) {
                        $customer->update([
                            'total_spent' => max(0.0, round((float) $customer->total_spent + $totalDelta, 2)),
                        ]);
                    }
                }
            }

            $swapNotice = [
                'order'        => $order,
                'product_name' => $productName,
                'old_label'    => $oldLabel,
                'new_label'    => $newLabel,
                'quantity'     => $swapQty,
                'old_total'    => $oldTotal,
                'new_total'    => $newTotal,
                'actor_name'   => $user?->name,
                'reason'       => $reason,
            ];

            $fresh = Order::with([
                'customer',
                'channel',
                'items.product',
                'items.variant.attributeValues.attribute',
                'returns.cancelledByUser:id,name,role',
                'payments',
                'user:id,name',
                'seller:id,name,role',
            ])->findOrFail($order->id);

            return $this->successResponse(
                $fresh,
                "Swapped {$swapQty}× {$productName}: {$oldLabel} → {$newLabel}."
            );
        });

        if ($swapNotice !== null) {
            try {
                $this->telegramService->notifyOrderItemSwapped(
                    $swapNotice['order'],
                    $swapNotice['product_name'],
                    $swapNotice['old_label'],
                    $swapNotice['new_label'],
                    $swapNotice['quantity'],
                    $swapNotice['old_total'],
                    $swapNotice['new_total'],
                    $swapNotice['actor_name'],
                    $swapNotice['reason']
                );
            } catch (\Throwable $e) {
                Log::warning('Failed to send Telegram order item swap notification: ' . $e->getMessage());
            }
        }

        return $result;
    }

    /**
     * POST /api/v1/orders/{id}/partial-cancel
     * Return/cancel selected line items (full or partial qty) on a COMPLETED or PENDING order.
     * Restores stock directly via RETURN movements, updates order totals/payments cleanly,
     * deletes fully-returned order_items rows while archiving immutable records in order_returns,
     * and sends 1 Telegram notification.
     */
    public function partialCancel(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        $canCancel = $user && (
            strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || (method_exists($user, 'hasPermission') && (
                $user->hasPermission('orders:cancel')
                || $user->hasPermission('orders:*')
                || $user->hasPermission('sales:*')
                || $user->hasPermission('*')
            ))
        );

        if (!$canCancel) {
            return $this->errorResponse(
                'Unauthorized to cancel order items. orders:cancel permission required.',
                null,
                403
            );
        }

        $validated = $request->validate([
            'items'                 => ['required', 'array', 'min:1'],
            'items.*.order_item_id' => ['required', 'string', 'uuid', 'distinct'],
            'items.*.quantity'      => ['required', 'integer', 'min:1'],
            'discount_mode'         => ['nullable', 'string', 'in:prorate,remove,keep,manual'],
            'new_discount'          => ['nullable', 'numeric', 'min:0'],
            'refund_delivery'       => ['nullable', 'boolean'],
            'reason'                => ['required', 'string', 'max:500'],
        ]);

        $reason = trim((string) $validated['reason']);
        if ($reason === '') {
            return $this->errorResponse('A cancellation reason is required.', null, 422);
        }

        $telegramData = null;

        $result = DB::transaction(function () use ($validated, $reason, $user, $id, &$telegramData) {
            $order = Order::where('id', $id)
                ->lockForUpdate()
                ->with(['items.product', 'items.variant.attributeValues.attribute', 'payments', 'customer', 'channel', 'seller:id,name,role', 'user:id,name'])
                ->findOrFail($id);

            $currentStatus = strtolower($order->status instanceof \App\Enums\OrderStatus ? $order->status->value : (string) $order->status);
            if (!in_array($currentStatus, ['completed', 'pending'], true)) {
                return $this->errorResponse(
                    "Cannot partially cancel an order with status '{$currentStatus}'.",
                    null,
                    422
                );
            }

            $itemsById = $order->items->keyBy('id');
            $returnRequests = [];
            foreach ($validated['items'] as $reqItem) {
                $itemId = $reqItem['order_item_id'];
                if (!$itemsById->has($itemId)) {
                    return $this->errorResponse(
                        'One or more selected items do not belong to this order.',
                        null,
                        422
                    );
                }
                $orderItem = $itemsById->get($itemId);
                $qty = (int) $reqItem['quantity'];
                if ($qty > (int) $orderItem->quantity) {
                    return $this->errorResponse(
                        "Cannot return {$qty} units when only {$orderItem->quantity} remain on line item.",
                        null,
                        422
                    );
                }
                $returnRequests[$itemId] = $qty;
            }

            $oldSubtotal  = round((float) $order->items->sum(fn ($it) => (float) $it->unit_price * (int) $it->quantity), 2);
            $oldDiscount  = $this->resolveOrderDiscount($order);
            $oldDelivery  = round((float) ($order->delivery_cost ?? 0), 2);
            $oldTaxRate   = (float) ($order->tax_rate ?? 0);
            $oldTaxAmount = round((float) ($order->tax_amount ?? 0), 2);
            $oldTotal     = round((float) ($order->total_amount ?? $order->final_amount ?? 0), 2);

            $totalOriginalUnits = (int) $order->items->sum('quantity');
            $totalReturnedUnits = (int) array_sum($returnRequests);
            $remainingUnits     = max(0, $totalOriginalUnits - $totalReturnedUnits);
            $allReturned        = $remainingUnits === 0;

            $returnedSubtotal = 0.0;
            foreach ($returnRequests as $itemId => $qty) {
                $returnedSubtotal += (float) $itemsById->get($itemId)->unit_price * $qty;
            }
            $returnedSubtotal  = round($returnedSubtotal, 2);
            $remainingSubtotal = max(0.0, round($oldSubtotal - $returnedSubtotal, 2));

            $discountMode   = strtolower((string) ($validated['discount_mode'] ?? 'prorate'));
            $refundDelivery = (bool) ($validated['refund_delivery'] ?? false);

            if ($allReturned) {
                $newDiscount      = 0.0;
                $newTaxAmount     = 0.0;
                $deliveryRefunded = $oldDelivery;
                $newDelivery      = 0.0;
                $newTotal         = 0.0;
                $refundTotal      = $oldTotal;
            } else {
                $newDiscount = match ($discountMode) {
                    'remove' => 0.0,
                    'keep'   => min($oldDiscount, $remainingSubtotal),
                    'manual' => round(min(max((float) ($validated['new_discount'] ?? 0), 0.0), $remainingSubtotal), 2),
                    default  => $oldSubtotal > 0
                        ? round(min($oldDiscount * ($remainingSubtotal / $oldSubtotal), $remainingSubtotal), 2)
                        : 0.0,
                };

                $deliveryRefunded = $refundDelivery ? $oldDelivery : 0.0;
                $newDelivery      = max(0.0, round($oldDelivery - $deliveryRefunded, 2));
                $newTaxable       = max(0.0, round($remainingSubtotal - $newDiscount, 2));
                $newTaxAmount     = $oldTaxRate > 0
                    ? round($newTaxable * ($oldTaxRate / 100), 2)
                    : ($oldTaxAmount > 0 && $oldSubtotal > 0
                        ? round($oldTaxAmount * ($remainingSubtotal / $oldSubtotal), 2)
                        : 0.0);
                $newTotal    = max(0.0, round($newTaxable + $newTaxAmount + $newDelivery, 2));
                $refundTotal = max(0.0, round($oldTotal - $newTotal, 2));
            }

            $taxRefunded = max(0.0, round($oldTaxAmount - $newTaxAmount, 2));

            $returnedItemsSummary = [];
            foreach ($returnRequests as $itemId => $qty) {
                $orderItem = $itemsById->get($itemId);
                $variant   = $orderItem->variant;
                $unitPrice = round((float) $orderItem->unit_price, 2);
                $lineRefund = round($unitPrice * $qty, 2);

                $prodName = $orderItem->product?->name
                    ?? $variant?->product?->name
                    ?? $orderItem->product_name
                    ?? 'Product';
                $sku = $variant?->sku ?? $orderItem->sku ?? null;

                $variantAttrs = [];
                if ($variant && $variant->relationLoaded('attributeValues') && $variant->attributeValues->isNotEmpty()) {
                    foreach ($variant->attributeValues as $av) {
                        if ($av->value_name) {
                            $variantAttrs[] = $av->value_name;
                        }
                    }
                }
                if (is_array($orderItem->options)) {
                    foreach ($orderItem->options as $k => $v) {
                        if ($v) {
                            $variantAttrs[] = "{$k}: {$v}";
                        }
                    }
                }
                $variantLabel = !empty($variantAttrs) ? implode(' / ', $variantAttrs) : ($variant?->name ?? null);

                OrderReturn::create([
                    'order_id'           => $order->id,
                    'order_item_id'      => $orderItem->id,
                    'product_id'         => $orderItem->product_id ?? $variant?->product_id,
                    'variant_id'         => $orderItem->variant_id,
                    'product_name'       => $prodName,
                    'sku'                => $sku,
                    'variant_label'      => $variantLabel,
                    'quantity_returned'  => $qty,
                    'unit_price'         => $unitPrice,
                    'line_refund'        => $lineRefund,
                    'order_refund_total' => $refundTotal,
                    'discount_before'    => $oldDiscount,
                    'discount_after'     => $newDiscount,
                    'delivery_refunded'  => $deliveryRefunded,
                    'tax_refunded'       => $taxRefunded,
                    'reason'             => $reason,
                    'cancelled_by'       => $user?->id,
                    'created_at'         => now(),
                ]);

                if ($variant) {
                    $qtyBefore = (int) $variant->quantity_on_hand;
                    $qtyAfter  = $qtyBefore + $qty;
                    $variant->increment('quantity_on_hand', $qty);

                    StockMovement::create([
                        'variant_id'      => $variant->id,
                        'product_id'      => $variant->product_id,
                        'movement_type'   => $allReturned ? 'CANCELLATION_REVERSAL' : MovementType::RETURN->value,
                        'quantity_change' => +$qty,
                        'quantity_before' => $qtyBefore,
                        'quantity_after'  => $qtyAfter,
                        'reference_id'    => $order->order_number,
                        'notes'           => ($allReturned ? 'Full cancel' : 'Partial cancel') . " — {$qty}× {$prodName} ({$order->order_number}): {$reason}",
                        'user_id'         => $user?->id,
                    ]);
                }

                $returnedItemsSummary[] = [
                    'product_name'      => $prodName,
                    'sku'               => $sku,
                    'variant_label'     => $variantLabel,
                    'quantity_returned' => $qty,
                    'line_refund'       => $lineRefund,
                ];

                $remainingQty = (int) $orderItem->quantity - $qty;
                if ($remainingQty <= 0) {
                    $orderItem->delete();
                } else {
                    $newLineTotal = round($unitPrice * $remainingQty, 2);
                    $orderItem->update([
                        'quantity'     => $remainingQty,
                        'total_price'  => $newLineTotal,
                        'subtotal'     => $newLineTotal,
                        'final_amount' => $newLineTotal,
                    ]);
                }
            }

            if ($allReturned) {
                $order->status         = 'CANCELLED';
                $order->payment_status = 'CANCELLED';
                $order->notes          = $reason;
            } else {
                $order->subtotal        = $remainingSubtotal;
                $order->discount        = $newDiscount;
                $order->discount_amount = $newDiscount;
                $order->delivery_cost   = $newDelivery;
                $order->tax_amount      = $newTaxAmount;
                $order->total_amount    = $newTotal;
                $order->final_amount    = $newTotal;

                if ($order->payments->isNotEmpty()) {
                    $firstPayment = $order->payments->first();
                    if ($firstPayment instanceof Payment) {
                        $firstPayment->update(['amount' => $newTotal]);
                    }
                    if ($order->payments->count() > 1) {
                        $order->payments->slice(1)->each(function ($p) {
                            $p->update(['amount' => 0]);
                        });
                    }
                }
            }
            $order->save();

            if ($order->customer_id && $refundTotal > 0) {
                $customer = Customer::find($order->customer_id);
                if ($customer) {
                    $updates = [
                        'total_spent' => max(0.0, round((float) $customer->total_spent - $refundTotal, 2)),
                    ];
                    if ($allReturned) {
                        $updates['total_purchased'] = max(0, (int) $customer->total_purchased - 1);
                    }
                    $customer->update($updates);
                }
            }

            if ($allReturned) {
                \App\Events\OrderStatusChanged::dispatch($order, $currentStatus, 'cancelled');
                \App\Events\OrderCancelled::dispatch($order, $reason, $user?->id);
            } else {
                $telegramData = [
                    'order'            => $order,
                    'returned_items'   => $returnedItemsSummary,
                    'old_total'        => $oldTotal,
                    'new_total'        => $newTotal,
                    'refund_total'     => $refundTotal,
                    'discount_before'  => $oldDiscount,
                    'discount_after'   => $newDiscount,
                    'delivery_refunded' => $deliveryRefunded,
                    'actor_name'       => $user?->name,
                    'reason'           => $reason,
                ];
            }

            $fresh = Order::with([
                'customer',
                'channel',
                'items.product',
                'items.variant.attributeValues.attribute',
                'returns.cancelledByUser:id,name,role',
                'payments',
                'user:id,name',
                'seller:id,name,role',
            ])->findOrFail($order->id);

            return $this->successResponse(
                $fresh,
                $allReturned
                    ? "All items returned — order #{$fresh->order_number} cancelled."
                    : 'Partial cancellation processed. Refund: $' . number_format($refundTotal, 2),
            );
        });

        if ($telegramData !== null) {
            try {
                $this->telegramService->notifyPartialOrderCancelled(
                    $telegramData['order'],
                    $telegramData['returned_items'],
                    $telegramData['old_total'],
                    $telegramData['new_total'],
                    $telegramData['refund_total'],
                    $telegramData['discount_before'],
                    $telegramData['discount_after'],
                    $telegramData['delivery_refunded'],
                    $telegramData['actor_name'],
                    $telegramData['reason']
                );
            } catch (\Throwable $e) {
                Log::warning('[OrderController] Partial cancel Telegram alert failed: ' . $e->getMessage());
            }
        }

        return $result;
    }
}

