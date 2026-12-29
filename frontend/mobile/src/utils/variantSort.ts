export interface SortableAttributeValue {
  value_name?: string | null
  value?: string | null
  name?: string | null
  sort_order?: number | null
  attribute?: {
    name?: string | null
  } | null
}

export interface SortableVariant {
  id?: string
  name?: string | null
  sku?: string | null
  attribute_values?: SortableAttributeValue[] | null
  attributeValues?: SortableAttributeValue[] | null
}

const SIZE_RANK_MAP: Record<string, number> = {
  '3XS': 1,
  XXXS: 1,
  '2XS': 2,
  XXS: 2,
  XS: 3,
  S: 4,
  SMALL: 4,
  M: 5,
  MED: 5,
  MEDIUM: 5,
  L: 6,
  LARGE: 6,
  XL: 7,
  '2XL': 8,
  XXL: 8,
  '3XL': 9,
  XXXL: 9,
  '4XL': 10,
  XXXXL: 10,
  '5XL': 11,
  XXXXXL: 11,
  '6XL': 12,
}

function getAttrValues(variant: SortableVariant): SortableAttributeValue[] {
  if (Array.isArray(variant.attribute_values)) return variant.attribute_values
  if (Array.isArray(variant.attributeValues)) return variant.attributeValues
  return []
}

function isSizeAttribute(av: SortableAttributeValue): boolean {
  const attrName = av.attribute?.name
  return typeof attrName === 'string' && /size/i.test(attrName)
}

function getAttrValueText(av: SortableAttributeValue): string {
  for (const candidate of [av.value_name, av.value, av.name]) {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : ''
    if (trimmed.length > 0) return trimmed
  }
  return ''
}

function getEffectiveSortOrder(variant: SortableVariant): number {
  const attrs = getAttrValues(variant)
  if (attrs.length === 0) return 0

  const sizeAttrs = attrs.filter(isSizeAttribute)
  if (sizeAttrs.length > 0) {
    const orders = sizeAttrs.map((av) => {
      const n = Number(av.sort_order ?? 0)
      return Number.isFinite(n) ? n : 0
    })
    return Math.min(...orders)
  }

  const orders = attrs.map((av) => {
    const n = Number(av.sort_order ?? 0)
    return Number.isFinite(n) ? n : 0
  })
  return Math.min(...orders)
}

export function matchSizeToken(token: string): number {
  const trimmed = token.trim().toUpperCase()
  if (!trimmed) return Infinity

  if (Object.prototype.hasOwnProperty.call(SIZE_RANK_MAP, trimmed)) {
    return SIZE_RANK_MAP[trimmed]
  }

  const numericMatch = trimmed.match(/^(?:(?:EU|US|UK|SZ)\s*)?(\d+(?:\.\d+)?)$/)
  if (numericMatch) {
    const num = parseFloat(numericMatch[1])
    if (Number.isFinite(num)) {
      return 100 + num
    }
  }

  return Infinity
}

function scanTokensRightToLeft(raw: string, splitPattern: RegExp): number {
  const tokens = raw.split(splitPattern).filter(Boolean)
  for (let i = tokens.length - 1; i >= 0; i--) {
    const rank = matchSizeToken(tokens[i])
    if (rank !== Infinity) return rank
  }
  return Infinity
}

function evaluateAttributeString(raw: string): number {
  const trimmed = raw.trim()
  if (!trimmed) return Infinity
  const wholeRank = matchSizeToken(trimmed)
  if (wholeRank !== Infinity) return wholeRank
  return scanTokensRightToLeft(trimmed, /[-_/·,|()\s]+/)
}

export function extractSizeRank(variant: SortableVariant): number {
  const attrs = getAttrValues(variant)

  // 1. attribute_values entries whose attribute.name matches /size/i
  for (const av of attrs) {
    if (!isSizeAttribute(av)) continue
    const rank = evaluateAttributeString(getAttrValueText(av))
    if (rank !== Infinity) return rank
  }

  // 2. All attribute_values entries
  for (const av of attrs) {
    const rank = evaluateAttributeString(getAttrValueText(av))
    if (rank !== Infinity) return rank
  }

  // 3. Tokens of variant.name (right-to-left)
  if (variant.name) {
    const rank = scanTokensRightToLeft(variant.name, /[-_/·,|()\s]+/)
    if (rank !== Infinity) return rank
  }

  // 4. Tokens of variant.sku (right-to-left)
  if (variant.sku) {
    const rank = scanTokensRightToLeft(variant.sku, /[-_/|\s]+/)
    if (rank !== Infinity) return rank
  }

  return Infinity
}

function getDisplayLabel(variant: SortableVariant): string {
  const attrs = getAttrValues(variant)
  const attrText = attrs.map(getAttrValueText).filter(Boolean).join(' / ')
  if (attrText) return attrText.toLowerCase()
  if (variant.name) return variant.name.trim().toLowerCase()
  if (variant.sku) return variant.sku.trim().toLowerCase()
  return ''
}

function cmpCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function compareVariants(a: SortableVariant, b: SortableVariant): number {
  // Priority 1: attribute_values.sort_order (ascending)
  const sortOrderA = getEffectiveSortOrder(a)
  const sortOrderB = getEffectiveSortOrder(b)
  if (sortOrderA !== sortOrderB) {
    return sortOrderA - sortOrderB
  }

  // Priority 2: Natural Clothing & Shoe Size Order
  const sizeRankA = extractSizeRank(a)
  const sizeRankB = extractSizeRank(b)
  if (sizeRankA !== sizeRankB) {
    return sizeRankA - sizeRankB
  }

  // Priority 3: Alphabetical (A-Z) / SKU fallback (code-point comparison)
  const labelA = getDisplayLabel(a)
  const labelB = getDisplayLabel(b)
  if (labelA !== labelB) {
    return cmpCodePoint(labelA, labelB)
  }

  const skuA = (a.sku ?? '').trim().toLowerCase()
  const skuB = (b.sku ?? '').trim().toLowerCase()
  return cmpCodePoint(skuA, skuB)
}

export function sortVariants<T extends SortableVariant>(variants: readonly T[]): T[] {
  if (!Array.isArray(variants) || variants.length <= 1) {
    return Array.isArray(variants) ? [...variants] : []
  }
  return [...variants].sort(compareVariants)
}
