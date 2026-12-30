<?php

namespace App\Services;

use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class BarcodeScannerService
{
    private const INDEX_CACHE_KEY = 'barcode_scan_index_v1';

    /**
     * Invalidate the lightweight barcode/suggestion scan index cache.
     */
    public static function flushIndexCache(): void
    {
        Cache::forget(self::INDEX_CACHE_KEY);
    }

    /**
     * Lightweight cached scan index (only id, product_id, name, sku, barcode)
     * to avoid full-table Postgres scans on every prefix match or suggestion miss.
     *
     * @return array{products: array<string, array{id: string, name: string, sku: string, barcode: string}>, variants: array<int, array{id: string, product_id: string, name: string, sku: string, barcode: string}>, variants_by_product: array<string, array<int, array{id: string, product_id: string, name: string, sku: string, barcode: string}>>}
     */
    private function getScanIndex(): array
    {
        return Cache::remember(self::INDEX_CACHE_KEY, 600, function () {
            $activeFlag = DB::getDriverName() === 'sqlite' ? 1 : true;

            $productRows = DB::table('products')
                ->where('is_active', $activeFlag)
                ->whereNull('deleted_at')
                ->select(['id', 'name', 'sku', 'barcode'])
                ->get();

            $products = [];
            foreach ($productRows as $p) {
                $id = (string) $p->id;
                $products[$id] = [
                    'id'      => $id,
                    'name'    => (string) ($p->name ?? ''),
                    'sku'     => (string) ($p->sku ?? ''),
                    'barcode' => (string) ($p->barcode ?? ''),
                ];
            }

            $variantRows = DB::table('product_variants')
                ->where('is_active', $activeFlag)
                ->whereNull('deleted_at')
                ->select(['id', 'product_id', 'name', 'sku', 'barcode'])
                ->get();

            $variants = [];
            $variantsByProduct = [];
            foreach ($variantRows as $v) {
                $pid = (string) $v->product_id;
                if (!isset($products[$pid])) {
                    continue;
                }
                $entry = [
                    'id'         => (string) $v->id,
                    'product_id' => $pid,
                    'name'       => (string) ($v->name ?? ''),
                    'sku'        => (string) ($v->sku ?? ''),
                    'barcode'    => (string) ($v->barcode ?? ''),
                ];
                $variants[] = $entry;
                $variantsByProduct[$pid][] = $entry;
            }

            return [
                'products'            => $products,
                'variants'            => $variants,
                'variants_by_product' => $variantsByProduct,
            ];
        });
    }

    /**
     * Clothing/apparel natural size order map (case-insensitive, trimmed).
     *
     * @var array<string, float>
     */
    private const SIZE_RANK_MAP = [
        '3XS'    => 1.0,
        'XXXS'   => 1.0,
        '2XS'    => 2.0,
        'XXS'    => 2.0,
        'XS'     => 3.0,
        'S'      => 4.0,
        'SMALL'  => 4.0,
        'M'      => 5.0,
        'MED'    => 5.0,
        'MEDIUM' => 5.0,
        'L'      => 6.0,
        'LARGE'  => 6.0,
        'XL'     => 7.0,
        '2XL'    => 8.0,
        'XXL'    => 8.0,
        '3XL'    => 9.0,
        'XXXL'   => 9.0,
        '4XL'    => 10.0,
        'XXXXL'  => 10.0,
        '5XL'    => 11.0,
        'XXXXXL' => 11.0,
        '6XL'    => 12.0,
    ];

    /**
     * Resolve a barcode or SKU string to a variant, parent product, or ranked suggestions.
     *
     * @param  string  $code
     * @return array<string, mixed>
     *
     * @throws ModelNotFoundException
     */
    public function scan(string $code): array
    {
        $code = trim($code);
        if ($code === '') {
            throw new ModelNotFoundException("No product or variant found for code: '{$code}'.");
        }

        $lower = mb_strtolower($code, 'UTF-8');

        // 1. Try direct variant match by barcode or SKU (case-insensitive, Unicode-safe)
        $variant = $this->findActiveVariantByExactCode($lower);

        if ($variant !== null) {
            return [
                'type'    => 'variant',
                'variant' => $variant,
                'product' => $variant->product,
            ];
        }

        // 2. Try master product barcode (case-insensitive, Unicode-safe, expands to sorted active variants)
        $product = $this->findActiveProductByExactBarcode($lower);

        if ($product !== null) {
            $sortedVariants = $this->sortVariants($product->variants);
            $product->setRelation('variants', $sortedVariants);

            return [
                'type'     => 'product',
                'product'  => $product,
                'variants' => $sortedVariants,
            ];
        }

        // 3. Delimiter match (e.g. tag barcode "BX62002-BLK-M", "CAFÉ-BLK-M", "12345_01", "12345/A")
        if (preg_match('/^([\p{L}\p{N}]{3,})[-_\/\s]/u', $code, $matches)) {
            $baseLower = mb_strtolower($matches[1], 'UTF-8');

            // Check variant with baseLower
            $delimVariant = $this->findActiveVariantByExactCode($baseLower);

            if ($delimVariant !== null) {
                return [
                    'type'    => 'variant',
                    'variant' => $delimVariant,
                    'product' => $delimVariant->product,
                ];
            }

            // Check master product with baseLower
            $delimProduct = $this->findActiveProductByExactBarcode($baseLower);

            if ($delimProduct !== null) {
                $sortedVariants = $this->sortVariants($delimProduct->variants);
                $delimProduct->setRelation('variants', $sortedVariants);

                return [
                    'type'     => 'product',
                    'product'  => $delimProduct,
                    'variants' => $sortedVariants,
                ];
            }
        }

        // 4. Longest Prefix Match (e.g. Tag "BX6200201" matches Master Product barcode "BX62002")
        // Minimum prefix length of 4 characters to prevent false-positive over-matching.
        // Uses the lightweight cached scan index so misses never full-scan products/variants in Postgres.
        if (mb_strlen($code, 'UTF-8') >= 4) {
            $index = $this->getScanIndex();

            // 4a. Check master products where scanned code starts with product.barcode
            $bestProductId = null;
            $bestProductLen = 0;
            foreach ($index['products'] as $p) {
                $pCode = mb_strtolower(trim($p['barcode']), 'UTF-8');
                $pLen = mb_strlen($pCode, 'UTF-8');
                if ($pLen >= 4 && str_starts_with($lower, $pCode) && $pLen > $bestProductLen) {
                    $bestProductLen = $pLen;
                    $bestProductId = $p['id'];
                }
            }

            if ($bestProductId !== null) {
                $bestMatch = Product::where('is_active', true)
                    ->whereNull('deleted_at')
                    ->with([
                        'variants' => fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'),
                        'variants.attributeValues.attribute',
                    ])
                    ->find($bestProductId);

                if ($bestMatch !== null) {
                    $sortedVariants = $this->sortVariants($bestMatch->variants);
                    $bestMatch->setRelation('variants', $sortedVariants);

                    return [
                        'type'     => 'product',
                        'product'  => $bestMatch,
                        'variants' => $sortedVariants,
                    ];
                }
            }

            // 4b. Check variants where scanned code starts with variant.barcode or variant.sku
            $bestVariantId = null;
            $bestVariantScore = null;
            foreach ($index['variants'] as $v) {
                $vBarcode = mb_strtolower(trim($v['barcode']), 'UTF-8');
                $vSku = mb_strtolower(trim($v['sku']), 'UTF-8');

                $barcodeLen = ($vBarcode !== '' && mb_strlen($vBarcode, 'UTF-8') >= 4 && str_starts_with($lower, $vBarcode))
                    ? mb_strlen($vBarcode, 'UTF-8')
                    : 0;
                $skuLen = ($vSku !== '' && mb_strlen($vSku, 'UTF-8') >= 4 && str_starts_with($lower, $vSku))
                    ? mb_strlen($vSku, 'UTF-8')
                    : 0;

                if ($barcodeLen === 0 && $skuLen === 0) {
                    continue;
                }

                $score = $barcodeLen >= $skuLen
                    ? ['len' => $barcodeLen, 'isBarcode' => 1]
                    : ['len' => $skuLen, 'isBarcode' => 0];

                if (
                    $bestVariantScore === null
                    || $score['len'] > $bestVariantScore['len']
                    || ($score['len'] === $bestVariantScore['len'] && $score['isBarcode'] > $bestVariantScore['isBarcode'])
                ) {
                    $bestVariantScore = $score;
                    $bestVariantId = $v['id'];
                }
            }

            if ($bestVariantId !== null) {
                $bestVariant = ProductVariant::where('is_active', true)
                    ->whereNull('deleted_at')
                    ->whereHas('product', fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'))
                    ->with(['product', 'attributeValues.attribute'])
                    ->find($bestVariantId);

                if ($bestVariant !== null) {
                    return [
                        'type'    => 'variant',
                        'variant' => $bestVariant,
                        'product' => $bestVariant->product,
                    ];
                }
            }
        }

        // 5. Suggestions (when Steps 1-4 miss and query length >= 3)
        if (mb_strlen($code, 'UTF-8') >= 3) {
            $suggestions = $this->findSuggestions($code, $lower);

            if ($suggestions !== []) {
                return [
                    'type'        => 'suggestions',
                    'query'       => $code,
                    'suggestions' => $suggestions,
                ];
            }
        }

        throw new ModelNotFoundException("No product or variant found for code: '{$code}'.");
    }

    /**
     * Find an active, non-deleted variant (with active, non-deleted parent product)
     * by exact case-insensitive barcode or SKU, with Unicode-safe mb_strtolower fallback
     * for DB engines whose SQL LOWER() only folds ASCII (e.g. SQLite).
     */
    private function findActiveVariantByExactCode(string $lower): ?ProductVariant
    {
        $variant = ProductVariant::where(function ($q) use ($lower) {
            $q->whereRaw('LOWER(barcode) = ?', [$lower])
                ->orWhereRaw('LOWER(sku) = ?', [$lower]);
        })
            ->where('is_active', true)
            ->whereNull('deleted_at')
            ->whereHas('product', fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'))
            ->with(['product', 'attributeValues.attribute'])
            ->first();

        if ($variant !== null) {
            return $variant;
        }

        // PostgreSQL LOWER() already folds Unicode, so only run the mb_strtolower fallback on SQLite or non-ASCII queries.
        if (DB::getDriverName() === 'pgsql' && preg_match('/[^\x00-\x7F]/', $lower) === 0) {
            return null;
        }

        $matchedId = null;
        foreach ($this->getScanIndex()['variants'] as $v) {
            $vBarcode = mb_strtolower(trim($v['barcode']), 'UTF-8');
            $vSku = mb_strtolower(trim($v['sku']), 'UTF-8');
            if (($vBarcode !== '' && $vBarcode === $lower) || ($vSku !== '' && $vSku === $lower)) {
                $matchedId = $v['id'];
                break;
            }
        }

        if ($matchedId === null) {
            return null;
        }

        return ProductVariant::where('is_active', true)
            ->whereNull('deleted_at')
            ->whereHas('product', fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'))
            ->with(['product', 'attributeValues.attribute'])
            ->find($matchedId);
    }

    /**
     * Find an active, non-deleted master product by exact case-insensitive barcode,
     * with Unicode-safe mb_strtolower fallback for SQLite.
     */
    private function findActiveProductByExactBarcode(string $lower): ?Product
    {
        $product = Product::whereRaw('LOWER(barcode) = ?', [$lower])
            ->where('is_active', true)
            ->whereNull('deleted_at')
            ->with([
                'variants' => fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'),
                'variants.attributeValues.attribute',
            ])
            ->first();

        if ($product !== null) {
            return $product;
        }

        // PostgreSQL LOWER() already folds Unicode, so only run the mb_strtolower fallback on SQLite or non-ASCII queries.
        if (DB::getDriverName() === 'pgsql' && preg_match('/[^\x00-\x7F]/', $lower) === 0) {
            return null;
        }

        $matchedId = null;
        foreach ($this->getScanIndex()['products'] as $p) {
            if (mb_strtolower(trim($p['barcode']), 'UTF-8') === $lower) {
                $matchedId = $p['id'];
                break;
            }
        }

        if ($matchedId === null) {
            return null;
        }

        return Product::where('is_active', true)
            ->whereNull('deleted_at')
            ->with([
                'variants' => fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'),
                'variants.attributeValues.attribute',
            ])
            ->find($matchedId);
    }

    /**
     * Find up to 10 ranked product/variant suggestions for short or near-match codes.
     *
     * @return array<int, array<string, mixed>>
     */
    private function findSuggestions(string $code, string $lower): array
    {
        $queryLen = mb_strlen($lower, 'UTF-8');
        $index = $this->getScanIndex();

        $ranked = [];

        foreach ($index['products'] as $pid => $product) {
            $productVariants = $index['variants_by_product'][$pid] ?? [];

            $productScore = $this->evaluateFieldsScore([
                ['value' => $product['barcode'], 'isCode' => true],
                ['value' => $product['sku'], 'isCode' => true],
                ['value' => $product['name'], 'isCode' => false],
            ], $lower, $queryLen);

            $matchedVariants = [];
            foreach ($productVariants as $variant) {
                $variantScore = $this->evaluateFieldsScore([
                    ['value' => $variant['barcode'], 'isCode' => true],
                    ['value' => $variant['sku'], 'isCode' => true],
                    ['value' => $variant['name'], 'isCode' => false],
                ], $lower, $queryLen);

                if ($variantScore !== null) {
                    $matchedVariants[] = [
                        'variant' => $variant,
                        'score'   => $variantScore,
                    ];
                }
            }

            if ($productScore === null && $matchedVariants === []) {
                continue;
            }

            if ($productScore !== null || count($matchedVariants) >= 2) {
                if ($productVariants === []) {
                    continue;
                }

                $bestScore = $productScore;
                foreach ($matchedVariants as $mv) {
                    if ($bestScore === null || $this->compareScoreTuples($mv['score'], $bestScore) < 0) {
                        $bestScore = $mv['score'];
                    }
                }

                $ranked[] = [
                    'score'      => $bestScore,
                    'name'       => $product['name'],
                    'type'       => 'product',
                    'product_id' => $pid,
                    'variant_id' => null,
                ];
            } else {
                $mv = $matchedVariants[0];
                $ranked[] = [
                    'score'      => $mv['score'],
                    'name'       => $mv['variant']['name'] !== '' ? $mv['variant']['name'] : $product['name'],
                    'type'       => 'variant',
                    'product_id' => $pid,
                    'variant_id' => $mv['variant']['id'],
                ];
            }
        }

        if ($ranked === []) {
            return [];
        }

        usort($ranked, function (array $a, array $b) {
            $cmp = $this->compareScoreTuples($a['score'], $b['score']);
            if ($cmp !== 0) {
                return $cmp;
            }

            return mb_strtolower($a['name'], 'UTF-8') <=> mb_strtolower($b['name'], 'UTF-8');
        });

        $top = array_slice($ranked, 0, 10);
        $topProductIds = array_values(array_unique(array_column($top, 'product_id')));

        // Fetch full Eloquent models ONLY for the <=10 winning products (instead of all 334+ products).
        $loadedProducts = Product::whereIn('id', $topProductIds)
            ->where('is_active', true)
            ->whereNull('deleted_at')
            ->with([
                'variants' => fn ($q) => $q->where('is_active', true)->whereNull('deleted_at'),
                'variants.attributeValues.attribute',
            ])
            ->get()
            ->keyBy(fn (Product $p) => (string) $p->id);

        $results = [];
        foreach ($top as $entry) {
            /** @var Product|null $product */
            $product = $loadedProducts->get($entry['product_id']);
            if (!$product) {
                continue;
            }

            $sortedVariants = $this->sortVariants($product->variants);
            if ($entry['type'] === 'product') {
                if ($sortedVariants->isEmpty()) {
                    continue;
                }
                $productClone = clone $product;
                $productClone->setRelation('variants', $sortedVariants);
                $results[] = [
                    'type'     => 'product',
                    'product'  => $productClone,
                    'variant'  => null,
                    'variants' => $sortedVariants,
                ];
            } else {
                $matchedVariant = $sortedVariants->first(fn (ProductVariant $v) => (string) $v->id === $entry['variant_id']);
                if (!$matchedVariant) {
                    continue;
                }
                $productForVariant = clone $product;
                $productForVariant->unsetRelation('variants');
                $variantClone = clone $matchedVariant;
                $variantClone->setRelation('product', $productForVariant);
                $results[] = [
                    'type'     => 'variant',
                    'product'  => $productForVariant,
                    'variant'  => $variantClone,
                    'variants' => [],
                ];
            }
        }

        return $results;
    }

    /**
     * Evaluate candidate fields against query and return the best score tuple, or null if no match.
     *
     * @param  array<int, array{value: mixed, isCode: bool}>  $fields
     * @return array{tier: int, codeMatchBeforeName: int, bestLcp: int, lengthDiff: int}|null
     */
    private function evaluateFieldsScore(array $fields, string $lower, int $queryLen): ?array
    {
        $best = null;

        foreach ($fields as $field) {
            $raw = trim((string) ($field['value'] ?? ''));
            if ($raw === '') {
                continue;
            }

            $candidate = mb_strtolower($raw, 'UTF-8');
            $isCode = $field['isCode'];
            $lcp = $this->longestCommonPrefixLength($lower, $candidate);

            if (str_starts_with($candidate, $lower)) {
                $tier = 1;
            } elseif (str_contains($candidate, $lower)) {
                $tier = 2;
            } elseif ($isCode && $queryLen >= 5 && $lcp >= 5) {
                $tier = 3;
            } else {
                continue;
            }

            $score = [
                'tier'                => $tier,
                'codeMatchBeforeName' => $isCode ? 0 : 1,
                'bestLcp'             => $lcp,
                'lengthDiff'          => abs(mb_strlen($candidate, 'UTF-8') - $queryLen),
            ];

            if ($best === null || $this->compareScoreTuples($score, $best) < 0) {
                $best = $score;
            }
        }

        return $best;
    }

    /**
     * Compare two suggestion score tuples:
     * (tier ASC, codeMatchBeforeName ASC, bestLcp DESC, lengthDiff ASC)
     *
     * @param  array{tier: int, codeMatchBeforeName: int, bestLcp: int, lengthDiff: int}  $a
     * @param  array{tier: int, codeMatchBeforeName: int, bestLcp: int, lengthDiff: int}  $b
     */
    private function compareScoreTuples(array $a, array $b): int
    {
        if ($a['tier'] !== $b['tier']) {
            return $a['tier'] <=> $b['tier'];
        }
        if ($a['codeMatchBeforeName'] !== $b['codeMatchBeforeName']) {
            return $a['codeMatchBeforeName'] <=> $b['codeMatchBeforeName'];
        }
        if ($a['bestLcp'] !== $b['bestLcp']) {
            return $b['bestLcp'] <=> $a['bestLcp'];
        }

        return $a['lengthDiff'] <=> $b['lengthDiff'];
    }

    /**
     * Compute longest common leading prefix length in UTF-8 characters.
     */
    private function longestCommonPrefixLength(string $a, string $b): int
    {
        $lenA = mb_strlen($a, 'UTF-8');
        $lenB = mb_strlen($b, 'UTF-8');
        $minLen = min($lenA, $lenB);
        $lcp = 0;

        for ($i = 0; $i < $minLen; $i++) {
            if (mb_substr($a, $i, 1, 'UTF-8') !== mb_substr($b, $i, 1, 'UTF-8')) {
                break;
            }
            $lcp++;
        }

        return $lcp;
    }

    /**
     * Sort variants according to Section 4:
     * 1. attribute_values.sort_order (ASC)
     * 2. Natural clothing/shoe size order
     * 3. Alphabetical display label / SKU (A-Z)
     *
     * @param  Collection<int, ProductVariant>  $variants
     * @return Collection<int, ProductVariant>
     */
    public function sortVariants(Collection $variants): Collection
    {
        return $variants->sort(function (ProductVariant $a, ProductVariant $b): int {
            // Priority 1: attribute_values.sort_order
            $sortOrderA = $this->extractSortOrder($a);
            $sortOrderB = $this->extractSortOrder($b);
            if ($sortOrderA !== $sortOrderB) {
                return $sortOrderA <=> $sortOrderB;
            }

            // Priority 2: Natural clothing & shoe size order
            $sizeRankA = $this->extractSizeRank($a);
            $sizeRankB = $this->extractSizeRank($b);
            if ($sizeRankA !== $sizeRankB) {
                return $sizeRankA <=> $sizeRankB;
            }

            // Priority 3: Alphabetical (A-Z) display label, then SKU
            $labelA = mb_strtolower($this->variantDisplayLabel($a), 'UTF-8');
            $labelB = mb_strtolower($this->variantDisplayLabel($b), 'UTF-8');
            if ($labelA !== $labelB) {
                return $labelA <=> $labelB;
            }

            return mb_strtolower((string) $a->sku, 'UTF-8') <=> mb_strtolower((string) $b->sku, 'UTF-8');
        })->values();
    }

    private function extractSortOrder(ProductVariant $variant): int
    {
        $attrValues = $variant->attributeValues;
        if ($attrValues->isEmpty()) {
            return 0;
        }

        $sizeOrders = [];
        $allOrders = [];

        foreach ($attrValues as $av) {
            $order = (int) ($av->sort_order ?? 0);
            $allOrders[] = $order;

            $attrName = (string) ($av->attribute?->name ?? '');
            if ($attrName !== '' && preg_match('/size/i', $attrName)) {
                $sizeOrders[] = $order;
            }
        }

        if ($sizeOrders !== []) {
            return min($sizeOrders);
        }

        return min($allOrders);
    }

    private function extractSizeRank(ProductVariant $variant): float
    {
        $attrValues = $variant->attributeValues;

        // 1. attribute_values entries whose attribute.name matches /size/i
        foreach ($attrValues as $av) {
            $attrName = (string) ($av->attribute?->name ?? '');
            if ($attrName !== '' && preg_match('/size/i', $attrName)) {
                $raw = $this->attributeValueText($av);
                $rank = $this->matchCandidateOrTokens($raw, '/[-_\/·,|()\s]+/u');
                if ($rank < INF) {
                    return $rank;
                }
            }
        }

        // 2. All attribute_values entries
        foreach ($attrValues as $av) {
            $raw = $this->attributeValueText($av);
            $rank = $this->matchCandidateOrTokens($raw, '/[-_\/·,|()\s]+/u');
            if ($rank < INF) {
                return $rank;
            }
        }

        // 3. Tokens of variant.name (scanned right-to-left)
        $variantName = trim((string) ($variant->name ?? ''));
        if ($variantName !== '') {
            $rank = $this->matchTokensRightToLeft($variantName, '/[-_\/·,|()\s]+/u');
            if ($rank < INF) {
                return $rank;
            }
        }

        // 4. Tokens of variant.sku (scanned right-to-left)
        $variantSku = trim((string) ($variant->sku ?? ''));
        if ($variantSku !== '') {
            $rank = $this->matchTokensRightToLeft($variantSku, '/[-_\/|\s]+/u');
            if ($rank < INF) {
                return $rank;
            }
        }

        return INF;
    }

    private function attributeValueText($av): string
    {
        if ($av->value_name !== null && trim((string) $av->value_name) !== '') {
            return trim((string) $av->value_name);
        }
        if ($av->value !== null && trim((string) $av->value) !== '') {
            return trim((string) $av->value);
        }

        return trim((string) ($av->name ?? ''));
    }

    private function matchCandidateOrTokens(string $raw, string $splitPattern): float
    {
        $raw = trim($raw);
        if ($raw === '') {
            return INF;
        }

        $wholeRank = $this->matchSizeToken($raw);
        if ($wholeRank < INF) {
            return $wholeRank;
        }

        return $this->matchTokensRightToLeft($raw, $splitPattern);
    }

    private function matchTokensRightToLeft(string $text, string $splitPattern): float
    {
        $tokens = preg_split($splitPattern, $text, -1, PREG_SPLIT_NO_EMPTY);
        if ($tokens === false || $tokens === []) {
            return INF;
        }

        foreach (array_reverse($tokens) as $token) {
            $rank = $this->matchSizeToken($token);
            if ($rank < INF) {
                return $rank;
            }
        }

        return INF;
    }

    private function matchSizeToken(string $token): float
    {
        $upper = mb_strtoupper(trim($token), 'UTF-8');
        if ($upper === '') {
            return INF;
        }

        if (isset(self::SIZE_RANK_MAP[$upper])) {
            return self::SIZE_RANK_MAP[$upper];
        }

        if (preg_match('/^\d+(?:\.\d+)?$/', $upper)) {
            return 100.0 + (float) $upper;
        }

        if (preg_match('/^(?:EU|US|UK|SZ)\s*(\d+(?:\.\d+)?)$/i', $upper, $matches)) {
            return 100.0 + (float) $matches[1];
        }

        return INF;
    }

    private function variantDisplayLabel(ProductVariant $variant): string
    {
        if ($variant->attributeValues->isNotEmpty()) {
            $parts = [];
            foreach ($variant->attributeValues as $av) {
                $text = $this->attributeValueText($av);
                if ($text !== '') {
                    $parts[] = $text;
                }
            }
            if ($parts !== []) {
                return implode(' / ', $parts);
            }
        }

        $name = trim((string) ($variant->name ?? ''));
        if ($name !== '') {
            return $name;
        }

        return trim((string) ($variant->sku ?? ''));
    }
}

