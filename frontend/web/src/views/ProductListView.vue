<script setup lang="ts">
import { ref, onMounted, onActivated, computed } from 'vue'
import { RouterLink, useRouter, onBeforeRouteLeave } from 'vue-router'
import { useProductStore, type Product } from '@/stores/productStore'
import { useAuthStore } from '@/stores/authStore'
import { useToast } from '@/composables/useToast'
import { usePermissions } from '@/composables/usePermissions'
import { sortVariants } from '@/utils/variantSort'

defineOptions({ name: 'ProductListView' })
import {
  Plus,
  Search,
  RefreshCw,
  LayoutGrid,
  List,
  Package,
  Edit2,
  Trash2,
  AlertCircle,
  SlidersHorizontal,
  Copy,
  Download,
  FileSpreadsheet,
} from 'lucide-vue-next'
import StockAdjustmentModal from '@/components/inventory/StockAdjustmentModal.vue'
import {
  Button,
  Badge,
  Input,
  Switch,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  SheetContent,
  EmptyState,
  Skeleton,
  Alert,
  LoadMoreTrigger,
  SelectField,
} from '@/components/ui'

const router = useRouter()
const productStore = useProductStore()
const authStore = useAuthStore()
const toast = useToast()
const { can } = usePermissions()
const canCreateProduct = computed(() => can('products:create'))
const canUpdateProduct = computed(() => can('products:update'))
const canDeleteProduct = computed(() => can('products:delete'))
const canAdjustStock = computed(() => can('inventory:adjust'))
const canExportProducts = computed(() =>
  ['ADMIN', 'SUPER_ADMIN'].includes(String(authStore.user?.role || '').trim().toUpperCase())
)
const canViewCosts = computed(() =>
  can('reports:view') || can('products:create') || can('products:update') || can('inventory:restock')
)

const search = ref('')
const activeFilter = ref<string>('active')
const categoryFilter = ref<string>('all')
const currentSort = ref(productStore.listSort || 'created_at:desc')
const page = ref(1)

const sortOptions = [
  { label: 'Newest First', value: 'created_at:desc' },
  { label: 'Oldest First', value: 'created_at:asc' },
  { label: 'Name (A - Z)', value: 'name:asc' },
  { label: 'Name (Z - A)', value: 'name:desc' },
  { label: 'Price (High to Low)', value: 'selling_price:desc' },
  { label: 'Price (Low to High)', value: 'selling_price:asc' },
  { label: 'Stock (Low to High)', value: 'stock:asc' },
  { label: 'Stock (High to Low)', value: 'stock:desc' },
]
const viewMode = ref<'table' | 'grid'>('table')
const deletingProduct = ref<Product | null>(null)
const deleteLoading = ref(false)
const isDeleteDialogOpen = ref(false)

// Product Export Dialog State (Admin & Super Admin only)
const isExportDialogOpen = ref(false)
const exportingScope = ref<'filtered' | 'all' | null>(null)

const currentFilterSummary = computed(() => {
  const parts: string[] = []
  if (activeFilter.value === 'active') parts.push('Active')
  else if (activeFilter.value === 'inactive') parts.push('Inactive')
  else parts.push('All statuses')

  if (categoryFilter.value !== 'all') {
    const cat = categories.value.find((c) => c.id === categoryFilter.value)
    parts.push(cat?.name || 'Selected category')
  } else {
    parts.push('All categories')
  }

  if (search.value.trim()) {
    parts.push(`"${search.value.trim()}"`)
  }
  return parts.join(' · ')
})

async function handleExport(scope: 'filtered' | 'all') {
  if (exportingScope.value) return
  exportingScope.value = scope
  try {
    const params: {
      scope: 'filtered' | 'all'
      search?: string
      is_active?: boolean | string
      category_id?: string
      sort_by?: string
      sort_direction?: 'asc' | 'desc'
    } = { scope }

    if (scope === 'filtered') {
      if (search.value.trim()) {
        params.search = search.value.trim()
      }
      if (categoryFilter.value !== 'all') {
        params.category_id = categoryFilter.value
      }
      if (activeFilter.value === 'active') {
        params.is_active = true
      } else if (activeFilter.value === 'inactive') {
        params.is_active = false
      } else {
        params.is_active = 'all'
      }
      const [sortBy, sortDir] = currentSort.value.split(':')
      if (sortBy) {
        params.sort_by = sortBy
        params.sort_direction = (sortDir as 'asc' | 'desc') || 'desc'
      }
    }

    const filename = await productStore.exportProducts(params)
    isExportDialogOpen.value = false
    toast.success(`Exported ${filename}`)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Failed to export products.'
    toast.error(msg)
  } finally {
    exportingScope.value = null
  }
}

// Product Details Slide-Over Drawer State
const viewingProduct = ref<Product | null>(null)
const isDetailSheetOpen = ref(false)

function openProductDetails(p: Product) {
  viewingProduct.value = p
  isDetailSheetOpen.value = true
}

function editFromDetails() {
  if (!viewingProduct.value) return
  const id = viewingProduct.value.id
  isDetailSheetOpen.value = false
  router.push(`/products/${id}/edit`)
}

