<script setup lang="ts">
import { ref, onMounted, onActivated, onDeactivated, computed, watch } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import { useRestockStore } from '@/stores/restockStore'
import api from '@/api/axios'

defineOptions({ name: 'InventoryLedgerView' })
import {
  Package,
  Search,
  RefreshCw,
  ArrowDownToLine,
  AlertCircle,
  SlidersHorizontal,
  ChevronDown,
  Info,
} from 'lucide-vue-next'
import {
  Button,
  Badge,
  Input,
  Alert,
  EmptyState,
  Skeleton,
  SelectField,
  LoadMoreTrigger,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui'
import StockAdjustmentModal from '@/components/inventory/StockAdjustmentModal.vue'

interface Product {
  id: string
  name: string
  image_url?: string | null
  cost_price?: number | string
  purchase_price?: number | string
  default_reorder_level?: number
  is_active?: boolean
  category?: { name: string }
  variants: Variant[]
}

interface Variant {
  id: string
  sku: string
  barcode: string | null
  quantity_on_hand: number
  reorder_level: number
  cost_price: number | string
  selling_price: number | string
  is_active: boolean
  product?: {
    id: string
    name: string
    is_active?: boolean
    cost_price?: number | string
    category?: { name: string }
  }
}

interface PaginationMeta {
  current_page: number
  last_page: number
  total: number
  per_page: number
}

interface InventoryReportSummary {
  total_skus: number
  total_products: number
  total_units: number
  cost_value: number
  low_stock_count: number
  out_of_stock_count: number
}

// Module-level cache — survives navigation (JS module singleton)
const _cache = {
  products: [] as Product[],
  meta: null as PaginationMeta | null,
  summaryStats: null as InventoryReportSummary | null,
  page: 1,
  search: '',
  stockFilter: 'all',
  sortOrder: 'urgency',
  scrollY: 0,
  loaded: false,
}

const router = useRouter()
const restockStore = useRestockStore()

function handleRestockProduct(product: Product) {
  if (restockStore.items.length === 0) {
    restockStore.loadDraft()
  }

  const flagged = (product.variants || []).filter(v => (v.quantity_on_hand ?? 0) <= (v.reorder_level ?? 0))
  const targets = flagged.length > 0 ? flagged : (product.variants || [])

  for (const v of targets) {
    const cost = parseFloat(String(v.cost_price || product.purchase_price || product.cost_price || 0)) || 0
    const selling = parseFloat(String(v.selling_price || 0)) || undefined
    const needed = Math.max(1, (v.reorder_level || 0) - (v.quantity_on_hand || 0) + 5)

    restockStore.addItem({
      variant_id: v.id,
      product_id: product.id,
      parent_name: product.name,
      sku: v.sku || 'SKU',
      product_name: targets.length > 1 ? `${product.name} (${v.sku})` : product.name,
      scanned_barcode: v.barcode || null,
      quantity: needed,
      unit_cost: cost,
      selling_price: selling,
      current_stock: v.quantity_on_hand ?? 0,
      thumbnail_url: product.image_url || undefined,
    })
  }

  router.push({ path: '/restock', query: { product: product.name } })
}

function handleRestockVariant(product: Product, v: Variant) {
  if (restockStore.items.length === 0) {
    restockStore.loadDraft()
  }

  const cost = parseFloat(String(v.cost_price || product.purchase_price || product.cost_price || 0)) || 0
  const selling = parseFloat(String(v.selling_price || 0)) || undefined
  const needed = Math.max(1, (v.reorder_level || 0) - (v.quantity_on_hand || 0) + 5)

  restockStore.addItem({
    variant_id: v.id,
    product_id: product.id,
    parent_name: product.name,
    sku: v.sku || 'SKU',
    product_name: `${product.name} (${v.sku})`,
    scanned_barcode: v.barcode || null,
    quantity: needed,
    unit_cost: cost,
    selling_price: selling,
    current_stock: v.quantity_on_hand ?? 0,
    thumbnail_url: product.image_url || undefined,
  })

  router.push({ path: '/restock', query: { product: product.name } })
}

const products = ref<Product[]>([])
const meta = ref<PaginationMeta | null>(null)
const page = ref(1)
const search = ref('')
const stockFilter = ref<string>('all')
const sortOrder = ref<string>(_cache.sortOrder || 'urgency')

const stockFilterOptions = [
  { label: 'All Stock Statuses', value: 'all' },
  { label: 'In Stock Only', value: 'in' },
  { label: 'Low Stock Warning Only', value: 'low' },
  { label: 'Out of Stock Only', value: 'out' },
]

const sortOptions = [
  { label: 'Stock Urgency (Low First)', value: 'urgency' },
  { label: 'Asset Value (High to Low)', value: 'valuation:desc' },
  { label: 'Asset Value (Low to High)', value: 'valuation:asc' },
  { label: 'Units on Hand (Low to High)', value: 'units:asc' },
  { label: 'Units on Hand (High to Low)', value: 'units:desc' },
  { label: 'Product Name (A - Z)', value: 'name:asc' },
  { label: 'Product Name (Z - A)', value: 'name:desc' },
  { label: 'Variant Count (Most First)', value: 'variants:desc' },
]

const loading = ref(false)
const loadingMore = ref(false)
const error = ref<string | null>(null)
const showAuditLegend = ref(false)

watch(showAuditLegend, (isOpen) => {
  if (isOpen) _cache.scrollY = window.scrollY
  requestAnimationFrame(() => window.scrollTo(0, _cache.scrollY))
})

// Track which product groups are expanded (by product id)
const expandedGroups = ref<Set<string>>(new Set())

// Flatten helper for stats
const allVariants = computed<Variant[]>(() =>
  products.value.flatMap(p =>
    (p.variants ?? []).map(v => ({
      ...v,
      product: { id: p.id, name: p.name, is_active: p.is_active, cost_price: p.cost_price ?? p.purchase_price, category: p.category },
    }))
  )
)

const summaryStats = ref<InventoryReportSummary | null>(_cache.summaryStats ?? null)

async function loadSummaryStats() {
  try {
    const res = await api.get('/reports/inventory')
    const d = res.data?.data || res.data
    if (d) {
      summaryStats.value = {
        total_skus: Number(d.total_skus) || 0,
        total_products: Number(d.total_products) || 0,
        total_units: Number(d.total_units) || 0,
        cost_value: Number(d.cost_value) || 0,
        low_stock_count: Number(d.low_stock_count) || 0,
        out_of_stock_count: Number(d.out_of_stock_count) || 0,
      }
      _cache.summaryStats = summaryStats.value
    }
  } catch {
    // Graceful fallback to client-side loaded data
  }
}

// Summary stats: server-wide accurate analytics with loaded data fallback
const totalSkus = computed(() => summaryStats.value?.total_skus ?? allVariants.value.length)
const totalProductsCount = computed(() => summaryStats.value?.total_products ?? (meta.value?.total ?? products.value.length))
const lowStockCount = computed(() => summaryStats.value?.low_stock_count ??
  products.value.filter(p => p.is_active !== false && (p.variants ?? []).reduce((s, v) => s + (v.quantity_on_hand || 0), 0) <= (p.default_reorder_level || 5)).length
)
const outOfStockCount = computed(() => summaryStats.value?.out_of_stock_count ??
  products.value.filter(p => p.is_active !== false && (p.variants ?? []).reduce((s, v) => s + (v.quantity_on_hand || 0), 0) === 0).length
)
const totalInventoryUnits = computed(() => summaryStats.value?.total_units ??
  allVariants.value.reduce((sum, v) => sum + (v.quantity_on_hand || 0), 0)
)
const estimatedStockCost = computed(() => summaryStats.value?.cost_value ??
  allVariants.value.reduce(
    (sum, v) => sum + (v.quantity_on_hand || 0) * (parseFloat(String(v.cost_price)) || parseFloat(String(v.product?.cost_price || 0)) || 0),
    0
  )
)

// Per-group rollups for the product header row
function productStats(p: Product) {
  const variants = p.variants ?? []
  const units = variants.reduce((s, v) => s + (v.quantity_on_hand || 0), 0)
  const cost = variants.reduce(
    (s, v) => s + (v.quantity_on_hand || 0) * (parseFloat(String(v.cost_price)) || 0),
    0
  )
  const low = variants.filter(v => v.quantity_on_hand > 0 && v.quantity_on_hand <= v.reorder_level).length
  const out = variants.filter(v => v.quantity_on_hand === 0).length
  const worstStatus: 'out' | 'low' | 'ok' = out
    ? 'out'
    : low
      ? 'low'
      : 'ok'
  return { units, cost, low, out, worstStatus, variantCount: variants.length }
}

// Filter and sort products by stock status and selected sort order; group survives even if a child variant is filtered out,
// as long as at least one child matches the active filter.
const filteredProducts = computed<Product[]>(() => {
  let list = products.value
  if (stockFilter.value !== 'all') {
    list = list
      .map(p => {
        const variants = (p.variants ?? []).filter(v => {
          if (stockFilter.value === 'low')
            return v.quantity_on_hand > 0 && v.quantity_on_hand <= v.reorder_level
          if (stockFilter.value === 'out') return v.quantity_on_hand === 0
          if (stockFilter.value === 'in') return v.quantity_on_hand > v.reorder_level
          return true
        })
        return { ...p, variants }
      })
      .filter(p => p.variants.length > 0)
  }

  return [...list].sort((a, b) => {
    const statsA = productStats(a)
    const statsB = productStats(b)

    switch (sortOrder.value) {
      case 'urgency': {
        const score = (s: typeof statsA) => (s.out > 0 ? 2 : s.low > 0 ? 1 : 0)
        const diff = score(statsB) - score(statsA)
        if (diff !== 0) return diff
        return statsA.units - statsB.units
      }
      case 'valuation:desc':
        return statsB.cost - statsA.cost
      case 'valuation:asc':
        return statsA.cost - statsB.cost
      case 'units:asc':
        return statsA.units - statsB.units
      case 'units:desc':
        return statsB.units - statsA.units
      case 'name:asc':
        return a.name.localeCompare(b.name)
      case 'name:desc':
        return b.name.localeCompare(a.name)
      case 'variants:desc':
        return (b.variants?.length || 0) - (a.variants?.length || 0)
      default:
        return 0
    }
  })
})

function isExpanded(productId: string) {
  return expandedGroups.value.has(productId)
}

function toggleGroup(productId: string) {
  const next = new Set(expandedGroups.value)
  if (next.has(productId)) next.delete(productId)
  else next.add(productId)
  expandedGroups.value = next
}

function expandAll() {
  expandedGroups.value = new Set(filteredProducts.value.map(p => p.id))
}

function collapseAll() {
  expandedGroups.value = new Set()
}

// Quick Stock Adjustment Modal State
const showAdjustmentModal = ref(false)
const selectedAdjustmentVariant = ref<Variant | null>(null)
const selectedProductName = ref('')

function openAdjustmentModal(v: Variant, prodName: string) {
  _cache.scrollY = window.scrollY
  selectedAdjustmentVariant.value = v
  selectedProductName.value = prodName
  showAdjustmentModal.value = true
}

watch(showAdjustmentModal, () => {
  requestAnimationFrame(() => window.scrollTo(0, _cache.scrollY))
})

async function loadInventory(append = false) {
  if (append) {
    loadingMore.value = true
  } else {
    loading.value = true
  }
  error.value = null
  try {
    const params: Record<string, unknown> = { page: page.value }
    if (search.value.trim()) {
      params.search = search.value.trim()
    }
    if (sortOrder.value === 'units:asc') {
      params.sort_by = 'stock'
      params.sort_direction = 'asc'
    } else if (sortOrder.value === 'units:desc') {
      params.sort_by = 'stock'
      params.sort_direction = 'desc'
    } else if (sortOrder.value === 'name:asc') {
      params.sort_by = 'name'
      params.sort_direction = 'asc'
    } else if (sortOrder.value === 'name:desc') {
      params.sort_by = 'name'
      params.sort_direction = 'desc'
    }

    const res = await api.get('/products', { params })
    const incoming = (res.data.data ?? []) as Product[]
    if (append) {
      const existingIds = new Set(products.value.map(p => p.id))
      products.value = [...products.value, ...incoming.filter(p => !existingIds.has(p.id))]
    } else {
      products.value = incoming
    }
    meta.value = res.data.meta ?? null
    // Auto-expand if list is small or single product
    if (incoming.length <= 5) {
      incoming.forEach(p => expandedGroups.value.add(p.id))
    }
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Failed to load inventory ledger.'
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function handleLoadMore() {
  if (loadingMore.value || loading.value) return
  if (meta.value && page.value < meta.value.last_page) {
    page.value++
    loadInventory(true)
  }
}

function onRefresh() {
  page.value = 1
  loadInventory(false)
  loadSummaryStats()
}

let searchTimer: ReturnType<typeof setTimeout> | null = null
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    loadInventory(false)
  }, 300)
}

