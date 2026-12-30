<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useProductStore } from '@/stores/productStore'
import { useAttributeStore, type Attribute } from '@/stores/attributeStore'
import { useToast } from '@/composables/useToast'
import {
  ArrowLeft,
  Package,
  Layers,
  TrendingUp,
  Save,
  ScanBarcode,
  Sparkles,
  Plus,
  Trash2,
  Tag,
  Info,
  Loader2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-vue-next'
import {
  Button,
  Badge,
  Input,
  Switch,
  Card,
  ImageUploader,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui'
import ProductOptionsEditor, { type ProductOptionItem } from '@/components/products/ProductOptionsEditor.vue'
import { sortAttributeValues, sortVariants } from '@/utils/variantSort'

const route = useRoute()
const toast = useToast()
const productStore = useProductStore()
const attrStore = useAttributeStore()

const productId = route.params.id as string

const form = ref({
  product_type: 'SIMPLE' as 'SIMPLE' | 'VARIABLE',
  name: '',
  sku: '',
  barcode: '',
  prompt_variant_on_scan: false,
  purchase_price: '',
  selling_price: '',
  stock: 0,
  default_reorder_level: '5',
  image_url: '',
  description: '',
  is_active: true,
})

const customOptions = ref<ProductOptionItem[]>([])
const batchStockValue = ref<number>(0)
const originalBaseCost = ref<number | null>(null)
const originalBasePrice = ref<number | null>(null)
const showSyncPriceDialog = ref(false)
const syncPromptNeedsCost = ref(false)
const syncPromptNeedsPrice = ref(false)

function getSortedAttrValues(attr: Attribute) {
  return sortAttributeValues(attr.values as any[], attr.name)
}

function applyBatchStockToAll() {
  const qty = Math.max(0, parseInt(String(batchStockValue.value)) || 0)
  variantRows.value = variantRows.value.map(v => ({
    ...v,
    quantity_on_hand: qty,
  }))
  toast.success(`Applied stock (${qty}) to all ${variantRows.value.length} variation(s).`)
}

function applyBaseCostToAll(silent = false) {
  const cost = parseFloat(form.value.purchase_price)
  if (isNaN(cost) || cost < 0) {
    if (!silent) toast.error('Enter a valid Base Cost first.')
    return
  }
  const formatted = Number(cost.toFixed(2))
  variantRows.value = variantRows.value.map(v => ({
    ...v,
    cost_price: formatted,
  }))
  if (!silent) {
    toast.success(`Applied base cost ($${formatted.toFixed(2)}) to all ${variantRows.value.length} variation(s).`)
  }
}

function applyBasePriceToAll(silent = false) {
  const price = parseFloat(form.value.selling_price)
  if (isNaN(price) || price <= 0) {
    if (!silent) toast.error('Enter a valid Base Selling Price greater than $0.00 first.')
    return
  }
  const formatted = Number(price.toFixed(2))
  variantRows.value = variantRows.value.map(v => ({
    ...v,
    selling_price: formatted,
  }))
  if (!silent) {
    toast.success(`Applied base price ($${formatted.toFixed(2)}) to all ${variantRows.value.length} variation(s).`)
  }
}

function applyBasePricesToAll() {
  const cost = parseFloat(form.value.purchase_price)
  const price = parseFloat(form.value.selling_price)
  if (isNaN(cost) || cost < 0) {
    toast.error('Enter a valid Base Cost first.')
    return
  }
  if (isNaN(price) || price <= 0) {
    toast.error('Enter a valid Base Selling Price greater than $0.00 first.')
    return
  }
  const fCost = Number(cost.toFixed(2))
  const fPrice = Number(price.toFixed(2))
  variantRows.value = variantRows.value.map(v => ({
    ...v,
    cost_price: fCost,
    selling_price: fPrice,
  }))
  toast.success(`Applied base cost ($${fCost.toFixed(2)}) & price ($${fPrice.toFixed(2)}) to all ${variantRows.value.length} variation(s).`)
}

const grossProfit = computed(() => {
  const p = parseFloat(form.value.purchase_price) || 0
  const s = parseFloat(form.value.selling_price) || 0
  return s - p
})

const grossMarginPercent = computed(() => {
  const s = parseFloat(form.value.selling_price) || 0
  if (s <= 0) return 0
  return Math.round((grossProfit.value / s) * 100)
})

export interface EditVariantRow {
  id: string
  sku: string
  name: string
  barcode: string
  cost_price: number | string
  selling_price: number | string
  quantity_on_hand: number
  reorder_level: number
  is_active: boolean
  attributeValues?: any[]
}

const variantRows = ref<EditVariantRow[]>([])

const activeScanIndex = ref<number | null>(null)
const barcodeInputRefs = ref<Record<number, HTMLInputElement | null>>({})

function setBarcodeInputRef(el: any, index: number) {
  if (el) {
    barcodeInputRefs.value[index] = (el.$el ? el.$el.querySelector('input') || el.$el : el) as HTMLInputElement
  }
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.08)
  } catch {}
}

function focusVariantBarcode(index: number) {
  activeScanIndex.value = index
  setTimeout(() => {
    const input = barcodeInputRefs.value[index] || document.getElementById(`edit-variant-barcode-${index}`) as HTMLInputElement
    if (input) {
      input.focus()
      if (typeof input.select === 'function') input.select()
    }
  }, 10)
}

function handleBarcodeKeyDown(e: KeyboardEvent, index: number) {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    playScanBeep()

    if (e.shiftKey) {
      if (index > 0) {
        focusVariantBarcode(index - 1)
      }
    } else {
      if (index < variantRows.value.length - 1) {
        focusVariantBarcode(index + 1)
      } else {
        activeScanIndex.value = null
        const btn = document.getElementById('btn-save-product')
        if (btn) btn.focus()
      }
    }
  } else if (e.key === 'ArrowDown') {
    if (index < variantRows.value.length - 1) {
      e.preventDefault()
      focusVariantBarcode(index + 1)
    }
  } else if (e.key === 'ArrowUp') {
    if (index > 0) {
      e.preventDefault()
      focusVariantBarcode(index - 1)
    }
  }
}

function autoGenerateVariantBarcodes() {
  const timestamp = Date.now().toString().slice(-6)
  variantRows.value.forEach((v, idx) => {
    if (!v.barcode) {
      const seq = String(idx + 1).padStart(3, '0')
      v.barcode = `885${timestamp}${seq}`
    }
  })
}

function clearVariantBarcodes() {
  variantRows.value.forEach(v => {
    v.barcode = ''
  })
}

const duplicateBarcodeVariantIds = computed<Set<string>>(() => {
  const duplicates = new Set<string>()
  const seen = new Map<string, string>()

  for (const v of variantRows.value) {
    const code = v.barcode?.trim()
    if (!code) continue
    if (seen.has(code)) {
      duplicates.add(v.id)
      duplicates.add(seen.get(code)!)
    } else {
      seen.set(code, v.id)
    }
  }
  return duplicates
})