function adjustFromDetails(preferredVariant?: any) {
  if (!viewingProduct.value) return
  const prod = viewingProduct.value
  isDetailSheetOpen.value = false
  openStockAdjust(prod, preferredVariant)
}

const viewingVariants = computed(() => {
  const list = viewingProduct.value?.variants || []
  return sortVariants(list as any[])
})

const viewingCustomOptions = computed<Array<{ name: string; values: string[] }>>(() => {
  const raw = (viewingProduct.value as any)?.custom_options
  if (!raw) return []
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (Array.isArray(parsed)) {
    return parsed
      .filter((o: any) => o && o.name && Array.isArray(o.values) && o.values.length > 0)
      .map((o: any) => ({ name: String(o.name), values: o.values.map(String) }))
  }
  if (typeof parsed === 'object' && parsed !== null) {
    return Object.entries(parsed)
      .filter(([, vals]) => Array.isArray(vals) && (vals as any[]).length > 0)
      .map(([name, vals]) => ({ name, values: (vals as any[]).map(String) }))
  }
  return []
})

function variantLabel(v: any): string {
  const attrs = (v?.attribute_values || [])
    .map((av: any) => av.value_name || av.value || av.name)
    .filter(Boolean)
  if (attrs.length > 0) return attrs.join(' / ')
  return v?.name || v?.sku || 'Default'
}

const categories = computed(() => {
  const map = new Map<string, { id: string; name: string }>()
  for (const p of productStore.products) {
    if (p.category && p.category.id) {
      map.set(p.category.id, { id: p.category.id, name: p.category.name })
    }
  }
  return Array.from(map.values())
})

const displayedProducts = computed(() => {
  if (categoryFilter.value === 'all') return productStore.products
  return productStore.products.filter(p => p.category?.id === categoryFilter.value)
})

function totalStock(p: Product): number {
  return (p.variants || []).reduce((sum: number, v: any) => sum + (v.quantity_on_hand || 0), 0)
}

function getStockClass(stock: number, reorderLevel = 5): string {
  if (stock <= 0) return 'text-red-700 dark:text-red-300 font-semibold'
  if (stock <= reorderLevel) return 'text-amber-800 dark:text-amber-300 font-semibold'
  return 'text-emerald-700 dark:text-emerald-300'
}

function calcMargin(selling: number | string | undefined | null, cost: number | string | undefined | null): number | null {
  const s = parseFloat(String(selling || 0)) || 0
  const c = parseFloat(String(cost || 0)) || 0
  if (s <= 0) return null
  return Math.round(((s - c) / s) * 100)
}

async function copyToClipboard(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`Copied ${label} "${text}" to clipboard!`)
  } catch {
    toast.info(`${label}: ${text}`)
  }
}

// Quick Stock Adjustment Modal State
const showAdjustmentModal = ref(false)
const selectedAdjustmentVariant = ref<any>(null)
const selectedAdjustmentVariants = ref<any[]>([])
const selectedAdjustmentProductName = ref('')

function openStockAdjust(p: Product, preferredVariant?: any) {
  selectedAdjustmentProductName.value = p.name
  const sorted = sortVariants((p.variants || []) as any[]).map((v: any) => ({
    id: v.id,
    product_id: p.id,
    product_name: p.name,
    name: variantLabel(v),
    sku: v.sku || (p as any).barcode || (p as any).sku || '',
    quantity_on_hand: v.quantity_on_hand ?? 0,
  }))
  if (sorted.length > 0) {
    selectedAdjustmentVariants.value = sorted
    selectedAdjustmentVariant.value = preferredVariant
      ? sorted.find((v: any) => v.id === preferredVariant.id) || sorted[0]
      : sorted[0]
  } else {
    const fallback = {
      id: p.id,
      product_id: p.id,
      product_name: p.name,
      sku: (p as any).barcode || (p as any).sku || '',
      quantity_on_hand: totalStock(p),
    }
    selectedAdjustmentVariants.value = [fallback]
    selectedAdjustmentVariant.value = fallback
  }
  showAdjustmentModal.value = true
}

// Computed KPIs: server-wide totals with loaded items fallback
const totalProductsCount = computed(() => (productStore.meta as any)?.total ?? productStore.products.length)
const activeProductsCount = computed(() => (productStore.meta as any)?.total_active ?? productStore.products.filter(p => p.is_active).length)
const totalVariantsCount = computed(() => (productStore.meta as any)?.total_variants ??
  productStore.products.reduce((acc, p) => acc + (p.variants?.length || 0), 0)
)

async function loadProducts(append = false) {
  const params: {
    page?: number
    search?: string
    is_active?: boolean | string
    category_id?: string
    sort_by?: string
    sort_direction?: 'asc' | 'desc'
  } = { page: page.value }

  if (search.value.trim()) {
    params.search = search.value.trim()
  }

  if (categoryFilter.value !== 'all') {
    params.category_id = categoryFilter.value
  }

  if (activeFilter.value === 'active') {
    params.is_active = true
  } else if (activeFilter.value === 'inactive') {
    params.is_active = false
  } else {
    params.is_active = 'all'
  }

  const [sortBy, sortDir] = currentSort.value.split(':')
  if (sortBy) {
    params.sort_by = sortBy
    params.sort_direction = (sortDir as 'asc' | 'desc') || 'desc'
  }

  try {
    await productStore.fetchProducts(params, append)
  } catch {
    // Handled in store
  }
}