function onFilterChange() {
  page.value = 1
  // Filtering is client-side via filteredProducts computed; no API reload needed
}

function onSortChange() {
  page.value = 1
  loadInventory(false)
}

function toggleAllExpanded() {
  if (filteredProducts.value.every(p => isExpanded(p.id))) {
    collapseAll()
  } else {
    expandAll()
  }
}

function stockLabel(v: Variant) {
  if (v.quantity_on_hand === 0) return 'Out of Stock'
  if (v.quantity_on_hand <= v.reorder_level) return 'Low Stock'
  return 'In Stock'
}

function isRowLowStock(v: Variant) {
  return v.quantity_on_hand <= v.reorder_level
}

function fmtMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}


let _initialLoadDone = false

onMounted(() => {
  if (_initialLoadDone) return
  _initialLoadDone = true
  if (_cache.loaded) {
    products.value = _cache.products
    meta.value = _cache.meta
    summaryStats.value = _cache.summaryStats
    page.value = _cache.page
    search.value = _cache.search
    stockFilter.value = _cache.stockFilter
    sortOrder.value = _cache.sortOrder
    requestAnimationFrame(() => window.scrollTo(0, _cache.scrollY))
  } else {
    loadInventory()
    loadSummaryStats()
  }
})

onDeactivated(() => {
  _cache.scrollY = window.scrollY
})

