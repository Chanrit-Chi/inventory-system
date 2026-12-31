<script setup lang="ts">
import { ref, onMounted, onActivated, onDeactivated, computed, nextTick } from 'vue'
import { useOrderStore, type OrderItem } from '@/stores/orderStore'
import { useAuthStore } from '@/stores/authStore'
import { getOrderStatus } from '@/utils/orderStatus'
import { usePrintStore } from '@/stores/printStore'
import { useToast } from '@/composables/useToast'
import { usePermissions } from '@/composables/usePermissions'
import {
  getPresetRange,
  formatDateRangeLabel,
  type DatePresetKey,
} from '@/utils/datePresets'
import PartialCancelOrderDialog from '@/components/orders/PartialCancelOrderDialog.vue'
import SwapOrderItemDialog from '@/components/orders/SwapOrderItemDialog.vue'
import api from '@/api/axios'
import {
  Receipt,
  Search,
  RefreshCw,
  Printer,
  Copy,
  Check,
  User,
  MapPin,
  AlertCircle,
  Ban,
  RotateCcw,
  ArrowLeftRight,
  Pencil,
  Loader2,
  Phone,
  Mail,
  Wallet,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next'
import {
  Button,
  Badge,
  Input,
  Dialog,
  DialogContent,
  SheetContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Alert,
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  EmptyState,
  Skeleton,
  MetaDateRangePicker,
  SelectField,
  LoadMoreTrigger,
} from '@/components/ui'

defineOptions({ name: 'OrdersView' })
const orderStore = useOrderStore()
const authStore = useAuthStore()
const printStore = usePrintStore()
const toast = useToast()
const { can } = usePermissions()
const canCancelOrder = computed(() => can('orders:cancel'))
const isPartialCancelModalOpen = ref(false)
const isSwapModalOpen = ref(false)
const swapTargetItem = ref<OrderItem | null>(null)
const isPaymentMethodModalOpen = ref(false)
const editPaymentMethodValue = ref('ABA QR')
const isSavingPaymentMethod = ref(false)
const paymentMethodError = ref('')
const PAYMENT_METHOD_OPTIONS = ['ABA QR', 'Cash', 'ACLEDA', 'Wing', 'Card'] as const

function getOrderLocation(o: any): string {
  return String(o?.delivery_address || o?.region || o?.customer?.address || '').trim()
}

function getOrderPaymentMethod(o: any): string {
  const method = o?.payments?.[0]?.payment_method
  return method ? String(method).trim() : ''
}

function getPaymentBadgeClass(method: string): string {
  const m = method.toLowerCase()
  if (m.includes('aba') || m.includes('khqr')) {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
  }
  if (m.includes('cash')) {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
  }
  if (m.includes('acleda')) {
    return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30'
  }
  if (m.includes('wing')) {
    return 'bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/30'
  }
  if (m.includes('card')) {
    return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30'
  }
  return 'bg-muted/60 text-muted-foreground border-border/60'
}

const isPrivilegedPaymentEditor = computed(() =>
  ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(String(authStore.user?.role || '').toUpperCase())
)

function isWithin3DaysCambodia(isoDate?: string | null): boolean {
  if (!isoDate) return false
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Phnom_Penh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const orderDay = fmt.format(new Date(isoDate))
    const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    return orderDay >= fmt.format(cutoff)
  } catch {
    return false
  }
}

const canChangePaymentMethod = computed(() => {
  const o = orderStore.selectedOrder
  if (!o || o.status === 'CANCELLED' || !o.payments || o.payments.length === 0) return false
  return isPrivilegedPaymentEditor.value || isWithin3DaysCambodia(o.created_at)
})

function openSwapModal(item: OrderItem) {
  swapTargetItem.value = item
  isSwapModalOpen.value = true
}

function openPaymentMethodModal() {
  const o = orderStore.selectedOrder
  if (!o || !o.payments || o.payments.length === 0) return
  editPaymentMethodValue.value = o.payments[0].payment_method || 'ABA QR'
  paymentMethodError.value = ''
  isPaymentMethodModalOpen.value = true
}

async function savePaymentMethod() {
  if (!orderStore.selectedOrder) return
  isSavingPaymentMethod.value = true
  paymentMethodError.value = ''
  try {
    await orderStore.updateOrder(orderStore.selectedOrder.id, {
      payment_method: editPaymentMethodValue.value,
    })
    toast.success(`Payment method updated for Order #${orderStore.selectedOrder.order_number}.`)
    isPaymentMethodModalOpen.value = false
    loadPaymentSummary()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update payment method.'
    paymentMethodError.value = msg
    toast.error(msg)
  } finally {
    isSavingPaymentMethod.value = false
  }
}
const isDiscountModalOpen = ref(false)
const editDiscountValue = ref('0.00')
const editDiscountError = ref('')
const isSavingDiscount = ref(false)

function getEffectiveOrderDiscount(order: any): number {
  if (!order) return 0
  const d = parseFloat(String(order.discount ?? 0)) || 0
  if (d > 0) return Math.round(d * 100) / 100
  return Math.round((parseFloat(String(order.discount_amount ?? 0)) || 0) * 100) / 100
}

const editDiscountSubtotal = computed(() => {
  const o = orderStore.selectedOrder
  if (!o) return 0
  if (o.items && o.items.length > 0) {
    return (
      Math.round(
        o.items.reduce(
          (sum, it) => sum + (parseFloat(String(it.unit_price)) || 0) * (Number(it.quantity) || 0),
          0
        ) * 100
      ) / 100
    )
  }
  return Math.round((parseFloat(String(o.subtotal ?? 0)) || 0) * 100) / 100
})

const editDiscountPreviewTotal = computed(() => {
  const o = orderStore.selectedOrder
  if (!o) return null
  const trimmed = editDiscountValue.value.trim()
  const val = trimmed === '' ? 0 : parseFloat(trimmed)
  if (isNaN(val) || val < 0 || val > editDiscountSubtotal.value) return null
  const delivery = Math.round((parseFloat(String(o.delivery_cost ?? 0)) || 0) * 100) / 100
  const taxRate = parseFloat(String(o.tax_rate ?? 0)) || 0
  const oldTax = Math.round((parseFloat(String(o.tax_amount ?? 0)) || 0) * 100) / 100
  const taxable = Math.max(0, Math.round((editDiscountSubtotal.value - val) * 100) / 100)
  const tax = taxRate > 0 ? Math.round(taxable * (taxRate / 100) * 100) / 100 : oldTax
  return Math.max(0, Math.round((taxable + tax + delivery) * 100) / 100)
})