const totalStockOnHand = computed(() => {
  if (form.value.product_type === 'SIMPLE') {
    return Number(form.value.stock) || 0
  }
  return variantRows.value.reduce((sum, v) => sum + (Number(v.quantity_on_hand) || 0), 0)
})

const totalStockValue = computed(() => {
  if (form.value.product_type === 'SIMPLE') {
    const s = parseFloat(form.value.selling_price) || 0
    return (Number(form.value.stock) || 0) * s
  }
  return variantRows.value.reduce(
    (sum, v) => sum + (Number(v.quantity_on_hand) || 0) * (parseFloat(String(v.selling_price)) || 0),
    0
  )
})

// Helper to normalize attribute value name
function getValName(val: string | { id?: string; value_name?: string }): string {
  if (typeof val === 'string') return val
  return val.value_name || val.id || ''
}

// --- Attribute Selection & Combination Generation ---
const selectedAttrs = ref<Record<string, Set<string>>>({})

function toggleAttr(attr: Attribute) {
  if (selectedAttrs.value[attr.id]) {
    delete selectedAttrs.value[attr.id]
  } else {
    selectedAttrs.value[attr.id] = new Set()
  }
}

function toggleValue(attrId: string, valueName: string) {
  if (!selectedAttrs.value[attrId]) {
    selectedAttrs.value[attrId] = new Set()
  }
  const set = selectedAttrs.value[attrId]
  if (set.has(valueName)) {
    set.delete(valueName)
  } else {
    set.add(valueName)
  }
}

function isAttrActive(attrId: string) {
  return !!selectedAttrs.value[attrId]
}

function isValueActive(attrId: string, valueName: string) {
  return selectedAttrs.value[attrId]?.has(valueName) ?? false
}

function isSizeAttr(attr: Attribute): boolean {
  return (attr.name || '').trim().toLowerCase().includes('size')
}

function applyAttrPreset(attr: Attribute, preset: 'sxl' | 's2xl' | 'all' | 'clear') {
  const sorted = getSortedAttrValues(attr).map(v => getValName(v))
  if (preset === 'clear') {
    selectedAttrs.value[attr.id] = new Set()
    return
  }
  if (preset === 'all') {
    selectedAttrs.value[attr.id] = new Set(sorted)
    return
  }
  const allow = preset === 'sxl'
    ? new Set(['XS', 'S', 'M', 'L', 'XL'])
    : new Set(['XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL'])
  selectedAttrs.value[attr.id] = new Set(sorted.filter(name => allow.has(name.trim().toUpperCase())))
}

function rehydrateExistingAttributes(variants: any[]) {
  selectedAttrs.value = {}
  if (!variants || !Array.isArray(variants)) return

  variants.filter(v => v.is_active !== false).forEach(v => {
    const avs = v.attribute_values || v.attributeValues || []
    avs.forEach((av: any) => {
      const attrId = av.attribute?.id || av.attribute_id
      const valName = av.value_name || av.value || ''
      if (attrId && valName) {
        if (!selectedAttrs.value[attrId]) {
          selectedAttrs.value[attrId] = new Set()
        }
        selectedAttrs.value[attrId].add(valName)
      }
    })
  })
}

const isMatrixOutOfSync = computed(() => {
  if (form.value.product_type !== 'VARIABLE') return false
  const activeAttrEntries = Object.entries(selectedAttrs.value).filter(([, vals]) => vals.size > 0)
  if (activeAttrEntries.length === 0) return false
  const currentVariantAttrIds = new Set<string>()
  variantRows.value.forEach(v => {
    (v.attributeValues || []).forEach((av: any) => {
      const aid = av.attribute?.id || av.attribute_id
      if (aid) currentVariantAttrIds.add(aid)
    })
  })
  const selectedAttrIds = new Set(activeAttrEntries.map(([aid]) => aid))
  return selectedAttrIds.size !== currentVariantAttrIds.size ||
    [...selectedAttrIds].some(id => !currentVariantAttrIds.has(id))
})

