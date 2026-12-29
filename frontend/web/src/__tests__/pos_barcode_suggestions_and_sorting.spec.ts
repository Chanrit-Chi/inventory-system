import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'

vi.mock('@/api/axios', () => {
  const mockApi = {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  }
  return {
    default: mockApi,
    ApiError: class ApiError extends Error {
      errors?: Record<string, string[]>
      status?: number
      constructor(msg: string, errors?: Record<string, string[]>, status?: number) {
        super(msg)
        this.name = 'ApiError'
        this.errors = errors
        this.status = status
      }
    },
  }
})

import api from '@/api/axios'
import { sortVariants, getVariantSizeRank, getVariantSortOrder, getVariantDisplayLabel } from '@/utils/variantSort'
import PosVariantModal from '@/components/pos/PosVariantModal.vue'
import POSView from '@/views/POSView.vue'
import { usePosStore } from '@/stores/posStore'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'
import { useRestockStore, type RestockScanResult } from '@/stores/restockStore'

describe('POS Barcode Suggestions & Variant Size Sorting', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('1. variantSort 3-tier comparator', () => {
    it('sorts by attribute_values.sort_order first (preferring Size attribute sort_order)', () => {
      const variants = [
        {
          id: 'v3',
          sku: 'SHIRT-S',
          attribute_values: [
            { attribute: { name: 'Color' }, value_name: 'Red', sort_order: 0 },
            { attribute: { name: 'Size' }, value_name: 'S', sort_order: 30 },
          ],
        },
        {
          id: 'v1',
          sku: 'SHIRT-XL',
          attribute_values: [
            { attribute: { name: 'Color' }, value_name: 'Blue', sort_order: 99 },
            { attribute: { name: 'Size' }, value_name: 'XL', sort_order: 10 },
          ],
        },
        {
          id: 'v2',
          sku: 'SHIRT-M',
          attributeValues: [
            { attribute: { name: 'Size' }, value_name: 'M', sort_order: 20 },
          ],
        },
      ]

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual(['v1', 'v2', 'v3'])
    })

    it('falls back to natural clothing size order when sort_order is uniform/0', () => {
      const variants = [
        { id: 'xxl', sku: 'T-XXL', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XXL', sort_order: 0 }] },
        { id: 's', sku: 'T-S', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'S', sort_order: 0 }] },
        { id: 'xl', sku: 'T-XL', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XL', sort_order: 0 }] },
        { id: '3xl', sku: 'T-3XL', attribute_values: [{ attribute: { name: 'Size' }, value_name: '3XL', sort_order: 0 }] },
        { id: 'xxs', sku: 'T-XXS', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XXS', sort_order: 0 }] },
        { id: 'm', sku: 'T-M', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'M', sort_order: 0 }] },
        { id: 'xs', sku: 'T-XS', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XS', sort_order: 0 }] },
        { id: 'l', sku: 'T-L', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'L', sort_order: 0 }] },
        { id: '4xl', sku: 'T-4XL', attribute_values: [{ attribute: { name: 'Size' }, value_name: '4XL', sort_order: 0 }] },
        { id: '5xl', sku: 'T-5XL', attribute_values: [{ attribute: { name: 'Size' }, value_name: '5XL', sort_order: 0 }] },
      ]

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual([
        'xxs',
        'xs',
        's',
        'm',
        'l',
        'xl',
        'xxl',
        '3xl',
        '4xl',
        '5xl',
      ])
    })

    it('sorts numeric clothing and shoe sizes numerically and ignores alphanumeric model codes', () => {
      expect(getVariantSizeRank({ sku: 'BX62002', name: 'BX62002' })).toBe(Infinity)
      expect(getVariantSizeRank({ sku: 'SHOE-40' })).toBe(140)
      expect(getVariantSizeRank({ attribute_values: [{ attribute: { name: 'Size' }, value_name: 'EU 38' }] })).toBe(138)
      expect(getVariantSizeRank({ attribute_values: [{ attribute: { name: 'Size' }, value_name: 'US 9.5' }] })).toBe(109.5)

      const shoes = [
        { id: 's42', sku: 'SHOE-42', attribute_values: [{ attribute: { name: 'Size' }, value_name: '42' }] },
        { id: 's36', sku: 'SHOE-36', attribute_values: [{ attribute: { name: 'Size' }, value_name: '36' }] },
        { id: 's40', sku: 'SHOE-40', attribute_values: [{ attribute: { name: 'Size' }, value_name: 'EU 40' }] },
        { id: 's38', sku: 'SHOE-38', attribute_values: [{ attribute: { name: 'Size' }, value_name: '38' }] },
      ]

      const sorted = sortVariants(shoes)
      expect(sorted.map((v) => v.id)).toEqual(['s36', 's38', 's40', 's42'])
    })

    it('tokenizes compound value_name / variant.name / variant.sku right-to-left and falls back to A-Z / SKU', () => {
      const variants = [
        { id: 'v-l', sku: 'BX62002-BLK-L', attribute_values: [{ attribute: { name: 'Option' }, value_name: 'Black / L' }] },
        { id: 'v-s', sku: 'BX62002-BLK-S', attribute_values: [{ attribute: { name: 'Option' }, value_name: 'Black / S' }] },
        { id: 'v-m', sku: 'BX62002-BLK-M', name: 'Black - M' },
        { id: 'v-b', sku: 'SKU-B', attribute_values: [{ attribute: { name: 'Color' }, value_name: 'Zebra' }] },
        { id: 'v-a', sku: 'SKU-A', attribute_values: [{ attribute: { name: 'Color' }, value_name: 'Amber' }] },
      ]

      const sorted = sortVariants(variants)
      expect(sorted.map((v) => v.id)).toEqual(['v-s', 'v-m', 'v-l', 'v-a', 'v-b'])
      expect(getVariantSortOrder({ sku: 'NONE' })).toBe(0)
    })

    it('falls back past empty-string value_name to value/name and joins multi-attribute labels with " / "', () => {
      const variants = [
        {
          id: 'v-xl',
          sku: 'ITEM-1',
          attribute_values: [{ attribute: { name: 'Size' }, value_name: '', value: 'XL' }],
        },
        {
          id: 'v-s',
          sku: 'ITEM-2',
          attribute_values: [{ attribute: { name: 'Size' }, value_name: '   ', name: 'S' }],
        },
        {
          id: 'v-m',
          sku: 'ITEM-3',
          attribute_values: [{ attribute: { name: 'Size' }, value_name: '', value: '', name: 'M' }],
        },
      ]

      expect(sortVariants(variants).map((v) => v.id)).toEqual(['v-s', 'v-m', 'v-xl'])
      expect(getVariantSizeRank(variants[0])).toBe(7)
      expect(getVariantSizeRank(variants[1])).toBe(4)

      const multiAttrB = {
        id: 'b',
        sku: 'MAT-SILK',
        attribute_values: [
          { attribute: { name: 'Color' }, value_name: 'Red' },
          { attribute: { name: 'Material' }, value_name: '', value: 'Silk' },
        ],
      }
      const multiAttrA = {
        id: 'a',
        sku: 'MAT-COTTON',
        attribute_values: [
          { attribute: { name: 'Color' }, value_name: 'Red' },
          { attribute: { name: 'Material' }, value_name: 'Cotton' },
        ],
      }

      expect(getVariantDisplayLabel(multiAttrA)).toBe('Red / Cotton')
      expect(getVariantDisplayLabel(multiAttrB)).toBe('Red / Silk')
      expect(getVariantDisplayLabel({ name: '', sku: 'FALLBACK-SKU' })).toBe('FALLBACK-SKU')
      expect(sortVariants([multiAttrB, multiAttrA]).map((v) => v.id)).toEqual(['a', 'b'])
    })
  })

  describe('2. PosVariantModal automatic variant sorting', () => {
    it('renders variants auto-sorted by sort_order -> natural size -> SKU and preserves sorting during search', async () => {
      const product = {
        id: 'prod-tee',
        name: 'Classic Tee',
        selling_price: 20,
        variants: [
          {
            id: 'v-xl',
            sku: 'TEE-XL',
            selling_price: 20,
            quantity_on_hand: 5,
            attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XL', sort_order: 0 }],
          },
          {
            id: 'v-s',
            sku: 'TEE-S',
            selling_price: 20,
            quantity_on_hand: 5,
            attribute_values: [{ attribute: { name: 'Size' }, value_name: 'S', sort_order: 0 }],
          },
          {
            id: 'v-l',
            sku: 'TEE-L',
            selling_price: 20,
            quantity_on_hand: 5,
            attribute_values: [{ attribute: { name: 'Size' }, value_name: 'L', sort_order: 0 }],
          },
          {
            id: 'v-m',
            sku: 'TEE-M',
            selling_price: 20,
            quantity_on_hand: 5,
            attribute_values: [{ attribute: { name: 'Size' }, value_name: 'M', sort_order: 0 }],
          },
        ],
      }

      const wrapper = mount(PosVariantModal, {
        props: {
          open: true,
          product,
          cartItems: [],
        },
      })

      const rows = wrapper.findAll('.group')
      expect(rows).toHaveLength(4)
      expect(rows.map((r) => r.text())).toEqual([
        expect.stringContaining('TEE-S'),
        expect.stringContaining('TEE-M'),
        expect.stringContaining('TEE-L'),
        expect.stringContaining('TEE-XL'),
      ])

      const searchInput = wrapper.find('input[type="text"]')
      await searchInput.setValue('L')
      const filteredRows = wrapper.findAll('.group')
      expect(filteredRows.map((r) => r.text())).toEqual([
        expect.stringContaining('TEE-L'),
        expect.stringContaining('TEE-XL'),
      ])
    })
  })

  describe('3. POSView barcode suggestions picker & portal guard', () => {
    function setupPOSMocks() {
      ;(api.get as any).mockImplementation((url: string) => {
        if (url === '/products') return Promise.resolve({ data: { data: [], meta: { last_page: 1 } } })
        if (url === '/categories') return Promise.resolve({ data: { data: [] } })
        if (url === '/sales-channels') {
          return Promise.resolve({ data: { data: [{ id: 'ch-1', name: 'POS Main', is_active: true, is_default: true }] } })
        }
        if (url === '/staff-members') return Promise.resolve({ data: { data: [] } })
        if (url === '/delivery-companies') return Promise.resolve({ data: { data: [] } })
        if (url === '/delivery-zones') return Promise.resolve({ data: { data: [] } })
        return Promise.resolve({ data: { data: null } })
      })
    }

    async function mountPOSView() {
      const authStore = useAuthStore()
      authStore.user = {
        id: 'u-1',
        name: 'Cashier',
        email: 'cashier@test.local',
        role: 'SELLER',
      }
      authStore.token = 'tok'

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/pos', component: POSView }],
      })
      await router.push('/pos')

      const wrapper = mount(POSView, {
        attachTo: document.body,
        global: {
          plugins: [router],
          stubs: {
            RouterLink: true,
            PosCheckoutModal: true,
            PosReceiptModal: true,
            PosCustomerModal: true,
            PosHoldOrdersModal: true,
            PosItemNoteModal: true,
            SellerPickerModal: true,
            SellerDailySummaryModal: true,
          },
        },
      })
      await flushPromises()
      return wrapper
    }

    it('renders clickable Matching Products inside scanner dialog without 404 beep and opens sorted PosVariantModal after closing dialog portals', async () => {
      setupPOSMocks()
      const oscillatorSpy = vi.fn()
      ;(window as any).AudioContext = class MockAudioContext {
        currentTime = 0
        destination = {}
        createOscillator() {
          return {
            type: 'sine',
            frequency: { setValueAtTime: oscillatorSpy },
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
          }
        }
        createGain() {
          return {
            gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
          }
        }
      }

      const wrapper = await mountPOSView()
      const vm = wrapper.vm as any

      // Open Continuous Scanner Dialog
      vm.handleOpenScannerPrompt()
      await flushPromises()
      expect(vm.showScannerInput).toBe(true)

      const suggestionsPayload = {
        type: 'suggestions',
        query: 'BX620',
        suggestions: [
          {
            type: 'product',
            product: {
              id: 'prod-bx62002',
              name: 'Denim Jacket BX62002',
              barcode: 'BX62002',
              sku: 'BX62002',
              selling_price: '45.00',
              image_url: null,
            },
            variant: null,
            variants: [
              {
                id: 'v-xl',
                sku: 'BX62002-XL',
                selling_price: '45.00',
                quantity_on_hand: 3,
                attribute_values: [{ attribute: { name: 'Size' }, value_name: 'XL', sort_order: 0 }],
              },
              {
                id: 'v-s',
                sku: 'BX62002-S',
                selling_price: '45.00',
                quantity_on_hand: 5,
                attribute_values: [{ attribute: { name: 'Size' }, value_name: 'S', sort_order: 0 }],
              },
              {
                id: 'v-m',
                sku: 'BX62002-M',
                selling_price: '45.00',
                quantity_on_hand: 4,
                attribute_values: [{ attribute: { name: 'Size' }, value_name: 'M', sort_order: 0 }],
              },
            ],
          },
        ],
      }

      ;(api.get as any).mockImplementationOnce((url: string) => {
        expect(url).toBe('/inventory/scan?code=BX620')
        return Promise.resolve({ data: { success: true, data: suggestionsPayload } })
      })

      // Track state transition order to prove scanner/suggestions dialogs close BEFORE PosVariantModal opens
      const modalOrderEvents: string[] = []
      const stopScannerWatch = vm.$watch(
        () => vm.showScannerInput,
        (val: boolean) => modalOrderEvents.push(`scanner:${val}`),
        { flush: 'sync' }
      )
      const stopVariantWatch = vm.$watch(
        () => vm.showVariantModal,
        (val: boolean) => modalOrderEvents.push(`variant:${val}`),
        { flush: 'sync' }
      )

      const ok = await vm.processBarcode('BX620')
      await flushPromises()

      expect(ok).toBe(true)
      expect(vm.scanSuggestions).toHaveLength(1)
      expect(vm.scannerErrorMsg).toBe('')
      expect(vm.showSuggestionsDialog).toBe(false)
      // Must NOT play low warning 240Hz beep
      expect(oscillatorSpy).not.toHaveBeenCalledWith(240, expect.anything())

      // Suggestions panel rendered in DialogPortal body
      const suggestionBtn = document.body.querySelector('[data-testid="scan-suggestion-item"]') as HTMLButtonElement | null
      expect(suggestionBtn).not.toBeNull()
      expect(suggestionBtn!.textContent).toContain('Denim Jacket BX62002')
      expect(suggestionBtn!.textContent).toContain('3 sizes')

      // Click suggestion -> closes showScannerInput BEFORE setting showVariantModal = true
      suggestionBtn!.click()
      await flushPromises()
      await nextTick()

      stopScannerWatch()
      stopVariantWatch()

      expect(modalOrderEvents).toEqual(['scanner:false', 'variant:true'])
      expect(vm.showScannerInput).toBe(false)
      expect(vm.showSuggestionsDialog).toBe(false)
      expect(vm.showVariantModal).toBe(true)
      expect(vm.scanSuggestions).toHaveLength(0)

      // PosVariantModal is rendered and auto-sorted S -> M -> XL
      const variantModal = wrapper.findComponent(PosVariantModal)
      const renderedRows = variantModal.findAll('.group')
      expect(renderedRows.map((r) => r.text())).toEqual([
        expect.stringContaining('BX62002-S'),
        expect.stringContaining('BX62002-M'),
        expect.stringContaining('BX62002-XL'),
      ])

      wrapper.unmount()
    })

    it('opens standalone suggestions dialog on hardware scan when scanner dialog is closed, adds 1-variant suggestion directly, handles 0-variant defensively, and clears suggestions on subsequent direct scan', async () => {
      setupPOSMocks()
      const wrapper = await mountPOSView()
      const vm = wrapper.vm as any
      const posStore = usePosStore()
      const toastStore = useToastStore()

      // 1. Hardware barcode gun triggers suggestions while scanner dialog is closed
      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'suggestions',
            query: 'BX62099',
            suggestions: [
              {
                type: 'product',
                product: { id: 'p-empty', name: 'Empty Product', barcode: 'BX62098', selling_price: '10.00' },
                variant: null,
                variants: [],
              },
              {
                type: 'product',
                product: { id: 'p-single', name: 'Single Cap', barcode: 'BX62003', selling_price: '15.00' },
                variant: null,
                variants: [
                  { id: 'v-cap-1', sku: 'CAP-ONE', barcode: 'BX62003', selling_price: '15.00', quantity_on_hand: 3 },
                ],
              },
            ],
          },
        },
      })

      await vm.processBarcode('BX62099')
      await flushPromises()

      expect(vm.showScannerInput).toBe(false)
      expect(vm.showSuggestionsDialog).toBe(true)
      const standaloneBtns = document.body.querySelectorAll('[data-testid="standalone-suggestion-item"]')
      expect(standaloneBtns.length).toBe(2)

      // 2. Clicking 0-variant product shows error toast defensively without crashing
      ;(standaloneBtns[0] as HTMLButtonElement).click()
      await flushPromises()
      expect(toastStore.toasts.some((t) => t.variant === 'error' && t.message.includes('No active variants'))).toBe(true)
      expect(vm.showVariantModal).toBe(false)
      expect(posStore.items).toHaveLength(0)

      // 3. Re-trigger suggestions and click single-variant product -> adds directly to cart
      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'suggestions',
            query: 'BX620',
            suggestions: [
              {
                type: 'product',
                product: { id: 'p-single', name: 'Single Cap', barcode: 'BX62003', selling_price: '15.00' },
                variant: null,
                variants: [
                  { id: 'v-cap-1', sku: 'CAP-ONE', barcode: 'BX62003', selling_price: '15.00', quantity_on_hand: 3 },
                ],
              },
            ],
          },
        },
      })

      await vm.processBarcode('BX620')
      await flushPromises()
      expect(vm.showSuggestionsDialog).toBe(true)

      const singleBtn = document.body.querySelector('[data-testid="standalone-suggestion-item"]') as HTMLButtonElement
      singleBtn.click()
      await flushPromises()

      expect(posStore.items).toHaveLength(1)
      expect(posStore.items[0].sku).toBe('CAP-ONE')
      expect(vm.showSuggestionsDialog).toBe(false)

      // 4. Subsequent direct scan clears active suggestions
      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'suggestions',
            query: 'BX620',
            suggestions: [
              {
                type: 'variant',
                product: { id: 'p-2', name: 'Belt', barcode: 'BX62005', selling_price: '12.00' },
                variant: { id: 'v-belt', product_id: 'p-2', sku: 'BELT-M', barcode: 'BX62005-M', selling_price: '12.00', quantity_on_hand: 2 },
                variants: [],
              },
            ],
          },
        },
      })

      await vm.processBarcode('BX620')
      await flushPromises()
      expect(vm.scanSuggestions).toHaveLength(1)
      expect(vm.showSuggestionsDialog).toBe(true)

      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'variant',
            variant: {
              id: 'v-belt',
              product_id: 'p-2',
              sku: 'BELT-M',
              barcode: 'BX62005-M',
              selling_price: '12.00',
              quantity_on_hand: 2,
              product: { id: 'p-2', name: 'Belt' },
            },
          },
        },
      })

      await vm.processBarcode('BX62005-M')
      await flushPromises()
      expect(vm.scanSuggestions).toHaveLength(0)
      expect(vm.showSuggestionsDialog).toBe(false)
      expect(posStore.items).toHaveLength(2)

      // 5. Subsequent 404/empty scan also clears active suggestions
      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'suggestions',
            query: 'BX620',
            suggestions: [
              {
                type: 'product',
                product: { id: 'p-single', name: 'Single Cap', barcode: 'BX62003', selling_price: '15.00' },
                variant: null,
                variants: [
                  { id: 'v-cap-1', sku: 'CAP-ONE', barcode: 'BX62003', selling_price: '15.00', quantity_on_hand: 3 },
                ],
              },
            ],
          },
        },
      })
      await vm.processBarcode('BX620')
      await flushPromises()
      expect(vm.scanSuggestions).toHaveLength(1)
      expect(vm.showSuggestionsDialog).toBe(true)

      ;(api.get as any).mockRejectedValueOnce(new Error('404 Not Found'))
      const notFoundOk = await vm.processBarcode('UNKNOWN-999')
      await flushPromises()
      expect(notFoundOk).toBe(false)
      expect(vm.scanSuggestions).toHaveLength(0)
      expect(vm.showSuggestionsDialog).toBe(false)

      // 6. Direct type === 'product' with 0 variants shows defensive error toast
      ;(api.get as any).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            type: 'product',
            product: { id: 'p-zero', name: 'Zero Variant Item', sku: 'ZERO-1' },
            variants: [],
          },
        },
      })
      const zeroOk = await vm.processBarcode('ZERO-1')
      await flushPromises()
      expect(zeroOk).toBe(false)
      expect(toastStore.toasts.some((t) => t.variant === 'error' && t.message.includes('Zero Variant Item'))).toBe(true)

      wrapper.unmount()
    })
  })

  describe('4. restockStore RestockScanResult suggestions support', () => {
    it('supports suggestions response shape in lookupBarcode', async () => {
      const store = useRestockStore()
      const mockResponse: RestockScanResult = {
        type: 'suggestions',
        query: 'BX620',
        suggestions: [
          {
            type: 'product',
            product: {
              id: 'p-1',
              name: 'Jacket',
              barcode: 'BX62002',
              purchase_price: '20.00',
            },
            variant: null,
            variants: [
              {
                id: 'v-1',
                sku: 'BX62002-M',
                barcode: null,
                cost_price: '20.00',
                selling_price: '40.00',
                quantity_on_hand: 5,
              },
            ],
          },
        ],
      }

      ;(api.get as any).mockResolvedValueOnce({ data: { success: true, data: mockResponse } })
      const res = await store.lookupBarcode('BX620')

      expect(res.type).toBe('suggestions')
      expect(res.query).toBe('BX620')
      expect(res.suggestions).toHaveLength(1)
      expect(res.suggestions?.[0]?.product?.barcode).toBe('BX62002')
    })
  })
})
