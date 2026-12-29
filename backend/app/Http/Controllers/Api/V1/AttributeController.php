<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\BaseApiController;
use App\Models\Attribute;
use App\Models\AttributeValue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AttributeController extends BaseApiController
{
    private function sizeRank(string $value): ?int
    {
        $normalized = strtoupper(trim($value));
        $map = [
            '3XS' => 1, 'XXXS' => 1,
            '2XS' => 2, 'XXS' => 2,
            'XS' => 3,
            'S' => 4, 'SMALL' => 4,
            'M' => 5, 'MED' => 5, 'MEDIUM' => 5,
            'L' => 6, 'LARGE' => 6,
            'XL' => 7,
            '2XL' => 8, 'XXL' => 8,
            '3XL' => 9, 'XXXL' => 9,
            '4XL' => 10, 'XXXXL' => 10,
            '5XL' => 11, 'XXXXXL' => 11,
            '6XL' => 12,
        ];

        if (isset($map[$normalized])) {
            return $map[$normalized];
        }

        if (preg_match('/^\d+(\.\d+)?$/', $normalized)) {
            return 1000 + (int) round(((float) $normalized) * 10);
        }

        return null;
    }

    /**
     * GET /api/v1/attributes
     */
    public function index(): JsonResponse
    {
        $attributes = Attribute::with(['values' => fn ($q) => $q->where('is_active', true)])
            ->where('is_active', true)
            ->withCount(['values as bound_variants_count' => function ($query) {
                $query->join('variant_attribute_values', 'attribute_values.id', '=', 'variant_attribute_values.attribute_value_id');
            }])
            ->orderBy('name')
            ->get();

        $attributes->each(function (Attribute $attr) {
            if (stripos((string) $attr->name, 'size') !== false && $attr->relationLoaded('values')) {
                $sorted = $attr->values->sort(function (AttributeValue $a, AttributeValue $b) {
                    $sortA = (int) ($a->sort_order ?? 0);
                    $sortB = (int) ($b->sort_order ?? 0);
                    if ($sortA !== $sortB) {
                        return $sortA <=> $sortB;
                    }
                    $rankA = $this->sizeRank((string) $a->value_name);
                    $rankB = $this->sizeRank((string) $b->value_name);
                    if ($rankA !== null && $rankB !== null && $rankA !== $rankB) {
                        return $rankA <=> $rankB;
                    }
                    if ($rankA !== null && $rankB === null) {
                        return -1;
                    }
                    if ($rankA === null && $rankB !== null) {
                        return 1;
                    }
                    return strcmp((string) $a->value_name, (string) $b->value_name);
                })->values();
                $attr->setRelation('values', $sorted);
            }
        });

        return $this->successResponse($attributes);
    }

    /**
     * POST /api/v1/attributes
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'        => ['required', 'string', 'max:50', 'unique:attributes,name'],
            'code'        => ['nullable', 'string', 'max:50', 'unique:attributes,code'],
            'description' => ['nullable', 'string'],
            'is_active'   => ['boolean'],
            'values'      => ['nullable', 'array'],
            'values.*'    => ['string', 'max:50'],
        ]);

        $attribute = Attribute::create([
            'name'        => $validated['name'],
            'code'        => $validated['code'] ?? null,
            'description' => $validated['description'] ?? null,
            'is_active'   => $validated['is_active'] ?? true,
        ]);

        if (!empty($validated['values'])) {
            foreach ($validated['values'] as $idx => $valueName) {
                AttributeValue::create([
                    'attribute_id' => $attribute->id,
                    'value_name'   => $valueName,
                    'sort_order'   => $idx,
                    'is_active'    => true,
                ]);
            }
        }

        return $this->createdResponse($attribute->load('values'), 'Attribute created successfully.');
    }

    /**
     * PATCH /api/v1/attributes/{id}
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $attribute = Attribute::findOrFail($id);

        $validated = $request->validate([
            'name'        => ['sometimes', 'required', 'string', 'max:50', 'unique:attributes,name,' . $attribute->id],
            'code'        => ['nullable', 'string', 'max:50', 'unique:attributes,code,' . $attribute->id],
            'description' => ['nullable', 'string'],
            'is_active'   => ['boolean'],
            'values'      => ['nullable', 'array'],
            'values.*'    => ['string', 'max:50'],
        ]);

        if (array_key_exists('name', $validated)) {
            $attribute->name = $validated['name'];
        }
        if (array_key_exists('code', $validated)) {
            $attribute->code = $validated['code'];
        }
        if (array_key_exists('description', $validated)) {
            $attribute->description = $validated['description'];
        }
        if (array_key_exists('is_active', $validated)) {
            $attribute->is_active = $validated['is_active'];
        }
        $attribute->save();

        if (array_key_exists('values', $validated)) {
            $submittedValues = array_values(array_unique(array_filter(array_map('trim', $validated['values'] ?? []))));

            // Sync values:
            $currentValues = $attribute->values()->get();
            $currentMap = $currentValues->keyBy('value_name');

            $keptIds = [];
            foreach ($submittedValues as $idx => $valName) {
                if ($currentMap->has($valName)) {
                    $valModel = $currentMap->get($valName);
                    $valModel->update([
                        'sort_order' => $idx,
                        'is_active'  => true,
                    ]);
                    $keptIds[] = $valModel->id;
                } else {
                    $newVal = AttributeValue::create([
                        'attribute_id' => $attribute->id,
                        'value_name'   => $valName,
                        'sort_order'   => $idx,
                        'is_active'    => true,
                    ]);
                    $keptIds[] = $newVal->id;
                }
            }

            // Remove or deactivate values omitted from update
            foreach ($currentValues as $existingVal) {
                if (!in_array($existingVal->id, $keptIds)) {
                    $isBound = \App\Models\VariantAttributeValue::where('attribute_value_id', $existingVal->id)->exists();
                    if (!$isBound) {
                        $existingVal->delete();
                    } else {
                        $existingVal->update(['is_active' => false]);
                    }
                }
            }
        }

        return $this->successResponse($attribute->fresh(['values' => fn ($q) => $q->where('is_active', true)]), 'Attribute updated successfully.');
    }

    /**
     * DELETE /api/v1/attributes/{id}
     */
    public function destroy(string $id): JsonResponse
    {
        $attribute = Attribute::findOrFail($id);
        $valueIds = $attribute->values()->pluck('id');
        $isBound = \App\Models\VariantAttributeValue::whereIn('attribute_value_id', $valueIds)->exists();

        if ($isBound) {
            return $this->errorResponse(
                'Cannot delete attribute: it is currently linked to active product variants.',
                null,
                422
            );
        }

        $attribute->values()->delete();
        $attribute->delete();

        return $this->successResponse(null, 'Attribute deleted successfully.');
    }
}