function openDiscountModal() {
  if (!orderStore.selectedOrder) return
  editDiscountValue.value = getEffectiveOrderDiscount(orderStore.selectedOrder).toFixed(2)
  editDiscountError.value = ''
  isDiscountModalOpen.value = true
}

async function saveOrderDiscount() {
  if (!orderStore.selectedOrder) return
  const trimmed = editDiscountValue.value.trim()
  const val = trimmed === '' ? 0 : parseFloat(trimmed)
  if (isNaN(val) || val < 0) {
    editDiscountError.value = 'Enter a valid discount amount ($0.00 or higher).'
    return
  }
  if (val > editDiscountSubtotal.value) {
    editDiscountError.value = `Discount cannot exceed subtotal (${fmtMoney(editDiscountSubtotal.value)}).`
    return
  }
  isSavingDiscount.value = true
  editDiscountError.value = ''
  try {
    await orderStore.updateOrder(orderStore.selectedOrder.id, {
      discount: Math.round(val * 100) / 100,
    })
    toast.success(`Discount updated for Order #${orderStore.selectedOrder.order_number}.`)
    isDiscountModalOpen.value = false
    loadPaymentSummary()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update discount.'
    editDiscountError.value = msg
    toast.error(msg)
  } finally {
    isSavingDiscount.value = false
  }
}

async function handlePartialCancelSuccess() {
  await Promise.allSettled([
    orderStore.fetchOrders({
      page: page.value,
      status: selectedStatus.value,
      channel_id: selectedChannel.value,
      date_from: dateFrom.value,
      date_to: dateTo.value,
      search: search.value,
    }),
    loadPaymentSummary(),
  ])
}

interface PaymentSummaryMethod {
  method: string
  count: number
  total: number
  percentage: number
}
const paymentSummary = ref<{
  date_from: string
  date_to: string
  is_today: boolean
  total_orders: number
  total_amount: number
  methods: PaymentSummaryMethod[]
} | null>(null)
const paymentSummaryLoading = ref(false)
const paymentSummaryExpanded = ref(false)

const DEFAULT_PAYMENT_METHODS: PaymentSummaryMethod[] = [
  { method: 'Cash', count: 0, total: 0, percentage: 0 },
  { method: 'ABA QR', count: 0, total: 0, percentage: 0 },
  { method: 'ACLEDA', count: 0, total: 0, percentage: 0 },
  { method: 'Wing', count: 0, total: 0, percentage: 0 },
  { method: 'Card', count: 0, total: 0, percentage: 0 },
]

const mergedPaymentMethods = computed<PaymentSummaryMethod[]>(() => {
  const byKey = new Map<string, PaymentSummaryMethod>()
  for (const def of DEFAULT_PAYMENT_METHODS) {
    byKey.set(def.method.toLowerCase(), { ...def })
  }
  for (const item of paymentSummary.value?.methods || []) {
    if (!item?.method) continue
    byKey.set(item.method.toLowerCase(), item)
  }
  return Array.from(byKey.values())
})

const cashPaymentTotal = computed(() =>
  mergedPaymentMethods.value
    .filter((m) => m.method.toLowerCase().includes('cash'))
    .reduce((sum, m) => sum + (Number(m.total) || 0), 0)
)
const abaPaymentTotal = computed(() =>
  mergedPaymentMethods.value
    .filter((m) => {
      const k = m.method.toLowerCase()
      return k.includes('aba') || k.includes('khqr')
    })
    .reduce((sum, m) => sum + (Number(m.total) || 0), 0)
)
const otherBankMethods = computed(() =>
  mergedPaymentMethods.value.filter((m) => {
    const k = m.method.toLowerCase()
    return !k.includes('cash') && !k.includes('aba') && !k.includes('khqr')
  })
)
const otherBanksTotal = computed(() =>
  otherBankMethods.value.reduce((sum, m) => sum + (Number(m.total) || 0), 0)
)
const paymentSummaryLabel = computed(() => {
  if (datePreset.value === 'allTime' || (!dateFrom.value && !dateTo.value)) {
    return 'Whole Store • All time'
  }
  return `Whole Store • ${formatDateRangeLabel(dateFrom.value, dateTo.value, datePreset.value)}`
})

async function loadPaymentSummary() {
  paymentSummaryLoading.value = true
  try {
    const params: Record<string, string> = {}
    if (datePreset.value === 'allTime' || (!dateFrom.value && !dateTo.value)) {
      params.all_time = '1'
    } else {
      if (dateFrom.value) params.date_from = dateFrom.value
      if (dateTo.value) params.date_to = dateTo.value
    }
    const res = await api.get('/orders/daily-payment-summary', { params })
    paymentSummary.value = res.data?.data ?? null
  } catch {
    // Keep prior summary silently if transient error
  } finally {
    paymentSummaryLoading.value = false
  }
}

const initialTodayRange = getPresetRange('today')
const search = ref('')
const selectedChannel = ref('')
const selectedStatus = ref('')
const datePreset = ref<DatePresetKey>('today')
const dateFrom = ref(initialTodayRange.dateFrom)
const dateTo = ref(initialTodayRange.dateTo)
const page = ref(1)

const channelOptions = computed(() => [
  { label: 'All Channels', value: '' },
  ...(orderStore.channels || []).map((ch: any) => ({ label: ch.name, value: ch.id })),
])

const statusOptions = [
  { label: 'All Statuses', value: '' },
  { label: 'COMPLETED', value: 'COMPLETED' },
  { label: 'PENDING', value: 'PENDING' },
  { label: 'PROCESSING', value: 'PROCESSING' },
  { label: 'CANCELLED', value: 'CANCELLED' },
]

const isCopied = ref(false)
const showPrintReceipt = ref(false)

