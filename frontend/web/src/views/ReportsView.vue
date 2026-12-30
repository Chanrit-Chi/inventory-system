<script setup lang="ts">
import { onMounted, ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useReportStore, type ProductAnalyticsRow, type ProductAnalyticsVariant } from '@/stores/reportStore'
import { useRestockStore } from '@/stores/restockStore'
import { useAuthStore } from '@/stores/authStore'
import { usePermissions } from '@/composables/usePermissions'
import { useToast } from '@/composables/useToast'
import {
  BarChart3,
  Users,
  Package,
  Download,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Receipt,
  RefreshCw,
  CreditCard,
  Wallet,
  Building2,
  Layers,
  Archive,
  Flame,
  ArrowDownToLine,
  Search,
} from 'lucide-vue-next'
import {
  Button,
  Badge,
  Input,
  StatCard,
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  EmptyState,
  Skeleton,
  DatePicker,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const store = useReportStore()
const restockStore = useRestockStore()
const authStore = useAuthStore()
const { can } = usePermissions()

const canSeeProductAnalytics = computed(() => {
  const role = (authStore.user?.role || '').toUpperCase()
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || can('reports:products')
})

const activeTab = ref<'sales' | 'staff' | 'inventory' | 'top-selling' | 'restock'>('sales')
const topViewMode = ref<'top' | 'trending'>('top')
const topSort = ref<'units' | 'revenue' | 'profit'>('units')
const restockFilter = ref<'all' | 'restock_now' | 'plan_ahead' | 'slow_overstock'>('restock_now')
const restockSearch = ref('')
const velocityDays = ref<string>('30')
const leadDays = ref<string>('7')
const coverDays = ref<string>('30')
const selectedDetailProduct = ref<ProductAnalyticsRow | null>(null)
const detailDialogOpen = ref(false)
const selectedPeriod = ref<'today' | '7d' | '30d' | '90d' | 'year' | 'custom'>('30d')

const filters = ref({
  from: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  to: new Date().toISOString().slice(0, 10),
})

const hoveredBar = ref<{ label: string; val: number } | null>(null)

const sales = computed(() => store.salesReport)
const staff = computed(() => store.staffReport)
const inventory = computed(() => store.inventoryReport)
const productsReport = computed(() => store.productReport)

const maxSizeDemandUnits = computed(() => {
  const list = productsReport.value?.size_demand || []
  const max = Math.max(0, ...list.map(s => s.units))
  return max > 0 ? max : 1
})

const sortedTopSelling = computed<ProductAnalyticsRow[]>(() => {
  const list = [...(productsReport.value?.top_selling || [])]
  if (topSort.value === 'revenue') {
    return list.sort((a, b) => b.revenue - a.revenue)
  }
  if (topSort.value === 'profit') {
    return list.sort((a, b) => b.gross_profit - a.gross_profit)
  }
  return list.sort((a, b) => b.units_sold - a.units_sold || b.revenue - a.revenue)
})

const filteredRestockRows = computed<ProductAnalyticsRow[]>(() => {
  const list = productsReport.value?.restock_planner || []
  const q = restockSearch.value.trim().toLowerCase()
  return list.filter(row => {
    if (restockFilter.value !== 'all' && row.restock_priority !== restockFilter.value) {
      return false
    }
    if (!q) return true
    return (
      row.name.toLowerCase().includes(q) ||
      (row.barcode || '').toLowerCase().includes(q) ||
      row.variants.some(v => (v.sku || '').toLowerCase().includes(q) || (v.barcode || '').toLowerCase().includes(q))
    )
  })
})

function openProductDetail(row: ProductAnalyticsRow) {
  selectedDetailProduct.value = row
  detailDialogOpen.value = true
}

function sendVariantToRestock(product: ProductAnalyticsRow, variant: ProductAnalyticsVariant) {
  const qty = Math.max(1, variant.suggested_qty || 1)
  restockStore.addItem({
    variant_id: variant.variant_id,
    product_id: product.product_id,
    parent_name: product.name,
    sku: variant.sku,
    product_name: `${product.name} (${variant.label})`,
    scanned_barcode: variant.barcode || null,
    unit_cost: variant.unit_cost,
    selling_price: variant.unit_price,
    current_stock: variant.on_hand,
    quantity: qty,
  })
  detailDialogOpen.value = false
  toast.success(`Added ${variant.sku} (+${qty}) to Restock Intake`)
  router.push('/restock')
}

function sendUrgentProductToRestock(product: ProductAnalyticsRow) {
  const suggested = product.variants.filter(v => v.suggested_qty > 0)
  const list = suggested.length > 0 ? suggested : product.variants.slice(0, 1)
  if (list.length === 0) {
    toast.info('No variants available to restock.')
    return
  }
  list.forEach(v => {
    restockStore.addItem({
      variant_id: v.variant_id,
      product_id: product.product_id,
      parent_name: product.name,
      sku: v.sku,
      product_name: product.variants.length > 1 ? `${product.name} (${v.label})` : product.name,
      scanned_barcode: v.barcode || null,
      unit_cost: v.unit_cost,
      selling_price: v.unit_price,
      current_stock: v.on_hand,
      quantity: Math.max(1, v.suggested_qty || 1),
    })
  })
  detailDialogOpen.value = false
  toast.success(`Queued ${list.length} size(s) for ${product.name}`)
  router.push('/restock')
}

function priorityLabel(p: string) {
  if (p === 'restock_now') return 'Restock Now'
  if (p === 'plan_ahead') return 'Plan Ahead'
  if (p === 'slow_overstock') return 'Slow / Overstock'
  return 'Healthy'
}

function priorityPillClass(p: string) {
  if (p === 'restock_now') return 'bg-error-bg text-error-text border border-error/25'
  if (p === 'plan_ahead') return 'bg-warning-bg text-warning-text border border-warning/25'
  if (p === 'slow_overstock') return 'bg-muted text-muted-foreground border border-border'
  return 'bg-success-bg text-success-text border border-success/25'
}

const maxChartValue = computed(() => {
  if (!sales.value?.chartBars?.length) return 100
  const max = Math.max(...sales.value.chartBars.map(b => b.val || 0))
  return max > 0 ? max : 100
})

function onPresetChange(val: string) {
  const period = val as 'today' | '7d' | '30d' | '90d' | 'year' | 'custom'
  selectedPeriod.value = period
  const now = new Date()
  if (period === 'today') {
    filters.value.from = now.toISOString().slice(0, 10)
    filters.value.to = now.toISOString().slice(0, 10)
  } else if (period === '7d') {
    const d = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000)
    filters.value.from = d.toISOString().slice(0, 10)
    filters.value.to = now.toISOString().slice(0, 10)
  } else if (period === '30d') {
    const d = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000)
    filters.value.from = d.toISOString().slice(0, 10)
    filters.value.to = now.toISOString().slice(0, 10)
  } else if (period === '90d') {
    const d = new Date(now.getTime() - 89 * 24 * 60 * 60 * 1000)
    filters.value.from = d.toISOString().slice(0, 10)
    filters.value.to = now.toISOString().slice(0, 10)
  } else if (period === 'year') {
    const d = new Date(now.getFullYear(), 0, 1)
    filters.value.from = d.toISOString().slice(0, 10)
    filters.value.to = now.toISOString().slice(0, 10)
  }
}

function onCustomDateEdited() {
  selectedPeriod.value = 'custom'
}

