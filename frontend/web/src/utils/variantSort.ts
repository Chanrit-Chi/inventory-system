export interface SortableAttributeValue {
  id?: string
  value_name?: string
  value?: string
  name?: string
  code?: string | null
  sort_order?: number | string | null
  attribute?: {
    id?: string
    name?: string
    code?: string | null
  } | null
}

export interface SortableVariant {
  id?: string
  sku?: string | null
  name?: string | null
  barcode?: string | null
  attribute_values?: SortableAttributeValue[] | null
  attributeValues?: SortableAttributeValue[] | null
}

const SIZE_RANK_MAP: Record<string, number> = {
  '3XS': 1,
  'XXXS': 1,
  '2XS': 2,
  'XXS': 2,
  'XS': 3,
  'S': 4,
  'SMALL': 4,
  'M': 5,
  'MED': 5,
  'MEDIUM': 5,
  'L': 6,
  'LARGE': 6,
  'XL': 7,
  '2XL': 8,
  'XXL': 8,
  '3XL': 9,
  'XXXL': 9,
  '4XL': 10,
  'XXXXL': 10,
  '5XL': 11,
  'XXXXXL': 11,
  '6XL': 12,
}

const STANDALONE_NUMERIC_RE = /^\d+(?:\.\d+)?$/
const PREFIXED_NUMERIC_RE = /^(?:EU|US|UK|SZ)\s*(\d+(?:\.\d+)?)$/i
const ATTR_SPLIT_RE = /[-_/·,|()\s]+/
const SKU_SPLIT_RE = /[-_/|\s]+/

function getAttrValues(variant: SortableVariant): SortableAttributeValue[] {
  return variant.attribute_values ?? variant.attributeValues ?? []
}

function isSizeAttribute(av: SortableAttributeValue): boolean {
  const attrName = av.attribute?.name ?? ''
  return /size/i.test(attrName)
}

function parseSortOrder(val: number | string | null | undefined): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

/**
 * Priority 1: attribute_values.sort_order (ascending).
 * - If an attribute value belongs to a Size attribute, use its numeric sort_order (default 0).
 * - Otherwise, if attribute_values is non-empty, use the minimum sort_order across attribute_values.
 * - Otherwise, return 0.
 */
export function getVariantSortOrder(variant: SortableVariant): number {
  const attrs = getAttrValues(variant)
  if (attrs.length === 0) return 0

  const sizeAttrs = attrs.filter(isSizeAttribute)
  if (sizeAttrs.length > 0) {
    let minOrder = Infinity
    for (const av of sizeAttrs) {
      const order = parseSortOrder(av.sort_order)
      if (order < minOrder) minOrder = order
    }
    return Number.isFinite(minOrder) ? minOrder : 0
  }

  let minOrder = Infinity
  for (const av of attrs) {
    const order = parseSortOrder(av.sort_order)
    if (order < minOrder) minOrder = order
  }
  return Number.isFinite(minOrder) ? minOrder : 0
}

function matchExactSizeRank(raw: string): number {
  const trimmed = raw.trim()
  if (!trimmed) return Infinity

  const upper = trimmed.toUpperCase()
  if (Object.prototype.hasOwnProperty.call(SIZE_RANK_MAP, upper)) {
    return SIZE_RANK_MAP[upper]
  }

  if (STANDALONE_NUMERIC_RE.test(trimmed)) {
    const num = parseFloat(trimmed)
    return Number.isFinite(num) ? 100 + num : Infinity
  }

  const prefixed = trimmed.match(PREFIXED_NUMERIC_RE)
  if (prefixed && prefixed[1]) {
    const num = parseFloat(prefixed[1])
    return Number.isFinite(num) ? 100 + num : Infinity
  }

  return Infinity
}

function matchTokensRightToLeft(raw: string, splitRegex: RegExp): number {
  const tokens = raw
    .trim()
    .split(splitRegex)
    .map((t) => t.trim())
    .filter(Boolean)

  for (let i = tokens.length - 1; i >= 0; i--) {
    const rank = matchExactSizeRank(tokens[i])
    if (Number.isFinite(rank)) {
      return rank
    }
  }

  return Infinity
}

function firstNonEmptyString(...candidates: Array<string | null | undefined>): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim()
      if (trimmed !== '') return trimmed
    }
  }
  return ''
}

