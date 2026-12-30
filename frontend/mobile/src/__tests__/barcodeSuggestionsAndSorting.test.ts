import React from 'react'
import apiClient from '../api/client'
import { scanBarcode } from '../api/endpoints'
import { sortVariants, extractSizeRank } from '../utils/variantSort'
import { useBarcodeScan } from '../hooks/useBarcodeScan'
import { CameraScannerModal } from '../components/CameraScannerModal'
import { VariantPickerModal } from '../components/VariantPickerModal'
import { CameraView } from 'expo-camera'
import { FlatList, TextInput } from 'react-native'
import type { Product, ScanSuggestionItem, ScannedVariant } from '../types'

jest.mock('../api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}))

jest.mock('expo-camera', () => ({
  CameraView: (props: any) => ({ type: 'CameraView', props }),
  useCameraPermissions: jest.fn(() => [{ granted: true }, jest.fn()]),
}))

jest.mock('@expo/vector-icons', () => ({
  Ionicons: (props: any) => ({ type: 'Ionicons', props }),
}))

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn().mockResolvedValue(true),
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    seekTo: jest.fn().mockResolvedValue(true),
    remove: jest.fn(),
    volume: 1.0,
  })),
}))

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}))

jest.mock('expo-image', () => ({
  Image: (props: any) => ({ type: 'Image', props }),
}))

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: any) => ({ type: 'SafeAreaView', props }),
}))

jest.mock('react-native', () => ({
  Modal: (props: any) => ({ type: 'Modal', props }),
  Text: (props: any) => ({ type: 'Text', props }),
  TouchableOpacity: (props: any) => ({ type: 'TouchableOpacity', props }),
  View: (props: any) => ({ type: 'View', props }),
  ScrollView: (props: any) => ({ type: 'ScrollView', props }),
  FlatList: (props: any) => ({ type: 'FlatList', props }),
  TextInput: (props: any) => ({ type: 'TextInput', props }),
  Image: (props: any) => ({ type: 'Image', props }),
  ActivityIndicator: (props: any) => ({ type: 'ActivityIndicator', props }),
  Vibration: {
    vibrate: jest.fn(),
  },
  Easing: {
    inOut: jest.fn(),
    out: jest.fn(),
    quad: jest.fn(),
    back: jest.fn(),
  },
  StatusBar: {
    currentHeight: 24,
  },
  StyleSheet: {
    create: (styles: any) => styles,
    absoluteFill: {},
    absoluteFillObject: {},
  },
  Platform: {
    OS: 'ios',
    select: (obj: any) => obj.ios || obj.default,
  },
  Animated: {
    Value: jest.fn().mockImplementation((val) => ({
      setValue: jest.fn(),
      interpolate: jest.fn().mockReturnValue(val),
      current: val,
    })),
    timing: jest.fn().mockReturnValue({
      start: jest.fn((cb) => cb && cb({ finished: true })),
    }),
    loop: jest.fn().mockReturnValue({
      start: jest.fn(),
      stop: jest.fn(),
    }),
    sequence: jest.fn().mockReturnValue({
      start: jest.fn(),
    }),
    parallel: jest.fn((anims: any[]) => ({
      start: jest.fn((cb) => {
        anims.forEach((a) => a && a.start && a.start())
        cb && cb({ finished: true })
      }),
    })),
    View: (props: any) => ({ type: 'Animated.View', props }),
  },
  Alert: {
    alert: jest.fn(),
  },
}))

function findElements(node: any, predicate: (el: any) => boolean): any[] {
  const results: any[] = []
  if (!node || typeof node !== 'object') return results
  if (predicate(node)) results.push(node)
  if (Array.isArray(node)) {
    for (const child of node) {
      results.push(...findElements(child, predicate))
    }
    return results
  }
  if (node.props && node.props.children) {
    results.push(...findElements(node.props.children, predicate))
  }
  return results
}

