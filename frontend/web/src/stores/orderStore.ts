import { defineStore, acceptHMRUpdate } from 'pinia'
import { ref } from 'vue'
import api, { ApiError } from '@/api/axios'

export interface OrderItem {
  id: string
  order_id?: string
  product_id?: string
  variant_id: string
  quantity: number
  unit_price: number | string
  total_price: number | string
  options?: Record<string, string> | null
  product?: {
    id: string
    name: string
  }
  variant?: {
    id: string
    product_id?: string
    sku: string
    barcode: string | null
    cost_price?: number | string
    selling_price?: number | string
    product?: {
      id: string
      name: string
    }
    attribute_values?: Array<{
      value_name: string
      attribute?: { name: string }
    }>
    attributeValues?: Array<{
      value_name: string
      attribute?: { name: string }
    }>
  }
}

export interface Payment {
  id: string
  order_id?: string
  payment_method: string
  amount: number | string
  status: string
  transaction_ref?: string | null
  proof_image_url?: string | null
  paid_at?: string | null
}

export interface SalesChannel {
  id: string
  name: string
  image_url?: string | null
  is_active: boolean
}

export interface OrderReturn {
  id: string
  order_id: string
  order_item_id?: string | null
  product_id?: string | null
  variant_id?: string | null
  product_name: string
  sku?: string | null
  variant_label?: string | null
  quantity_returned: number
  unit_price: number | string
  line_refund: number | string
  order_refund_total: number | string
  discount_before?: number | string
  discount_after?: number | string
  delivery_refunded?: number | string
  tax_refunded?: number | string
  reason: string
  cancelled_by?: string | null
  cancelled_by_user?: { id: string; name: string; role?: string } | null
  created_at: string
}

export interface PartialCancelPayload {
  items: Array<{ order_item_id: string; quantity: number }>
  discount_mode: 'prorate' | 'remove' | 'keep' | 'manual'
  new_discount?: number
  refund_delivery: boolean
  reason: string
}

export interface SwapOrderItemPayload {
  new_variant_id: string
  quantity?: number
  new_options?: Record<string, string>
  reason: string
}

export interface Order {
  id: string
  order_number: string
  channel_id: string
  customer_id: string | null
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED' | string
  subtotal: number | string
  discount: number | string
  discount_amount?: number | string
  tax_rate?: number | string
  tax_amount?: number | string
  delivery_cost: number | string
  total_amount: number | string
  delivery_address?: string | null
  region?: string | null
  notes?: string | null
  created_at: string
  channel?: SalesChannel
  customer?: {
    id: string
    name: string
    phone: string
    email?: string | null
    address?: string | null
  } | null
  items?: OrderItem[]
  returns?: OrderReturn[]
  payments?: Payment[]
  user?: { id: string; name: string } | null
  seller?: { id: string; name: string } | null
}

export interface OrderPaginationMeta {
  current_page: number
  last_page: number
  total: number
  per_page: number
}

export const useOrderStore = defineStore('orders', () => {
  const orders = ref<Order[]>([])
  const selectedOrder = ref<Order | null>(null)
  const meta = ref<OrderPaginationMeta | null>(null)
  const channels = ref<SalesChannel[]>([])
  const loading = ref(false)
  const loadingMore = ref(false)
  const detailLoading = ref(false)
  const error = ref<string | null>(null)

  async function fetchChannels() {
    try {
      const res = await api.get('/sales-channels')
      channels.value = res.data.data ?? []
      return channels.value
    } catch {
      channels.value = []
      return []
    }
  }

  async function fetchOrders(
    params: {
      page?: number
      status?: string
      channel_id?: string
      date_from?: string
      date_to?: string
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
      const res = await api.get('/orders', { params })
      const incoming = res.data.data ?? []
      if (append) {
        const existingIds = new Set(orders.value.map(o => o.id))
        orders.value = [...orders.value, ...incoming.filter((o: Order) => !existingIds.has(o.id))]
      } else {
        orders.value = incoming
      }
      meta.value = res.data.meta ?? null
      return orders.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to load orders.'
      }
      throw e
    } finally {
      loading.value = false
      loadingMore.value = false
    }
  }

  async function fetchOrder(id: string) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.get(`/orders/${id}`)
      selectedOrder.value = res.data.data
      return selectedOrder.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to load order details.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  async function updateOrderStatus(id: string, status: string, notes?: string, paymentMethod?: string) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.patch(`/orders/${id}/status`, {
        status,
        notes,
        payment_method: paymentMethod,
      })
      const updated = res.data.data
      if (selectedOrder.value && selectedOrder.value.id === id) {
        selectedOrder.value = { ...selectedOrder.value, ...updated }
      }
      const idx = orders.value.findIndex(o => o.id === id)
      if (idx !== -1) {
        orders.value[idx] = { ...orders.value[idx], ...updated }
      }
      return updated
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to update order status.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  async function updateOrder(
    id: string,
    payload: {
      discount?: number
      notes?: string
      delivery_address?: string
      region?: string
      payment_method?: string
      seller_id?: string | null
    }
  ) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.patch(`/orders/${id}`, payload)
      const updated = res.data.data
      if (selectedOrder.value && selectedOrder.value.id === id) {
        selectedOrder.value = updated
      }
      const idx = orders.value.findIndex(o => o.id === id)
      if (idx !== -1) {
        orders.value[idx] = updated
      }
      return updated as Order
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to update order.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  async function swapOrderItem(orderId: string, itemId: string, payload: SwapOrderItemPayload) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.post(`/orders/${orderId}/items/${itemId}/swap`, payload)
      const updated = res.data.data
      if (selectedOrder.value && selectedOrder.value.id === orderId) {
        selectedOrder.value = updated
      }
      const idx = orders.value.findIndex(o => o.id === orderId)
      if (idx !== -1) {
        orders.value[idx] = updated
      }
      return { data: updated as Order, message: String(res.data.message || '') }
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to swap item.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  async function partialCancelOrder(id: string, payload: PartialCancelPayload) {
    detailLoading.value = true
    error.value = null
    try {
      const res = await api.post(`/orders/${id}/partial-cancel`, payload)
      const updated = res.data.data
      if (selectedOrder.value && selectedOrder.value.id === id) {
        selectedOrder.value = updated
      }
      const idx = orders.value.findIndex(o => o.id === id)
      if (idx !== -1) {
        orders.value[idx] = updated
      }
      return { data: updated as Order, message: String(res.data.message || '') }
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to partially cancel order.'
      }
      throw e
    } finally {
      detailLoading.value = false
    }
  }

  function clearSelectedOrder() {
    selectedOrder.value = null
  }

  return {
    orders,
    selectedOrder,
    meta,
    channels,
    loading,
    loadingMore,
    detailLoading,
    error,
    fetchChannels,
    fetchOrders,
    fetchOrder,
    updateOrderStatus,
    updateOrder,
    swapOrderItem,
    partialCancelOrder,
    clearSelectedOrder,
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useOrderStore, import.meta.hot))
}