// KPI Summary Computations: server-wide totals with loaded items fallback
const totalOrdersCount = computed(() => orderStore.meta?.total ?? (Array.isArray(orderStore.orders) ? orderStore.orders.length : 0))
const totalGrossSales = computed(() => {
  const metaAny = orderStore.meta as any
  if (metaAny?.gross_sales !== undefined) return Number(metaAny.gross_sales)
  const list = Array.isArray(orderStore.orders) ? orderStore.orders : []
  return list.reduce((sum, o) => sum + (parseFloat(String(o.total_amount)) || 0), 0)
})
const completedOrdersCount = computed(() => {
  const metaAny = orderStore.meta as any
  if (metaAny?.completed_orders !== undefined) return Number(metaAny.completed_orders)
  const list = Array.isArray(orderStore.orders) ? orderStore.orders : []
  return list.filter(o => o.status === 'COMPLETED').length
})
const pendingOrdersCount = computed(() => {
  const metaAny = orderStore.meta as any
  if (metaAny?.pending_orders !== undefined) return Number(metaAny.pending_orders)
  const list = Array.isArray(orderStore.orders) ? orderStore.orders : []
  return list.filter(o => o.status === 'PENDING' || o.status === 'PROCESSING').length
})

async function loadOrders(append = false) {
  const params: Record<string, unknown> = {
    page: page.value,
  }

  if (search.value.trim()) params.search = search.value.trim()
  if (selectedChannel.value) params.channel_id = selectedChannel.value
  if (selectedStatus.value) params.status = selectedStatus.value
  if (dateFrom.value) params.date_from = dateFrom.value
  if (dateTo.value) params.date_to = dateTo.value

  try {
    await orderStore.fetchOrders(params, append)
  } catch {
    // Handled in store
  }
}

function handleLoadMore() {
  if (orderStore.loadingMore || orderStore.loading) return
  if (orderStore.meta && page.value < orderStore.meta.last_page) {
    page.value++
    loadOrders(true)
  }
}

function onRefresh() {
  page.value = 1
  loadOrders(false)
  loadPaymentSummary()
}

let searchTimer: ReturnType<typeof setTimeout> | null = null
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    loadOrders(false)
  }, 300)
}

function onFilterChange() {
  page.value = 1
  loadOrders(false)
  loadPaymentSummary()
}

function onDateRangeApply(payload: { dateFrom: string; dateTo: string; preset: DatePresetKey }) {
  datePreset.value = payload.preset
  dateFrom.value = payload.dateFrom
  dateTo.value = payload.dateTo
  onFilterChange()
}

function resetFilters() {
  const todayRange = getPresetRange('today')
  search.value = ''
  selectedChannel.value = ''
  selectedStatus.value = ''
  datePreset.value = 'today'
  dateFrom.value = todayRange.dateFrom
  dateTo.value = todayRange.dateTo
  page.value = 1
  loadOrders(false)
  loadPaymentSummary()
}

function openOrderDetails(orderId: string) {
  showPrintReceipt.value = false
  orderStore.fetchOrder(orderId)
}

function closeModal() {
  orderStore.clearSelectedOrder()
  isCopied.value = false
  showPrintReceipt.value = false
  isCancelModalOpen.value = false
}

// Order Cancellation State
const isCancelModalOpen = ref(false)
const cancelReason = ref('Customer changed mind / cancelled')
const isCancelling = ref(false)

function openCancelModal() {
  cancelReason.value = 'Customer changed mind / cancelled'
  isCancelModalOpen.value = true
}