function onSortChange() {
  productStore.listSort = currentSort.value
  page.value = 1
  loadProducts(false)
}

function handleLoadMore() {
  if (productStore.loadingMore || productStore.loading) return
  if (productStore.meta && page.value < productStore.meta.last_page) {
    page.value++
    loadProducts(true)
  }
}

function onRefresh() {
  page.value = 1
  loadProducts(false)
}

let searchTimer: ReturnType<typeof setTimeout> | null = null
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    loadProducts(false)
  }, 300)
}

function onFilterChange(filter: string) {
  activeFilter.value = filter
  page.value = 1
  loadProducts(false)
}

async function handleToggleStatus(product: Product, checked: boolean) {
  try {
    product.is_active = checked
    await productStore.toggleProductStatus(product, checked)
  } catch {
    product.is_active = !checked
  }
}

function confirmDelete(product: Product) {
  deletingProduct.value = product
  isDeleteDialogOpen.value = true
}

function cancelDelete() {
  deletingProduct.value = null
  isDeleteDialogOpen.value = false
}

async function executeDelete() {
  if (!deletingProduct.value) return
  deleteLoading.value = true
  try {
    await productStore.deleteProduct(deletingProduct.value.id)
    isDeleteDialogOpen.value = false
    deletingProduct.value = null
    if (productStore.products.length === 0 && page.value > 1) {
      page.value--
    }
    await loadProducts()
  } catch {
    // Handled in store
  } finally {
    deleteLoading.value = false
  }
}

function fmtMoney(amount: number | string | undefined | null): string {
  if (amount === undefined || amount === null) return '$0.00'
  const val = typeof amount === 'string' ? parseFloat(amount) : amount
  return isNaN(val) ? '$0.00' : `$${val.toFixed(2)}`
}

let _initialLoadDone = false

onMounted(() => {
  if (_initialLoadDone) return
  _initialLoadDone = true
  if (productStore.products.length > 0) {
    search.value = productStore.listSearch
    activeFilter.value = productStore.listFilter
    page.value = productStore.listPage
    if (productStore.listSort) {
      currentSort.value = productStore.listSort
    }
    if (productStore.listCategoryFilter) {
      categoryFilter.value = productStore.listCategoryFilter
    }
    requestAnimationFrame(() => window.scrollTo(0, productStore.listScrollY))
  } else {
    loadProducts()
  }
})

onActivated(() => {
  if (!_initialLoadDone) {
    _initialLoadDone = true
    if (productStore.products.length > 0) {
      search.value = productStore.listSearch
      activeFilter.value = productStore.listFilter
      page.value = productStore.listPage
      if (productStore.listSort) {
        currentSort.value = productStore.listSort
      }
      if (productStore.listCategoryFilter) {
        categoryFilter.value = productStore.listCategoryFilter
      }
    } else {
      loadProducts()
      return
    }
  }
  requestAnimationFrame(() => window.scrollTo(0, productStore.listScrollY))
})

// Save scroll + filter state into store before navigating away
onBeforeRouteLeave(() => {
  productStore.listScrollY = window.scrollY
  productStore.listPage = page.value
  productStore.listSearch = search.value
  productStore.listFilter = activeFilter.value
  productStore.listSort = currentSort.value
  productStore.listCategoryFilter = categoryFilter.value === 'all' ? null : categoryFilter.value
})
</script>