onActivated(() => {
  if (!_initialLoadDone) {
    _initialLoadDone = true
    if (_cache.loaded) {
      products.value = _cache.products
      meta.value = _cache.meta
      summaryStats.value = _cache.summaryStats
      page.value = _cache.page
      search.value = _cache.search
      stockFilter.value = _cache.stockFilter
      sortOrder.value = _cache.sortOrder
    } else {
      loadInventory()
      loadSummaryStats()
      return
    }
  }
  requestAnimationFrame(() => window.scrollTo(0, _cache.scrollY))
})

onBeforeRouteLeave(() => {
  _cache.products = products.value
  _cache.meta = meta.value
  _cache.summaryStats = summaryStats.value
  _cache.page = page.value
  _cache.search = search.value
  _cache.stockFilter = stockFilter.value
  _cache.sortOrder = sortOrder.value
  _cache.scrollY = window.scrollY
  _cache.loaded = true
})
</script>

<template>
  <div class="flex flex-col gap-5 max-w-7xl mx-auto w-full">
    <!-- Header & Actions -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div>
        <h1 class="text-xl sm:text-2xl font-display font-bold text-foreground tracking-[-0.025em]">Stock Ledger</h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          Live inventory across {{ totalProductsCount }} products and {{ totalSkus }} tracked SKUs.
        </p>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <Button variant="secondary" size="sm" class="gap-1.5" @click="showAuditLegend = true">
          <Info :size="14" />
          <span>Audit Guide</span>
        </Button>
        <Button variant="secondary" size="sm" class="gap-1.5" :disabled="loading" @click="onRefresh">
          <RefreshCw :size="14" :class="{ 'animate-spin': loading }" />
          <span>Refresh</span>
        </Button>
        <RouterLink to="/restock">
          <Button variant="primary" size="sm" class="gap-1.5">
            <ArrowDownToLine :size="14" />
            <span>Restock Intake</span>
          </Button>
        </RouterLink>
      </div>
    </div>

    <!-- Unified Hairline KPI Strip -->
    <div class="grid grid-cols-2 lg:grid-cols-4 bg-card border border-border rounded-[10px] overflow-hidden shadow-[0_1px_2px_rgba(15,23,22,0.04)]">
      <div class="px-4 py-3.5 border-b lg:border-b-0 border-r border-border">
        <div class="text-xs font-medium text-muted-foreground">Tracked SKUs</div>
        <div class="text-[22px] font-bold tracking-[-0.025em] tabular-nums text-foreground mt-1 leading-tight">{{ totalSkus }}</div>
        <div class="text-xs text-muted-foreground mt-0.5 tabular-nums">{{ totalInventoryUnits.toLocaleString() }} units · {{ totalProductsCount }} products</div>
      </div>
      <div class="px-4 py-3.5 border-b lg:border-b-0 lg:border-r border-border">
        <div class="text-xs font-medium text-muted-foreground">Low Stock</div>
        <div class="text-[22px] font-bold tracking-[-0.025em] tabular-nums text-foreground mt-1 leading-tight">{{ lowStockCount }}</div>
        <div class="text-xs font-medium text-warning-text mt-0.5">At or below reorder</div>
      </div>
      <div class="px-4 py-3.5 border-r border-border">
        <div class="text-xs font-medium text-muted-foreground">Out of Stock</div>
        <div class="text-[22px] font-bold tracking-[-0.025em] tabular-nums text-foreground mt-1 leading-tight">{{ outOfStockCount }}</div>
        <div class="text-xs font-medium text-error-text mt-0.5">Unavailable in POS</div>
      </div>
      <div class="px-4 py-3.5">
        <div class="text-xs font-medium text-muted-foreground">Cost Valuation</div>
        <div class="text-[22px] font-bold tracking-[-0.025em] tabular-nums text-foreground mt-1 leading-tight">{{ fmtMoney(estimatedStockCost) }}</div>
        <div class="text-xs font-medium text-success-text mt-0.5">Wholesale basis</div>
      </div>
    </div>

    <!-- Error Alert -->
    <Alert v-if="error" variant="error" class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <AlertCircle :size="16" />
        <span>{{ error }}</span>
      </div>
      <Button variant="ghost" size="sm" @click="onRefresh">Retry</Button>
    </Alert>

    <!-- Seamless Table Container with Integrated Toolbar -->
    <div class="rounded-[10px] border border-border bg-card shadow-[0_1px_2px_rgba(15,23,22,0.04)] overflow-hidden">
      <!-- Integrated Toolbar -->
      <div class="px-3.5 py-2.5 border-b border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div class="flex-1 max-w-sm">
          <Input
            id="inventory-search"
            v-model="search"
            type="text"
            placeholder="Search product, SKU, or barcode…"
            class="h-8 text-xs"
            @input="onSearchInput"
          >
            <template #prefix>
              <Search :size="14" />
            </template>
          </Input>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            class="h-8 px-2.5 text-xs"
            @click="toggleAllExpanded"
          >
            <template v-if="filteredProducts.every(p => isExpanded(p.id))">Collapse All</template>
            <template v-else>Expand All</template>
          </Button>
          <SelectField
            id="inventory-stock-filter"
            v-model="stockFilter"
            :options="stockFilterOptions"
            placeholder="All Statuses"
            class="h-8 w-40 text-xs"
            @change="onFilterChange"
          />
          <SelectField
            id="inventory-sort-select"
            v-model="sortOrder"
            :options="sortOptions"
            placeholder="Sort By"
            class="h-8 w-48 text-xs"
            @change="onSortChange"
          />
        </div>
      </div>

      <div v-if="loading && products.length === 0" class="p-6 space-y-3">
        <Skeleton v-for="i in 5" :key="i" class="h-11 w-full" />
      </div>

      <EmptyState
        v-else-if="allVariants.length === 0"
        :icon="Package"
        title="No inventory items found"
        description="No product variants match your search and filter criteria."
      >
        <template #action>
          <RouterLink to="/restock">
            <Button variant="primary" size="sm" class="gap-1.5">
              <ArrowDownToLine :size="14" />
              <span>Start a Restock Intake</span>
            </Button>
          </RouterLink>
        </template>
      </EmptyState>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-[13px] text-left border-collapse">
          <thead class="bg-background text-muted-foreground text-xs font-medium border-b border-border">
            <tr>
              <th class="px-4 py-2.5 font-medium">Product</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap w-28">SKUs</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap w-28 hidden md:table-cell">Barcode</th>
              <th class="px-3 py-2.5 font-medium text-right whitespace-nowrap w-24">On Hand</th>
              <th class="px-3 py-2.5 font-medium text-right whitespace-nowrap w-24 hidden sm:table-cell">Reorder</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap w-32">Status</th>
              <th class="px-4 py-2.5 font-medium text-right whitespace-nowrap w-32">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <template v-for="product in filteredProducts" :key="product.id">
              <!-- Master Product Group Row -->
              <tr
                class="transition-colors cursor-pointer group"
                :class="isExpanded(product.id) ? 'bg-surface-subtle/60' : 'hover:bg-surface-subtle/50'"
                @click="toggleGroup(product.id)"
              >
                <td class="px-4 py-2.5 min-w-0">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <ChevronDown
                      class="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground transition-transform duration-150 shrink-0"
                      :class="{ 'rotate-180 text-primary': isExpanded(product.id) }"
                    />
                    <div class="w-8 h-8 rounded-md bg-surface-subtle border border-border flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        v-if="product.image_url"
                        :src="product.image_url"
                        :alt="product.name"
                        class="w-full h-full object-cover"
                        @error="($event.target as HTMLElement).style.display='none'"
                      />
                      <Package v-else :size="14" class="text-muted-foreground/60" />
                    </div>
                    <div class="min-w-0">
                      <div class="font-semibold text-[13px] text-foreground group-hover:text-primary transition-colors truncate">
                        {{ product.name }}
                      </div>
                      <div class="text-xs text-muted-foreground truncate">
                        <span v-if="product.category">{{ product.category.name }} · </span>{{ product.variants.length }} variant{{ product.variants.length === 1 ? '' : 's' }}
                      </div>
                    </div>
                  </div>
                </td>

                <td class="px-3 py-2.5 text-xs text-muted-foreground font-mono whitespace-nowrap tabular-nums">
                  {{ product.variants.length }} SKUs
                </td>

                <td class="px-3 py-2.5 text-xs text-muted-foreground font-mono whitespace-nowrap hidden md:table-cell">
                  —
                </td>

                <td class="px-3 py-2.5 text-right font-mono text-[13px] font-semibold text-foreground whitespace-nowrap tabular-nums">
                  {{ productStats(product).units }}
                </td>

                <td class="px-3 py-2.5 text-right text-xs whitespace-nowrap hidden sm:table-cell tabular-nums">
                  <span v-if="productStats(product).low + productStats(product).out > 0" class="text-warning-text font-medium">
                    {{ productStats(product).low + productStats(product).out }} alert{{ (productStats(product).low + productStats(product).out) === 1 ? '' : 's' }}
                  </span>
                  <span v-else class="text-muted-foreground">—</span>
                </td>

                <!-- Dot-only Calm Status Indicator -->
                <td class="px-3 py-2.5 whitespace-nowrap">
                  <span v-if="productStats(product).worstStatus === 'out'" class="inline-flex items-center gap-1.5 text-xs font-medium text-error-text">
                    <span class="w-1.5 h-1.5 rounded-full bg-error shrink-0"></span>
                    Out of stock
                  </span>
                  <span v-else-if="productStats(product).worstStatus === 'low'" class="inline-flex items-center gap-1.5 text-xs font-medium text-warning-text">
                    <span class="w-1.5 h-1.5 rounded-full bg-warning shrink-0"></span>
                    Low stock
                  </span>
                  <span v-else class="inline-flex items-center gap-1.5 text-xs font-medium text-success-text">
                    <span class="w-1.5 h-1.5 rounded-full bg-success shrink-0"></span>
                    In stock
                  </span>
                </td>

                <!-- Quiet Inline Row Actions -->
                <td class="px-4 py-2.5 text-right whitespace-nowrap">
                  <div class="flex items-center justify-end gap-0.5" @click.stop>
                    <Button
                      :variant="productStats(product).low > 0 || productStats(product).out > 0 ? 'link' : 'ghost'"
                      size="sm"
                      class="h-7 px-2 text-xs"
                      @click.stop="handleRestockProduct(product)"
                    >
                      Restock
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      class="h-7 px-2 text-xs"
                      @click="toggleGroup(product.id)"
                    >
                      {{ isExpanded(product.id) ? 'Hide' : 'Show' }}
                    </Button>
                  </div>
                </td>
              </tr>

              <!-- Expanded Child Variant Rows -->
              <template v-if="isExpanded(product.id)">
                <tr
                  v-for="(variant, vIdx) in product.variants"
                  :key="variant.id"
                  class="bg-background/70 hover:bg-surface-subtle transition-colors"
                >
                  <td class="px-4 py-2 pl-12 min-w-0">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="text-muted-foreground/60 font-mono text-xs select-none shrink-0">
                        {{ vIdx === product.variants.length - 1 ? '└' : '├' }}
                      </span>
                      <span class="font-medium text-xs text-foreground truncate">
                        {{ variant.sku || `Variant #${vIdx + 1}` }}
                      </span>
                    </div>
                  </td>

                  <td class="px-3 py-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {{ variant.sku }}
                  </td>

                  <td class="px-3 py-2 font-mono text-xs text-muted-foreground whitespace-nowrap hidden md:table-cell">
                    {{ variant.barcode || '—' }}
                  </td>

                  <td class="px-3 py-2 text-right font-mono text-xs font-semibold text-foreground whitespace-nowrap tabular-nums">
                    {{ variant.quantity_on_hand }}
                  </td>

                  <td class="px-3 py-2 text-right font-mono text-xs text-muted-foreground whitespace-nowrap hidden sm:table-cell tabular-nums">
                    {{ variant.reorder_level }}
                  </td>

                  <td class="px-3 py-2 whitespace-nowrap">
                    <span
                      class="inline-flex items-center gap-1.5 text-xs font-medium"
                      :class="variant.quantity_on_hand === 0 ? 'text-error-text' : isRowLowStock(variant) ? 'text-warning-text' : 'text-success-text'"
                    >
                      <span
                        class="w-1.5 h-1.5 rounded-full shrink-0"
                        :class="variant.quantity_on_hand === 0 ? 'bg-error' : isRowLowStock(variant) ? 'bg-warning' : 'bg-success'"
                      ></span>
                      {{ stockLabel(variant) }}
                    </span>
                  </td>

                  <td class="px-4 py-2 text-right whitespace-nowrap">
                    <div class="flex items-center justify-end gap-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        class="h-7 px-2 text-xs gap-1"
                        @click.stop="openAdjustmentModal(variant, product.name)"
                      >
                        <SlidersHorizontal class="w-3 h-3" />
                        <span>Adjust</span>
                      </Button>
                      <Button
                        :variant="variant.quantity_on_hand <= variant.reorder_level ? 'link' : 'ghost'"
                        size="sm"
                        class="h-7 px-2 text-xs"
                        @click.stop="handleRestockVariant(product, variant)"
                      >
                        Restock
                      </Button>
                    </div>
                  </td>
                </tr>
              </template>
            </template>
          </tbody>
        </table>
      </div>

      <!-- Infinite Scroll & Load More Trigger -->
      <LoadMoreTrigger
        :loading="loadingMore"
        :has-more="Boolean(meta && page < meta.last_page)"
        :total-loaded="products.length"
        :total="meta?.total ?? null"
        :error="error"
        @load-more="handleLoadMore"
        @retry="loadInventory(page > 1)"
      />
    </div>

    <!-- Movement Audit Trail Reference Dialog -->
    <Dialog :open="showAuditLegend" @update:open="(val) => showAuditLegend = val">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <div class="flex items-center justify-between">
            <DialogTitle class="font-display font-bold text-base text-foreground">
              Stock Movement Audit Reference
            </DialogTitle>
            <Badge variant="success" class="text-xs">ACID Ledger</Badge>
          </div>
          <DialogDescription>
            All stock mutations in KC Shop are atomic and strictly recorded in the stock movements ledger with quantity snapshots.
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-col gap-2.5 py-2">
          <div class="flex items-center justify-between p-2.5 rounded-lg border border-border bg-surface-subtle">
            <Badge variant="success" class="text-xs font-semibold">RESTOCK</Badge>
            <span class="text-xs text-muted-foreground">Supplier intake replenishment</span>
          </div>
          <div class="flex items-center justify-between p-2.5 rounded-lg border border-border bg-surface-subtle">
            <Badge variant="destructive" class="text-xs font-semibold">SALE</Badge>
            <span class="text-xs text-muted-foreground">POS checkout / sales channels</span>
          </div>
          <div class="flex items-center justify-between p-2.5 rounded-lg border border-border bg-surface-subtle">
            <Badge variant="warning" class="text-xs font-semibold">ADJUSTMENT</Badge>
            <span class="text-xs text-muted-foreground">Manual stock count / audit fix</span>
          </div>
          <div class="flex items-center justify-between p-2.5 rounded-lg border border-border bg-surface-subtle">
            <Badge variant="info" class="text-xs font-semibold">RETURN</Badge>
            <span class="text-xs text-muted-foreground">Customer returns back to stock</span>
          </div>
          <div class="flex items-center justify-between p-2.5 rounded-lg border border-border bg-surface-subtle">
            <Badge variant="neutral" class="text-xs font-semibold">DAMAGE</Badge>
            <span class="text-xs text-muted-foreground">Loss / breakage / defective write-off</span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" class="w-full text-xs" @click="showAuditLegend = false">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Quick Stock Adjustment Modal -->
    <StockAdjustmentModal
      v-model:open="showAdjustmentModal"
      :variant="selectedAdjustmentVariant"
      :product-name="selectedProductName"
      @success="() => onRefresh()"
    />
  </div>
</template>