async function confirmCancelOrder() {
  if (!orderStore.selectedOrder) return
  isCancelling.value = true
  try {
    const orderId = orderStore.selectedOrder.id
    const reasonText = cancelReason.value.trim() || 'Cancelled by manager'
    
    let updatedOrder: any = null
    if (typeof (orderStore as any).updateOrderStatus === 'function') {
      updatedOrder = await orderStore.updateOrderStatus(orderId, 'CANCELLED', reasonText)
    } else {
      const res = await api.patch(`/orders/${orderId}/status`, {
        status: 'CANCELLED',
        notes: reasonText,
      })
      updatedOrder = res.data.data
    }

    if (orderStore.selectedOrder && orderStore.selectedOrder.id === orderId) {
      orderStore.selectedOrder = {
        ...orderStore.selectedOrder,
        ...(updatedOrder || {}),
        status: 'CANCELLED',
        notes: reasonText,
      }
    }

    const idx = orderStore.orders.findIndex(o => o.id === orderId)
    if (idx !== -1) {
      orderStore.orders[idx] = {
        ...orderStore.orders[idx],
        ...(updatedOrder || {}),
        status: 'CANCELLED',
      }
    }

    toast.success(`Order #${orderStore.selectedOrder?.order_number || ''} cancelled. Stock automatically restored to inventory!`)
    isCancelModalOpen.value = false
    await orderStore.fetchOrders({
      page: page.value,
      status: selectedStatus.value,
      channel_id: selectedChannel.value,
      date_from: dateFrom.value,
      date_to: dateTo.value,
      search: search.value,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to cancel order.'
    toast.error(msg)
  } finally {
    isCancelling.value = false
  }
}

async function printReceipt(orderId: string) {
  if (!orderId) return
  try {
    const order = orderStore.selectedOrder?.id === orderId ? orderStore.selectedOrder : undefined
    const res = await printStore.printReceipt(orderId, order)
    showPrintReceipt.value = true
    if (res?.directPrint) {
      toast.success(res.message || 'Receipt sent to thermal printer')
    } else {
      toast.success('Print preview opened')
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Could not print receipt'
    toast.error(msg)
  }
}

function printReceiptForSelected() {
  const completedOrders = orderStore.orders.filter(o => o.status === 'COMPLETED')
  if (completedOrders.length === 0) {
    toast.info('No completed orders to print')
    return
  }
  const lastCompleted = completedOrders[0]
  printReceipt(lastCompleted.id)
}

function copyOrderNumber(orderNumber: string) {
  navigator.clipboard.writeText(orderNumber)
  isCopied.value = true
  setTimeout(() => {
    isCopied.value = false
  }, 2000)
}

function statusBadge(status: string) {
  return getOrderStatus(status)
}


function fmtDate(d: string | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function fmtMoney(amount: number | string | undefined | null): string {
  if (amount === undefined || amount === null) return '$0.00'
  const val = typeof amount === 'string' ? parseFloat(amount) : amount
  return isNaN(val) ? '$0.00' : `$${val.toFixed(2)}`
}

let savedScrollY = 0

onMounted(() => {
  orderStore.fetchChannels()
  if (orderStore.orders.length === 0) loadOrders()
  loadPaymentSummary()
})

onDeactivated(() => {
  savedScrollY = window.scrollY
})

onActivated(() => {
  if (orderStore.orders.length === 0) {
    loadOrders()
  }
  if (!paymentSummary.value) {
    loadPaymentSummary()
  } else {
    nextTick(() => window.scrollTo(0, savedScrollY))
  }
})

defineExpose({
  statusBadge,
  copyOrderNumber,
  isCopied,
  getOrderStatus,
})
</script>

<template>
  <div class="flex flex-col w-full">
    <!-- Flat Integrated Header + Underline Status Tabs -->
    <div class="border-b border-border">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3.5">
        <div>
          <div class="flex items-center gap-2.5 flex-wrap">
            <h1 class="text-xl font-display font-bold text-foreground tracking-[-0.025em]">Orders &amp; Sales</h1>
            <span class="text-xs text-muted-foreground tabular-nums">{{ totalOrdersCount }} total</span>
          </div>
          <p class="text-xs text-muted-foreground mt-0.5">
            Transactions across POS checkouts, payments, and fulfillment channels.
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <Button
            id="btn-refresh-orders"
            variant="secondary"
            size="sm"
            class="gap-1.5"
            :disabled="orderStore.loading"
            @click="onRefresh"
          >
            <RefreshCw :size="14" :class="{ 'animate-spin': orderStore.loading }" />
            <span>Refresh</span>
          </Button>

          <Button
            v-if="orderStore.orders.length > 0"
            variant="primary"
            size="sm"
            class="gap-1.5"
            @click="printReceiptForSelected"
          >
            <Printer :size="14" />
            <span>Print Receipt</span>
          </Button>
        </div>
      </div>

      <!-- Unified Inline Hairline Metrics Strip -->
      <div class="grid grid-cols-2 lg:grid-cols-4 border-t border-border py-3 gap-y-3">
        <div class="pr-4 lg:border-r border-border">
          <div class="text-xs text-muted-foreground">Transactions</div>
          <div class="text-xl font-bold tracking-[-0.02em] tabular-nums text-foreground mt-0.5">{{ totalOrdersCount }}</div>
        </div>
        <div class="lg:px-5 lg:border-r border-border">
          <div class="text-xs text-muted-foreground">Gross Sales</div>
          <div class="text-xl font-bold tracking-[-0.02em] tabular-nums text-foreground mt-0.5">{{ fmtMoney(totalGrossSales) }}</div>
        </div>
        <div class="pr-4 lg:px-5 lg:border-r border-border">
          <div class="text-xs text-muted-foreground">Completed</div>
          <div class="text-xl font-bold tracking-[-0.02em] tabular-nums text-success-text mt-0.5">{{ completedOrdersCount }}</div>
        </div>
        <div class="lg:pl-5">
          <div class="text-xs text-muted-foreground">Pending / Open</div>
          <div class="text-xl font-bold tracking-[-0.02em] tabular-nums text-warning-text mt-0.5">{{ pendingOrdersCount }}</div>
        </div>
      </div>

      <!-- Whole-Store Cash, ABA & Other Banks Summary Strip -->
      <div class="border-t border-border py-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2 min-w-0">
            <Wallet :size="14" class="text-primary shrink-0" />
            <span class="text-xs font-semibold text-foreground whitespace-nowrap">Cash, ABA &amp; Banks</span>
            <span class="text-[11px] text-muted-foreground whitespace-nowrap">
              {{ paymentSummaryLabel }}
              <template v-if="paymentSummary"> · {{ paymentSummary.total_orders }} paid</template>
            </span>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
              <span class="font-sans font-semibold text-[11px]">Cash</span>
              <strong>{{ fmtMoney(cashPaymentTotal) }}</strong>
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300 font-mono tabular-nums">
              <span class="font-sans font-semibold text-[11px]">ABA</span>
              <strong>{{ fmtMoney(abaPaymentTotal) }}</strong>
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border bg-muted/60 border-border text-foreground font-mono tabular-nums">
              <span class="font-sans font-semibold text-[11px] text-muted-foreground">Other Banks</span>
              <strong>{{ fmtMoney(otherBanksTotal) }}</strong>
            </span>
            <span class="inline-flex items-center px-2 py-1 text-xs font-mono font-bold text-primary tabular-nums">
              {{ fmtMoney(paymentSummary?.total_amount ?? 0) }}
            </span>
            <button
              id="btn-toggle-payment-summary"
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-subtle border border-border cursor-pointer"
              @click="paymentSummaryExpanded = !paymentSummaryExpanded"
            >
              <span>{{ paymentSummaryExpanded ? 'Hide' : 'Details' }}</span>
              <ChevronUp v-if="paymentSummaryExpanded" :size="13" />
              <ChevronDown v-else :size="13" />
            </button>
          </div>
        </div>

        <div v-if="paymentSummaryExpanded" class="mt-2.5 pt-2.5 border-t border-border/70">
          <div v-if="paymentSummaryLoading && !paymentSummary" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <Skeleton v-for="i in 5" :key="i" class="h-14 w-full rounded-lg" />
          </div>
          <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <div
              v-for="m in mergedPaymentMethods"
              :key="m.method"
              class="p-2.5 rounded-lg border border-border bg-surface-subtle/50 space-y-1"
              :class="{ 'opacity-65': m.total <= 0 && m.count === 0 }"
            >
              <div class="flex items-center justify-between gap-1.5">
                <span class="text-xs font-semibold text-foreground truncate">{{ m.method }}</span>
                <span class="text-[10px] font-mono text-muted-foreground">{{ Number(m.percentage || 0).toFixed(0) }}%</span>
              </div>
              <div class="font-mono font-bold text-sm text-foreground tabular-nums">{{ fmtMoney(m.total) }}</div>
              <div class="text-[10px] text-muted-foreground">{{ m.count }} {{ m.count === 1 ? 'payment' : 'payments' }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Underline Status Tabs -->
      <div class="flex items-center gap-5 -mb-px border-t border-border pt-2.5 overflow-x-auto no-scrollbar">
        <button
          v-for="tab in statusOptions"
          :key="tab.value || 'ALL'"
          type="button"
          class="pb-2.5 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer"
          :class="selectedStatus === tab.value ? 'border-primary text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground font-medium'"
          @click="selectedStatus = tab.value; onFilterChange()"
        >
          {{ tab.value ? tab.label.charAt(0) + tab.label.slice(1).toLowerCase() : 'All Orders' }}
        </button>
      </div>
    </div>

    <!-- Borderless Inline Filter Toolbar -->
    <div class="py-3 border-b border-border flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
      <div class="flex items-center gap-2 flex-1 flex-wrap">
        <div class="w-full sm:w-64">
          <Input
            id="order-search-input"
            v-model="search"
            type="text"
            placeholder="Search order # or customer…"
            class="h-8 text-xs font-mono"
            @input="onSearchInput"
          >
            <template #prefix>
              <Search :size="14" />
            </template>
          </Input>
        </div>

        <SelectField
          id="order-channel-filter"
          v-model="selectedChannel"
          :options="channelOptions"
          placeholder="All Channels"
          class="h-8 w-36 text-xs"
          @change="onFilterChange"
        />

        <MetaDateRangePicker
          id="order-date-range"
          v-model:preset="datePreset"
          v-model:date-from="dateFrom"
          v-model:date-to="dateTo"
          @apply="onDateRangeApply"
        />
      </div>

      <Button id="btn-reset-orders" variant="ghost" size="sm" class="h-8 text-xs px-2.5 self-start lg:self-auto" @click="resetFilters">
        Reset
      </Button>
    </div>

    <!-- Error Alert -->
    <Alert v-if="orderStore.error" variant="error" class="mt-3 flex items-center justify-between">
      <div class="flex items-center gap-2">
        <AlertCircle :size="16" />
        <span>{{ orderStore.error }}</span>
      </div>
      <Button variant="ghost" size="sm" @click="onRefresh">Retry</Button>
    </Alert>

    <!-- Full-Bleed Hairline Table Area -->
    <div class="overflow-hidden">
      <div v-if="orderStore.loading && orderStore.orders.length === 0" class="p-6 space-y-3">
        <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
      </div>

      <EmptyState
        v-else-if="orderStore.orders.length === 0"
        :icon="Receipt"
        title="No orders found"
        description="No sales transactions match your current search or date filter criteria."
      />

      <div v-else class="overflow-x-auto">
        <Table class="border-0 rounded-none shadow-none">
          <TableHeader>
            <TableRow class="bg-muted/40">
              <TableHead>Order #</TableHead>
              <TableHead>Sales Channel</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead class="font-mono">Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead class="font-mono">Date</TableHead>
              <TableHead class="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="o in orderStore.orders"
              :key="o.id"
              class="hover:bg-surface-subtle/80 transition-colors"
            >
              <TableCell class="font-mono text-xs font-semibold text-primary">
                {{ o.order_number }}
              </TableCell>
              <TableCell>
                <Badge variant="neutral" class="text-xs px-2 py-0.5 font-medium">
                  {{ o.channel?.name ?? 'Main POS' }}
                </Badge>
              </TableCell>
              <TableCell>
                <div class="flex flex-col items-start gap-1 max-w-[240px]">
                  <div v-if="o.customer" class="font-semibold text-foreground flex items-center gap-1.5 max-w-full">
                    <User :size="13" class="text-muted-foreground shrink-0" />
                    <span class="truncate">{{ o.customer.name }}</span>
                  </div>
                  <span v-else class="text-xs text-muted-foreground italic">Walk-in Customer</span>
                  <span
                    v-if="getOrderLocation(o)"
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted/60 text-muted-foreground border border-border/60 max-w-full"
                    :title="getOrderLocation(o)"
                  >
                    <MapPin :size="10" class="shrink-0" />
                    <span class="truncate">{{ getOrderLocation(o) }}</span>
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <div class="flex flex-col items-start gap-1">
                  <span class="font-mono text-sm font-bold text-foreground tabular-nums">
                    {{ fmtMoney(o.total_amount) }}
                  </span>
                  <span
                    v-if="getOrderPaymentMethod(o)"
                    class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border leading-none"
                    :class="getPaymentBadgeClass(getOrderPaymentMethod(o))"
                  >
                    {{ getOrderPaymentMethod(o) }}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <Badge :variant="getOrderStatus(o.status).variant" class="text-xs px-2 py-0.5">
                  {{ getOrderStatus(o.status).label }}
                </Badge>
              </TableCell>
              <TableCell class="font-mono text-xs text-muted-foreground">
                {{ fmtDate(o.created_at) }}
              </TableCell>
              <TableCell class="text-right">
                <Button
                  :id="`btn-view-order-${o.id}`"
                  variant="ghost"
                  size="sm"
                  class="h-8 px-2.5 text-xs text-primary hover:text-cta"
                  @click="openOrderDetails(o.id)"
                >
                  View Details
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <!-- Infinite Scroll & Load More Trigger -->
      <LoadMoreTrigger
        :loading="orderStore.loadingMore"
        :has-more="Boolean(orderStore.meta && page < orderStore.meta.last_page)"
        :total-loaded="orderStore.orders.length"
        :total="orderStore.meta?.total ?? null"
        :error="orderStore.error"
        @load-more="handleLoadMore"
        @retry="loadOrders(page > 1)"
      />
    </div>

    <!-- Order Detail Slide-Over Drawer -->
    <Dialog :open="!!orderStore.selectedOrder || orderStore.detailLoading" @update:open="(val) => { if (!val) closeModal(); }">
      <SheetContent class="sm:max-w-xl p-0">
        <div v-if="orderStore.detailLoading" class="flex-1 flex flex-col items-center justify-center text-muted-foreground text-xs gap-2 p-8">
          <Loader2 :size="20" class="animate-spin text-primary" />
          <span>Loading order breakdown &amp; receipt…</span>
        </div>

        <template v-else-if="orderStore.selectedOrder">
          <div class="px-5 py-4 border-b border-border pr-12 shrink-0">
            <DialogHeader class="border-b-0 pb-0 pr-0">
            <div class="flex items-center justify-between">
              <div>
                <span class="text-xs uppercase tracking-wider text-muted-foreground block font-semibold">Transaction Record</span>
                <DialogTitle class="font-display text-xl font-bold flex items-center gap-2 mt-0.5">
                  <span class="font-mono text-primary">{{ orderStore.selectedOrder.order_number }}</span>
                  <button
                    class="p-1 rounded hover:bg-surface-subtle text-muted-foreground hover:text-foreground transition-colors"
                    @click="copyOrderNumber(orderStore.selectedOrder.order_number)"
                    title="Copy Order #"
                  >
                    <Check v-if="isCopied" :size="14" class="text-success" />
                    <Copy v-else :size="14" />
                  </button>
                </DialogTitle>
              </div>
              <div class="flex items-center gap-2">
                <Badge variant="neutral" class="text-xs">
                  {{ orderStore.selectedOrder.channel?.name ?? 'POS Register' }}
                </Badge>
                <Badge :variant="getOrderStatus(orderStore.selectedOrder.status).variant" class="text-xs">
                  {{ getOrderStatus(orderStore.selectedOrder.status).label }}
                </Badge>
              </div>
            </div>
            <DialogDescription class="text-xs text-muted-foreground">
              Processed on {{ fmtDate(orderStore.selectedOrder.created_at) }}
            </DialogDescription>
          </DialogHeader>
          </div>

          <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          <!-- Order Cancelled Status Alert -->
          <Alert v-if="orderStore.selectedOrder.status === 'CANCELLED'" variant="error" class="my-1 text-xs">
            <div class="flex flex-col gap-0.5">
              <div class="font-bold flex items-center gap-1.5 text-destructive">
                <Ban :size="14" />
                <span>Order Cancelled & Stock Returned</span>
              </div>
              <p class="text-muted-foreground text-xs">
                All line items have been restored to active inventory (CANCELLATION_REVERSAL). Customer VIP lifetime spending has been reversed.
              </p>
              <div v-if="orderStore.selectedOrder.notes" class="text-foreground font-medium mt-0.5">
                Cancellation Notes: <span class="italic font-normal">{{ orderStore.selectedOrder.notes }}</span>
              </div>
            </div>
          </Alert>

          <!-- Customer & Order Meta -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div class="p-3 rounded-lg border border-border/80 bg-surface-subtle/60 text-xs">
              <span class="font-semibold text-foreground uppercase tracking-wider text-xs block mb-1">Customer Profile</span>
              <div v-if="orderStore.selectedOrder.customer" class="space-y-0.5">
                <div class="font-bold text-sm text-foreground">{{ orderStore.selectedOrder.customer.name }}</div>
                <div class="font-mono text-muted-foreground flex items-center gap-1.5">
                  <Phone :size="12" class="shrink-0" />
                  <span>{{ orderStore.selectedOrder.customer.phone || 'N/A' }}</span>
                </div>
                <div v-if="orderStore.selectedOrder.customer.email" class="text-muted-foreground flex items-center gap-1.5">
                  <Mail :size="12" class="shrink-0" />
                  <span>{{ orderStore.selectedOrder.customer.email }}</span>
                </div>
              </div>
              <div v-else class="text-muted-foreground italic">
                Walk-in Counter Guest (No CRM profile)
              </div>
            </div>

            <div class="p-3 rounded-lg border border-border/80 bg-surface-subtle/60 text-xs">
              <span class="font-semibold text-foreground uppercase tracking-wider text-xs block mb-1">Transaction Details</span>
              <div class="space-y-1">
                <div class="text-muted-foreground flex items-center justify-between">
                  <span>Sales Channel:</span>
                  <span class="font-semibold text-foreground">{{ orderStore.selectedOrder.channel?.name ?? 'Main POS' }}</span>
                </div>
                <div class="text-muted-foreground flex items-center justify-between">
                  <span>Processed By:</span>
                  <span class="font-semibold text-foreground">{{ orderStore.selectedOrder.seller?.name || orderStore.selectedOrder.user?.name || 'System Cashier' }}</span>
                </div>
                <div class="text-muted-foreground flex items-center justify-between">
                  <span>Date & Time:</span>
                  <span class="font-medium text-foreground">{{ fmtDate(orderStore.selectedOrder.created_at) }}</span>
                </div>
                <div v-if="orderStore.selectedOrder.notes" class="text-muted-foreground pt-0.5 border-t border-border/50">
                  <span class="font-medium text-foreground">Note:</span> {{ orderStore.selectedOrder.notes }}
                </div>
              </div>
            </div>
          </div>

          <!-- Items Breakdown -->
          <div class="py-2">
            <h4 class="text-xs font-semibold uppercase tracking-wider text-foreground mb-2">Purchased Items Breakdown</h4>
            <div class="border border-border rounded-lg overflow-hidden">
              <table class="w-full text-left text-xs">
                <thead>
                  <tr class="bg-muted/40 text-muted-foreground border-b border-border">
                    <th class="py-2.5 px-3">Product / SKU</th>
                    <th class="py-2.5 px-3 text-right font-mono">Unit Price</th>
                    <th class="py-2.5 px-3 text-center font-mono">Qty</th>
                    <th class="py-2.5 px-3 text-right font-mono">Line Total</th>
                    <th v-if="canCancelOrder && orderStore.selectedOrder.status !== 'CANCELLED'" class="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border/60 font-sans">
                  <tr v-for="item in orderStore.selectedOrder.items" :key="item.id">
                    <td class="py-2.5 px-3">
                      <div class="font-semibold text-foreground">{{ item.variant?.product?.name ?? 'Product' }}</div>
                      <span class="font-mono text-xs text-primary">{{ item.variant?.sku ?? 'SKU-N/A' }}</span>
                    </td>
                    <td class="py-2.5 px-3 font-mono text-right text-muted-foreground">{{ fmtMoney(item.unit_price) }}</td>
                    <td class="py-2.5 px-3 font-mono text-center font-bold text-foreground">{{ item.quantity }}</td>
                    <td class="py-2.5 px-3 font-mono text-right font-bold text-foreground">{{ fmtMoney(item.total_price) }}</td>
                    <td v-if="canCancelOrder && orderStore.selectedOrder.status !== 'CANCELLED'" class="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded border border-border text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                        @click="openSwapModal(item)"
                      >
                        <ArrowLeftRight :size="11" />
                        <span>Swap</span>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Returned Items History (Partial Cancellations) -->
          <div v-if="orderStore.selectedOrder.returns && orderStore.selectedOrder.returns.length > 0" class="py-2">
            <h4 class="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
              <RotateCcw :size="13" />
              <span>Returned Items ({{ orderStore.selectedOrder.returns.length }})</span>
            </h4>
            <div class="border border-amber-500/30 bg-amber-500/5 rounded-lg overflow-hidden">
              <table class="w-full text-left text-xs">
                <thead>
                  <tr class="bg-amber-500/10 text-amber-900 dark:text-amber-200 border-b border-amber-500/20">
                    <th class="py-2 px-3">Item</th>
                    <th class="py-2 px-3">Reason / By</th>
                    <th class="py-2 px-3 text-center font-mono">Qty</th>
                    <th class="py-2 px-3 text-right font-mono">Line Refund</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-amber-500/15">
                  <tr v-for="ret in orderStore.selectedOrder.returns" :key="ret.id">
                    <td class="py-2 px-3">
                      <div class="font-semibold text-foreground">{{ ret.product_name }}</div>
                      <span class="font-mono text-xs text-muted-foreground">
                        {{ ret.variant_label || ret.sku || '—' }}
                      </span>
                    </td>
                    <td class="py-2 px-3 text-muted-foreground">
                      <div class="text-foreground">{{ ret.reason }}</div>
                      <div v-if="ret.cancelled_by_user?.name" class="text-xs">by {{ ret.cancelled_by_user.name }}</div>
                    </td>
                    <td class="py-2 px-3 font-mono text-center font-bold text-foreground">{{ ret.quantity_returned }}</td>
                    <td class="py-2 px-3 font-mono text-right font-bold text-destructive">-{{ fmtMoney(ret.line_refund) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Payment & Financial Totals -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            <div class="p-3 rounded-lg border border-border/80 bg-surface-subtle/40 text-xs">
              <div class="flex items-center justify-between mb-2">
                <span class="font-semibold text-foreground uppercase tracking-wider text-xs">Payment Receipts</span>
                <button
                  v-if="canChangePaymentMethod"
                  id="btn-edit-payment-method"
                  type="button"
                  class="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  @click="openPaymentMethodModal"
                >
                  <Pencil :size="11" />
                  <span>Change</span>
                </button>
              </div>
              <div v-if="!orderStore.selectedOrder.payments || orderStore.selectedOrder.payments.length === 0" class="text-muted-foreground text-xs italic">
                No payment transactions recorded.
              </div>
              <div v-else class="space-y-1.5">
                <div
                  v-for="p in orderStore.selectedOrder.payments"
                  :key="p.id"
                  class="flex items-center justify-between p-2 rounded bg-surface border border-border text-xs"
                >
                  <div>
                    <span class="font-semibold text-foreground capitalize">{{ p.payment_method }}</span>
                    <div v-if="p.transaction_ref" class="text-xs font-mono text-muted-foreground">Ref: {{ p.transaction_ref }}</div>
                  </div>
                  <div class="text-right">
                    <span class="font-mono font-bold text-foreground tabular-nums">{{ fmtMoney(p.amount) }}</span>
                    <Badge variant="success" class="text-xs px-1.5 py-0 block mt-0.5">Paid</Badge>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-3 rounded-lg border border-border/80 bg-surface-subtle/40 text-xs space-y-1.5">
              <div class="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span class="font-mono font-semibold text-foreground">{{ fmtMoney(orderStore.selectedOrder.subtotal) }}</span>
              </div>
              <div class="flex justify-between items-center text-muted-foreground">
                <div class="flex items-center gap-1.5">
                  <span>Discount</span>
                  <button
                    v-if="canCancelOrder && orderStore.selectedOrder.status !== 'CANCELLED'"
                    id="btn-edit-order-discount"
                    type="button"
                    class="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    @click="openDiscountModal"
                  >
                    <Pencil :size="11" />
                    <span>Edit</span>
                  </button>
                </div>
                <span class="font-mono font-semibold text-destructive">- {{ fmtMoney(getEffectiveOrderDiscount(orderStore.selectedOrder)) }}</span>
              </div>
              <div class="flex justify-between text-muted-foreground">
                <span>Delivery Fee</span>
                <span class="font-mono font-semibold text-foreground">{{ fmtMoney(orderStore.selectedOrder.delivery_cost) }}</span>
              </div>
              <div class="flex justify-between border-t border-border pt-1.5 font-bold text-sm text-primary">
                <span>Grand Total</span>
                <span class="font-mono text-base">{{ fmtMoney(orderStore.selectedOrder.total_amount) }}</span>
              </div>
            </div>
          </div>
          </div>

          <DialogFooter class="px-5 py-3.5 bg-background border-t border-border mt-auto flex-row items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-2 flex-wrap">
              <Button
                v-if="canCancelOrder && orderStore.selectedOrder.status !== 'CANCELLED' && (orderStore.selectedOrder.items?.length || 0) > 0"
                id="btn-partial-cancel-order"
                variant="outline"
                size="sm"
                class="gap-1.5 text-xs border-amber-500/50 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10"
                @click="isPartialCancelModalOpen = true"
              >
                <RotateCcw :size="14" />
                <span>Partial Cancel</span>
              </Button>
              <Button
                v-if="canCancelOrder && orderStore.selectedOrder.status !== 'CANCELLED'"
                id="btn-cancel-order"
                variant="destructive"
                size="sm"
                class="gap-1.5 text-xs"
                @click="openCancelModal"
              >
                <Ban :size="14" />
                <span>Cancel Order</span>
              </Button>
            </div>

            <div class="flex items-center gap-2">
              <Button
                id="btn-print-order"
                variant="secondary"
                size="sm"
                class="gap-1.5 text-xs"
                @click="printReceipt(orderStore.selectedOrder.id)"
              >
                <Printer :size="14" />
                <span>Print Receipt</span>
              </Button>
              <Button id="btn-close-order-modal" variant="primary" size="sm" @click="closeModal">
                Close
              </Button>
            </div>
          </DialogFooter>
        </template>
      </SheetContent>
    </Dialog>

    <!-- Partial Cancel / Return Modal -->
    <PartialCancelOrderDialog
      v-model:open="isPartialCancelModalOpen"
      :order="orderStore.selectedOrder"
      @success="handlePartialCancelSuccess"
    />

    <!-- Swap Size / Option Modal -->
    <SwapOrderItemDialog
      v-model:open="isSwapModalOpen"
      :order="orderStore.selectedOrder"
      :item="swapTargetItem"
      @success="handlePartialCancelSuccess"
    />

    <!-- Change Payment Method Modal -->
    <Dialog :open="isPaymentMethodModalOpen" @update:open="(val) => { if (!isSavingPaymentMethod) isPaymentMethodModalOpen = val }">
      <DialogContent class="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle class="font-display flex items-center gap-2 text-foreground">
            <Pencil :size="16" class="text-primary" />
            <span>Change Payment Method</span>
          </DialogTitle>
          <DialogDescription class="text-xs">
            Order <strong class="font-mono text-foreground">#{{ orderStore.selectedOrder?.order_number }}</strong> — records an audit note and notifies Telegram.
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-wrap gap-2 py-2">
          <button
            v-for="pm in PAYMENT_METHOD_OPTIONS"
            :key="pm"
            type="button"
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer"
            :class="editPaymentMethodValue.toLowerCase() === pm.toLowerCase()
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-surface-subtle text-foreground border-border hover:border-primary/60'"
            @click="editPaymentMethodValue = pm; paymentMethodError = ''"
          >
            {{ pm }}
          </button>
        </div>

        <p v-if="paymentMethodError" class="text-xs font-semibold text-destructive">{{ paymentMethodError }}</p>

        <DialogFooter class="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" :disabled="isSavingPaymentMethod" @click="isPaymentMethodModalOpen = false">
            Cancel
          </Button>
          <Button id="btn-save-payment-method" variant="primary" size="sm" :disabled="isSavingPaymentMethod" @click="savePaymentMethod">
            <Loader2 v-if="isSavingPaymentMethod" :size="14" class="animate-spin mr-1.5" />
            <span>Save Method</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Edit Order Discount Modal -->
    <Dialog :open="isDiscountModalOpen" @update:open="(val) => { if (!isSavingDiscount) isDiscountModalOpen = val }">
      <DialogContent class="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle class="font-display flex items-center gap-2 text-foreground">
            <Pencil :size="16" class="text-primary" />
            <span>Edit Order Discount</span>
          </DialogTitle>
          <DialogDescription class="text-xs">
            Order <strong class="font-mono text-foreground">#{{ orderStore.selectedOrder?.order_number }}</strong> — adjust or remove the discount and recalculate the total.
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-col gap-3 py-2 text-xs">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="font-semibold text-foreground">Discount ($)</label>
              <button
                type="button"
                class="text-xs font-semibold text-destructive hover:underline cursor-pointer"
                @click="editDiscountValue = '0.00'; editDiscountError = ''"
              >
                Remove ($0)
              </button>
            </div>
            <Input
              id="input-edit-order-discount"
              v-model="editDiscountValue"
              type="text"
              inputmode="decimal"
              class="font-mono text-right"
              placeholder="0.00"
              @keyup.enter="saveOrderDiscount"
            />
            <p v-if="editDiscountError" class="text-xs font-semibold text-destructive">
              {{ editDiscountError }}
            </p>
            <div v-else class="flex justify-between text-muted-foreground pt-1">
              <span>Subtotal: <strong class="font-mono text-foreground">{{ fmtMoney(editDiscountSubtotal) }}</strong></span>
              <span v-if="editDiscountPreviewTotal !== null">
                New Total: <strong class="font-mono text-primary">{{ fmtMoney(editDiscountPreviewTotal) }}</strong>
              </span>
              <span v-else class="text-destructive font-medium">Exceeds subtotal</span>
            </div>
          </div>
        </div>

        <DialogFooter class="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" :disabled="isSavingDiscount" @click="isDiscountModalOpen = false">
            Cancel
          </Button>
          <Button id="btn-save-order-discount" variant="primary" size="sm" :disabled="isSavingDiscount" @click="saveOrderDiscount">
            <Loader2 v-if="isSavingDiscount" :size="14" class="animate-spin mr-1.5" />
            <span>Save Discount</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Order Cancellation Confirmation Modal -->
    <Dialog :open="isCancelModalOpen" @update:open="(val) => { isCancelModalOpen = val }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle class="font-display text-destructive flex items-center gap-2">
            <AlertCircle :size="18" />
            <span>Cancel Order & Restore Stock</span>
          </DialogTitle>
          <DialogDescription class="text-xs">
            Cancelling order <strong class="font-mono text-foreground">#{{ orderStore.selectedOrder?.order_number }}</strong> will immediately return all item quantities to warehouse stock and record an audited ledger reversal.
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-col gap-3 py-2 text-xs">
          <div class="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-900 dark:text-amber-200 text-xs">
            <strong>Inventory Impact:</strong> {{ orderStore.selectedOrder?.items?.length }} line item(s) will be returned to stock (+quantity) via a <code class="font-mono font-bold">CANCELLATION_REVERSAL</code> movement.
          </div>

          <div>
            <label class="block text-xs font-semibold text-foreground mb-1">Cancellation Reason / Notes *</label>
            <Input
              v-model="cancelReason"
              placeholder="e.g. Customer changed mind, defect return, accidental order"
              class="h-9 bg-surface text-xs"
            />
          </div>
        </div>

        <DialogFooter class="gap-2 sm:gap-0 mt-3">
          <Button variant="outline" size="sm" :disabled="isCancelling" @click="isCancelModalOpen = false">
            Keep Active
          </Button>
          <Button
            variant="destructive"
            size="sm"
            :disabled="isCancelling"
            class="gap-1.5"
            @click="confirmCancelOrder"
          >
            <Loader2 v-if="isCancelling" :size="14" class="animate-spin" />
            <Ban v-else :size="14" />
            <span>{{ isCancelling ? 'Cancelling…' : 'Confirm Cancellation' }}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