<template>
  <div class="flex flex-col w-full">
    <!-- Flat Integrated Header + Underline Status Tabs (Linear / Polaris Style) -->
    <div class="border-b border-border pb-0">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3.5">
        <div>
          <div class="flex items-center gap-2.5 flex-wrap">
            <h1 class="text-xl font-display font-bold text-foreground tracking-[-0.025em]">Products</h1>
            <span class="text-xs text-muted-foreground tabular-nums">
              {{ totalProductsCount }} total · {{ activeProductsCount }} active · {{ totalVariantsCount }} SKUs
            </span>
          </div>
          <p class="text-muted-foreground text-xs mt-0.5">
            Catalog items, factory barcodes, stock levels, and pricing.
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <Button
            v-if="canExportProducts"
            id="btn-export-products"
            variant="secondary"
            size="sm"
            class="gap-1.5"
            :disabled="Boolean(exportingScope)"
            @click="isExportDialogOpen = true"
          >
            <Download :size="14" />
            <span>Export</span>
          </Button>

          <Button
            id="btn-refresh-products"
            variant="secondary"
            size="sm"
            class="gap-1.5"
            :disabled="productStore.loading"
            @click="onRefresh"
          >
            <RefreshCw :size="14" :class="{ 'animate-spin': productStore.loading }" />
            <span>Refresh</span>
          </Button>

          <RouterLink v-if="canCreateProduct" to="/products/create">
            <Button variant="primary" size="sm" class="gap-1.5">
              <Plus :size="14" />
              <span>New Product</span>
            </Button>
          </RouterLink>
        </div>
      </div>

      <!-- Underline Status Tabs -->
      <div class="flex items-center justify-between gap-4 -mb-px">
        <div class="flex items-center gap-5 overflow-x-auto no-scrollbar">
          <button
            v-for="filter in [
              { label: 'Active', val: 'active' },
              { label: 'Inactive', val: 'inactive' },
              { label: 'All Products', val: 'all' }
            ]"
            :key="filter.val"
            type="button"
            class="pb-2.5 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer"
            :class="activeFilter === filter.val ? 'border-primary text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground font-medium'"
            @click="onFilterChange(filter.val)"
          >
            {{ filter.label }}
          </button>
        </div>

        <!-- View Switcher sitting flush right -->
        <div class="hidden sm:inline-flex items-center gap-0.5 pb-1.5">
          <button
            class="h-7 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer"
            :class="viewMode === 'table' ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'"
            @click="viewMode = 'table'"
            title="Table View"
          >
            <List :size="13" />
            <span>Table</span>
          </button>
          <button
            class="h-7 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer"
            :class="viewMode === 'grid' ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'"
            @click="viewMode = 'grid'"
            title="Cards View"
          >
            <LayoutGrid :size="13" />
            <span>Cards</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Borderless Inline Filter Toolbar -->
    <div class="py-3 border-b border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
      <div class="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
        <div class="w-full sm:w-72">
          <Input
            id="product-search-input"
            v-model="search"
            type="text"
            placeholder="Search name, barcode, or SKU…"
            class="h-8 text-xs"
            @input="onSearchInput"
          >
            <template #prefix>
              <Search :size="14" />
            </template>
          </Input>
        </div>

        <div v-if="categories.length > 0" class="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            @click="categoryFilter = 'all'; onFilterChange(activeFilter)"
            :class="[
              'h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              categoryFilter === 'all'
                ? 'bg-cta-muted text-primary font-semibold'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            ]"
          >
            All Categories
          </button>
          <button
            v-for="cat in categories"
            :key="cat.id"
            type="button"
            @click="categoryFilter = cat.id; onFilterChange(activeFilter)"
            :class="[
              'h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              categoryFilter === cat.id
                ? 'bg-cta-muted text-primary font-semibold'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            ]"
          >
            {{ cat.name }}
          </button>
        </div>
      </div>

      <SelectField
        id="product-sort-select"
        v-model="currentSort"
        :options="sortOptions"
        placeholder="Sort By"
        class="h-8 w-44 text-xs shrink-0"
        @change="onSortChange"
      />
    </div>

    <!-- Error Alert -->
    <Alert v-if="productStore.error" variant="error" class="mt-3 flex items-center justify-between">
      <div class="flex items-center gap-2">
        <AlertCircle :size="16" />
        <span>{{ productStore.error }}</span>
      </div>
      <Button variant="ghost" size="sm" @click="onRefresh">Retry</Button>
    </Alert>

    <!-- Full-Bleed Hairline Content Area (No Nested Box Wrapper!) -->
    <div class="overflow-hidden">
      <!-- Loading Skeleton (only on initial load when empty) -->
      <div v-if="productStore.loading && productStore.products.length === 0" class="p-6 space-y-3">
        <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
      </div>

      <!-- Empty State -->
      <EmptyState
        v-else-if="productStore.products.length === 0"
        :icon="Package"
        title="No products found"
        description="No products match your current search query or filter criteria. Try adjusting your search or add a new product line."
      >
        <template #action>
          <RouterLink v-if="canCreateProduct" to="/products/create">
            <Button variant="primary" size="sm" class="gap-1.5">
              <Plus :size="15" />
              <span>Create First Product</span>
            </Button>
          </RouterLink>
        </template>
      </EmptyState>

      <!-- Table View (Compact for 1280px laptop screens) -->
      <div v-else-if="viewMode === 'table'" class="overflow-x-auto">
        <table class="w-full text-xs text-left">
          <thead class="bg-surface-subtle text-muted-foreground text-xs font-semibold border-b border-border sticky top-0 z-10">
            <tr>
              <th class="px-3 py-2.5 w-12"></th>
              <th class="px-3 py-2.5">Product</th>
              <th class="px-3 py-2.5 w-32">Barcode</th>
              <th class="px-3 py-2.5 w-24">Variants</th>
              <th class="px-3 py-2.5 w-28">Stock</th>
              <th v-if="canViewCosts" class="px-3 py-2.5 text-right w-24 tabular-nums">Cost</th>
              <th class="px-3 py-2.5 text-right w-32 tabular-nums">{{ canViewCosts ? 'Price / Margin' : 'Price' }}</th>
              <th class="px-3 py-2.5 text-center w-16">Active</th>
              <th class="px-3 py-2.5 text-right w-28">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/70">
            <tr
              v-for="p in displayedProducts"
              :key="p.id"
              class="hover:bg-surface-subtle/50 transition-colors cursor-pointer"
              @click="openProductDetails(p)"
            >
              <td class="px-3 py-2.5">
                <div class="w-10 h-10 rounded-lg bg-surface-subtle border border-border flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                  <img
                    v-if="p.image_url"
                    :src="p.image_url"
                    :alt="p.name"
                    class="w-full h-full object-cover"
                    @error="($event.target as HTMLElement).style.display='none'"
                  />
                  <Package v-else :size="18" class="text-primary/50" />
                </div>
              </td>

              <td class="px-3 py-2.5">
                <div class="font-bold text-xs text-foreground hover:text-primary transition-colors cursor-pointer">
                  {{ p.name }}
                </div>
                <div v-if="p.category" class="mt-1">
                  <Badge variant="primary" class="text-xs font-semibold">
                    {{ p.category.name }}
                  </Badge>
                </div>
              </td>

              <td class="px-3 py-2.5 font-mono text-xs" @click.stop>
                <button
                  v-if="p.barcode || (p as any).sku"
                  type="button"
                  @click="copyToClipboard(p.barcode || (p as any).sku, 'Barcode')"
                  class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-subtle border border-border text-foreground hover:border-cta transition-colors cursor-pointer group"
                  title="Click to copy barcode"
                >
                  <span>{{ p.barcode || (p as any).sku }}</span>
                  <Copy :size="12" class="text-muted-foreground opacity-60 group-hover:opacity-100" />
                </button>
                <span v-else class="text-muted-foreground">—</span>
              </td>

              <td class="px-3 py-2.5">
                <Badge variant="info" class="font-mono text-xs font-semibold">
                  {{ p.variants ? p.variants.length : 0 }} variants
                </Badge>
              </td>

              <td class="px-3 py-2.5 font-mono text-xs tabular-nums">
                <div class="flex items-center gap-1.5 whitespace-nowrap">
                  <Badge
                    v-if="totalStock(p) > 0"
                    :variant="totalStock(p) <= 5 ? 'warning' : 'neutral'"
                    class="font-mono font-bold text-xs px-2 py-0.5"
                  >
                    {{ totalStock(p) }} units
                  </Badge>
                  <Badge
                    v-else
                    variant="error"
                    class="font-mono font-bold text-xs px-2 py-0.5"
                  >
                    Out of stock
                  </Badge>
                </div>
              </td>

              <td v-if="canViewCosts" class="px-3 py-2.5 text-right font-mono text-xs text-muted-foreground font-medium tabular-nums whitespace-nowrap">
                {{ fmtMoney(p.purchase_price) }}
              </td>

              <td class="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                <div class="flex flex-col items-end">
                  <span class="font-mono text-xs font-bold text-primary">
                    {{ fmtMoney(p.selling_price) }}
                  </span>
                  <Badge
                    v-if="canViewCosts && calcMargin(p.selling_price, p.purchase_price) !== null"
                    :variant="(calcMargin(p.selling_price, p.purchase_price) ?? 0) > 20 ? 'success' : 'warning'"
                    class="text-xs font-mono font-semibold mt-1"
                  >
                    {{ (calcMargin(p.selling_price, p.purchase_price) ?? 0) > 0 ? `+${calcMargin(p.selling_price, p.purchase_price)}%` : `${calcMargin(p.selling_price, p.purchase_price)}%` }} Margin
                  </Badge>
                </div>
              </td>

              <td class="px-3 py-2.5 text-center" @click.stop>
                <Switch
                  :checked="p.is_active"
                  :disabled="!canUpdateProduct || productStore.mutating"
                  @update:checked="(checked) => handleToggleStatus(p, checked)"
                />
              </td>

              <td class="px-3 py-2.5 text-right whitespace-nowrap" @click.stop>
                <div class="flex items-center justify-end gap-1.5">
                  <Button
                    v-if="canAdjustStock"
                    variant="ghost"
                    size="sm"
                    class="h-7.5 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground hover:bg-surface-subtle font-semibold"
                    title="Quick Stock Adjustment"
                    @click="openStockAdjust(p)"
                  >
                    <SlidersHorizontal :size="13" />
                    <span>Adjust</span>
                  </Button>
                  <Button
                    v-if="canUpdateProduct"
                    :id="`btn-edit-product-${p.id}`"
                    variant="ghost"
                    size="sm"
                    class="h-7.5 px-2 text-xs gap-1 text-muted-foreground hover:text-primary hover:bg-surface-subtle font-semibold"
                    @click="router.push(`/products/${p.id}/edit`)"
                  >
                    <Edit2 :size="13" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    v-if="canDeleteProduct"
                    :id="`btn-delete-product-${p.id}`"
                    variant="ghost"
                    size="sm"
                    class="h-7.5 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    @click="confirmDelete(p)"
                  >
                    <Trash2 :size="14" />
                  </Button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Cards Grid View -->
      <div v-else class="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div
          v-for="p in displayedProducts"
          :key="p.id"
          class="rounded-xl border border-border bg-surface p-4 flex flex-col justify-between gap-3 hover:shadow-xs hover:border-border-strong transition-all cursor-pointer"
          @click="openProductDetails(p)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="w-12 h-12 rounded-xl bg-surface-subtle border border-border flex items-center justify-center overflow-hidden flex-shrink-0">
              <img
                v-if="p.image_url"
                :src="p.image_url"
                :alt="p.name"
                class="w-full h-full object-cover"
                @error="($event.target as HTMLElement).style.display='none'"
              />
              <Package v-else :size="22" class="text-muted-foreground/60" />
            </div>

            <div class="flex flex-col items-end gap-1">
              <Badge :variant="p.is_active ? 'success' : 'neutral'" class="text-xs px-2 py-0.5">
                {{ p.is_active ? 'Active' : 'Inactive' }}
              </Badge>
              <Badge variant="info" class="text-xs font-mono px-1.5 py-0">
                {{ p.variants ? p.variants.length : 0 }} variants
              </Badge>
            </div>
          </div>

          <div>
            <h3 class="font-semibold text-sm text-foreground line-clamp-1 hover:text-primary cursor-pointer">
              {{ p.name }}
            </h3>
            <div v-if="p.barcode || (p as any).sku" class="text-xs font-mono text-muted-foreground mt-0.5" @click.stop>
              <button
                type="button"
                @click="copyToClipboard(p.barcode || (p as any).sku, 'Barcode')"
                class="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer group"
              >
                <span>Barcode: {{ p.barcode || (p as any).sku }}</span>
                <Copy :size="10" class="opacity-60 group-hover:opacity-100" />
              </button>
            </div>
            <div class="text-xs mt-1" :class="getStockClass(totalStock(p))">
              <span v-if="totalStock(p) > 0">{{ totalStock(p) }} units in stock</span>
              <span v-else>Out of stock</span>
            </div>
          </div>

          <div class="flex items-center justify-between pt-2 border-t border-border/60">
            <div>
              <span class="text-xs text-muted-foreground block font-medium">Selling Price</span>
              <div class="flex items-baseline gap-1.5">
                <span class="font-mono font-bold text-base text-primary tabular-nums">
                  {{ fmtMoney(p.selling_price) }}
                </span>
                <span
                  v-if="canViewCosts && calcMargin(p.selling_price, p.purchase_price) !== null"
                  class="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums"
                >
                  {{ (calcMargin(p.selling_price, p.purchase_price) ?? 0) > 0 ? `+${calcMargin(p.selling_price, p.purchase_price)}%` : `${calcMargin(p.selling_price, p.purchase_price)}%` }}
                </span>
              </div>
            </div>
            <div v-if="canViewCosts" class="text-right">
              <span class="text-xs text-muted-foreground block font-medium">Cost</span>
              <span class="font-mono text-xs text-muted-foreground tabular-nums">
                {{ fmtMoney(p.purchase_price) }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-border/60" @click.stop>
            <Button
              v-if="canAdjustStock"
              variant="outline"
              size="sm"
              class="h-7 px-2 text-xs gap-1"
              @click="openStockAdjust(p)"
            >
              <SlidersHorizontal :size="12" />
              <span>Adjust</span>
            </Button>
            <Button
              v-if="canUpdateProduct"
              variant="outline"
              size="sm"
              class="h-7 px-2.5 text-xs gap-1"
              @click="router.push(`/products/${p.id}/edit`)"
            >
              <Edit2 :size="12" />
              <span>Edit</span>
            </Button>
            <Button
              v-if="canDeleteProduct"
              variant="ghost"
              size="sm"
              class="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
              @click="confirmDelete(p)"
            >
              <Trash2 :size="13" />
            </Button>
          </div>
        </div>
      </div>

      <!-- Infinite Scroll & Load More Trigger -->
      <LoadMoreTrigger
        :loading="productStore.loadingMore"
        :has-more="Boolean(productStore.meta && page < productStore.meta.last_page)"
        :total-loaded="productStore.products.length"
        :total="productStore.meta?.total ?? null"
        :error="productStore.error"
        @load-more="handleLoadMore"
        @retry="loadProducts(page > 1)"
      />
    </div>

    <!-- Product Details Slide-Over Sheet -->
    <Dialog :open="isDetailSheetOpen" @update:open="(val) => { isDetailSheetOpen = val }">
      <SheetContent class="sm:max-w-lg p-0">
        <template v-if="viewingProduct">
          <!-- Sheet Header -->
          <div class="px-5 py-4 border-b border-border flex items-start gap-3.5 pr-12">
            <div class="w-14 h-14 rounded-xl bg-surface-subtle border border-border flex items-center justify-center overflow-hidden shrink-0">
              <img
                v-if="viewingProduct.image_url"
                :src="viewingProduct.image_url"
                :alt="viewingProduct.name"
                class="w-full h-full object-cover"
                @error="($event.target as HTMLElement).style.display='none'"
              />
              <Package v-else :size="24" class="text-primary/50" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <DialogTitle class="text-base font-display font-bold text-foreground truncate">
                  {{ viewingProduct.name }}
                </DialogTitle>
                <span
                  class="inline-flex items-center gap-1.5 text-xs font-medium"
                  :class="viewingProduct.is_active ? 'text-success-text' : 'text-muted-foreground'"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    :class="viewingProduct.is_active ? 'bg-success' : 'bg-muted-foreground'"
                  />
                  {{ viewingProduct.is_active ? 'Active' : 'Inactive' }}
                </span>
              </div>
              <div class="flex items-center gap-2 mt-1 flex-wrap">
                <Badge v-if="viewingProduct.category" variant="primary" class="text-xs">
                  {{ viewingProduct.category.name }}
                </Badge>
                <button
                  v-if="viewingProduct.barcode || (viewingProduct as any).sku"
                  type="button"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-subtle border border-border font-mono text-xs text-foreground hover:border-cta cursor-pointer"
                  @click="copyToClipboard(viewingProduct.barcode || (viewingProduct as any).sku, 'Barcode')"
                >
                  <span>{{ viewingProduct.barcode || (viewingProduct as any).sku }}</span>
                  <Copy :size="11" class="text-muted-foreground" />
                </button>
              </div>
            </div>
          </div>

          <!-- Sheet Body -->
          <div class="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            <!-- Summary KPI Strip -->
            <div class="grid grid-cols-2 sm:grid-cols-3 border border-border rounded-[10px] overflow-hidden bg-background/40">
              <div class="px-3.5 py-2.5 border-b sm:border-b-0 border-r border-border">
                <div class="text-xs text-muted-foreground">Selling Price</div>
                <div class="text-base font-bold font-mono text-primary tabular-nums mt-0.5">
                  {{ fmtMoney(viewingProduct.selling_price) }}
                </div>
              </div>
              <div v-if="canViewCosts" class="px-3.5 py-2.5 border-b sm:border-b-0 sm:border-r border-border">
                <div class="text-xs text-muted-foreground">Cost / Margin</div>
                <div class="text-sm font-bold font-mono text-foreground tabular-nums mt-0.5">
                  {{ fmtMoney(viewingProduct.purchase_price) }}
                  <span
                    v-if="calcMargin(viewingProduct.selling_price, viewingProduct.purchase_price) !== null"
                    class="text-xs text-success-text ml-1"
                  >
                    {{ (calcMargin(viewingProduct.selling_price, viewingProduct.purchase_price) ?? 0) > 0 ? `+${calcMargin(viewingProduct.selling_price, viewingProduct.purchase_price)}%` : `${calcMargin(viewingProduct.selling_price, viewingProduct.purchase_price)}%` }}
                  </span>
                </div>
              </div>
              <div class="px-3.5 py-2.5" :class="!canViewCosts ? 'col-span-1 sm:col-span-2' : 'col-span-2 sm:col-span-1'">
                <div class="text-xs text-muted-foreground">Total Stock</div>
                <div class="text-base font-bold font-mono tabular-nums mt-0.5" :class="getStockClass(totalStock(viewingProduct))">
                  {{ totalStock(viewingProduct) }} units
                </div>
              </div>
            </div>

            <!-- Description / Notes -->
            <div v-if="viewingProduct.description" class="space-y-1">
              <h4 class="text-xs font-semibold text-muted-foreground">Description</h4>
              <p class="text-[13px] text-foreground leading-relaxed whitespace-pre-line">
                {{ viewingProduct.description }}
              </p>
            </div>

            <!-- Non-stock Product Options -->
            <div v-if="viewingCustomOptions.length > 0" class="space-y-2">
              <h4 class="text-xs font-semibold text-muted-foreground">Product Options</h4>
              <div class="space-y-2">
                <div v-for="opt in viewingCustomOptions" :key="opt.name" class="rounded-lg border border-border bg-background/50 p-2.5">
                  <div class="text-xs font-semibold text-foreground mb-1.5">{{ opt.name }}</div>
                  <div class="flex flex-wrap gap-1.5">
                    <span
                      v-for="val in opt.values"
                      :key="val"
                      class="px-2 py-0.5 rounded-md bg-cta-muted text-primary text-xs font-medium"
                    >
                      {{ val }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Variants / Sizes Table (Naturally Sorted S -> 5XL) -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <h4 class="text-xs font-semibold text-muted-foreground">
                  Variants &amp; Sizes ({{ viewingVariants.length }})
                </h4>
                <span class="text-xs text-muted-foreground">Reorder level: {{ (viewingProduct as any).default_reorder_level ?? 5 }}</span>
              </div>

              <div v-if="viewingVariants.length === 0" class="text-xs text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                No variants found.
              </div>

              <div v-else class="border border-border rounded-lg overflow-hidden">
                <table class="w-full text-xs text-left border-collapse">
                  <thead class="bg-surface-subtle border-b border-border text-muted-foreground">
                    <tr>
                      <th class="px-3 py-2">Size / SKU</th>
                      <th class="px-3 py-2">Barcode</th>
                      <th class="px-3 py-2 text-right">Stock</th>
                      <th class="px-3 py-2 text-right">Price</th>
                      <th v-if="canAdjustStock" class="px-2 py-2 text-right w-16"></th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border/70">
                    <tr v-for="v in viewingVariants" :key="v.id">
                      <td class="px-3 py-2">
                        <div class="font-semibold text-foreground">{{ variantLabel(v) }}</div>
                        <div class="font-mono text-muted-foreground">{{ v.sku }}</div>
                      </td>
                      <td class="px-3 py-2 font-mono text-muted-foreground">
                        <button
                          v-if="v.barcode"
                          type="button"
                          class="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                          @click="copyToClipboard(v.barcode, 'Barcode')"
                        >
                          <span>{{ v.barcode }}</span>
                          <Copy :size="10" />
                        </button>
                        <span v-else>—</span>
                      </td>
                      <td class="px-3 py-2 text-right font-mono tabular-nums" :class="getStockClass(v.quantity_on_hand || 0, v.reorder_level ?? 5)">
                        {{ v.quantity_on_hand ?? 0 }}
                      </td>
                      <td class="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                        {{ fmtMoney(v.selling_price ?? viewingProduct.selling_price) }}
                      </td>
                      <td v-if="canAdjustStock" class="px-2 py-2 text-right">
                        <Button
                          variant="link"
                          size="sm"
                          class="h-6 px-1.5 text-xs"
                          @click="adjustFromDetails(v)"
                        >
                          Adjust
                        </Button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- Sheet Footer Actions -->
          <div class="px-5 py-3.5 border-t border-border bg-card flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" @click="isDetailSheetOpen = false">
              Close
            </Button>
            <Button
              v-if="canAdjustStock"
              variant="secondary"
              size="sm"
              class="gap-1.5"
              @click="adjustFromDetails()"
            >
              <SlidersHorizontal :size="13" />
              <span>Adjust Stock</span>
            </Button>
            <Button
              v-if="canUpdateProduct"
              id="btn-detail-edit-product"
              variant="primary"
              size="sm"
              class="gap-1.5"
              @click="editFromDetails"
            >
              <Edit2 :size="13" />
              <span>Edit Product</span>
            </Button>
          </div>
        </template>
      </SheetContent>
    </Dialog>

    <!-- Radix Delete Confirmation Dialog -->
    <Dialog :open="isDeleteDialogOpen" @update:open="(val) => { isDeleteDialogOpen = val; if (!val) cancelDelete(); }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle class="text-destructive font-display">Confirm Product Deletion</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete product <strong>"{{ deletingProduct?.name }}"</strong>?
            This will soft-delete the master line and remove associated SKU variant combinations from active POS registers.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2 sm:gap-0 mt-4">
          <Button variant="outline" :disabled="deleteLoading" @click="cancelDelete">
            Cancel
          </Button>
          <Button
            id="btn-confirm-delete-product"
            variant="destructive"
            :disabled="deleteLoading"
            @click="executeDelete"
          >
            <span v-if="deleteLoading" class="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin mr-1.5" />
            <span>{{ deleteLoading ? 'Deleting…' : 'Delete Product' }}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Product Export Dialog (Admin & Super Admin Only) -->
    <Dialog :open="isExportDialogOpen" @update:open="(val) => { if (!exportingScope) isExportDialogOpen = val }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle class="font-display flex items-center gap-2">
            <FileSpreadsheet :size="18" class="text-primary" />
            <span>Export Products (.xlsx)</span>
          </DialogTitle>
          <DialogDescription>
            Downloads an Excel workbook with one row per variant/SKU, formatted to match your Import template.
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-col gap-2.5 py-2">
          <button
            id="btn-export-filtered"
            type="button"
            class="w-full rounded-lg border border-border bg-card hover:bg-surface-subtle hover:border-border-strong p-3.5 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            :disabled="Boolean(exportingScope)"
            @click="handleExport('filtered')"
          >
            <div class="min-w-0">
              <div class="text-sm font-semibold text-foreground">Current Filters</div>
              <div class="text-xs text-muted-foreground mt-0.5 truncate">
                {{ currentFilterSummary }}
              </div>
            </div>
            <span
              v-if="exportingScope === 'filtered'"
              class="inline-block w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0"
            />
            <Download v-else :size="16" class="text-primary shrink-0" />
          </button>

          <button
            id="btn-export-all"
            type="button"
            class="w-full rounded-lg border border-border bg-card hover:bg-surface-subtle hover:border-border-strong p-3.5 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            :disabled="Boolean(exportingScope)"
            @click="handleExport('all')"
          >
            <div class="min-w-0">
              <div class="text-sm font-semibold text-foreground">All Products</div>
              <div class="text-xs text-muted-foreground mt-0.5">
                Every active &amp; inactive product ({{ totalProductsCount }} total)
              </div>
            </div>
            <span
              v-if="exportingScope === 'all'"
              class="inline-block w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0"
            />
            <Download v-else :size="16" class="text-primary shrink-0" />
          </button>
        </div>

        <DialogFooter class="mt-2">
          <Button variant="outline" :disabled="Boolean(exportingScope)" @click="isExportDialogOpen = false">
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Quick Stock Adjustment Modal -->
    <StockAdjustmentModal
      v-model:open="showAdjustmentModal"
      :variant="selectedAdjustmentVariant"
      :variants="selectedAdjustmentVariants"
      :product-name="selectedAdjustmentProductName"
      @success="() => onRefresh()"
    />
  </div>
</template>
