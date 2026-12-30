<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Http\Requests\Api\V1\StoreProductRequest;
use App\Http\Requests\Api\V1\UpdateProductRequest;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Services\BarcodeScannerService;
use App\Services\ProductExportService;
use App\Services\VariantGeneratorService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProductController extends BaseApiController
{
    public function __construct(
        private readonly VariantGeneratorService $variantGenerator,
        private readonly BarcodeScannerService $scanner,
        private readonly ProductExportService $productExport
    ) {}

    private function sortProductVariants(Product $product): void
    {
        if ($product->relationLoaded('variants') && $product->variants->count() > 1) {
            $product->setRelation('variants', $this->scanner->sortVariants($product->variants));
        }
    }

    private function canViewCosts(?\App\Models\User $user): bool
    {
        if (!$user) {
            return false;
        }
        return strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || $user->hasPermission('reports:view')
            || $user->hasPermission('products:create')
            || $user->hasPermission('products:update')
            || $user->hasPermission('inventory:restock');
    }

    private function redactProductCosts(Product $product): void
    {
        $product->purchase_price = null;
        if ($product->relationLoaded('variants')) {
            foreach ($product->variants as $variant) {
                $variant->cost_price = null;
                $variant->cost_price_override = null;
            }
        }
    }

    private function applyListingFilters(Builder $query, Request $request): void
    {
        if ($request->filled('search')) {
            $term = mb_strtolower(trim($request->string('search')->toString()), 'UTF-8');
            $search = '%' . $term . '%';
            $query->where(fn ($q) =>
                $q->whereRaw('LOWER(name) LIKE ?', [$search])
                  ->orWhereRaw('LOWER(COALESCE(barcode, \'\')) LIKE ?', [$search])
                  ->orWhereRaw('LOWER(COALESCE(sku, \'\')) LIKE ?', [$search])
                  ->orWhereHas('variants', fn ($vq) =>
                      $vq->whereRaw('LOWER(COALESCE(name, \'\')) LIKE ?', [$search])
                        ->orWhereRaw('LOWER(COALESCE(barcode, \'\')) LIKE ?', [$search])
                        ->orWhereRaw('LOWER(COALESCE(sku, \'\')) LIKE ?', [$search])
                  )
            );
        }

        if ($request->has('is_active')) {
            $isActiveVal = $request->input('is_active');
            if ($isActiveVal !== 'all' && $isActiveVal !== '' && $isActiveVal !== null) {
                $query->where('is_active', filter_var($isActiveVal, FILTER_VALIDATE_BOOLEAN));
            }
        } elseif (!$request->boolean('include_inactive')) {
            $query->where('is_active', true);
        }

        if ($request->filled('category_id')) {
            $query->where('category_id', $request->input('category_id'));
        }

        $sortBy = (string) $request->input('sort_by', 'created_at');
        $sortDir = strtolower((string) $request->input('sort_direction', 'desc')) === 'asc' ? 'asc' : 'desc';

        $inStockFirst = $request->has('in_stock_first')
            ? filter_var($request->input('in_stock_first'), FILTER_VALIDATE_BOOLEAN)
            : $sortBy === 'created_at';

        if ($inStockFirst && !in_array($sortBy, ['stock', 'quantity_on_hand'], true)) {
            $query->orderByRaw(
                'CASE WHEN COALESCE((SELECT SUM(pv.quantity_on_hand) FROM product_variants pv WHERE pv.product_id = products.id AND pv.deleted_at IS NULL AND pv.is_active = true), 0) > 0 THEN 0 ELSE 1 END ASC'
            );
        }

        switch ($sortBy) {
            case 'name':
                $query->orderBy('name', $sortDir);
                break;
            case 'price':
            case 'selling_price':
                $query->orderBy('selling_price', $sortDir);
                break;
            case 'cost':
            case 'purchase_price':
                $query->orderBy('purchase_price', $sortDir);
                break;
            case 'stock':
            case 'quantity_on_hand':
                $query->withSum('variants as total_stock', 'quantity_on_hand')
                      ->orderBy('total_stock', $sortDir);
                break;
            case 'created_at':
            default:
                $query->orderBy('created_at', $sortDir);
                break;
        }
    }

    /**
     * GET /api/v1/products/export
     * Export products (one row per variant/SKU) as an import-compatible XLSX spreadsheet.
     * Restricted strictly to ADMIN and SUPER_ADMIN.
     */
    public function export(Request $request): StreamedResponse|JsonResponse
    {
        $actorRole = strtoupper(trim((string) ($request->user()?->role ?? '')));
        if (!in_array($actorRole, ['ADMIN', 'SUPER_ADMIN'], true)) {
            return $this->errorResponse(
                'Only Admin or Super Admin can export products.',
                null,
                403
            );
        }

        set_time_limit(180);

        $scope = strtolower(trim((string) $request->input('scope', 'filtered')));
        $query = Product::forListing();

        if ($scope === 'all') {
            $query->orderByRaw(
                'CASE WHEN COALESCE((SELECT SUM(pv.quantity_on_hand) FROM product_variants pv WHERE pv.product_id = products.id AND pv.deleted_at IS NULL AND pv.is_active = true), 0) > 0 THEN 0 ELSE 1 END ASC'
            )->orderBy('name', 'asc');
        } else {
            $this->applyListingFilters($query, $request);
        }

        $products = $query->get();
        $dateSlug = now()->format('Y-m-d');
        $filename = $scope === 'all'
            ? "products_export_all_{$dateSlug}.xlsx"
            : "products_export_{$dateSlug}.xlsx";

        return $this->productExport->streamXlsx($products, $filename);
    }

    /**
     * GET /api/v1/products
     * Paginated product listing with optional filters.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Product::forListing();
        $this->applyListingFilters($query, $request);

        $perPage = min((int) $request->input('per_page', 15), 2000);
        $products = $query->paginate($perPage > 0 ? $perPage : 15);

        $canViewCosts = $this->canViewCosts($request->user());
        $products->getCollection()->each(function (Product $p) use ($canViewCosts) {
            $this->sortProductVariants($p);
            if (!$canViewCosts) {
                $this->redactProductCosts($p);
            }
        });

        $stats = [
            'total_active'   => (int) Product::where('is_active', true)->count(),
            'total_variants' => (int) ProductVariant::count(),
        ];

        return $this->paginatedResponse($products, null, $stats);
    }

    /**
     * POST /api/v1/products
     * Create a product and optionally generate or persist variants.
     */
    public function store(StoreProductRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $fresh = DB::transaction(function () use ($validated) {
            $product = Product::create([
                'name'                 => $validated['name'],
                'barcode'              => $validated['barcode'] ?? null,
                'prompt_variant_on_scan'=> $validated['prompt_variant_on_scan'] ?? false,
                'custom_options'       => $validated['custom_options'] ?? null,
                'purchase_price'       => $validated['purchase_price'],
                'selling_price'        => $validated['selling_price'],
                'default_reorder_level'=> $validated['default_reorder_level'] ?? 5,
                'image_url'            => $validated['image_url'] ?? null,
                'is_active'            => $validated['is_active'] ?? true,
                'category_id'          => $validated['category_id'] ?? null,
                'description'          => $validated['description'] ?? null,
            ]);

            // 1. Explicit variants array provided from client
            if (!empty($validated['variants']) && is_array($validated['variants'])) {
                $this->variantGenerator->createExplicitVariants($product, $validated['variants']);
            } elseif (!empty($validated['attributes'])) {
                // 2. Generate variants from taxonomy matrix
                $this->variantGenerator->generate($product, $validated['attributes']);
            } else {
                // 3. Simple Product default single variant
                $this->variantGenerator->createSimpleVariant($product, $validated);
            }

            return $product->fresh(['variants.attributeValues.attribute', 'category']);
        });

        return $this->createdResponse([
            'product'  => $fresh,
            'variants' => $fresh->variants,
            ...$fresh->toArray(),
        ], 'Product created successfully.');
    }

    /**
     * GET /api/v1/products/{id}
     */
    public function show(Request $request, string $id): JsonResponse
    {
        $product = Product::forDetail()->findOrFail($id);
        $this->sortProductVariants($product);

        if (!$this->canViewCosts($request->user())) {
            $this->redactProductCosts($product);
        }

        return $this->successResponse($product);
    }

    /**
     * PUT/PATCH /api/v1/products/{id}
     */
    public function update(UpdateProductRequest $request, string $id): JsonResponse
    {
        $product = Product::whereNull('deleted_at')->findOrFail($id);

        $validated = $request->validated();

        $fresh = DB::transaction(function () use ($product, $validated) {
            $productFields = Arr::only($validated, [
                'name',
                'sku',
                'barcode',
                'prompt_variant_on_scan',
                'custom_options',
                'purchase_price',
                'selling_price',
                'default_reorder_level',
                'image_url',
                'is_active',
                'category_id',
                'description',
            ]);

            $product->update($productFields);

            if (array_key_exists('is_active', $validated) && empty($validated['variants'])) {
                $product->variants()->update(['is_active' => (bool) $validated['is_active']]);
            }

            // If product barcode/stock was updated and it has exactly 1 base variant (simple product)
            if (empty($validated['variants']) && $product->variants()->count() === 1) {
                $baseVar = $product->variants()->first();
                $baseUpdates = [];
                if (array_key_exists('barcode', $validated)) {
                    $baseUpdates['barcode'] = $validated['barcode'];
                }
                if (isset($validated['quantity_on_hand']) || isset($validated['stock']) || isset($validated['simple_stock'])) {
                    $baseUpdates['quantity_on_hand'] = $this->variantGenerator->resolveInitialStock($validated, 'simple_stock');
                }
                if (isset($validated['default_reorder_level'])) {
                    $baseUpdates['reorder_level'] = (int) $validated['default_reorder_level'];
                }
                if (isset($validated['purchase_price'])) {
                    $baseUpdates['cost_price'] = (float) $validated['purchase_price'];
                }
                if (isset($validated['selling_price'])) {
                    $baseUpdates['selling_price'] = (float) $validated['selling_price'];
                }
                if (array_key_exists('is_active', $validated)) {
                    $baseUpdates['is_active'] = (bool) $validated['is_active'];
                }
                if (!empty($baseUpdates)) {
                    $baseVar->update($baseUpdates);
                }
            }

            // If variant updates/creations were provided (variable product or multi-variant)
            if (!empty($validated['variants']) && is_array($validated['variants'])) {
                $this->variantGenerator->syncVariantsForUpdate($product, $validated['variants'], $validated);
            }

            return $product->fresh(['variants.attributeValues.attribute', 'category', 'productAttributes.attribute']);
        });

        return $this->successResponse([
            'product'  => $fresh,
            'variants' => $fresh->variants,
            ...$fresh->toArray(),
        ], 'Product updated successfully.');
    }

    /**
     * DELETE /api/v1/products/{id}
     * Soft-deletes a product and its variants if unlinked, or deactivates them if transaction history exists.
     */
    public function destroy(string $id): JsonResponse
    {
        $product = Product::whereNull('deleted_at')->findOrFail($id);

        $hasOrders = DB::table('order_items')
            ->whereIn('variant_id', $product->variants()->withTrashed()->pluck('id'))
            ->exists();

        $hasMovements = DB::table('stock_movements')
            ->whereIn('variant_id', $product->variants()->withTrashed()->pluck('id'))
            ->exists();

        if ($hasOrders || $hasMovements) {
            $product->update(['is_active' => false]);
            $product->variants()->update(['is_active' => false]);

            return $this->successResponse([
                'product'     => $product->fresh(['variants']),
                'action'      => 'deactivated',
                'deactivated' => true,
            ], 'Product has historical transactions and has been deactivated instead of deleted.');
        }

        DB::transaction(function () use ($product) {
            $product->variants()->delete();
            $product->delete();
        });

        return $this->successResponse(null, 'Product deleted successfully.');
    }
}
