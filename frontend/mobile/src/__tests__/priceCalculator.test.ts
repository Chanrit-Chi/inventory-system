import {
  calculateSellingPrice,
  DEFAULT_PRICE_CALC_RATES,
  formatCalculationSummaryText,
} from '../utils/priceCalculator'

describe('priceCalculator', () => {
  it('matches workbook Calculation row d26 accurately', () => {
    const res = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      styleCode: 'd26',
      productName: 'ខោជើងស្ទើរប៉ាត់',
      orderPriceCny: '33.12',
      finalPrice1: '11.00',
    })

    expect(res.isValid).toBe(true)
    expect(res.orderPriceUsd).toBe(5.08)
    expect(res.importDeliveryUsd).toBe(0.20)
    expect(res.marginPriceUsd).toBe(9.66)
    expect(res.calculatedSellPrice).toBe(10.66)
    expect(res.totalCostUsd).toBe(5.90)
    expect(res.netProfitUsd).toBe(5.10)
    expect(res.netProfitMarginPct).toBe(46.4)
  })

  it('matches workbook DWZ225605 without over-rounding exact decimals', () => {
    const res = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      styleCode: 'DWZ225605',
      orderPriceCny: '54.28',
      exchangeRate: '6.58',
      marginPercent: '100',
    })

    expect(res.isValid).toBe(true)
    expect(res.orderPriceUsd).toBe(8.25)
    expect(res.marginPriceUsd).toBe(16.50)
    expect(res.calculatedSellPrice).toBe(17.50)
    expect(res.totalCostUsd).toBe(9.07)
    expect(res.netProfitUsd).toBe(8.43)
  })

  it('matches workbook rows d27 and d28', () => {
    const d27 = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      orderPriceCny: '27.14',
    })
    expect(d27.orderPriceUsd).toBe(4.16)
    expect(d27.marginPriceUsd).toBe(7.91)
    expect(d27.calculatedSellPrice).toBe(8.91)

    const d28 = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      orderPriceCny: '25.76',
    })
    expect(d28.orderPriceUsd).toBe(3.95)
    expect(d28.marginPriceUsd).toBe(7.51)
    expect(d28.calculatedSellPrice).toBe(8.51)
  })

  it('handles zero or invalid inputs safely', () => {
    const empty = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      orderPriceCny: '',
    })
    expect(empty.isValid).toBe(false)
    expect(empty.calculatedSellPrice).toBe(0)

    const zeroRate = calculateSellingPrice({
      ...DEFAULT_PRICE_CALC_RATES,
      orderPriceCny: '30',
      exchangeRate: '0',
    })
    expect(zeroRate.isValid).toBe(false)
  })

  it('formats a readable clipboard summary', () => {
    const input = {
      ...DEFAULT_PRICE_CALC_RATES,
      styleCode: 'd26',
      productName: 'Test Item',
      orderPriceCny: '33.12',
      finalPrice1: '11',
    }
    const res = calculateSellingPrice(input)
    const summary = formatCalculationSummaryText(input, res)
    expect(summary).toContain('d26 — Test Item')
    expect(summary).toContain('$5.08 USD')
    expect(summary).toContain('Import Delivery: $0.20')
    expect(summary).toContain('Calculated Sell Price: $10.66')
    expect(summary).toContain('Final Selling Price: $11.00')
  })
})