function generateVariantsFromAttributes() {
  const activeEntries = Object.entries(selectedAttrs.value).filter(([, vals]) => vals.size > 0)
  if (activeEntries.length === 0) {
    toast.error('Please select at least one attribute and value option.')
    return
  }

  const groups: Array<Array<{ label: string; attrId: string; attrName: string; id: string }>> = []
  for (const [attrId, valSet] of activeEntries) {
    const attr = attrStore.attributes.find(a => a.id === attrId)
    if (!attr) continue
    const valItems = [...valSet].map(vStr => {
      const valObj = (attr.values as any[])?.find((v: any) => (typeof v === 'string' ? v : v?.value_name) === vStr)
      return {
        id: typeof valObj === 'object' && valObj?.id ? valObj.id : vStr,
        label: vStr,
        attrId: attr.id,
        attrName: attr.name,
      }
    })
    groups.push(valItems)
  }

  if (groups.length === 0) return

  const cartesian = (sets: any[][]): any[][] =>
    sets.reduce((acc, set) => acc.flatMap(combo => set.map(item => [...combo, item])), [[]])

  const combos = cartesian(groups)
  const pPrice = parseFloat(form.value.purchase_price) || 0
  const sPrice = parseFloat(form.value.selling_price) || 0
  const reorder = parseInt(form.value.default_reorder_level) || 5
  const namePart = (form.value.name || 'SKU').toUpperCase().replace(/[^A-Z0-9]/g, '-').slice(0, 10)

  const newRows: EditVariantRow[] = combos.map((combo: any[], idx) => {
    const comboNames = combo.map((c: any) => c.label)
    const varName = comboNames.join(' / ')
    const slug = comboNames.map((n: string) => n.toUpperCase().replace(/\s+/g, '-')).join('-')

    // Preserve existing variant if already matched by name or attribute value tokens (order-independent)
    const comboTokens = comboNames.map((n: string) => n.trim().toLowerCase()).sort().join('|')
    const existing = variantRows.value.find(v => {
      if (v.name.toLowerCase() === varName.toLowerCase()) return true
      const existingTokens = (v.name || '').split(/[\/\-,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean).sort().join('|')
      if (existingTokens && existingTokens === comboTokens) return true
      const avTokens = (v.attributeValues || []).map((av: any) => (av.value_name || av.value || '').trim().toLowerCase()).filter(Boolean).sort().join('|')
      return avTokens && avTokens === comboTokens
    })
    if (existing) {
      return existing
    }

    return {
      id: `new-${Date.now()}-${idx}`,
      sku: `${namePart}-${slug}`,
      name: varName,
      barcode: '',
      cost_price: pPrice,
      selling_price: sPrice,
      quantity_on_hand: 0,
      reorder_level: reorder,
      is_active: true,
      attributeValues: combo.map((c: any) => ({
        id: c.id,
        value_name: c.label,
        attribute: { id: c.attrId, name: c.attrName }
      })),
    }
  })

  variantRows.value = sortVariants(newRows)
  toast.success(`Generated ${newRows.length} variant combination(s).`)
}

function addManualVariant() {
  const pPrice = parseFloat(form.value.purchase_price) || 0
  const sPrice = parseFloat(form.value.selling_price) || 0
  const reorder = parseInt(form.value.default_reorder_level) || 5
  const idx = variantRows.value.length + 1
  const namePart = (form.value.name || 'SKU').toUpperCase().replace(/[^A-Z0-9]/g, '-').slice(0, 10)

  variantRows.value.push({
    id: `new-${Date.now()}-${idx}`,
    sku: `${namePart}-VAR-${idx}`,
    name: `Variation ${idx}`,
    barcode: '',
    cost_price: pPrice,
    selling_price: sPrice,
    quantity_on_hand: 0,
    reorder_level: reorder,
    is_active: true,
    attributeValues: [],
  })
}

function removeVariantRow(index: number) {
  if (variantRows.value.length <= 1) {
    toast.error('Variable products must have at least one variation.')
    return
  }
  variantRows.value.splice(index, 1)
}

function onSwitchProductType(type: 'SIMPLE' | 'VARIABLE') {
  if (form.value.product_type === type) return

  if (type === 'SIMPLE') {
    if (variantRows.value.length > 1) {
      toast.info('Switching to Simple Product will consolidate variations into a single inventory SKU upon saving.')
    }
    selectedAttrs.value = {}
  }

  form.value.product_type = type

  if (type === 'VARIABLE' && variantRows.value.length === 0) {
    const pPrice = parseFloat(form.value.purchase_price) || 0
    const sPrice = parseFloat(form.value.selling_price) || 0
    const reorder = parseInt(form.value.default_reorder_level) || 5
    const namePart = (form.value.name || 'SKU').toUpperCase().replace(/[^A-Z0-9]/g, '-').slice(0, 10)

    variantRows.value = [{
      id: `new-${Date.now()}-1`,
      sku: form.value.sku || `${namePart}-STD`,
      name: 'Standard',
      barcode: form.value.barcode || '',
      cost_price: pPrice,
      selling_price: sPrice,
      quantity_on_hand: Number(form.value.stock) || 0,
      reorder_level: reorder,
      is_active: true,
      attributeValues: [],
    }]
  }
}

async function loadProduct() {
  try {
    const prod = await productStore.fetchProduct(productId)
    if (prod) {
      const allVariants = prod.variants && Array.isArray(prod.variants) ? prod.variants : []
      const activeVariants = allVariants.filter(v => v.is_active !== false)
      const variantsToUse = activeVariants.length > 0 ? activeVariants : allVariants

      const hasMultipleVariants = variantsToUse.length > 1
      const hasAttributeValues = variantsToUse.some(v => {
        const avs = v.attribute_values || v.attributeValues || []
        return avs.length > 0
      })
      const isVar = hasMultipleVariants || hasAttributeValues

      const firstVar = variantsToUse[0] || allVariants[0]

      form.value = {
        product_type: isVar ? 'VARIABLE' : 'SIMPLE',
        name: prod.name || '',
        sku: (prod as any).sku || firstVar?.sku || '',
        barcode: prod.barcode || firstVar?.barcode || '',
        prompt_variant_on_scan: Boolean(prod.prompt_variant_on_scan),
        purchase_price: prod.purchase_price !== undefined ? String(prod.purchase_price) : '',
        selling_price: prod.selling_price !== undefined ? String(prod.selling_price) : '',
        stock: firstVar?.quantity_on_hand ?? 0,
        default_reorder_level: prod.default_reorder_level !== undefined ? String(prod.default_reorder_level) : '5',
        image_url: prod.image_url || '',
        description: prod.description || '',
        is_active: prod.is_active ?? true,
      }
      originalBaseCost.value = prod.purchase_price !== undefined ? (parseFloat(String(prod.purchase_price)) || 0) : null
      originalBasePrice.value = prod.selling_price !== undefined ? (parseFloat(String(prod.selling_price)) || 0) : null

      // Hydrate custom_options (supports array or object map)
      const rawOpts = (prod as any).custom_options
      if (Array.isArray(rawOpts)) {
        customOptions.value = rawOpts
          .filter((o: any) => o && o.name && Array.isArray(o.values))
          .map((o: any) => ({ name: String(o.name), values: o.values.map((v: any) => String(v)) }))
      } else if (rawOpts && typeof rawOpts === 'object') {
        customOptions.value = Object.entries(rawOpts)
          .filter(([, vals]) => Array.isArray(vals))
          .map(([name, vals]) => ({ name, values: (vals as any[]).map(v => String(v)) }))
      } else {
        customOptions.value = []
      }

      variantRows.value = sortVariants(variantsToUse.map(v => ({
        id: v.id,
        sku: v.sku || '',
        name: (v as any).name || 'Standard',
        barcode: v.barcode || '',
        cost_price: v.cost_price,
        selling_price: v.selling_price,
        quantity_on_hand: v.quantity_on_hand,
        reorder_level: v.reorder_level,
        is_active: v.is_active ?? true,
        attributeValues: v.attributeValues || v.attribute_values || [],
      })))

      if (isVar) {
        rehydrateExistingAttributes(variantsToUse)
      } else {
        selectedAttrs.value = {}
      }
    }
  } catch {
    // Handled in store
  }
}

async function save() {
  if (!form.value.name.trim()) {
    toast.error('Product name cannot be empty.')
    return
  }

  const pPrice = parseFloat(form.value.purchase_price)
  const sPrice = parseFloat(form.value.selling_price)

  if (isNaN(pPrice) || pPrice < 0) {
    toast.error('Valid purchase price is required.')
    return
  }
  if (isNaN(sPrice) || sPrice <= 0) {
    toast.error('Selling price must be greater than $0.00.')
    return
  }

  // Smart safety net: if base cost/price changed and all variants still match old base value, ask to replicate
  if (form.value.product_type === 'VARIABLE' && variantRows.value.length > 0) {
    const costChangedAndSynced =
      originalBaseCost.value !== null &&
      Math.abs(pPrice - originalBaseCost.value) > 0.005 &&
      variantRows.value.every(v => Math.abs((parseFloat(String(v.cost_price)) || 0) - originalBaseCost.value!) <= 0.005)
    const priceChangedAndSynced =
      originalBasePrice.value !== null &&
      Math.abs(sPrice - originalBasePrice.value) > 0.005 &&
      variantRows.value.every(v => Math.abs((parseFloat(String(v.selling_price)) || 0) - originalBasePrice.value!) <= 0.005)

    if (costChangedAndSynced || priceChangedAndSynced) {
      syncPromptNeedsCost.value = costChangedAndSynced
      syncPromptNeedsPrice.value = priceChangedAndSynced
      showSyncPriceDialog.value = true
      return
    }
  }

  await executeSave()
}

async function confirmSyncAndSave(applySync: boolean) {
  showSyncPriceDialog.value = false
  if (applySync) {
    if (syncPromptNeedsCost.value) applyBaseCostToAll(true)
    if (syncPromptNeedsPrice.value) applyBasePriceToAll(true)
  }
  await executeSave()
}

async function executeSave() {
  const pPrice = parseFloat(form.value.purchase_price)
  const sPrice = parseFloat(form.value.selling_price)

  const payload: any = {
    name: form.value.name.trim(),
    barcode: form.value.barcode.trim() || null,
    prompt_variant_on_scan: Boolean(form.value.prompt_variant_on_scan || form.value.product_type === 'VARIABLE'),
    sku: form.value.sku.trim() || null,
    purchase_price: pPrice,
    selling_price: sPrice,
    default_reorder_level: parseInt(form.value.default_reorder_level) || 0,
    image_url: form.value.image_url.trim() || null,
    description: form.value.description.trim() || null,
    is_active: form.value.is_active,
    product_type: form.value.product_type,
    custom_options: customOptions.value
      .filter(o => o.name.trim() && o.values.length > 0)
      .map(o => ({ name: o.name.trim(), values: o.values })),
  }

  if (form.value.product_type === 'SIMPLE') {
    const simpleQty = parseInt(String(form.value.stock)) || 0
    payload.quantity_on_hand = simpleQty
    payload.stock = simpleQty
    payload.simple_stock = simpleQty

    const activeVariants = productStore.selectedProduct?.variants?.filter((v: any) => v.is_active !== false) || []
    const baseVar = activeVariants[0] || productStore.selectedProduct?.variants?.[0]
    const baseVariantId = baseVar?.id

    payload.variants = [{
      id: baseVariantId && !String(baseVariantId).startsWith('new-') ? baseVariantId : undefined,
      name: 'Standard',
      sku: form.value.sku.trim() || baseVar?.sku || (productStore.selectedProduct as any)?.sku || `SKU-${Date.now()}`,
      barcode: form.value.barcode.trim() || null,
      selling_price: sPrice,
      cost_price: pPrice,
      quantity_on_hand: simpleQty,
      reorder_level: parseInt(form.value.default_reorder_level) || 5,
      is_active: form.value.is_active,
      attribute_values: [],
    }]
  } else {
    // Variable Product: auto-generate variant rows if user changed selected attributes
    const activeAttrEntries = Object.entries(selectedAttrs.value).filter(([, vals]) => vals.size > 0)
    if (activeAttrEntries.length > 0) {
      const currentVariantAttrIds = new Set<string>()
      variantRows.value.forEach(v => {
        (v.attributeValues || []).forEach((av: any) => {
          const aid = av.attribute?.id || av.attribute_id
          if (aid) currentVariantAttrIds.add(aid)
        })
      })
      const selectedAttrIds = new Set(activeAttrEntries.map(([aid]) => aid))

      const attrSetsDiffer = selectedAttrIds.size !== currentVariantAttrIds.size ||
        [...selectedAttrIds].some(id => !currentVariantAttrIds.has(id))

      if (attrSetsDiffer) {
        generateVariantsFromAttributes()
      }
    }

    if (variantRows.value.length === 0) {
      toast.error('Please add or generate at least one variation for this product.')
      return
    }

    payload.variants = variantRows.value.map(v => ({
      id: v.id && !v.id.startsWith('new-') ? v.id : undefined,
      sku: v.sku,
      name: v.name,
      barcode: v.barcode ? v.barcode.trim() : null,
      selling_price: parseFloat(String(v.selling_price)) || sPrice,
      cost_price: parseFloat(String(v.cost_price)) || pPrice,
      quantity_on_hand: parseInt(String(v.quantity_on_hand)) || 0,
      reorder_level: parseInt(String(v.reorder_level)) || 5,
      is_active: v.is_active,
      attribute_values: v.attributeValues || [],
    }))
  }

  try {
    await productStore.updateProduct(productId, payload)
    toast.success('Product & variations saved successfully!')
    await loadProduct()
  } catch (e: unknown) {
    const msg = productStore.error || (e instanceof Error ? e.message : 'Failed to update product.')
    toast.error(msg)
  }
}

function fmtMoney(num: number | string | undefined | null): string {
  if (num === undefined || num === null) return '$0.00'
  const val = typeof num === 'string' ? parseFloat(num) : num
  return isNaN(val) ? '$0.00' : `$${val.toFixed(2)}`
}

function stockBadge(qty: number, reorder: number) {
  if (qty === 0) return 'destructive' as const
  if (qty <= reorder) return 'warning' as const
  return 'success' as const
}

function stockLabel(qty: number, reorder: number) {
  if (qty === 0) return 'Out of Stock'
  if (qty <= reorder) return 'Low Stock'
  return 'In Stock'
}

onMounted(() => {
  attrStore.fetchAttributes().catch(() => {})
  loadProduct()
})

defineExpose({
  form,
  variantRows,
  activeScanIndex,
  duplicateBarcodeVariantIds,
  loadProduct,
  save,
  handleBarcodeKeyDown,
  focusVariantBarcode,
  autoGenerateVariantBarcodes,
  clearVariantBarcodes,
  onSwitchProductType,
  generateVariantsFromAttributes,
  addManualVariant,
  removeVariantRow,
  selectedAttrs,
  toggleAttr,
  toggleValue,
  isAttrActive,
  isValueActive,
  getValName,
  isMatrixOutOfSync,
})
</script>

<template>
  <div class="flex flex-col gap-5 max-w-6xl mx-auto w-full">
    <!-- Sticky Top Action Bar (aligned to 48px sheet header) -->
    <div class="sticky top-12 z-20 -mx-1 px-1 py-2.5 bg-card/95 backdrop-blur-sm border-b border-border flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <RouterLink to="/products">
          <Button variant="secondary" size="sm" class="gap-1.5">
            <ArrowLeft :size="14" />
            <span>Products</span>
          </Button>
        </RouterLink>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-lg font-display font-bold text-foreground tracking-[-0.02em] truncate">
              {{ productStore.selectedProduct?.name || 'Edit Product' }}
            </h1>
            <span
              v-if="productStore.selectedProduct"
              class="inline-flex items-center gap-1.5 text-xs font-medium"
              :class="form.is_active ? 'text-success-text' : 'text-muted-foreground'"
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="form.is_active ? 'bg-success' : 'bg-muted-foreground'" />
              {{ form.is_active ? 'Active' : 'Inactive' }}
            </span>
          </div>
          <div v-if="productStore.selectedProduct" class="flex items-center gap-2 text-xs text-muted-foreground tabular-nums flex-wrap">
            <span>{{ form.product_type === 'VARIABLE' ? `${variantRows.length} variants` : 'Single SKU' }}</span>
            <span>·</span>
            <span>{{ totalStockOnHand }} in stock</span>
            <span>·</span>
            <span class="font-mono">{{ fmtMoney(totalStockValue) }} value</span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="productStore.loading" class="p-6 space-y-3">
      <div v-for="i in 4" :key="i" class="h-12 rounded-md bg-muted/50 animate-pulse" />
    </div>

    <template v-else-if="productStore.selectedProduct">
      <!-- Step 1 & 2 Grid Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <!-- Edit Form Card -->
        <Card class="p-5 flex flex-col gap-4 bg-background/40 shadow-none">
        <div class="flex items-center justify-between pb-2 border-b border-border/60">
          <h2 class="font-display font-bold text-base text-foreground">Product Details</h2>
          <span class="text-xs text-muted-foreground">Syncs with POS</span>
        </div>

        <div class="flex flex-col gap-4">
          <div>
            <label class="block text-xs font-semibold text-foreground mb-1">Product Name *</label>
            <Input
              id="product-edit-name"
              v-model="form.name"
              type="text"
              class="h-9 bg-surface text-sm"
              :error="!!productStore.fieldErrors?.name"
            />
            <span v-if="productStore.fieldErrors?.name" class="text-xs text-destructive mt-1 block">
              {{ productStore.fieldErrors.name[0] }}
            </span>
          </div>

          <!-- Product Type Selector (Simple vs Variable) -->
          <div>
            <label class="block text-xs font-semibold text-foreground mb-1.5">Product Type *</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div
                class="flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer select-none"
                :class="form.product_type === 'SIMPLE'
                  ? 'bg-cta-muted border-cta ring-1 ring-cta/30 shadow-2xs'
                  : 'bg-surface border-border hover:border-border-strong hover:bg-surface-subtle'"
                @click="onSwitchProductType('SIMPLE')"
              >
                <input
                  type="radio"
                  name="product_type"
                  value="SIMPLE"
                  :checked="form.product_type === 'SIMPLE'"
                  class="mt-0.5"
                  @click.stop
                  @change="onSwitchProductType('SIMPLE')"
                />
                <div class="flex flex-col">
                  <span class="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Package :size="13" class="text-primary" />
                    <span>Simple Product</span>
                  </span>
                  <span class="text-xs text-muted-foreground mt-0.5">Single SKU item (one barcode & price)</span>
                </div>
              </div>

              <div
                class="flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer select-none"
                :class="form.product_type === 'VARIABLE'
                  ? 'bg-cta-muted border-cta ring-1 ring-cta/30 shadow-2xs'
                  : 'bg-surface border-border hover:border-border-strong hover:bg-surface-subtle'"
                @click="onSwitchProductType('VARIABLE')"
              >
                <input
                  type="radio"
                  name="product_type"
                  value="VARIABLE"
                  :checked="form.product_type === 'VARIABLE'"
                  class="mt-0.5"
                  @click.stop
                  @change="onSwitchProductType('VARIABLE')"
                />
                <div class="flex flex-col">
                  <span class="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Layers :size="13" class="text-primary" />
                    <span>Variable Product</span>
                  </span>
                  <span class="text-xs text-muted-foreground mt-0.5">Multiple sizes, colors, or options</span>
                </div>
              </div>
            </div>
          </div>

          <!-- SIMPLE PRODUCT SPECIFIC FIELDS -->
          <div v-if="form.product_type === 'SIMPLE'" class="p-3.5 rounded-xl border border-border bg-surface-subtle/70 flex flex-col gap-3">
            <h3 class="font-bold text-xs text-foreground flex items-center gap-1.5">
              <Package :size="14" class="text-primary" />
              <span>Simple Inventory Details</span>
            </h3>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label class="block text-xs font-semibold text-foreground mb-1 whitespace-nowrap truncate" title="Barcode / UPC">Barcode / UPC</label>
                <Input
                  id="product-edit-barcode"
                  v-model="form.barcode"
                  type="text"
                  placeholder="e.g. 8859123456789"
                  class="h-9 bg-surface text-sm font-mono"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-foreground mb-1 whitespace-nowrap truncate" title="Store SKU">Store SKU</label>
                <Input
                  id="product-edit-sku"
                  v-model="form.sku"
                  type="text"
                  placeholder="e.g. CHG-ANK-01"
                  class="h-9 bg-surface text-sm font-mono"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-foreground mb-1 whitespace-nowrap truncate" title="Stock on Hand">Stock on Hand</label>
                <Input
                  id="product-edit-stock"
                  v-model="form.stock"
                  type="number"
                  min="0"
                  class="h-9 bg-surface text-sm font-mono font-bold"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-foreground mb-1 whitespace-nowrap truncate" title="Reorder Alert Level">Reorder Alert Level</label>
                <Input
                  id="product-edit-simple-reorder"
                  v-model="form.default_reorder_level"
                  type="number"
                  min="0"
                  placeholder="5"
                  class="h-9 bg-surface text-sm font-mono"
                />
              </div>
            </div>
          </div>

          <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-foreground mb-1">Master Barcode</label>
              <Input
                id="product-edit-barcode"
                v-model="form.barcode"
                type="text"
                placeholder="e.g. 8859123456789"
                class="h-9 bg-surface text-sm font-mono"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-foreground mb-1">Default Reorder Level</label>
              <Input
                id="product-edit-reorder"
                v-model="form.default_reorder_level"
                type="number"
                min="0"
                class="h-9 bg-surface text-sm font-mono"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-foreground mb-1">Cost Price ($) *</label>
              <Input
                id="product-edit-purchase-price"
                v-model="form.purchase_price"
                type="number"
                step="0.01"
                min="0"
                class="h-9 bg-surface text-sm font-mono"
                :error="!!productStore.fieldErrors?.purchase_price"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-foreground mb-1">Selling Price ($) *</label>
              <Input
                id="product-edit-selling-price"
                v-model="form.selling_price"
                type="number"
                step="0.01"
                min="0.01"
                class="h-9 bg-surface text-sm font-mono"
                :error="!!productStore.fieldErrors?.selling_price"
              />
            </div>
          </div>

          <!-- Profit Margin Gauge Banner -->
          <div
            v-if="form.selling_price && form.purchase_price"
            class="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-surface-subtle/80 text-xs"
          >
            <div class="flex items-center gap-1.5 text-muted-foreground font-medium">
              <TrendingUp :size="14" class="text-primary" />
              <span>Gross Margin:</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-mono font-bold" :class="grossProfit >= 0 ? 'text-success' : 'text-destructive'">
                {{ fmtMoney(grossProfit) }} / unit
              </span>
              <Badge :variant="grossProfit >= 0 ? 'success' : 'destructive'" class="text-xs font-mono px-1.5 py-0 tabular-nums">
                {{ grossMarginPercent }}% Margin
              </Badge>
            </div>
          </div>

          <div>
            <ImageUploader
              id="product-edit-image"
              v-model="form.image_url"
              label="Product Image"
              folder="products"
              help-text="PNG, JPG, WEBP, or GIF up to 10MB"
            />
          </div>

          <div>
            <label class="block text-xs font-semibold text-foreground mb-1">Description</label>
            <textarea
              id="product-edit-description"
              v-model="form.description"
              rows="3"
              class="w-full px-3 py-2 text-sm bg-surface border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-cta/30 focus:border-cta"
            ></textarea>
          </div>

          <div class="flex items-center justify-between pt-3 border-t border-border/60">
            <div>
              <span class="text-xs font-semibold text-foreground block">Active in POS & Catalog</span>
              <span class="text-xs text-muted-foreground">Inactive products cannot be sold at checkout</span>
            </div>
            <Switch
              :checked="form.is_active"
              @update:checked="(val) => form.is_active = val"
            />
          </div>
        </div>
      </Card>

        <!-- Right: Variant Attributes + Product Options -->
        <div class="flex flex-col gap-6">
        <Card
          class="p-5 flex flex-col gap-4 bg-card border-border shadow-2xs rounded-xl transition-all"
          :class="form.product_type === 'SIMPLE' ? 'opacity-55 select-none bg-surface-subtle/40' : ''"
        >
          <div class="flex items-center justify-between pb-2 border-b border-border">
            <div class="flex items-center gap-2">
              <Tag :size="16" class="text-primary" />
              <h2 class="font-display font-bold text-sm text-foreground">Variant Attributes</h2>
            </div>
            <span
              class="px-2 py-0.5 rounded-md font-mono text-xs font-semibold"
              :class="form.product_type === 'SIMPLE'
                ? 'bg-muted text-muted-foreground border border-border'
                : 'bg-cta-muted text-primary border border-border-strong'"
            >
              {{ form.product_type === 'SIMPLE' ? 'Disabled (Simple Product)' : `${attrStore.attributes.length} Available` }}
            </span>
          </div>

          <div
            v-if="form.product_type === 'SIMPLE'"
            class="p-3.5 rounded-lg bg-surface-subtle border border-border text-xs text-muted-foreground flex items-center gap-2.5"
          >
            <Info :size="16" class="text-primary shrink-0" />
            <span>This product is currently configured as a <strong>Simple Product</strong>. Switch <strong>Product Type</strong> on the left to <strong>Variable Product</strong> to enable multi-variant attribute matrix generation.</span>
          </div>

          <div v-else class="flex flex-col gap-4">
            <p class="text-xs text-muted-foreground leading-relaxed">
              Select attributes (e.g. Size, Color) and click specific value chips to automatically generate Cartesian variant combinations, or add custom variations manually below.
            </p>

            <div v-if="attrStore.loading" class="py-6 space-y-2">
              <div v-for="i in 3" :key="i" class="h-10 rounded-lg bg-surface-subtle animate-pulse" />
            </div>

            <div v-else-if="attrStore.attributes.length === 0" class="py-8 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
              <Tag :size="28" class="text-muted-foreground/50 stroke-1" />
              <span>No attributes defined in system yet.</span>
            </div>

            <div v-else class="flex flex-col gap-3">
              <div
                v-for="attr in attrStore.attributes"
                :key="attr.id"
                class="rounded-[10px] border transition-colors overflow-hidden"
                :class="isAttrActive(attr.id) ? 'border-primary/40 bg-card' : 'border-border bg-card hover:border-border-strong'"
              >
                <!-- Attribute Header / Toggle + Quick Presets -->
                <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap bg-background/60">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      :id="`attr-toggle-${attr.id}`"
                      class="inline-flex items-center gap-1.5 text-xs font-semibold rounded-md px-2.5 h-7 transition-colors cursor-pointer"
                      :class="isAttrActive(attr.id)
                        ? 'bg-cta text-cta-foreground'
                        : 'bg-card border border-border text-muted-foreground hover:text-foreground'"
                      @click="toggleAttr(attr)"
                    >
                      <span>{{ isAttrActive(attr.id) ? '✓' : '+' }}</span>
                      <span>{{ attr.name }}</span>
                    </button>

                    <span v-if="isAttrActive(attr.id)" class="text-xs font-mono font-medium text-muted-foreground tabular-nums">
                      {{ selectedAttrs[attr.id]?.size || 0 }} / {{ attr.values.length }}
                    </span>
                  </div>

                  <div v-if="isAttrActive(attr.id)" class="flex items-center gap-1">
                    <template v-if="isSizeAttr(attr)">
                      <button
                        type="button"
                        class="h-6 px-2 rounded-md border border-border bg-card hover:border-primary text-xs font-medium text-muted-foreground hover:text-primary cursor-pointer"
                        @click="applyAttrPreset(attr, 'sxl')"
                      >S–XL</button>
                      <button
                        type="button"
                        class="h-6 px-2 rounded-md border border-border bg-card hover:border-primary text-xs font-medium text-muted-foreground hover:text-primary cursor-pointer"
                        @click="applyAttrPreset(attr, 's2xl')"
                      >S–2XL</button>
                    </template>
                    <button
                      type="button"
                      class="h-6 px-2 rounded-md border border-border bg-card hover:border-primary text-xs font-medium text-muted-foreground hover:text-primary cursor-pointer"
                      @click="applyAttrPreset(attr, 'all')"
                    >All</button>
                    <button
                      type="button"
                      class="h-6 px-2 rounded-md border border-border bg-card hover:border-border-strong text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                      @click="applyAttrPreset(attr, 'clear')"
                    >Clear</button>
                  </div>
                </div>

                <!-- Compact Inline Size / Value Toggle Buttons -->
                <div v-if="isAttrActive(attr.id)" class="px-3 py-2.5 flex flex-wrap items-center gap-1.5 border-t border-border">
                  <button
                    type="button"
                    v-for="val in getSortedAttrValues(attr)"
                    :key="getValName(val)"
                    :id="`val-toggle-${getValName(val)}`"
                    class="h-[30px] min-w-[46px] px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    :class="isValueActive(attr.id, getValName(val))
                      ? 'bg-cta-muted border border-primary text-primary font-bold'
                      : 'bg-background border border-dashed border-border-strong text-muted-foreground hover:border-primary hover:text-foreground'"
                    @click="toggleValue(attr.id, getValName(val))"
                  >
                    <span v-if="isValueActive(attr.id, getValName(val))" class="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                    <span>{{ getValName(val) }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Action Buttons: Generate & Add Manual -->
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                :variant="isMatrixOutOfSync ? 'primary' : 'outline'"
                size="sm"
                class="h-8.5 px-3 text-xs gap-1.5"
                :class="!isMatrixOutOfSync ? 'border-cta/40 hover:bg-cta-muted' : 'font-semibold'"
                @click="generateVariantsFromAttributes"
              >
                <Sparkles :size="13" :class="!isMatrixOutOfSync ? 'text-cta' : ''" />
                <span>{{ isMatrixOutOfSync ? 'Update Sizes Now' : 'Update Variants from Attributes' }}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-8.5 px-3 text-xs gap-1.5"
                @click="addManualVariant"
              >
                <Plus :size="13" />
                <span>Add Custom Variation</span>
              </Button>
            </div>
          </div>
        </Card>

        <!-- Dynamic Non-Stock Product Options (Color, Material, Fit, etc.) -->
        <Card class="p-5 bg-card border-border shadow-2xs rounded-xl">
          <ProductOptionsEditor
            v-model="customOptions"
            :attributes="attrStore.attributes"
          />
        </Card>
        </div>
      </div>

      <!-- Variable Product Variant Inventory Matrix -->
      <div v-if="form.product_type === 'VARIABLE'" class="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
        <div class="p-4 border-b border-border bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="font-display font-bold text-sm text-foreground flex items-center gap-2">
              <span>Sizes &amp; Variant List</span>
              <span class="px-2 py-0.5 rounded-md bg-cta-muted text-primary border border-border-strong font-mono text-xs font-semibold tabular-nums">
                {{ variantRows.length }} SKUs
              </span>
            </h2>
            <p class="text-xs text-muted-foreground mt-0.5">
              Edit barcodes, prices, stock counts, and reorder levels for each variation.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <Button
              v-if="variantRows.length > 0"
              id="btn-apply-base-prices"
              type="button"
              variant="outline"
              size="sm"
              class="h-7.5 px-2.5 text-xs gap-1.5 border-cta/50 text-primary hover:bg-cta-muted"
              @click="applyBasePricesToAll"
            >
              <RefreshCw :size="12" />
              <span>Apply Base Cost &amp; Price</span>
            </Button>
            <div v-if="variantRows.length > 0" class="flex items-center gap-1.5 pr-2 border-r border-border">
              <span class="text-xs text-muted-foreground whitespace-nowrap">Batch Stock:</span>
              <Input
                v-model.number="batchStockValue"
                type="number"
                min="0"
                class="h-7.5 w-16 text-xs text-center font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-7.5 px-2 text-xs"
                @click="applyBatchStockToAll"
              >
                Apply All
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-7.5 px-2.5 text-xs gap-1.5 border-border"
              @click="addManualVariant"
            >
              <Plus :size="13" />
              <span>Add Variation</span>
            </Button>
            <Button
              v-if="variantRows.length > 0"
              type="button"
              variant="outline"
              size="sm"
              class="h-7.5 px-2.5 text-xs gap-1.5 border-border"
              @click="autoGenerateVariantBarcodes"
            >
              <Sparkles :size="13" class="text-cta" />
              <span>Auto-fill Missing Barcodes</span>
            </Button>
            <Button
              v-if="variantRows.length > 0"
              type="button"
              variant="ghost"
              size="sm"
              class="h-7.5 px-2 text-xs text-muted-foreground hover:text-destructive"
              @click="clearVariantBarcodes"
            >
              <span>Clear</span>
            </Button>
          </div>
        </div>

        <div v-if="variantRows.length === 0" class="p-8 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
          <Layers :size="32" class="text-muted-foreground/40" />
          <span>No variants defined. Select attributes above and click "Generate / Update from Attributes", or click "+ Add Variation".</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="mt-2 text-xs h-8"
            @click="addManualVariant"
          >
            <Plus :size="13" class="mr-1" /> Add First Variation
          </Button>
        </div>

        <div v-else class="flex flex-col gap-3 p-4">
          <!-- Rapid Scanning Equipment Helper Banner -->
          <div class="flex items-center justify-between p-2.5 px-3 rounded-lg border border-cta/30 bg-cta-muted/60 text-xs text-foreground shadow-2xs">
            <div class="flex items-center gap-2">
              <ScanBarcode class="w-4 h-4 text-primary shrink-0" />
              <span>
                <strong class="text-primary font-bold">Rapid Scan Auto-Advance:</strong> Scan with hardware scanner or press <kbd class="px-1.5 py-0.5 rounded bg-surface border border-border-strong text-foreground font-mono text-xs font-bold shadow-2xs">Enter</kbd> to jump to the next row.
              </span>
            </div>
            <span class="text-xs text-muted-foreground hidden md:inline font-mono">
              <kbd class="px-1 py-0.5 bg-surface rounded border border-border-strong text-foreground text-xs font-bold">↑</kbd> <kbd class="px-1 py-0.5 bg-surface rounded border border-border-strong text-foreground text-xs font-bold">↓</kbd> or <kbd class="px-1 py-0.5 bg-surface rounded border border-border-strong text-foreground text-xs font-bold">Shift+Enter</kbd> to navigate
            </span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left min-w-[960px]">
              <thead class="bg-surface-subtle text-muted-foreground text-xs font-bold border-b border-border">
                <tr>
                  <th class="px-2.5 py-2 min-w-[110px]">Variant</th>
                  <th class="px-2.5 py-2 min-w-[140px]">SKU</th>
                  <th class="px-2.5 py-2 min-w-[180px]">Barcode *</th>
                  <th class="px-2.5 py-2 text-right w-28 font-mono">
                    <div class="flex flex-col items-end gap-0.5">
                      <span>Cost ($)</span>
                      <button
                        type="button"
                        class="inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-primary hover:underline cursor-pointer"
                        title="Apply Base Cost to all variants"
                        @click="applyBaseCostToAll()"
                      >
                        <RefreshCw :size="9" />
                        <span>Apply all</span>
                      </button>
                    </div>
                  </th>
                  <th class="px-2.5 py-2 text-right w-28 font-mono">
                    <div class="flex flex-col items-end gap-0.5">
                      <span>Price ($)</span>
                      <button
                        type="button"
                        class="inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-primary hover:underline cursor-pointer"
                        title="Apply Base Selling Price to all variants"
                        @click="applyBasePriceToAll()"
                      >
                        <RefreshCw :size="9" />
                        <span>Apply all</span>
                      </button>
                    </div>
                  </th>
                  <th class="px-2.5 py-2 text-right w-20 font-mono">Stock</th>
                  <th class="px-2.5 py-2 text-right w-20 font-mono">Reorder</th>
                  <th class="px-2.5 py-2 text-center w-24">Status</th>
                  <th class="px-2 py-2 text-center w-10"></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border/70">
                <tr
                  v-for="(v, idx) in variantRows"
                  :key="v.id"
                  class="transition-colors duration-150"
                  :class="[
                    activeScanIndex === idx
                      ? 'bg-cta-muted ring-1 ring-cta'
                      : duplicateBarcodeVariantIds.has(v.id)
                        ? 'bg-red-500/15'
                        : 'hover:bg-surface-subtle/50'
                  ]"
                >
                  <td class="px-2.5 py-1.5 whitespace-nowrap">
                    <div class="flex items-center gap-1.5">
                      <input
                        v-model="v.name"
                        type="text"
                        placeholder="Size / name"
                        class="h-7 text-xs bg-transparent border-0 border-b border-transparent hover:border-border focus:border-cta focus:outline-none min-w-[44px] w-full font-semibold text-foreground"
                      />
                      <template v-if="v.attributeValues && v.attributeValues.length > 1">
                        <span
                          v-for="av in v.attributeValues"
                          :key="av.id || av.value_name"
                          class="px-1.5 py-0.5 rounded bg-surface-subtle border border-border text-xs text-muted-foreground shrink-0"
                        >
                          {{ av.value_name || av.value || av.name }}
                        </span>
                      </template>
                    </div>
                  </td>
                  <td class="px-2.5 py-1.5 font-mono text-xs">
                    <Input
                      v-model="v.sku"
                      type="text"
                      placeholder="SKU"
                      class="h-7 text-xs font-mono bg-surface border-border/80 w-full"
                    />
                  </td>
                  <td class="px-2.5 py-1.5 min-w-[180px]">
                    <div class="relative flex flex-col gap-0.5">
                      <div class="relative flex items-center">
                        <Input
                          :id="`edit-variant-barcode-${idx}`"
                          :ref="(el) => setBarcodeInputRef(el, idx)"
                          :model-value="v.barcode ?? ''"
                          @update:model-value="(val) => v.barcode = String(val)"
                          @keydown="(e: any) => handleBarcodeKeyDown(e, idx)"
                          @focus="activeScanIndex = idx"
                          @blur="activeScanIndex === idx && (activeScanIndex = null)"
                          type="text"
                          placeholder="Scan barcode..."
                          class="h-7 text-xs font-mono bg-surface pl-2.5 pr-7 w-full border-border/80 focus:border-cta"
                          :class="duplicateBarcodeVariantIds.has(v.id) ? 'border-destructive focus:border-destructive text-destructive font-bold' : (activeScanIndex === idx ? 'border-cta ring-1 ring-cta' : undefined)"
                        />
                        <ScanBarcode :size="13" class="text-muted-foreground/60 absolute right-2 pointer-events-none" />
                      </div>
                      <span v-if="duplicateBarcodeVariantIds.has(v.id)" class="text-xs text-destructive font-semibold inline-flex items-center gap-1">
                        <AlertTriangle :size="12" class="shrink-0" />
                        <span>Duplicate barcode</span>
                      </span>
                    </div>
                  </td>
                  <td class="px-2.5 py-1.5 text-right">
                    <Input
                      v-model="v.cost_price"
                      type="number"
                      step="0.01"
                      min="0"
                      wrapper-class="w-20 ml-auto"
                      class="h-7 text-xs font-mono text-right bg-surface px-2"
                    />
                  </td>
                  <td class="px-2.5 py-1.5 text-right">
                    <Input
                      v-model="v.selling_price"
                      type="number"
                      step="0.01"
                      min="0.01"
                      wrapper-class="w-20 ml-auto"
                      class="h-7 text-xs font-mono font-bold text-primary text-right bg-surface px-2"
                    />
                  </td>
                  <td class="px-2.5 py-1.5 text-right">
                    <Input
                      v-model="v.quantity_on_hand"
                      type="number"
                      min="0"
                      wrapper-class="w-16 ml-auto"
                      class="h-7 text-xs font-mono font-bold text-foreground text-right bg-surface px-2"
                    />
                  </td>
                  <td class="px-2.5 py-1.5 text-right">
                    <Input
                      v-model="v.reorder_level"
                      type="number"
                      min="0"
                      wrapper-class="w-16 ml-auto"
                      class="h-7 text-xs font-mono text-muted-foreground text-right bg-surface px-2"
                    />
                  </td>
                  <td class="px-2.5 py-1.5 text-center whitespace-nowrap">
                    <Badge :variant="stockBadge(Number(v.quantity_on_hand) || 0, Number(v.reorder_level) || 0)" class="text-xs px-2 py-0.5 font-semibold">
                      {{ stockLabel(Number(v.quantity_on_hand) || 0, Number(v.reorder_level) || 0) }}
                    </Badge>
                  </td>
                  <td class="px-2 py-1.5 text-center whitespace-nowrap">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title="Delete variation"
                      @click="removeVariantRow(idx)"
                    >
                      <Trash2 :size="13" />
                    </Button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Simple Product Information Banner -->
      <div
        v-else
        class="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
      >
        <div class="flex items-center gap-2.5 text-muted-foreground">
          <Package :size="18" class="text-primary shrink-0" />
          <span>This product is managed as a <strong>Simple Product</strong> with a single SKU. Inventory counts, pricing, and barcodes are configured in the form above.</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-7.5 px-3 text-xs gap-1.5 shrink-0"
          @click="onSwitchProductType('VARIABLE')"
        >
          <Layers :size="13" />
          <span>Switch to Variable Product</span>
        </Button>
      </div>

      <!-- Bottom Action Bar -->
      <div class="flex items-center justify-end gap-3 pt-2 pb-8">
        <RouterLink to="/products">
          <Button variant="outline" size="sm" class="h-9 px-4 text-xs font-medium">
            Discard
          </Button>
        </RouterLink>
        <Button
          id="btn-save-product"
          variant="primary"
          size="sm"
          class="h-9 px-5 text-xs gap-1.5 font-semibold"
          :disabled="productStore.mutating"
          @click="save"
        >
          <Loader2 v-if="productStore.mutating" :size="14" class="animate-spin" />
          <Save v-else :size="14" />
          <span>{{ productStore.mutating ? 'Saving Changes…' : 'Save Changes' }}</span>
        </Button>
      </div>
    </template>

    <!-- Smart Base Price Replication Prompt -->
    <Dialog :open="showSyncPriceDialog" @update:open="(val) => { showSyncPriceDialog = val }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle class="font-display flex items-center gap-2">
            <RefreshCw :size="17" class="text-primary" />
            <span>Update All Variant Prices?</span>
          </DialogTitle>
          <DialogDescription class="text-xs">
            You changed the base
            <strong v-if="syncPromptNeedsCost && syncPromptNeedsPrice">cost (${{ (parseFloat(form.purchase_price) || 0).toFixed(2) }}) and price (${{ (parseFloat(form.selling_price) || 0).toFixed(2) }})</strong>
            <strong v-else-if="syncPromptNeedsPrice">selling price (${{ (parseFloat(form.selling_price) || 0).toFixed(2) }})</strong>
            <strong v-else>cost (${{ (parseFloat(form.purchase_price) || 0).toFixed(2) }})</strong>,
            and all {{ variantRows.length }} variants still match the previous base value. Apply to all variants too?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2 sm:gap-2 mt-2">
          <Button variant="outline" size="sm" @click="showSyncPriceDialog = false">
            Cancel
          </Button>
          <Button variant="secondary" size="sm" @click="confirmSyncAndSave(false)">
            Keep Variant Prices
          </Button>
          <Button variant="primary" size="sm" @click="confirmSyncAndSave(true)">
            Apply to All &amp; Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
