<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Models\PriceCalculation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PriceCalculationController extends BaseApiController
{
    /**
     * GET /api/v1/price-calculations
     */
    public function index(Request $request): JsonResponse
    {
        $query = PriceCalculation::query()->with(['creator:id,name,role']);

        if ($request->filled('search')) {
            $search = trim((string) $request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('style_code', 'like', "%{$search}%")
                    ->orWhere('product_name', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%");
            });
        }

        $perPage = min(max((int) $request->input('per_page', 50), 1), 100);
        $records = $query->latest('created_at')->paginate($perPage);

        return $this->paginatedResponse($records);
    }

    /**
     * POST /api/v1/price-calculations
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $this->validatePayload($request);
        $computed = self::computePricing($validated);

        $record = PriceCalculation::create(array_merge($validated, $computed, [
            'created_by' => $request->user()?->id,
        ]));
        $record->loadMissing('creator:id,name,role');

        return $this->createdResponse($record, 'Price calculation saved.');
    }

    /**
     * PUT/PATCH /api/v1/price-calculations/{id}
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $record = PriceCalculation::findOrFail($id);
        $validated = $this->validatePayload($request);
        $computed = self::computePricing($validated);

        $record->update(array_merge($validated, $computed));
        $record->loadMissing('creator:id,name,role');

        return $this->successResponse($record, 'Price calculation updated.');
    }

    /**
     * DELETE /api/v1/price-calculations/{id}
     */
    public function destroy(string $id): JsonResponse
    {
        $record = PriceCalculation::findOrFail($id);
        $record->delete();

        return $this->successResponse(null, 'Price calculation deleted.');
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'style_code'          => ['nullable', 'string', 'max:100'],
            'product_name'        => ['nullable', 'string', 'max:255'],
            'order_price_cny'     => ['required', 'numeric', 'gt:0'],
            'exchange_rate'       => ['required', 'numeric', 'gt:0'],
            'import_delivery_usd' => ['required', 'numeric', 'min:0'],
            'margin_percent'      => ['required', 'numeric', 'min:0'],
            'marketing_cost_usd'  => ['required', 'numeric', 'min:0'],
            'local_delivery_usd'  => ['required', 'numeric', 'min:0'],
            'staffing_cost_usd'   => ['required', 'numeric', 'min:0'],
            'final_price_1'       => ['nullable', 'numeric', 'min:0'],
            'final_price_2'       => ['nullable', 'numeric', 'min:0'],
            'final_price_3'       => ['nullable', 'numeric', 'min:0'],
            'notes'               => ['nullable', 'string', 'max:1000'],
        ]);
    }

    /**
     * Authoritative CNY-to-USD selling price calculation matching the workbook rules.
     */
    public static function computePricing(array $input): array
    {
        $cny = (float) $input['order_price_cny'];
        $rate = (float) $input['exchange_rate'];
        $importDelivery = (float) ($input['import_delivery_usd'] ?? 0.20);
        $marginPct = (float) ($input['margin_percent'] ?? 90.0);
        $marketingCost = (float) ($input['marketing_cost_usd'] ?? 0.30);
        $localDelivery = (float) ($input['local_delivery_usd'] ?? 0.70);
        $staffingCost = (float) ($input['staffing_cost_usd'] ?? 0.32);

        $rawUsd = $rate > 0 ? ($cny / $rate) : 0.0;
        $orderPriceUsd = round($rawUsd, 2);

        // Excel ROUNDUP(rawUsd + (margin% * rawUsd), 2) with tiny epsilon to protect exact decimals
        $rawMarginPrice = $rawUsd * (1.0 + ($marginPct / 100.0));
        $marginPriceUsd = ceil(($rawMarginPrice * 100.0) - 1e-9) / 100.0;

        $calculatedSellPrice = round($marginPriceUsd + $marketingCost + $localDelivery, 2);
        $totalCostUsd = round($orderPriceUsd + $importDelivery + $staffingCost + $marketingCost, 2);

        $finalPrice1 = isset($input['final_price_1']) && $input['final_price_1'] !== null
            ? (float) $input['final_price_1']
            : null;

        $effectiveSell = $finalPrice1 !== null ? $finalPrice1 : $calculatedSellPrice;
        $netProfitUsd = round($effectiveSell - $totalCostUsd, 2);
        $netProfitMarginPct = $effectiveSell > 0
            ? round(($netProfitUsd / $effectiveSell) * 100.0, 1)
            : 0.0;

        return [
            'order_price_usd'       => $orderPriceUsd,
            'margin_price_usd'      => $marginPriceUsd,
            'calculated_sell_price' => $calculatedSellPrice,
            'total_cost_usd'        => $totalCostUsd,
            'net_profit_usd'        => $netProfitUsd,
            'net_profit_margin_pct' => $netProfitMarginPct,
        ];
    }
}