function sanitizeDays(raw: string, fallback: number, min: number, max: number): number {
  const n = parseInt(raw, 10)
  if (isNaN(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

async function loadSales() {
  try {
    const params: Record<string, unknown> = {
      period: 'custom',
      date_from: filters.value.from,
      date_to: filters.value.to,
    }
    await store.fetchSalesAnalytics(params)
  } catch (err) {
    const e = err as { message?: string }
    toast.error(e.message || 'Failed to load sales analytics')
  }
}

async function loadStaff() {
  try {
    const params: Record<string, unknown> = {
      period: 'custom',
      date_from: filters.value.from,
      date_to: filters.value.to,
    }
    await store.fetchStaffPerformance(params)
  } catch (err) {
    const e = err as { message?: string }
    toast.error(e.message || 'Failed to load staff performance')
  }
}

async function loadInventory() {
  try {
    if (typeof store.fetchInventoryAnalytics !== 'function') {
      console.warn('[ReportsView] fetchInventoryAnalytics not available yet')
      return
    }
    await store.fetchInventoryAnalytics()
  } catch (err) {
    const e = err as { message?: string }
    toast.error(e.message || 'Failed to load inventory valuation')
  }
}

async function loadProducts() {
  if (!canSeeProductAnalytics.value) return
  try {
    const vDays = sanitizeDays(velocityDays.value, 30, 1, 180)
    const lDays = sanitizeDays(leadDays.value, 7, 1, 90)
    const cDays = sanitizeDays(coverDays.value, 30, 7, 180)
    velocityDays.value = String(vDays)
    leadDays.value = String(lDays)
    coverDays.value = String(cDays)

    await store.fetchProductAnalytics({
      period: selectedPeriod.value,
      date_from: filters.value.from,
      date_to: filters.value.to,
      velocity_days: vDays,
      lead_days: lDays,
      cover_days: cDays,
    })
  } catch (err) {
    const e = err as { message?: string }
    toast.error(e.message || 'Failed to load product analytics')
  }
}

async function refreshAll() {
  const jobs = [loadSales(), loadStaff(), loadInventory()]
  if (canSeeProductAnalytics.value) {
    jobs.push(loadProducts())
  }
  await Promise.allSettled(jobs)
}

function switchTab(tab: typeof activeTab.value) {
  if ((tab === 'top-selling' || tab === 'restock') && !canSeeProductAnalytics.value) return
  activeTab.value = tab
  if (tab === 'sales' && !sales.value) loadSales()
  else if (tab === 'staff' && !staff.value.length) loadStaff()
  else if (tab === 'inventory' && !inventory.value) loadInventory()
  else if ((tab === 'top-selling' || tab === 'restock') && !productsReport.value) loadProducts()
}

function formatMoney(n: number | string | undefined | null) {
  const val = typeof n === 'string' ? parseFloat(n) : (n || 0)
  return isNaN(val) ? '$0.00' : `$${val.toFixed(2)}`
}

function downloadCSV(filename: string, rows: (string | number)[][]) {
  const csvContent = rows
    .map(row =>
      row
        .map(field => {
          const str = String(field ?? '')
          if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`
          }
          return str
        })
        .join(',')
    )
    .join('\r\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function exportCSV(kind: string) {
  const todayStr = new Date().toISOString().slice(0, 10)
  if (kind === 'sales') {
    if (!sales.value) {
      toast.error('No sales data available to export.')
      return
    }
    const rows: (string | number)[][] = [
      ['KC Shop Sales & Revenue Analytics Report'],
      ['Exported Date', todayStr],
      ['Period', selectedPeriod.value],
      ['Date Range', `${filters.value.from} to ${filters.value.to}`],
      [],
      ['--- KEY PERFORMANCE INDICATORS ---'],
      ['Total Revenue ($)', sales.value.total_revenue],
      ['Total Completed Orders', sales.value.total_orders],
      ['Average Ticket Size ($)', sales.value.avg_order_value],
      ['Total Tax Collected ($)', sales.value.total_tax ?? 0],
      ['Total Discounts ($)', sales.value.total_discounts ?? 0],
      ['Cost of Goods Sold (COGS) ($)', sales.value.cogs ?? 0],
      ['Gross Profit ($)', sales.value.gross_profit],
      ['Gross Margin (%)', `${sales.value.gross_margin_pct ?? 0}%`],
      ['Operational Expenses ($)', sales.value.total_expenses],
      ['Net Profit ($)', sales.value.net_profit],
      ['Net Margin (%)', `${sales.value.net_margin_pct ?? 0}%`],
      [],
      ['--- TOP SELLING PRODUCTS ---'],
      ['Rank', 'Product Name', 'Units Sold', 'Revenue ($)'],
    ]

    const products = sales.value.top_products || sales.value.topProducts || []
    products.forEach((p, i) => {
      rows.push([i + 1, p.name, p.quantity ?? p.sales ?? 0, p.revenue])
    })

    rows.push([])
    rows.push(['--- PAYMENT METHODS BREAKDOWN ---'])
    rows.push(['Payment Method', 'Transactions Count', 'Total Volume ($)', 'Share (%)'])
    const payments = sales.value.payment_breakdown || sales.value.paymentBreakdown || []
    payments.forEach(pay => {
      rows.push([pay.method, pay.count, pay.total, `${pay.percentage}%`])
    })

    downloadCSV(`sales-report-${todayStr}.csv`, rows)
    toast.success('Sales report exported to CSV successfully.')
  } else if (kind === 'staff') {
    if (!staff.value?.length) {
      toast.error('No staff performance data available to export.')
      return
    }
    const rows: (string | number)[][] = [
      ['KC Shop Staff Register Productivity Report'],
      ['Exported Date', todayStr],
      ['Date Range', `${filters.value.from} to ${filters.value.to}`],
      [],
      ['Rank', 'Staff Member', 'Role', 'Orders Processed', 'Total Sales Volume ($)', 'Units Sold', 'Average Basket ($)'],
    ]

    staff.value.forEach(s => {
      rows.push([
        s.rank ?? '',
        s.user_name || s.staff_name || 'Staff',
        s.staff_role || 'Cashier',
        s.total_orders,
        s.total_sales,
        s.units_sold,
        s.avg_order_value,
      ])
    })

    downloadCSV(`staff-performance-${todayStr}.csv`, rows)
    toast.success('Staff performance report exported to CSV.')
  } else if (kind === 'inventory') {
    if (!inventory.value) {
      toast.error('No inventory analytics data available to export.')
      return
    }
    const rows: (string | number)[][] = [
      ['KC Shop Inventory Valuation & Stock Health Report'],
      ['Exported Date', todayStr],
      [],
      ['--- ASSET VALUATION METRICS ---'],
      ['Total Tracked SKUs', inventory.value.total_skus],
      ['Total Units on Hand', inventory.value.total_units],
      ['Wholesale Cost Valuation ($)', inventory.value.cost_value],
      ['Estimated Retail Value ($)', inventory.value.retail_value],
      ['Unrealized Gross Margin ($)', inventory.value.potential_profit],
      ['Gross Profit Margin (%)', `${inventory.value.potential_margin_pct}%`],
      ['Healthy In-Stock SKUs', inventory.value.healthy_count],
      ['Low Stock Alert SKUs', inventory.value.low_stock_count],
      ['Depleted / Out-of-Stock SKUs', inventory.value.out_of_stock_count],
      [],
      ['--- CATEGORY VALUATION BREAKDOWN ---'],
      ['Category Name', 'Items Count', 'Total Units', 'Wholesale Cost ($)', 'Retail Value ($)'],
    ]

    inventory.value.categories_breakdown.forEach(cat => {
      rows.push([cat.category, cat.items_count, cat.total_units, cat.cost_value, cat.retail_value])
    })

    if (inventory.value.dead_stock_items?.length) {
      rows.push([])
      rows.push(['--- SLOW MOVING & DEAD STOCK (30+ DAYS NO SALES) ---'])
      rows.push(['SKU', 'Product Name', 'Category', 'Quantity on Hand', 'Tied-up Cost Capital ($)'])
      inventory.value.dead_stock_items.forEach(d => {
        rows.push([d.sku, d.name, d.category, d.quantity, d.cost_value])
      })
    }

    downloadCSV(`inventory-valuation-${todayStr}.csv`, rows)
    toast.success('Inventory valuation report exported to CSV.')
  }
}

onMounted(() => {
  const qTab = String(route.query.tab || '')
  const qSub = String(route.query.sub || '')
  if (qSub === 'trending' || qSub === 'top') {
    topViewMode.value = qSub
  }
  if ((qTab === 'restock' || (qTab === 'products' && qSub === 'restock')) && canSeeProductAnalytics.value) {
    activeTab.value = 'restock'
  } else if ((qTab === 'top-selling' || qTab === 'products') && canSeeProductAnalytics.value) {
    activeTab.value = 'top-selling'
  } else if (qTab === 'staff' || qTab === 'inventory' || qTab === 'sales') {
    activeTab.value = qTab
  }
  refreshAll()
})
</script>

<template>
  <div class="flex flex-col gap-6 max-w-7xl mx-auto w-full">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-3">
          <h1 class="text-2xl sm:text-3xl font-display font-bold text-foreground tracking-tight">Reports & Analytics</h1>
          <Badge variant="info" class="font-mono text-xs px-2.5 py-0.5">
            Business Intelligence
          </Badge>
        </div>
        <p class="text-xs text-muted-foreground mt-0.5">
          Omnichannel revenue performance, staff register productivity, and inventory turn analytics.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <Button variant="outline" size="sm" class="h-9 px-3 gap-1.5 text-xs shadow-2xs" @click="exportCSV(activeTab)">
          <Download :size="14" />
          <span>Export CSV</span>
        </Button>
      </div>
    </div>

    <!-- Unified Filter Bar (matching Google Sheets Apps Script layout) -->
    <div class="rounded-xl border border-border bg-card p-3.5 shadow-xs flex flex-wrap items-end gap-3">
      <div class="flex flex-col gap-1 min-w-[140px]">
        <label class="text-xs font-medium text-muted-foreground">Preset</label>
        <select
          :value="selectedPeriod"
          class="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 cursor-pointer"
          @change="onPresetChange(($event.target as HTMLSelectElement).value)"
        >
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
          <option value="year">This Year</option>
          <option value="custom">Custom Range</option>
        </select>
      </div>

      <div class="flex flex-col gap-1">
        <label class="text-xs font-medium text-muted-foreground">From</label>
        <DatePicker v-model="filters.from" placeholder="From date" class="h-9 w-36 bg-background text-xs" @update:model-value="onCustomDateEdited" />
      </div>

      <div class="flex flex-col gap-1">
        <label class="text-xs font-medium text-muted-foreground">To</label>
        <DatePicker v-model="filters.to" placeholder="To date" class="h-9 w-36 bg-background text-xs" @update:model-value="onCustomDateEdited" />
      </div>

      <template v-if="canSeeProductAnalytics">
        <div class="flex flex-col gap-1 w-28">
          <label class="text-xs font-medium text-muted-foreground">Velocity (Days)</label>
          <Input
            v-model="velocityDays"
            type="text"
            inputmode="numeric"
            class="h-9 bg-background text-xs font-mono text-center"
            @keyup.enter="refreshAll"
          />
        </div>

        <div class="flex flex-col gap-1 w-28">
          <label class="text-xs font-medium text-muted-foreground">Lead Time (Days)</label>
          <Input
            v-model="leadDays"
            type="text"
            inputmode="numeric"
            class="h-9 bg-background text-xs font-mono text-center"
            @keyup.enter="refreshAll"
          />
        </div>

        <div class="flex flex-col gap-1 w-28">
          <label class="text-xs font-medium text-muted-foreground">Cover (Days)</label>
          <Input
            v-model="coverDays"
            type="text"
            inputmode="numeric"
            class="h-9 bg-background text-xs font-mono text-center"
            @keyup.enter="refreshAll"
          />
        </div>
      </template>

      <Button
        variant="primary"
        size="sm"
        class="h-9 px-5 text-xs font-semibold gap-1.5 cursor-pointer"
        :disabled="store.loading"
        @click="refreshAll"
      >
        <RefreshCw :size="13" :class="{ 'animate-spin': store.loading }" />
        <span>Apply</span>
      </Button>
    </div>

    <!-- Navigation Tabs -->
    <div class="flex border-b border-border gap-1 overflow-x-auto no-scrollbar">
      <button
        class="px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
        :class="activeTab === 'sales' ? 'border-cta text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="switchTab('sales')"
      >
        <BarChart3 :size="15" />
        <span>Sales & Revenue</span>
      </button>

      <button
        v-if="canSeeProductAnalytics"
        id="tab-top-selling-products"
        class="px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
        :class="activeTab === 'top-selling' ? 'border-cta text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="switchTab('top-selling')"
      >
        <TrendingUp :size="15" />
        <span>Top Selling Products</span>
      </button>

      <button
        v-if="canSeeProductAnalytics"
        id="tab-restock-planner"
        class="px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
        :class="activeTab === 'restock' ? 'border-cta text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="switchTab('restock')"
      >
        <Layers :size="15" />
        <span>Restock Planner</span>
        <span
          v-if="productsReport && productsReport.summary.restock_now_count > 0"
          class="px-1.5 py-0.5 rounded bg-error-bg text-error-text text-xs font-mono tabular-nums"
        >
          {{ productsReport.summary.restock_now_count }}
        </span>
      </button>

      <button
        class="px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
        :class="activeTab === 'staff' ? 'border-cta text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="switchTab('staff')"
      >
        <Users :size="15" />
        <span>Staff Performance</span>
      </button>

      <button
        class="px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
        :class="activeTab === 'inventory' ? 'border-cta text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="switchTab('inventory')"
      >
        <Package :size="15" />
        <span>Inventory Valuation</span>
      </button>
    </div>

    <!-- TAB 1: Sales & Revenue -->
    <div v-if="activeTab === 'sales'" class="space-y-6 min-h-[480px]">
      <div v-if="store.loading" class="p-6 space-y-3">
        <Skeleton v-for="i in 4" :key="i" class="h-12 w-full" />
      </div>

      <template v-else-if="sales">
        <!-- Sales KPI Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Gross Revenue"
            :value="formatMoney(sales.total_revenue)"
            :sub="`${sales.total_orders} completed orders`"
            :icon="DollarSign"
            icon-variant="success"
          />
          <StatCard
            label="Completed Orders"
            :value="sales.total_orders"
            sub="Registered transactions"
            :icon="ShoppingBag"
            icon-variant="primary"
          />
          <StatCard
            label="Avg Ticket Value"
            :value="formatMoney(sales.avg_order_value)"
            sub="Average receipt basket"
            :icon="TrendingUp"
            icon-variant="warning"
          />
          <StatCard
            label="Tax Collected"
            :value="formatMoney(sales.total_tax)"
            sub="VAT & sales taxes"
            :icon="Receipt"
            icon-variant="neutral"
          />
        </div>

        <!-- Interactive Revenue Trend Chart Card -->
        <div class="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-4">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 class="font-display font-bold text-sm text-foreground">Revenue Trend Over Time</h3>
              <p class="text-xs text-muted-foreground">Aggregated order volume across the selected time period.</p>
            </div>
            <Badge variant="neutral" class="font-mono text-xs">
              {{ sales.chartBars?.length ?? 0 }} Data Points
            </Badge>
          </div>

          <!-- SVG Interactive Bar Visualizer -->
          <div v-if="sales.chartBars?.length" class="space-y-2">
            <div class="relative h-48 sm:h-56 w-full flex items-end gap-1.5 sm:gap-3 pt-6 pb-2 border-b border-border/80 px-2 bg-surface-subtle/50 rounded-lg">
              <!-- Bar Columns -->
              <div
                v-for="(bar, idx) in sales.chartBars"
                :key="idx"
                class="flex-1 flex flex-col items-center h-full justify-end group relative cursor-pointer"
                @mouseenter="hoveredBar = bar"
                @mouseleave="hoveredBar = null"
              >
                <!-- Tooltip on hover -->
                <div
                  v-if="hoveredBar?.label === bar.label"
                  class="absolute -top-9 z-20 bg-foreground text-background text-xs font-mono py-1 px-2 rounded-md shadow-md whitespace-nowrap pointer-events-none"
                >
                  {{ bar.label }}: {{ formatMoney(bar.val) }}
                </div>

                <!-- Vertical Bar -->
                <div
                  class="w-full max-w-[36px] rounded-t-md transition-all duration-300 group-hover:brightness-95 group-hover:scale-y-105 origin-bottom"
                  :class="bar.val > 0 ? 'bg-cta' : 'bg-border h-1'"
                  :style="{
                    height: bar.val > 0 ? `${Math.max(8, (bar.val / maxChartValue) * 100)}%` : '4px'
                  }"
                />
              </div>
            </div>

            <!-- Horizontal Labels -->
            <div class="flex items-center justify-between text-xs sm:text-xs font-mono text-muted-foreground px-2">
              <span v-for="(bar, idx) in sales.chartBars" :key="idx" class="flex-1 text-center truncate px-0.5">
                {{ bar.label }}
              </span>
            </div>
          </div>

          <EmptyState
            v-else
            :icon="BarChart3"
            title="No trend data"
            description="No transaction records available for this selected date interval."
          />
        </div>

        <!-- Profit & Loss and Payment Distribution Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- Profit & Loss Summary Card -->
          <div class="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-4">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h3 class="font-display font-bold text-sm text-foreground">Profit &amp; Loss</h3>
                <p class="text-xs text-muted-foreground mt-0.5">Revenue minus COGS and operational expenses.</p>
              </div>
              <Badge
                :variant="(sales.net_margin_pct ?? 0) >= 0 ? 'success' : 'error'"
                class="text-xs font-semibold shrink-0 whitespace-nowrap"
              >
                {{ sales.net_margin_pct ?? 0 }}% Net Margin
              </Badge>
            </div>

            <div class="space-y-2.5 bg-surface-subtle/80 p-4 rounded-xl border border-border">
              <!-- Gross Revenue -->
              <div class="flex items-center justify-between gap-4 text-xs">
                <span class="text-muted-foreground font-medium min-w-0 truncate">Gross Revenue</span>
                <span class="font-mono font-bold text-foreground shrink-0">{{ formatMoney(sales.total_revenue) }}</span>
              </div>
              <!-- COGS -->
              <div class="flex items-center justify-between gap-4 text-xs">
                <span class="text-muted-foreground font-medium min-w-0 truncate">COGS</span>
                <span class="font-mono font-semibold text-rose-600 dark:text-rose-400 shrink-0">-{{ formatMoney(sales.cogs) }}</span>
              </div>
              <div class="h-px bg-border" />
              <!-- Gross Profit -->
              <div class="flex items-center justify-between gap-4 text-xs">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-bold text-foreground">Gross Profit</span>
                  <span class="text-xs text-muted-foreground shrink-0">({{ sales.gross_margin_pct ?? 0 }}%)</span>
                </div>
                <span class="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">{{ formatMoney(sales.gross_profit) }}</span>
              </div>
              <!-- Expenses -->
              <div class="flex items-center justify-between gap-4 text-xs">
                <span class="text-muted-foreground font-medium min-w-0 truncate">Operational Expenses</span>
                <span class="font-mono font-semibold text-rose-600 dark:text-rose-400 shrink-0">-{{ formatMoney(sales.total_expenses) }}</span>
              </div>
              <div class="h-px bg-border" />
              <!-- Net Profit -->
              <div class="flex items-center justify-between gap-4 pt-0.5">
                <span class="font-bold text-sm text-foreground">Net Profit</span>
                <span
                  class="font-mono font-extrabold text-base shrink-0"
                  :class="(sales.net_profit ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'"
                >
                  {{ formatMoney(sales.net_profit) }}
                </span>
              </div>
            </div>
          </div>

          <!-- Payment Methods Breakdown -->
          <div class="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center justify-between">
                <h3 class="font-display font-bold text-sm text-foreground">Payment Methods Breakdown</h3>
                <Badge variant="neutral" class="text-xs font-mono">
                  {{ sales.payment_breakdown?.length ?? 0 }} Methods
                </Badge>
              </div>
              <p class="text-xs text-muted-foreground mt-0.5">Distribution of collected payments by tender type.</p>
            </div>

            <div v-if="sales.payment_breakdown?.length" class="space-y-3">
              <div
                v-for="p in sales.payment_breakdown"
                :key="p.method"
                class="p-3 rounded-lg border border-border bg-card shadow-2xs flex items-center justify-between gap-3"
              >
                <div class="flex items-center gap-2.5">
                  <div class="w-8 h-8 rounded-lg bg-cta-muted border border-border-strong flex items-center justify-center text-primary">
                    <Wallet v-if="p.method.toLowerCase().includes('cash')" :size="16" />
                    <CreditCard v-else-if="p.method.toLowerCase().includes('card')" :size="16" />
                    <Building2 v-else :size="16" />
                  </div>
                  <div>
                    <div class="font-bold text-xs text-foreground">{{ p.method }}</div>
                    <div class="text-xs text-muted-foreground">{{ p.count }} transaction{{ p.count === 1 ? '' : 's' }}</div>
                  </div>
                </div>

                <div class="text-right">
                  <div class="font-mono font-bold text-xs text-foreground">{{ formatMoney(p.total) }}</div>
                  <div class="text-xs font-mono text-muted-foreground font-semibold">{{ p.percentage }}% share</div>
                </div>
              </div>
            </div>

            <EmptyState
              v-else
              :icon="Receipt"
              title="No payment records"
              description="No completed payment transactions recorded in this period."
            />
          </div>
        </div>

        <!-- Top Selling Products Leaderboard -->
        <div class="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
          <div class="p-4 border-b border-border bg-surface-subtle">
            <h3 class="font-display font-bold text-sm text-foreground">Top Selling Products Leaderboard</h3>
            <p class="text-xs text-muted-foreground">Ranked by overall sales revenue for the active date range.</p>
          </div>

          <EmptyState
            v-if="!sales.top_products?.length"
            :icon="Package"
            title="No product sales recorded"
            description="No product sales records found in this selected date range."
          />

          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow class="bg-surface-subtle text-muted-foreground border-b border-border">
                  <TableHead class="w-12 text-center">Rank</TableHead>
                  <TableHead>Product Name</TableHead>
                  <TableHead class="font-mono text-center w-32">Units Sold</TableHead>
                  <TableHead class="font-mono text-right w-44">Revenue Generated</TableHead>
                  <TableHead class="w-36 text-right">Revenue Share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody class="divide-y divide-border/70">
                <TableRow
                  v-for="(p, i) in (sales.top_products || [])"
                  :key="i"
                  class="hover:bg-surface-subtle/60 transition-colors"
                >
                  <TableCell class="text-center font-bold font-mono text-xs text-muted-foreground">
                    <span
                      v-if="i === 0"
                      class="inline-flex w-5 h-5 items-center justify-center rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold"
                    >1</span>
                    <span
                      v-else-if="i === 1"
                      class="inline-flex w-5 h-5 items-center justify-center rounded-full bg-muted text-muted-foreground text-xs font-bold"
                    >2</span>
                    <span
                      v-else-if="i === 2"
                      class="inline-flex w-5 h-5 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold"
                    >3</span>
                    <span v-else>{{ i + 1 }}</span>
                  </TableCell>
                  <TableCell class="font-bold text-xs text-foreground">
                    {{ p.name }}
                  </TableCell>
                  <TableCell class="font-mono text-xs text-center font-bold tabular-nums">
                    <span class="px-2 py-0.5 rounded-md bg-card border border-border text-foreground">
                      {{ p.quantity ?? p.sales ?? 0 }} units
                    </span>
                  </TableCell>
                  <TableCell class="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 text-right tabular-nums">
                    {{ formatMoney(p.revenue) }}
                  </TableCell>
                  <TableCell class="text-right font-mono text-xs">
                    <div class="flex items-center justify-end gap-2">
                      <div class="w-16 h-2 rounded-full bg-surface-subtle border border-border overflow-hidden">
                        <div
                          class="h-full bg-cta"
                          :style="{
                            width: `${sales.total_revenue > 0 ? Math.min(100, Math.round((p.revenue / sales.total_revenue) * 100)) : 0}%`
                          }"
                        />
                      </div>
                      <span class="text-xs text-muted-foreground font-semibold w-8 text-right">
                        {{ sales.total_revenue > 0 ? Math.round((p.revenue / sales.total_revenue) * 100) : 0 }}%
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      </template>
    </div>

    <!-- TAB 2: Staff Performance -->
    <div v-if="activeTab === 'staff'" class="space-y-6 min-h-[480px]">
      <div v-if="store.loading" class="p-6 space-y-3">
        <Skeleton v-for="i in 4" :key="i" class="h-12 w-full" />
      </div>

      <div v-else class="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
        <div class="p-4 border-b border-border bg-surface-subtle flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-sm text-foreground">Cashier & Staff Register Productivity</h3>
            <p class="text-xs text-muted-foreground">Transactions processed, sales volume, and ticket averages per team member.</p>
          </div>
          <Badge variant="neutral" class="font-mono text-xs">
            {{ staff.length }} Active Staff
          </Badge>
        </div>

        <EmptyState
          v-if="!staff.length"
          :icon="Users"
          title="No staff checkout records"
          description="No cashier checkout transactions found for this selected period."
        />

        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow class="bg-surface-subtle text-muted-foreground border-b border-border">
                <TableHead class="w-14 text-center">Rank</TableHead>
                <TableHead>Staff Member</TableHead>
                <TableHead class="w-32">Role</TableHead>
                <TableHead class="font-mono text-center w-32">Orders Count</TableHead>
                <TableHead class="font-mono text-center w-28">Units Sold</TableHead>
                <TableHead class="font-mono text-right w-36">Total Sales Volume</TableHead>
                <TableHead class="font-mono text-right w-32">Avg Ticket</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody class="divide-y divide-border/70">
              <TableRow
                v-for="s in staff"
                :key="s.user_id"
                class="hover:bg-surface-subtle/60 transition-colors"
              >
                <TableCell class="text-center font-bold font-mono text-xs">
                  <span
                    v-if="s.rank === 1"
                    class="inline-flex w-6 h-6 items-center justify-center rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs tabular-nums"
                  >#1</span>
                  <span
                    v-else-if="s.rank === 2"
                    class="inline-flex w-6 h-6 items-center justify-center rounded-full bg-slate-500/15 text-slate-700 dark:text-slate-300 font-bold text-xs tabular-nums"
                  >#2</span>
                  <span
                    v-else-if="s.rank === 3"
                    class="inline-flex w-6 h-6 items-center justify-center rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 font-bold text-xs tabular-nums"
                  >#3</span>
                  <span v-else class="text-muted-foreground font-semibold">#{{ s.rank }}</span>
                </TableCell>
                <TableCell class="font-semibold text-foreground">
                  <div class="flex items-center gap-2">
                    <div class="w-7 h-7 rounded-full bg-cta-muted border border-border-strong flex items-center justify-center text-primary font-bold text-xs">
                      {{ (s.user_name || s.staff_name || 'U').charAt(0).toUpperCase() }}
                    </div>
                    <span>{{ s.user_name || s.staff_name }}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="neutral" class="text-xs capitalize">
                    {{ s.staff_role || 'Staff' }}
                  </Badge>
                </TableCell>
                <TableCell class="font-mono text-xs text-center font-bold tabular-nums">
                  {{ s.total_orders }}
                </TableCell>
                <TableCell class="font-mono text-xs text-center tabular-nums text-muted-foreground">
                  {{ s.units_sold }}
                </TableCell>
                <TableCell class="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 text-right tabular-nums">
                  {{ formatMoney(s.total_sales) }}
                </TableCell>
                <TableCell class="font-mono text-xs text-muted-foreground text-right tabular-nums">
                  {{ formatMoney(s.avg_order_value) }}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>

    <!-- TAB 3: Inventory Valuation -->
    <div v-if="activeTab === 'inventory'" class="space-y-6 min-h-[480px]">
      <div v-if="store.loading" class="p-6 space-y-3">
        <Skeleton v-for="i in 4" :key="i" class="h-12 w-full" />
      </div>

      <template v-else-if="inventory">
        <!-- Inventory Asset KPI Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Tracked SKU Count"
            :value="inventory.total_skus"
            :sub="`${inventory.total_products} unique product lines`"
            :icon="Package"
            icon-variant="primary"
          />
          <StatCard
            label="Total Units on Hand"
            :value="inventory.total_units"
            sub="Physical stock across warehouse"
            :icon="Layers"
            icon-variant="neutral"
          />
          <StatCard
            label="Wholesale Stock Value"
            :value="formatMoney(inventory.cost_value)"
            sub="Total cost capital tied up"
            :icon="DollarSign"
            icon-variant="warning"
          />
          <StatCard
            label="Estimated Retail Value"
            :value="formatMoney(inventory.retail_value)"
            :sub="`${formatMoney(inventory.potential_profit)} unrealized margin`"
            :icon="TrendingUp"
            icon-variant="success"
          />
        </div>

        <!-- Stock Health Distribution Bar -->
        <div class="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <h3 class="font-display font-bold text-sm text-foreground">Stock Health & Threshold Status</h3>
            <span class="text-xs text-muted-foreground font-mono">{{ inventory.total_skus }} SKUs Tracked</span>
          </div>

          <!-- Multi-color Segmented Progress Bar -->
          <div class="h-4 w-full bg-surface-subtle border border-border rounded-full overflow-hidden flex shadow-inner">
            <div
              class="bg-emerald-500 transition-all duration-300"
              :style="{ width: `${inventory.total_skus > 0 ? (inventory.healthy_count / inventory.total_skus) * 100 : 0}%` }"
              title="Healthy Stock"
            />
            <div
              class="bg-amber-500 transition-all duration-300"
              :style="{ width: `${inventory.total_skus > 0 ? (inventory.low_stock_count / inventory.total_skus) * 100 : 0}%` }"
              title="Low Stock"
            />
            <div
              class="bg-rose-500 transition-all duration-300"
              :style="{ width: `${inventory.total_skus > 0 ? (inventory.out_of_stock_count / inventory.total_skus) * 100 : 0}%` }"
              title="Depleted / Out of Stock"
            />
          </div>

          <!-- Status Legend Badges -->
          <div class="flex items-center gap-4 flex-wrap text-xs pt-1">
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span class="font-medium text-foreground">Healthy Stock:</span>
              <span class="font-mono font-bold">{{ inventory.healthy_count }} SKUs</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span class="font-medium text-foreground">Low Stock Alert:</span>
              <span class="font-mono font-bold">{{ inventory.low_stock_count }} SKUs</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span class="font-medium text-foreground">Out of Stock:</span>
              <span class="font-mono font-bold">{{ inventory.out_of_stock_count }} SKUs</span>
            </div>
          </div>
        </div>

        <!-- Category Valuation Breakdown Table -->
        <div class="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
          <div class="p-4 border-b border-border bg-surface-subtle flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-sm text-foreground">Category Asset Valuation</h3>
              <p class="text-xs text-muted-foreground">Inventory distribution, units on hand, and wholesale cost per product category.</p>
            </div>
            <Badge variant="neutral" class="font-mono text-xs">
              {{ inventory.categories_breakdown?.length ?? 0 }} Categories
            </Badge>
          </div>

          <EmptyState
            v-if="!inventory.categories_breakdown?.length"
            :icon="Package"
            title="No category records"
            description="No inventory categorized yet."
          />

          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow class="bg-surface-subtle text-muted-foreground border-b border-border">
                  <TableHead>Category</TableHead>
                  <TableHead class="font-mono text-center w-28">Items Count</TableHead>
                  <TableHead class="font-mono text-center w-32">Units on Hand</TableHead>
                  <TableHead class="font-mono text-right w-36">Wholesale Cost</TableHead>
                  <TableHead class="font-mono text-right w-36">Retail Asset Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody class="divide-y divide-border/70">
                <TableRow
                  v-for="cat in inventory.categories_breakdown"
                  :key="cat.category"
                  class="hover:bg-surface-subtle/60 transition-colors"
                >
                  <TableCell class="font-bold text-xs text-foreground">
                    {{ cat.category }}
                  </TableCell>
                  <TableCell class="font-mono text-xs text-center font-bold tabular-nums text-foreground">
                    {{ cat.items_count }}
                  </TableCell>
                  <TableCell class="font-mono text-xs text-center font-bold tabular-nums">
                    <span class="px-2 py-0.5 rounded-md bg-surface-subtle border border-border text-foreground">
                      {{ cat.total_units }} units
                    </span>
                  </TableCell>
                  <TableCell class="font-mono text-xs font-semibold text-foreground text-right tabular-nums">
                    {{ formatMoney(cat.cost_value) }}
                  </TableCell>
                  <TableCell class="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 text-right tabular-nums">
                    {{ formatMoney(cat.retail_value) }}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>

        <!-- Dead Stock / Slow Movers Alert Section -->
        <div v-if="inventory.dead_stock_items?.length" class="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
          <div class="p-4 border-b border-border bg-amber-500/5 dark:bg-amber-500/10 flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Archive class="w-4 h-4" />
              </div>
              <div>
                <h3 class="font-display font-bold text-sm text-foreground">Slow Moving & Dead Stock Watchlist</h3>
                <p class="text-xs text-muted-foreground">SKUs with positive inventory count but zero sales recorded over the last 30 days.</p>
              </div>
            </div>
            <Badge variant="warning" class="text-xs font-bold">
              {{ inventory.dead_stock_items.length }} Flagged SKUs
            </Badge>
          </div>

          <div class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow class="bg-surface-subtle text-muted-foreground border-b border-border">
                  <TableHead>SKU</TableHead>
                  <TableHead>Product Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead class="font-mono text-center w-32">Stock on Hand</TableHead>
                  <TableHead class="font-mono text-right w-36">Tied Capital Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody class="divide-y divide-border/70">
                <TableRow v-for="d in inventory.dead_stock_items" :key="d.sku" class="hover:bg-surface-subtle/60 transition-colors">
                  <TableCell class="font-mono text-xs font-semibold">
                    <span class="px-2 py-0.5 rounded-md bg-surface-subtle border border-border text-foreground">
                      {{ d.sku }}
                    </span>
                  </TableCell>
                  <TableCell class="font-bold text-xs text-foreground">
                    {{ d.name }}
                  </TableCell>
                  <TableCell>
                    <Badge variant="neutral" class="text-xs font-medium">
                      {{ d.category }}
                    </Badge>
                  </TableCell>
                  <TableCell class="font-mono text-xs text-center font-bold text-foreground">
                    {{ d.quantity }} units
                  </TableCell>
                  <TableCell class="font-mono text-xs font-bold text-destructive text-right tabular-nums">
                    {{ formatMoney(d.cost_value) }}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      </template>
    </div>

    <!-- TAB 4: Top Selling Products + Size Demand Breakdown (Admin / Super Admin Only) -->
    <div v-if="activeTab === 'top-selling' && canSeeProductAnalytics" class="space-y-4 min-h-[480px]">
      <div v-if="store.loading && !productsReport" class="space-y-3 py-4">
        <Skeleton v-for="i in 5" :key="i" class="h-11 w-full" />
      </div>

      <template v-else-if="productsReport">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <!-- Left: Top 25 Selling Products / Trending -->
          <div class="lg:col-span-7 rounded-xl border border-border bg-card shadow-xs overflow-hidden">
            <div class="p-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-sm text-foreground">
                  {{ topViewMode === 'top' ? 'Top 25 Selling Products' : 'Trending Products' }}
                </h3>
                <p class="text-xs text-muted-foreground mt-0.5">
                  {{ topViewMode === 'top'
                    ? 'Ranked by volume in selected period — click any product for size details'
                    : `Fastest growth vs previous ${productsReport.summary.window_days} days (min 3 units)` }}
                </p>
              </div>
              <div class="inline-flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border">
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
                  :class="topViewMode === 'top' ? 'bg-card text-foreground shadow-2xs font-semibold' : 'text-muted-foreground hover:text-foreground'"
                  @click="topViewMode = 'top'"
                >
                  Top 25
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors inline-flex items-center gap-1"
                  :class="topViewMode === 'trending' ? 'bg-card text-foreground shadow-2xs font-semibold' : 'text-muted-foreground hover:text-foreground'"
                  @click="topViewMode = 'trending'"
                >
                  <Flame :size="12" class="text-warning-text" />
                  <span>Trending</span>
                </button>
              </div>
            </div>

            <template v-if="topViewMode === 'top'">
              <div class="px-4 py-2 border-b border-border bg-surface-subtle flex items-center justify-between text-xs">
                <span class="text-muted-foreground">{{ productsReport.summary.date_from }} → {{ productsReport.summary.date_to }}</span>
                <div class="inline-flex items-center gap-1">
                  <button
                    v-for="s in [{ id: 'units', label: 'Units' }, { id: 'revenue', label: 'Revenue' }, { id: 'profit', label: 'Profit' }]"
                    :key="s.id"
                    type="button"
                    class="px-2 py-0.5 rounded text-xs font-medium cursor-pointer"
                    :class="topSort === s.id ? 'bg-cta-muted text-primary font-semibold' : 'text-muted-foreground hover:text-foreground'"
                    @click="topSort = s.id as any"
                  >
                    {{ s.label }}
                  </button>
                </div>
              </div>
              <EmptyState
                v-if="sortedTopSelling.length === 0"
                :icon="Package"
                title="No sales in selected period"
                description="Try expanding your From / To date range."
              />
              <div v-else class="overflow-x-auto">
                <table class="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr class="border-b border-border bg-surface-subtle/50 text-xs text-muted-foreground">
                      <th class="px-3 py-2.5 w-10">#</th>
                      <th class="px-3 py-2.5">Product</th>
                      <th class="px-3 py-2.5">Barcode</th>
                      <th class="px-3 py-2.5 text-right">Units</th>
                      <th class="px-3 py-2.5 text-right">Revenue</th>
                      <th class="px-3 py-2.5 text-right">Est. Profit</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border/70">
                    <tr
                      v-for="(row, idx) in sortedTopSelling"
                      :key="row.product_id"
                      class="hover:bg-background/60 cursor-pointer transition-colors"
                      @click="openProductDetail(row)"
                    >
                      <td class="px-3 py-2.5 text-xs text-muted-foreground font-mono tabular-nums">{{ idx + 1 }}</td>
                      <td class="px-3 py-2.5 font-semibold text-foreground">{{ row.name }}</td>
                      <td class="px-3 py-2.5 font-mono text-xs text-muted-foreground">{{ row.barcode || '—' }}</td>
                      <td class="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">{{ row.units_sold }}</td>
                      <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ formatMoney(row.revenue) }}</td>
                      <td class="px-3 py-2.5 text-right font-mono text-success-text font-semibold tabular-nums">{{ formatMoney(row.gross_profit) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>

            <template v-else>
              <EmptyState
                v-if="productsReport.trending.length === 0"
                :icon="TrendingUp"
                title="Not enough movement yet"
                description="Products need at least 3 units sold in the current or previous window to show a trend."
              />
              <div v-else class="overflow-x-auto">
                <table class="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr class="border-b border-border bg-surface-subtle/50 text-xs text-muted-foreground">
                      <th class="px-3 py-2.5">Product</th>
                      <th class="px-3 py-2.5 text-right">Prev</th>
                      <th class="px-3 py-2.5 text-right">Current</th>
                      <th class="px-3 py-2.5 text-right">Growth</th>
                      <th class="px-3 py-2.5">Signal</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border/70">
                    <tr
                      v-for="row in productsReport.trending"
                      :key="row.product_id"
                      class="hover:bg-background/60 cursor-pointer transition-colors"
                      @click="openProductDetail(row)"
                    >
                      <td class="px-3 py-2.5">
                        <div class="font-semibold text-foreground">{{ row.name }}</div>
                        <div class="text-xs text-muted-foreground font-mono">{{ row.barcode || '—' }} · Top: {{ row.top_size }}</div>
                      </td>
                      <td class="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">{{ row.prev_units_sold }}</td>
                      <td class="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">{{ row.units_sold }}</td>
                      <td
                        class="px-3 py-2.5 text-right font-mono font-semibold tabular-nums"
                        :class="row.growth_pct > 0 ? 'text-success-text' : row.growth_pct < 0 ? 'text-error-text' : 'text-muted-foreground'"
                      >
                        {{ row.growth_pct > 0 ? `+${row.growth_pct}%` : `${row.growth_pct}%` }}
                      </td>
                      <td class="px-3 py-2.5">
                        <Badge :variant="row.trend_status === 'rising' ? 'success' : row.trend_status === 'new' ? 'info' : row.trend_status === 'cooling' ? 'error' : 'neutral'">
                          {{ row.trend_status.charAt(0).toUpperCase() + row.trend_status.slice(1) }}
                        </Badge>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>
          </div>

          <!-- Right: Size Demand Breakdown -->
          <div class="lg:col-span-5 rounded-xl border border-border bg-card shadow-xs p-5">
            <div class="mb-4">
              <h3 class="font-display font-bold text-sm text-foreground">Size Demand Breakdown</h3>
              <p class="text-xs text-muted-foreground mt-0.5">Helps balance size ratios when reordering</p>
            </div>
            <EmptyState
              v-if="!productsReport.size_demand?.length"
              :icon="Layers"
              title="No size demand yet"
              description="Sold units by size will appear here."
            />
            <div v-else class="space-y-3">
              <div
                v-for="sz in productsReport.size_demand"
                :key="sz.label"
                class="flex items-center gap-3"
              >
                <span class="w-12 text-xs font-semibold text-foreground shrink-0">{{ sz.label }}</span>
                <div class="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
                  <div
                    class="h-full rounded-full bg-cta transition-all duration-300"
                    :style="{ width: `${Math.max(4, Math.round((sz.units / maxSizeDemandUnits) * 100))}%` }"
                  />
                </div>
                <span class="w-12 text-right font-mono text-xs font-bold tabular-nums text-foreground shrink-0">
                  {{ sz.units }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- TAB 5: Restock Planner (Admin / Super Admin Only) -->
    <div v-if="activeTab === 'restock' && canSeeProductAnalytics" class="space-y-4 min-h-[480px]">
      <div v-if="store.loading && !productsReport" class="space-y-3 py-4">
        <Skeleton v-for="i in 5" :key="i" class="h-11 w-full" />
      </div>

      <template v-else-if="productsReport">
        <div class="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
          <div class="p-4 border-b border-border space-y-3">
            <div>
              <h3 class="font-display font-bold text-sm text-foreground">Restock Forecast &amp; Reorder Planner</h3>
              <p class="text-xs text-muted-foreground mt-0.5 tabular-nums">
                Restock Now: <strong class="text-error-text">{{ productsReport.summary.restock_now_count }}</strong>
                <span class="mx-1.5">|</span>
                Plan Ahead: <strong class="text-warning-text">{{ productsReport.summary.plan_ahead_count }}</strong>
                <span class="mx-1.5">|</span>
                Slow / Overstock: <strong class="text-foreground">{{ productsReport.summary.slow_overstock_count }}</strong>
                <span class="mx-1.5">|</span>
                Est. Reorder Budget: <strong class="text-foreground">{{ formatMoney(productsReport.summary.reorder_budget) }}</strong>
                <span class="ml-1.5">— click any row for details</span>
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div class="relative w-full sm:w-60">
                <Search :size="14" class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  v-model="restockSearch"
                  placeholder="Filter product or barcode..."
                  class="h-8.5 pl-8 text-xs bg-background"
                />
              </div>

              <div class="flex items-center gap-1.5 flex-wrap">
                <button
                  v-for="pill in [
                    { key: 'all', label: 'All' },
                    { key: 'restock_now', label: 'Restock Now' },
                    { key: 'plan_ahead', label: 'Plan Ahead' },
                    { key: 'slow_overstock', label: 'Slow / Overstock' },
                  ]"
                  :key="pill.key"
                  type="button"
                  class="h-8 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer border"
                  :class="restockFilter === pill.key
                    ? 'bg-foreground text-background border-foreground'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'"
                  @click="restockFilter = pill.key as any"
                >
                  {{ pill.label }}
                </button>
              </div>
            </div>
          </div>

          <EmptyState
            v-if="filteredRestockRows.length === 0"
            :icon="Package"
            title="No matching products"
            description="Adjust the status filter or search query to view products."
          />

          <div v-else class="overflow-x-auto">
            <table class="w-full text-[13px] text-left border-collapse min-w-[920px]">
              <thead>
                <tr class="border-b border-border bg-surface-subtle/50 text-xs text-muted-foreground">
                  <th class="px-3 py-2.5">Action</th>
                  <th class="px-3 py-2.5">Product</th>
                  <th class="px-3 py-2.5">Barcode</th>
                  <th class="px-3 py-2.5 text-right">Stock</th>
                  <th class="px-3 py-2.5 text-right">Sold ({{ productsReport.summary.velocity_days }}d)</th>
                  <th class="px-3 py-2.5 text-right">Units / Day</th>
                  <th class="px-3 py-2.5 text-right">Days Left</th>
                  <th class="px-3 py-2.5 text-right">Suggested Qty</th>
                  <th class="px-3 py-2.5 text-right">Est. Cost</th>
                  <th class="px-3 py-2.5">Zero-Stock Sizes</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border/70">
                <tr
                  v-for="row in filteredRestockRows"
                  :key="row.product_id"
                  class="hover:bg-background/60 cursor-pointer transition-colors"
                  @click="openProductDetail(row)"
                >
                  <td class="px-3 py-2.5 whitespace-nowrap">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold" :class="priorityPillClass(row.restock_priority)">
                      {{ priorityLabel(row.restock_priority) }}
                    </span>
                  </td>
                  <td class="px-3 py-2.5 font-semibold text-foreground">{{ row.name }}</td>
                  <td class="px-3 py-2.5 font-mono text-xs text-muted-foreground">{{ row.barcode || '—' }}</td>
                  <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ row.current_stock }}</td>
                  <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ row.recent_sold }}</td>
                  <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ row.daily_velocity.toFixed(2) }}</td>
                  <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ row.days_left !== null ? `${row.days_left}d` : '—' }}</td>
                  <td class="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{{ row.suggested_qty_total > 0 ? row.suggested_qty_total : '—' }}</td>
                  <td class="px-3 py-2.5 text-right font-mono tabular-nums">{{ row.suggested_cost > 0 ? formatMoney(row.suggested_cost) : '—' }}</td>
                  <td class="px-3 py-2.5 text-xs text-muted-foreground">
                    {{ row.zero_stock_sizes?.length ? row.zero_stock_sizes.join(', ') : '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>

    <!-- Product Detail & Per-Size Breakdown Dialog -->
    <Dialog v-model:open="detailDialogOpen">
      <DialogContent class="max-w-3xl">
        <DialogHeader>
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <DialogTitle>{{ selectedDetailProduct?.name }}</DialogTitle>
              <DialogDescription class="mt-0.5 font-mono text-xs">
                Barcode: {{ selectedDetailProduct?.barcode || '—' }}
                · {{ selectedDetailProduct?.category }}
                · Stock: {{ selectedDetailProduct?.current_stock }}
              </DialogDescription>
            </div>
            <span
              v-if="selectedDetailProduct"
              class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold"
              :class="priorityPillClass(selectedDetailProduct.restock_priority)"
            >
              {{ priorityLabel(selectedDetailProduct.restock_priority) }}
            </span>
          </div>
        </DialogHeader>

        <div v-if="selectedDetailProduct" class="space-y-4">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div class="rounded-lg border border-border bg-background/60 p-3">
              <div class="text-muted-foreground">Sold (Period)</div>
              <div class="text-base font-bold font-mono mt-0.5">{{ selectedDetailProduct.units_sold }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background/60 p-3">
              <div class="text-muted-foreground">Revenue</div>
              <div class="text-base font-bold font-mono mt-0.5">{{ formatMoney(selectedDetailProduct.revenue) }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background/60 p-3">
              <div class="text-muted-foreground">Est. Profit</div>
              <div class="text-base font-bold font-mono text-success-text mt-0.5">{{ formatMoney(selectedDetailProduct.gross_profit) }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background/60 p-3">
              <div class="text-muted-foreground">Suggested Reorder</div>
              <div class="text-base font-bold font-mono mt-0.5">
                {{ selectedDetailProduct.suggested_qty_total }}
                <span class="text-xs font-normal text-muted-foreground">({{ formatMoney(selectedDetailProduct.suggested_cost) }})</span>
              </div>
            </div>
          </div>

          <div class="overflow-x-auto border border-border rounded-lg max-h-[340px]">
            <table class="w-full text-xs text-left border-collapse">
              <thead class="sticky top-0 bg-surface-subtle border-b border-border text-muted-foreground">
                <tr>
                  <th class="px-3 py-2">Size</th>
                  <th class="px-3 py-2 text-right">Stock</th>
                  <th class="px-3 py-2 text-right">Sold</th>
                  <th class="px-3 py-2 text-right">Units/Day</th>
                  <th class="px-3 py-2 text-right">Days Left</th>
                  <th class="px-3 py-2 text-right">Suggest</th>
                  <th class="px-3 py-2">Status</th>
                  <th class="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border/70">
                <tr v-for="v in selectedDetailProduct.variants" :key="v.variant_id" class="hover:bg-background/60">
                  <td class="px-3 py-2">
                    <span class="font-bold text-primary">{{ v.label }}</span>
                    <span class="ml-1.5 font-mono text-muted-foreground">{{ v.sku }}</span>
                  </td>
                  <td class="px-3 py-2 text-right font-mono font-semibold">{{ v.on_hand }}</td>
                  <td class="px-3 py-2 text-right font-mono">{{ v.recent_sold }}</td>
                  <td class="px-3 py-2 text-right font-mono text-muted-foreground">{{ v.daily_velocity.toFixed(2) }}</td>
                  <td class="px-3 py-2 text-right font-mono">{{ v.days_left !== null ? `${v.days_left}d` : '—' }}</td>
                  <td class="px-3 py-2 text-right font-mono font-bold">{{ v.suggested_qty > 0 ? `+${v.suggested_qty}` : '—' }}</td>
                  <td class="px-3 py-2 whitespace-nowrap">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium" :class="priorityPillClass(v.priority)">
                      {{ priorityLabel(v.priority) }}
                    </span>
                  </td>
                  <td class="px-3 py-2 text-right">
                    <Button
                      variant="link"
                      size="sm"
                      class="h-6 px-2 text-xs"
                      @click="sendVariantToRestock(selectedDetailProduct, v)"
                    >
                      Restock
                    </Button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <DialogFooter class="gap-2">
          <Button variant="outline" size="sm" @click="detailDialogOpen = false">Close</Button>
          <Button
            v-if="selectedDetailProduct"
            variant="primary"
            size="sm"
            class="gap-1.5"
            @click="sendUrgentProductToRestock(selectedDetailProduct)"
          >
            <ArrowDownToLine :size="14" />
            <span>Queue Restock Intake</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

