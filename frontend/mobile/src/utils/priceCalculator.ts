export interface PriceCalcRates {
  exchangeRate: string
  importDeliveryUsd: string
  marginPercent: string
  marketingCostUsd: string
  localDeliveryUsd: string
  staffingCostUsd: string
}

export interface PriceCalcInput extends PriceCalcRates {
  styleCode?: string
  productName?: string
  orderPriceCny: string
  finalPrice1?: string
  notes?: string
}

export interface PriceCalcResult {
  isValid: boolean
  orderPriceCny: number
  exchangeRate: number
  orderPriceUsd: number
  importDeliveryUsd: number
  marginPercent: number
  marginPriceUsd: number
  marketingCostUsd: number
  localDeliveryUsd: number
  staffingCostUsd: number
  calculatedSellPrice: number
  totalCostUsd: number
  netProfitUsd: number
  netProfitMarginPct: number
  finalPrice1: number | null
}

export const PRICE_CALC_DEFAULTS_STORAGE_KEY = '@kc_price_calc_defaults_v1'

export const DEFAULT_PRICE_CALC_RATES: PriceCalcRates = {
  exchangeRate: '6.52',
  importDeliveryUsd: '0.20',
  marginPercent: '90',
  marketingCostUsd: '0.30',
  localDeliveryUsd: '0.70',
  staffingCostUsd: '0.32',
}

function parseNum(value: string | number | undefined | null, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  const n = parseFloat(String(value ?? '').trim())
  return Number.isFinite(n) ? n : fallback
}

function parseOptionalPositive(value: string | number | undefined | null): number | null {
  const str = String(value ?? '').trim()
  if (!str) return null
  const n = parseFloat(str)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10
}

/**
 * Pure CNY-to-USD selling price calculation matching the workbook & backend API.
 */
export function calculateSellingPrice(input: PriceCalcInput): PriceCalcResult {
  const orderPriceCny = parseNum(input.orderPriceCny, 0)
  const exchangeRate = parseNum(input.exchangeRate, 0)
  const importDeliveryUsd = Math.max(0, parseNum(input.importDeliveryUsd, 0))
  const marginPercent = Math.max(0, parseNum(input.marginPercent, 0))
  const marketingCostUsd = Math.max(0, parseNum(input.marketingCostUsd, 0))
  const localDeliveryUsd = Math.max(0, parseNum(input.localDeliveryUsd, 0))
  const staffingCostUsd = Math.max(0, parseNum(input.staffingCostUsd, 0))
  const finalPrice1 = parseOptionalPositive(input.finalPrice1)

  if (orderPriceCny <= 0 || exchangeRate <= 0) {
    return {
      isValid: false,
      orderPriceCny,
      exchangeRate,
      orderPriceUsd: 0,
      importDeliveryUsd,
      marginPercent,
      marginPriceUsd: 0,
      marketingCostUsd,
      localDeliveryUsd,
      staffingCostUsd,
      calculatedSellPrice: 0,
      totalCostUsd: 0,
      netProfitUsd: 0,
      netProfitMarginPct: 0,
      finalPrice1,
    }
  }

  const rawUsd = orderPriceCny / exchangeRate
  const orderPriceUsd = round2(rawUsd)

  // Excel ROUNDUP(rawUsd * (1 + margin%/100), 2) with tiny epsilon for exact binary float protection
  const rawMarginPrice = rawUsd * (1 + marginPercent / 100)
  const marginPriceUsd = Math.ceil(rawMarginPrice * 100 - 1e-9) / 100

  const calculatedSellPrice = round2(marginPriceUsd + marketingCostUsd + localDeliveryUsd)
  const totalCostUsd = round2(orderPriceUsd + importDeliveryUsd + staffingCostUsd + marketingCostUsd)

  const effectiveSell = finalPrice1 !== null ? finalPrice1 : calculatedSellPrice
  const netProfitUsd = round2(effectiveSell - totalCostUsd)
  const netProfitMarginPct = effectiveSell > 0 ? round1((netProfitUsd / effectiveSell) * 100) : 0

  return {
    isValid: true,
    orderPriceCny,
    exchangeRate,
    orderPriceUsd,
    importDeliveryUsd,
    marginPercent,
    marginPriceUsd,
    marketingCostUsd,
    localDeliveryUsd,
    staffingCostUsd,
    calculatedSellPrice,
    totalCostUsd,
    netProfitUsd,
    netProfitMarginPct,
    finalPrice1,
  }
}

export function formatCalculationSummaryText(
  input: PriceCalcInput,
  result: PriceCalcResult
): string {
  const headerParts = [input.styleCode?.trim(), input.productName?.trim()].filter(Boolean)
  const title = headerParts.length > 0 ? headerParts.join(' — ') : 'Price Calculation'

  const lines = [
    title,
    `Order: ¥${result.orderPriceCny.toFixed(2)} ÷ ${result.exchangeRate} = $${result.orderPriceUsd.toFixed(2)} USD`,
    `Import Delivery: $${result.importDeliveryUsd.toFixed(2)}`,
    `Margin (${result.marginPercent}%): $${result.marginPriceUsd.toFixed(2)}`,
    `Marketing/FB: $${result.marketingCostUsd.toFixed(2)} | Local Delivery: $${result.localDeliveryUsd.toFixed(2)} | Staffing: $${result.staffingCostUsd.toFixed(2)}`,
    `Total Cost: $${result.totalCostUsd.toFixed(2)}`,
    `Calculated Sell Price: $${result.calculatedSellPrice.toFixed(2)}`,
  ]

  const fp1 = parseOptionalPositive(input.finalPrice1)
  if (fp1 !== null) {
    lines.push(`Final Selling Price: $${fp1.toFixed(2)}`)
  }

  lines.push(`Est. Net Profit: ${result.netProfitUsd >= 0 ? '+' : ''}$${result.netProfitUsd.toFixed(2)} (${result.netProfitMarginPct}%)`)
  return lines.join('\n')
}