function resolveAttributeValueSizeRank(av: SortableAttributeValue): number {
  const raw = firstNonEmptyString(av.value_name, av.value, av.name)
  if (!raw) return Infinity

  const exact = matchExactSizeRank(raw)
  if (Number.isFinite(exact)) return exact

  return matchTokensRightToLeft(raw, ATTR_SPLIT_RE)
}

/**
 * Priority 2: Natural Clothing & Shoe Size Order.
 */
export function getVariantSizeRank(variant: SortableVariant): number {
  const attrs = getAttrValues(variant)

  // 1. attribute_values entries whose attribute.name matches /size/i
  for (const av of attrs) {
    if (isSizeAttribute(av)) {
      const rank = resolveAttributeValueSizeRank(av)
      if (Number.isFinite(rank)) return rank
    }
  }

  // 2. All attribute_values entries
  for (const av of attrs) {
    const rank = resolveAttributeValueSizeRank(av)
    if (Number.isFinite(rank)) return rank
  }

  // 3. Tokens of variant.name (right-to-left)
  if (variant.name) {
    const rank = matchTokensRightToLeft(variant.name, ATTR_SPLIT_RE)
    if (Number.isFinite(rank)) return rank
  }

  // 4. Tokens of variant.sku (right-to-left)
  if (variant.sku) {
    const rank = matchTokensRightToLeft(variant.sku, SKU_SPLIT_RE)
    if (Number.isFinite(rank)) return rank
  }

  return Infinity
}

export function getVariantDisplayLabel(variant: SortableVariant): string {
  const attrs = getAttrValues(variant)
  if (attrs.length > 0) {
    const joined = attrs
      .map((av) => firstNonEmptyString(av.value_name, av.value, av.name))
      .filter(Boolean)
      .join(' / ')
    if (joined) return joined
  }
  return firstNonEmptyString(variant.name, variant.sku)
}

function compareCaseInsensitive(a: string, b: string): number {
  const la = a.toLowerCase()
  const lb = b.toLowerCase()
  if (la < lb) return -1
  if (la > lb) return 1
  return 0
}

/**
 * Exact 3-tier comparator:
 * 1. attribute_values.sort_order (ascending)
 * 2. Natural clothing & shoe size order
 * 3. Alphabetical (A-Z) display label, tie-broken by SKU (A-Z)
 */
export function compareVariants(a: SortableVariant, b: SortableVariant): number {
  const sortOrderA = getVariantSortOrder(a)
  const sortOrderB = getVariantSortOrder(b)
  if (sortOrderA !== sortOrderB) {
    return sortOrderA - sortOrderB
  }

  const sizeRankA = getVariantSizeRank(a)
  const sizeRankB = getVariantSizeRank(b)
  if (sizeRankA !== sizeRankB) {
    if (!Number.isFinite(sizeRankA)) return 1
    if (!Number.isFinite(sizeRankB)) return -1
    return sizeRankA - sizeRankB
  }

  const labelCmp = compareCaseInsensitive(
    getVariantDisplayLabel(a),
    getVariantDisplayLabel(b)
  )
  if (labelCmp !== 0) return labelCmp

  return compareCaseInsensitive((a.sku ?? '').trim(), (b.sku ?? '').trim())
}

export function sortVariants<T extends SortableVariant>(variants: readonly T[]): T[] {
  if (!Array.isArray(variants) || variants.length <= 1) {
    return Array.isArray(variants) ? [...variants] : []
  }
  return [...variants].sort(compareVariants)
}

export function sortAttributeValues<T extends SortableAttributeValue>(
  values: readonly T[],
  attributeName?: string
): T[] {
  if (!Array.isArray(values) || values.length <= 1) {
    return Array.isArray(values) ? [...values] : []
  }
  const isSize = typeof attributeName === 'string' && /size/i.test(attributeName)
  return [...values].sort((a, b) => {
    const sortA = parseSortOrder(a.sort_order)
    const sortB = parseSortOrder(b.sort_order)
    if (sortA !== sortB) return sortA - sortB

    if (isSize) {
      const rankA = resolveAttributeValueSizeRank(a)
      const rankB = resolveAttributeValueSizeRank(b)
      if (rankA !== rankB) {
        if (!Number.isFinite(rankA)) return 1
        if (!Number.isFinite(rankB)) return -1
        return rankA - rankB
      }
    }

    const labelA = firstNonEmptyString(a.value_name, a.value, a.name)
    const labelB = firstNonEmptyString(b.value_name, b.value, b.name)
    return compareCaseInsensitive(labelA, labelB)
  })
}