describe('Barcode Suggestions, Case-Insensitive Matching & Variant Sorting', () => {
  beforeAll(() => {
    jest.useFakeTimers()
  })

  afterAll(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
  })

  beforeEach(() => {
    jest.clearAllMocks()
    jest.clearAllTimers()
    jest.restoreAllMocks()
  })

  describe('sortVariants (3-Tier Comparator)', () => {
    it('sorts by attribute_values.sort_order first (preferring Size attribute)', () => {
      const variants: ScannedVariant[] = [
        {
          id: 'v-xl',
          sku: 'SHIRT-XL',
          barcode: null,
          quantity_on_hand: 5,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [
            { id: 'c1', value_name: 'Black', sort_order: 10, attribute: { name: 'Color' } },
            { id: 's1', value_name: 'XL', sort_order: 3, attribute: { name: 'Size' } },
          ],
        },
        {
          id: 'v-s',
          sku: 'SHIRT-S',
          barcode: null,
          quantity_on_hand: 5,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [
            { id: 'c2', value_name: 'Red', sort_order: 99, attribute: { name: 'Color' } },
            { id: 's2', value_name: 'S', sort_order: 1, attribute: { name: 'Size' } },
          ],
        },
        {
          id: 'v-m',
          sku: 'SHIRT-M',
          barcode: null,
          quantity_on_hand: 5,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [
            { id: 's3', value_name: 'M', sort_order: 2, attribute: { name: 'Size' } },
          ],
        },
      ]

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual(['v-s', 'v-m', 'v-xl'])
      // Must not mutate input array
      expect(variants.map((v) => v.id)).toEqual(['v-xl', 'v-s', 'v-m'])
    })

    it('falls through uniform sort_order=0 to natural clothing size order (XXS..5XL)', () => {
      const sizes = ['3XL', 'M', 'XXS', 'XL', 'S', '2XL', 'XS', 'L', 'XXL']
      const variants: ScannedVariant[] = sizes.map((sz, i) => ({
        id: `v-${i}-${sz}`,
        sku: `BX62002-${sz}`,
        barcode: null,
        quantity_on_hand: 10,
        selling_price_override: null,
        selling_price: '15.00',
        attribute_values: [{ id: `av-${i}`, value_name: sz, sort_order: 0, attribute: { name: 'Size' } }],
      }))

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.attribute_values?.[0].value_name)).toEqual([
        'XXS',
        'XS',
        'S',
        'M',
        'L',
        'XL',
        '2XL',
        'XXL',
        '3XL',
      ])
    })

    it('sorts numeric & shoe sizes numerically and ignores embedded model code numbers', () => {
      const variants: ScannedVariant[] = [
        {
          id: 'v-42',
          sku: 'BX62002-BLK-42',
          barcode: null,
          quantity_on_hand: 4,
          selling_price_override: null,
          selling_price: '50.00',
        },
        {
          id: 'v-36',
          sku: 'BX62002-BLK-36',
          barcode: null,
          quantity_on_hand: 4,
          selling_price_override: null,
          selling_price: '50.00',
        },
        {
          id: 'v-40',
          name: 'EU 40',
          sku: 'BX62002',
          barcode: null,
          quantity_on_hand: 4,
          selling_price_override: null,
          selling_price: '50.00',
        },
        {
          id: 'v-no-size',
          sku: 'BX62002',
          barcode: null,
          quantity_on_hand: 4,
          selling_price_override: null,
          selling_price: '50.00',
        },
      ]

      expect(extractSizeRank(variants[3])).toBe(Infinity)
      expect(extractSizeRank(variants[2])).toBe(140)
      expect(extractSizeRank(variants[1])).toBe(136)

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual(['v-36', 'v-40', 'v-42', 'v-no-size'])
    })

    it('uses alphabetical display label and SKU fallback when sizes tie or are unrecognized', () => {
      const variants: ScannedVariant[] = [
        {
          id: 'v-z',
          sku: 'SKU-Z',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [{ id: 'a1', value_name: 'Walnut', sort_order: 0 }],
        },
        {
          id: 'v-a',
          sku: 'SKU-A',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [{ id: 'a2', value_name: 'Amber', sort_order: 0 }],
        },
        {
          id: 'v-b2',
          sku: 'SKU-B2',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [{ id: 'a3', value_name: 'Birch', sort_order: 0 }],
        },
        {
          id: 'v-b1',
          sku: 'SKU-B1',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [{ id: 'a4', value_name: 'Birch', sort_order: 0 }],
        },
      ]

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual(['v-a', 'v-b1', 'v-b2', 'v-z'])
    })

    it('falls back past empty-string value_name to av.value/av.name and uses " / " + code-point tie-breaking', () => {
      const variants: ScannedVariant[] = [
        {
          id: 'v-fallback-l',
          sku: 'ITEM-1',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [
            { id: 'a1', value_name: '   ', value: 'L', sort_order: 0, attribute: { name: 'Size' } },
          ],
        },
        {
          id: 'v-fallback-s',
          sku: 'ITEM-2',
          barcode: null,
          quantity_on_hand: 2,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [
            { id: 'a2', value_name: '', value: 'S', sort_order: 0, attribute: { name: 'Size' } },
          ],
        },
      ]
      expect(sortVariants(variants).map((v) => v.id)).toEqual(['v-fallback-s', 'v-fallback-l'])

      // Multi-attribute label separator ' / ' + code-point tie-breaking ('a / b' vs 'a-b': space 32 < '-' 45)
      const labelTieVariants: ScannedVariant[] = [
        {
          id: 'v-dash',
          sku: 'SKU-2',
          barcode: null,
          quantity_on_hand: 1,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [{ id: 'x1', value_name: 'a-b', sort_order: 0 }],
        },
        {
          id: 'v-slash',
          sku: 'SKU-1',
          barcode: null,
          quantity_on_hand: 1,
          selling_price_override: null,
          selling_price: '10.00',
          attribute_values: [
            { id: 'x2', value_name: 'a', sort_order: 0 },
            { id: 'x3', value_name: 'b', sort_order: 0 },
          ],
        },
      ]
      expect(sortVariants(labelTieVariants).map((v) => v.id)).toEqual(['v-slash', 'v-dash'])
    })
  })

  describe('scanBarcode Local Fallback & Suggestions', () => {
    const sampleProducts: Product[] = [
      {
        id: 'prod-1',
        name: 'Classic Polo Shirt',
        sku: 'SKU-BX62002',
        barcode: 'BX62002',
        purchase_price: '8.50',
        selling_price: '19.99',
        is_active: true,
        custom_options: [{ name: 'Color', values: ['Black', 'White'] }],
        variants: [
          {
            id: 'v-1-xl',
            product_id: 'prod-1',
            name: 'XL',
            sku: 'BX62002-XL',
            barcode: 'BX62002-XL',
            quantity_on_hand: 4,
            is_active: true,
            attribute_values: [{ id: 'av-xl', value_name: 'XL', sort_order: 0, attribute: { name: 'Size' } }],
          },
          {
            id: 'v-1-s',
            product_id: 'prod-1',
            name: 'S',
            sku: 'BX62002-S',
            barcode: 'BX62002-S',
            quantity_on_hand: 7,
            is_active: true,
            attribute_values: [{ id: 'av-s', value_name: 'S', sort_order: 0, attribute: { name: 'Size' } }],
          },
          {
            id: 'v-1-inactive',
            product_id: 'prod-1',
            name: 'XXL',
            sku: 'BX62002-XXL',
            barcode: 'BX62002-XXL',
            quantity_on_hand: 2,
            is_active: false,
            attribute_values: [{ id: 'av-xxl', value_name: 'XXL', sort_order: 0, attribute: { name: 'Size' } }],
          },
        ],
      },
      {
        id: 'prod-2',
        name: 'Slim Chino Pants',
        sku: 'SKU-BX62003',
        barcode: 'BX62003',
        purchase_price: '12.00',
        selling_price: '29.99',
        is_active: true,
        variants: [
          {
            id: 'v-2-m',
            product_id: 'prod-2',
            name: 'M',
            sku: 'BX62003-M',
            barcode: 'BX62003-M',
            quantity_on_hand: 5,
            is_active: true,
          },
        ],
      },
      {
        id: 'prod-zero-vars',
        name: 'Broken Placeholder Product',
        sku: 'SKU-BX62004',
        barcode: 'BX62004',
        purchase_price: '5.00',
        selling_price: '10.00',
        is_active: true,
        variants: [],
      },
      {
        id: 'prod-inactive',
        name: 'Archived Jacket',
        sku: 'SKU-BX62005',
        barcode: 'BX62005',
        purchase_price: '15.00',
        selling_price: '39.99',
        is_active: false,
        variants: [
          {
            id: 'v-inact',
            product_id: 'prod-inactive',
            name: 'L',
            sku: 'BX62005-L',
            barcode: 'BX62005-L',
            quantity_on_hand: 3,
            is_active: true,
          },
        ],
      },
    ]

    it('matches case-insensitive delimiter prefix (bx62002-blk-m -> BX62002) and sorts active variants', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: sampleProducts } })

      const res = await scanBarcode('bx62002-blk-m')
      expect(res.type).toBe('product')
      if (res.type === 'product') {
        expect(res.product.id).toBe('prod-1')
        expect(res.product.purchase_price).toBe('8.50')
        expect(res.product.custom_options).toEqual([{ name: 'Color', values: ['Black', 'White'] }])
        expect(res.variants.map((v) => v.id)).toEqual(['v-1-s', 'v-1-xl'])
      }
    })

    it('matches case-insensitive longest prefix (bx6200201 -> BX62002)', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: sampleProducts } })

      const res = await scanBarcode('bx6200201')
      expect(res.type).toBe('product')
      if (res.type === 'product') {
        expect(res.product.barcode).toBe('BX62002')
        expect(res.variants.map((v) => v.id)).toEqual(['v-1-s', 'v-1-xl'])
      }
    })

    it('returns suggestions for shorter code (BX620) excluding inactive & 0-variant products', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: sampleProducts } })

      const res = await scanBarcode('BX620')
      expect(res.type).toBe('suggestions')
      if (res.type === 'suggestions') {
        expect(res.query).toBe('BX620')
        expect(res.suggestions.map((s) => s.product.id)).toEqual(['prod-1', 'prod-2'])
        expect(res.suggestions[0].variants.map((v) => v.id)).toEqual(['v-1-s', 'v-1-xl'])
      }
    })

    it('queries /products?search=BX620 when BX62099 initial search returns empty and returns near-match suggestions', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: [] } })
        .mockResolvedValueOnce({ data: { success: true, data: sampleProducts } })

      const res = await scanBarcode('BX62099')
      expect(apiClient.get).toHaveBeenNthCalledWith(3, '/products', {
        params: { search: 'BX620', limit: 25 },
      })
      expect(res.type).toBe('suggestions')
      if (res.type === 'suggestions') {
        expect(res.query).toBe('BX62099')
        expect(res.suggestions.map((s) => s.product.id)).toEqual(['prod-1', 'prod-2'])
      }
    })

    it('throws error when nothing matches locally', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: [] } })

      await expect(scanBarcode('ZZ')).rejects.toThrow('No product found matching barcode or SKU "ZZ"')
    })

    it('matches Step 2 by product.barcode only and leaves product.sku to Step 5 suggestions', async () => {
      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: sampleProducts } })

      const res = await scanBarcode('SKU-BX62002')
      expect(res.type).toBe('suggestions')
      if (res.type === 'suggestions') {
        expect(res.suggestions[0].product.id).toBe('prod-1')
      }
    })

    it('tie-breaks Step 5 type=variant suggestions by variant.name || product.name', async () => {
      const tieProducts: Product[] = [
        {
          id: 'prod-z',
          name: 'Alpha Parent',
          sku: 'P-ALPHA',
          barcode: 'P-ALPHA',
          purchase_price: '5.00',
          selling_price: '10.00',
          is_active: true,
          variants: [
            {
              id: 'v-zulu',
              product_id: 'prod-z',
              name: 'Zulu Variant',
              sku: 'COMMON-2',
              barcode: 'COMMON-2',
              quantity_on_hand: 3,
              is_active: true,
            },
          ],
        },
        {
          id: 'prod-a',
          name: 'Zulu Parent',
          sku: 'P-ZULU',
          barcode: 'P-ZULU',
          purchase_price: '5.00',
          selling_price: '10.00',
          is_active: true,
          variants: [
            {
              id: 'v-alpha',
              product_id: 'prod-a',
              name: 'Alpha Variant',
              sku: 'COMMON-1',
              barcode: 'COMMON-1',
              quantity_on_hand: 3,
              is_active: true,
            },
          ],
        },
      ]

      ;(apiClient.get as jest.Mock)
        .mockRejectedValueOnce(new Error('404'))
        .mockResolvedValueOnce({ data: { success: true, data: tieProducts } })

      const res = await scanBarcode('COMMON')
      expect(res.type).toBe('suggestions')
      if (res.type === 'suggestions') {
        expect(res.suggestions.map((s) => s.variant?.id)).toEqual(['v-alpha', 'v-zulu'])
      }
    })
  })

  describe('useBarcodeScan Hook - Suggestions Lifecycle', () => {
    function mountHook(options: Parameters<typeof useBarcodeScan>[0]) {
      const stateSlots: any[] = []
      const setters: Array<jest.Mock> = []
      let hookResult: ReturnType<typeof useBarcodeScan>

      function render() {
        let idx = 0
        jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
          const i = idx++
          if (stateSlots[i] === undefined) {
            stateSlots[i] = initial
          }
          if (!setters[i]) {
            setters[i] = jest.fn((val: any) => {
              stateSlots[i] = typeof val === 'function' ? val(stateSlots[i]) : val
            })
          }
          return [stateSlots[i], setters[i]]
        }) as any)
        jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({ current: initial })) as any)
        jest.spyOn(React, 'useEffect').mockImplementation((() => {}) as any)
        jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any)
        hookResult = useBarcodeScan(options)
        return hookResult
      }

      return { render, stateSlots, setters }
    }

    it('handles suggestions response without closing scanner or calling onNotFound and triggers info feedback', async () => {
      const suggestionList: ScanSuggestionItem[] = [
        {
          type: 'product',
          product: { id: 'p1', name: 'Polo', barcode: 'BX62002', selling_price: '15.00' },
          variant: null,
          variants: [
            {
              id: 'v-xl',
              sku: 'BX62002-XL',
              barcode: null,
              quantity_on_hand: 3,
              selling_price_override: null,
              selling_price: '15.00',
              attribute_values: [{ id: '1', value_name: 'XL', sort_order: 0, attribute: { name: 'Size' } }],
            },
            {
              id: 'v-s',
              sku: 'BX62002-S',
              barcode: null,
              quantity_on_hand: 5,
              selling_price_override: null,
              selling_price: '15.00',
              attribute_values: [{ id: '2', value_name: 'S', sort_order: 0, attribute: { name: 'Size' } }],
            },
          ],
        },
      ]

      ;(apiClient.get as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'suggestions',
            query: 'BX620',
            suggestions: suggestionList,
          },
        },
      })

      const onNotFound = jest.fn()
      const onFeedback = jest.fn()
      const onFoundVariant = jest.fn().mockReturnValue({ success: true, currentQuantity: 1 })
      const onFoundProduct = jest.fn()

      const { render, stateSlots } = mountHook({
        mode: 'cart',
        blockInactive: true,
        onNotFound,
        onFeedback,
        onFoundVariant,
        onFoundProduct,
      })

      let hook = render()
      const res = await hook.handleScanCode('BX620')

      expect(res?.type).toBe('suggestions')
      expect(onNotFound).not.toHaveBeenCalled()
      expect(onFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'info',
        })
      )
      // Suggestions state slots: 0=scannerOpen, 1=loading, 2=pickerOpen, 3=pickerProduct, 4=pickerVariants, 5=suggestions, 6=suggestionsQuery
      expect(stateSlots[0]).toBe(false)
      expect(stateSlots[5]).toEqual(suggestionList)
      expect(stateSlots[6]).toBe('BX620')

      // Selecting multi-variant product suggestion sorts variants & opens picker
      hook = render()
      const selResult = await hook.selectSuggestion(suggestionList[0])
      expect(selResult).toBe('picker')
      expect(stateSlots[5]).toEqual([])
      expect(stateSlots[2]).toBe(true) // pickerOpen
      expect(stateSlots[3]).toEqual(suggestionList[0].product)
      expect((stateSlots[4] as ScannedVariant[]).map((v) => v.id)).toEqual(['v-s', 'v-xl'])
      expect(onFoundProduct).toHaveBeenCalledWith(
        suggestionList[0].product,
        expect.arrayContaining([
          expect.objectContaining({ id: 'v-s' }),
          expect.objectContaining({ id: 'v-xl' }),
        ])
      )
    })

    it('immediately adds single-variant suggestion and errors cleanly on 0-active-variant product suggestion', async () => {
      const onFoundVariant = jest.fn().mockReturnValue({ success: true, currentQuantity: 1 })
      const onFeedback = jest.fn()

      const { render, stateSlots } = mountHook({
        mode: 'cart',
        blockInactive: true,
        onFoundVariant,
        onFeedback,
      })

      const hook = render()

      const singleVarSuggestion: ScanSuggestionItem = {
        type: 'product',
        product: { id: 'p2', name: 'Cap', barcode: 'CAP01', selling_price: '12.00', is_active: true },
        variant: null,
        variants: [
          {
            id: 'v-cap-1',
            sku: 'CAP01-ONE',
            barcode: 'CAP01',
            quantity_on_hand: 8,
            selling_price_override: null,
            selling_price: '12.00',
            is_active: true,
          },
          {
            id: 'v-cap-inactive',
            sku: 'CAP01-OLD',
            barcode: null,
            quantity_on_hand: 2,
            selling_price_override: null,
            selling_price: '12.00',
            is_active: false,
          },
        ],
      }

      const resolvedStatus = await hook.selectSuggestion(singleVarSuggestion)
      expect(resolvedStatus).toBe('resolved')
      expect(onFoundVariant).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'v-cap-1' }),
        singleVarSuggestion.product
      )
      expect(stateSlots[2]).toBe(false) // picker should NOT open for single active variant

      const zeroActiveSuggestion: ScanSuggestionItem = {
        type: 'product',
        product: { id: 'p3', name: 'Empty Shirt', barcode: 'EMP01', selling_price: '20.00', is_active: true },
        variant: null,
        variants: [
          {
            id: 'v-dead',
            sku: 'EMP01-DEAD',
            barcode: null,
            quantity_on_hand: 0,
            selling_price_override: null,
            selling_price: '20.00',
            is_active: false,
          },
        ],
      }

      const emptyStatus = await hook.selectSuggestion(zeroActiveSuggestion)
      expect(emptyStatus).toBe('empty')
      expect(onFeedback).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: 'error',
          submessage: 'No active variants available',
        })
      )
    })

    it('emits error feedback and does NOT open VariantPickerModal on direct type=product with 0 active variants', async () => {
      ;(apiClient.get as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'product',
            product: { id: 'p-empty', name: 'Empty Master Product', selling_price: '10.00', is_active: true },
            variants: [],
          },
        },
      })

      const onFeedback = jest.fn()
      const onFoundProduct = jest.fn()

      const { render, stateSlots } = mountHook({
        mode: 'cart',
        blockInactive: true,
        onFeedback,
        onFoundProduct,
      })

      const hook = render()
      const res = await hook.handleScanCode('EMPTY-MASTER')
      expect(res?.type).toBe('product')
      expect(stateSlots[2]).toBe(false) // pickerOpen must remain false
      expect(onFoundProduct).not.toHaveBeenCalled()
      expect(onFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          submessage: 'No active variants available',
        })
      )
    })
  })

  describe('CameraScannerModal & VariantPickerModal Integration', () => {
    beforeEach(() => {
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => [initial, jest.fn()]) as any)
      jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({ current: initial })) as any)
      jest.spyOn(React, 'useEffect').mockImplementation((() => {}) as any)
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any)
      jest.spyOn(React, 'useMemo').mockImplementation(((fn: any) => fn()) as any)
    })

    it('renders Matching Products list, pauses CameraView scanning, and does not auto-close on suggestions in Single mode', async () => {
      const suggestions: ScanSuggestionItem[] = [
        {
          type: 'product',
          product: {
            id: 'p1',
            name: 'Oxford Shirt',
            barcode: 'BX62002',
            sku: 'SKU-BX62002',
            selling_price: '24.50',
            image_url: 'https://example.com/shirt.jpg',
          },
          variant: null,
          variants: [
            {
              id: 'v1',
              sku: 'BX62002-S',
              barcode: null,
              quantity_on_hand: 3,
              selling_price_override: null,
              selling_price: '24.50',
            },
            {
              id: 'v2',
              sku: 'BX62002-M',
              barcode: null,
              quantity_on_hand: 5,
              selling_price_override: null,
              selling_price: '24.50',
            },
          ],
        },
      ]

      const onSelectSuggestion = jest.fn()
      const onDismissSuggestions = jest.fn()
      const onClose = jest.fn()

      // When suggestions are populated, CameraView onBarcodeScanned must be paused (undefined)
      const treeWithSuggestions = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: jest.fn().mockResolvedValue({ type: 'suggestions', query: 'BX620', suggestions }),
        isLoading: false,
        suggestions,
        suggestionsQuery: 'BX620',
        onSelectSuggestion,
        onDismissSuggestions,
      })

      const cameraViewsPaused = findElements(treeWithSuggestions, (el) => el?.type === CameraView)
      expect(cameraViewsPaused).toHaveLength(1)
      expect(cameraViewsPaused[0].props.onBarcodeScanned).toBeUndefined()

      const scrollViews = findElements(
        treeWithSuggestions,
        (el) => el?.props?.keyboardShouldPersistTaps === 'handled'
      )
      expect(scrollViews.length).toBeGreaterThanOrEqual(1)

      const suggestionRows = findElements(
        treeWithSuggestions,
        (el) => el?.props?.testID === 'suggestion-item-0'
      )
      expect(suggestionRows).toHaveLength(1)
      suggestionRows[0].props.onPress()
      expect(onSelectSuggestion).toHaveBeenCalledWith(suggestions[0])

      // Test Single-mode async scan handling without premature close
      let isContinuous = true
      const setContinuous = jest.fn((updater: any) => {
        isContinuous = typeof updater === 'function' ? updater(isContinuous) : updater
      })
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
        if (initial === true) return [isContinuous, setContinuous]
        return [initial, jest.fn()]
      }) as any)

      // Toggle to Single mode first
      const treeInitial = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: jest.fn().mockResolvedValue({ type: 'suggestions', query: 'BX620', suggestions }),
        isLoading: false,
      })
      const toggleBtn = findElements(
        treeInitial,
        (el) => el?.props?.testID === 'btn-toggle-scan-mode'
      )[0]
      toggleBtn.props.onPress()
      expect(isContinuous).toBe(false)

      // Render in Single mode returning 'suggestions' -> must NOT auto-close
      const onScanSuggestions = jest.fn().mockResolvedValue({
        type: 'suggestions',
        query: 'BX620',
        suggestions,
      })
      const treeSingle = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: onScanSuggestions,
        isLoading: false,
      })
      const cameraSingle = findElements(treeSingle, (el) => el?.type === CameraView)[0]
      await cameraSingle.props.onBarcodeScanned({ data: 'BX620' })
      expect(onScanSuggestions).toHaveBeenCalledWith('BX620')
      expect(onClose).not.toHaveBeenCalled()

      // Render in Single mode returning 'variant' -> must auto-close AFTER await resolves
      const onScanVariant = jest.fn().mockResolvedValue({
        type: 'variant',
        variant: suggestions[0].variants[0],
        product: suggestions[0].product,
      })
      const treeSingleVariant = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: onScanVariant,
        isLoading: false,
      })
      const cameraSingleVariant = findElements(treeSingleVariant, (el) => el?.type === CameraView)[0]
      await cameraSingleVariant.props.onBarcodeScanned({ data: 'BX62002-S' })
      expect(onScanVariant).toHaveBeenCalledWith('BX62002-S')
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes CameraScannerModal in Single mode on resolved suggestion tap and manual non-suggestion submit, but stays open on empty/suggestions/null', async () => {
      const suggestion: ScanSuggestionItem = {
        type: 'product',
        product: { id: 'p1', name: 'Cap', barcode: 'CAP01', selling_price: '10.00' },
        variant: null,
        variants: [
          {
            id: 'v1',
            sku: 'CAP01-ONE',
            barcode: 'CAP01',
            quantity_on_hand: 5,
            selling_price_override: null,
            selling_price: '10.00',
          },
        ],
      }

      let isContinuous = true
      let manualCode = ''
      jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
        if (initial === true) {
          return [
            isContinuous,
            jest.fn((u: any) => {
              isContinuous = typeof u === 'function' ? u(isContinuous) : u
            }),
          ]
        }
        if (initial === '') {
          return [
            manualCode,
            jest.fn((u: any) => {
              manualCode = typeof u === 'function' ? u(manualCode) : u
            }),
          ]
        }
        return [initial, jest.fn()]
      }) as any)

      const onClose = jest.fn()

      // Switch to Single mode
      const initTree = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: jest.fn(),
        isLoading: false,
      })
      findElements(initTree, (el) => el?.props?.testID === 'btn-toggle-scan-mode')[0].props.onPress()
      expect(isContinuous).toBe(false)

      // 1. Tapping suggestion returning 'empty' does NOT close
      const onSelectEmpty = jest.fn().mockResolvedValue('empty')
      const treeEmpty = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: jest.fn(),
        isLoading: false,
        suggestions: [suggestion],
        onSelectSuggestion: onSelectEmpty,
      })
      await findElements(treeEmpty, (el) => el?.props?.testID === 'suggestion-item-0')[0].props.onPress()
      expect(onSelectEmpty).toHaveBeenCalledWith(suggestion)
      expect(onClose).not.toHaveBeenCalled()

      // 2. Tapping suggestion returning 'resolved' DOES close in Single mode
      const onSelectResolved = jest.fn().mockResolvedValue('resolved')
      const treeResolved = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: jest.fn(),
        isLoading: false,
        suggestions: [suggestion],
        onSelectSuggestion: onSelectResolved,
      })
      await findElements(treeResolved, (el) => el?.props?.testID === 'suggestion-item-0')[0].props.onPress()
      expect(onSelectResolved).toHaveBeenCalledWith(suggestion)
      expect(onClose).toHaveBeenCalledTimes(1)

      // 3. Manual submit returning 'suggestions' does NOT close
      onClose.mockClear()
      manualCode = 'CAP'
      const onScanManualSuggestions = jest.fn().mockResolvedValue({
        type: 'suggestions',
        query: 'CAP',
        suggestions: [suggestion],
      })
      const treeManualSug = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: onScanManualSuggestions,
        isLoading: false,
      })
      const inputSug = findElements(treeManualSug, (el) => el?.type === TextInput)[0]
      await inputSug.props.onSubmitEditing()
      expect(onScanManualSuggestions).toHaveBeenCalledWith('CAP')
      expect(onClose).not.toHaveBeenCalled()

      // 4. Manual submit returning null does NOT close
      manualCode = 'NOPE'
      const onScanManualNull = jest.fn().mockResolvedValue(null)
      const treeManualNull = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: onScanManualNull,
        isLoading: false,
      })
      await findElements(treeManualNull, (el) => el?.type === TextInput)[0].props.onSubmitEditing()
      expect(onScanManualNull).toHaveBeenCalledWith('NOPE')
      expect(onClose).not.toHaveBeenCalled()

      // 5. Manual submit returning 'variant' DOES close in Single mode
      manualCode = 'CAP01-ONE'
      const onScanManualVariant = jest.fn().mockResolvedValue({
        type: 'variant',
        variant: suggestion.variants[0],
        product: suggestion.product,
      })
      const treeManualVar = CameraScannerModal({
        visible: true,
        onClose,
        onScanCode: onScanManualVariant,
        isLoading: false,
      })
      await findElements(treeManualVar, (el) => el?.type === TextInput)[0].props.onSubmitEditing()
      expect(onScanManualVariant).toHaveBeenCalledWith('CAP01-ONE')
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('VariantPickerModal auto-sorts variants before passing to FlatList', () => {
      const unsortedVariants: ScannedVariant[] = [
        {
          id: 'v-xl',
          sku: 'SHIRT-XL',
          barcode: null,
          quantity_on_hand: 3,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [{ id: '1', value_name: 'XL', sort_order: 0, attribute: { name: 'Size' } }],
        },
        {
          id: 'v-s',
          sku: 'SHIRT-S',
          barcode: null,
          quantity_on_hand: 5,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [{ id: '2', value_name: 'S', sort_order: 0, attribute: { name: 'Size' } }],
        },
        {
          id: 'v-m',
          sku: 'SHIRT-M',
          barcode: null,
          quantity_on_hand: 4,
          selling_price_override: null,
          selling_price: '20.00',
          attribute_values: [{ id: '3', value_name: 'M', sort_order: 0, attribute: { name: 'Size' } }],
        },
      ]

      const tree = VariantPickerModal({
        visible: true,
        product: { id: 'p1', name: 'Polo', selling_price: '20.00' },
        variants: unsortedVariants,
        onClose: jest.fn(),
      })

      const flatLists = findElements(tree, (el) => el?.type === FlatList)
      expect(flatLists).toHaveLength(1)
      expect(flatLists[0].props.data.map((v: ScannedVariant) => v.id)).toEqual([
        'v-s',
        'v-m',
        'v-xl',
      ])
    })
  })
})
