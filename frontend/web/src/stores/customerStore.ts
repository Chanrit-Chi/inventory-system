import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api, { ApiError } from '@/api/axios'

export interface CustomerOrderItem {
  id: string
  product_id: string
  variant_id?: string | null
  quantity: number
  unit_price: number | string
  total_price: number | string
  subtotal?: number | string
  discount_amount?: number | string
  final_amount?: number | string
  product?: {
    id: string
    name: string
    sku?: string
    unit?: string
    barcode?: string
  }
  variant?: {
    id: string
    sku?: string
    name?: string
    option_values?: Record<string, string>
  }
}

export interface CustomerOrder {
  id: string
  order_number: string
  channel_id: string
  customer_id: string
  status: string
  total_amount: number | string
  created_at: string
  channel?: { id: string; name: string }
  items?: CustomerOrderItem[]
  payments?: Array<{
    id: string
    payment_method: string
    amount: number | string
    status: string
  }>
}

export interface Customer {
  id: string
  name: string
  email: string | null
  phone: string
  address: string | null
  total_purchased: number
  total_spent: number | string
  last_purchase_at: string | null
  created_at?: string
  orders?: CustomerOrder[]
}

export interface CustomerPaginationMeta {
  current_page: number
  last_page: number
  total: number
  per_page: number
}

export const useCustomerStore = defineStore('customers', () => {
  const customers = ref<Customer[]>([])
  const selectedCustomer = ref<Customer | null>(null)
  const meta = ref<CustomerPaginationMeta | null>(null)
  const loading = ref(false)
  const loadingMore = ref(false)
  const detailLoading = ref(false)
  const error = ref<string | null>(null)
  const listDrifted = ref(false)

  const summaryStats = computed(() => {
    const metaAny = meta.value as any
    const totalCustomers = metaAny?.total ?? customers.value.length
    const totalSpend = metaAny?.total_spend !== undefined
      ? Number(metaAny.total_spend)
      : customers.value.reduce((acc, c) => acc + (parseFloat(String(c.total_spent)) || 0), 0)
    const avgLtv = metaAny?.avg_ltv !== undefined
      ? Number(metaAny.avg_ltv)
      : (customers.value.length > 0 ? totalSpend / customers.value.length : 0)
    const vipCount = metaAny?.vip_count !== undefined
      ? Number(metaAny.vip_count)
      : undefined
    return {
      totalCustomers,
      totalSpend,
      avgLtv,
      vipCount,
    }
  })

  async function fetchCustomers(
    params: {
      page?: number
      search?: string
    } = {},
    append = false
  ) {
    if (append) {
      loadingMore.value = true
    } else {
      loading.value = true
    }
    error.value = null
    try {
      const res = await api.get('/customers', { params })
      const incoming = res.data.data ?? []
      const prevTotal = meta.value?.total
      const nextMeta = res.data.meta ?? null
      if (append) {
        const existingIds = new Set(customers.value.map(c => c.id))
        const fresh = incoming.filter((c: Customer) => !existingIds.has(c.id))
        const droppedDuplicates = incoming.length - fresh.length
        customers.value = [...customers.value, ...fresh]
        if (
          droppedDuplicates > 0 &&
          nextMeta &&
          (customers.value.length < nextMeta.total ||
            (prevTotal !== undefined && prevTotal !== nextMeta.total))
        ) {
          listDrifted.value = true
        }
      } else {
        customers.value = incoming
        listDrifted.value = false
      }
      meta.value = nextMeta
      return customers.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to fetch customers.'
      }
      throw e
    } finally {
      loading.value = false
      loadingMore.value = false
    }
  }

  async function fetchCustomer(id: string) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.get(`/customers/${id}`)
      selectedCustomer.value = res.data.data
      return selectedCustomer.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to fetch customer details.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  return {
    customers,
    selectedCustomer,
    meta,
    loading,
    loadingMore,
    detailLoading,
    error,
    listDrifted,
    summaryStats,
    fetchCustomers,
    fetchCustomer,
  }
})
