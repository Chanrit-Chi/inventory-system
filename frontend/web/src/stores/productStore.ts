import { defineStore } from 'pinia'
import { ref } from 'vue'
import api, { ApiError } from '@/api/axios'

export interface ProductVariant {
  id: string
  product_id: string
  sku: string
  barcode: string | null
  cost_price: number | string
  selling_price: number | string
  quantity_on_hand: number
  reorder_level: number
  is_active: boolean
  attribute_values?: Array<{
    id: string
    value_name: string
    attribute?: { id: string; name: string }
  }>
  attributeValues?: Array<{
    id: string
    value_name: string
    attribute?: { id: string; name: string }
  }>
  product?: {
    id: string
    name: string
  }
}

export interface ProductCustomOption {
  name: string
  values: string[]
}

export interface Product {
  id: string
  name: string
  barcode: string | null
  prompt_variant_on_scan?: boolean
  custom_options?: ProductCustomOption[] | null
  purchase_price: number | string
  selling_price: number | string
  default_reorder_level: number
  image_url: string | null
  is_active: boolean
  category_id: string | null
  description: string | null
  category?: { id: string; name: string } | null
  variants?: ProductVariant[]
  created_at?: string
  updated_at?: string
}

export interface PaginationMeta {
  current_page: number
  last_page: number
  total: number
  per_page: number
}

export interface CreateVariantInput {
  name?: string
  sku?: string
  barcode?: string | null
  purchase_price?: number
  selling_price?: number
  cost_price?: number
  quantity_on_hand?: number
  reorder_level?: number
  is_active?: boolean
  attribute_values?: Array<{
    attribute_id?: string
    attribute_value_id?: string
    id?: string
    attribute_name?: string
    value_name?: string
  } | string>
}

export interface CreateProductPayload {
  name: string
  barcode?: string
  prompt_variant_on_scan?: boolean
  custom_options?: ProductCustomOption[] | null
  purchase_price: number
  selling_price: number
  default_reorder_level?: number
  image_url?: string
  is_active?: boolean
  category_id?: string
  description?: string
  attributes?: Array<{
    attribute_id: string
    value_ids: string[]
  }>
  variants?: CreateVariantInput[]
  product_type?: string
  initial_stock?: number
}

export type CreateProductRequest = CreateProductPayload | FormData

export interface UpdateVariantInput {
  id?: string
  name?: string
  sku?: string
  barcode?: string | null
  purchase_price?: number
  selling_price?: number
  cost_price?: number
  quantity_on_hand?: number
  reorder_level?: number
  is_active?: boolean
  attribute_values?: any[]
}

export interface UpdateProductPayload {
  name?: string
  barcode?: string | null
  prompt_variant_on_scan?: boolean
  custom_options?: ProductCustomOption[] | null
  purchase_price?: number
  selling_price?: number
  default_reorder_level?: number
  image_url?: string | null
  is_active?: boolean
  description?: string | null
  category_id?: string | null
  variants?: UpdateVariantInput[]
}

export const useProductStore = defineStore('products', () => {
  const products = ref<Product[]>([])
  const selectedProduct = ref<Product | null>(null)
  const meta = ref<PaginationMeta | null>(null)
  const loading = ref(false)
  const loadingMore = ref(false)
  const mutating = ref(false)
  const error = ref<string | null>(null)
  const fieldErrors = ref<Record<string, string[]> | null>(null)

  // List-view scroll/filter state — persists across navigation without keep-alive
  const listScrollY = ref(0)
  const listPage = ref(1)
  const listSearch = ref('')
  const listFilter = ref('all')
  const listCategoryFilter = ref<string | null>(null)
  const listSort = ref('created_at:desc')

  async function fetchProducts(
    params: {
      page?: number
      search?: string
      is_active?: boolean | string
      category_id?: string
      sort_by?: string
      sort_direction?: 'asc' | 'desc'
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
      const res = await api.get('/products', { params })
      const incoming = res.data.data ?? []
      if (append) {
        const existingIds = new Set(products.value.map(p => p.id))
        products.value = [...products.value, ...incoming.filter((p: Product) => !existingIds.has(p.id))]
      } else {
        products.value = incoming
      }
      meta.value = res.data.meta ?? null
      return products.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to load products.'
      }
      throw e
    } finally {
      loading.value = false
      loadingMore.value = false
    }
  }

  async function fetchProduct(id: string) {
    loading.value = true
    error.value = null
    try {
      const res = await api.get(`/products/${id}`)
      selectedProduct.value = res.data.data
      return selectedProduct.value
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to load product.'
      }
      throw e
    } finally {
      loading.value = false
    }
  }

  async function createProduct(payload: CreateProductRequest) {
    mutating.value = true
    error.value = null
    fieldErrors.value = null
    try {
      const config = payload instanceof FormData
        ? { headers: { 'Content-Type': 'multipart/form-data' } }
        : undefined
      const res = await api.post('/products', payload, config)
      return res.data.data
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
        fieldErrors.value = e.errors || null
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to create product.'
      }
      throw e
    } finally {
      mutating.value = false
    }
  }

  async function updateProduct(id: string, payload: UpdateProductPayload) {
    mutating.value = true
    error.value = null
    fieldErrors.value = null
    try {
      const res = await api.put(`/products/${id}`, payload)
      if (selectedProduct.value && selectedProduct.value.id === id) {
        selectedProduct.value = { ...selectedProduct.value, ...res.data.data }
      }
      // Update in products array if present
      const index = products.value.findIndex(p => p.id === id)
      if (index !== -1) {
        products.value[index] = { ...products.value[index], ...res.data.data }
      }
      return res.data.data
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
        fieldErrors.value = e.errors || null
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to update product.'
      }
      throw e
    } finally {
      mutating.value = false
    }
  }

  async function deleteProduct(id: string) {
    mutating.value = true
    error.value = null
    try {
      await api.delete(`/products/${id}`)
      products.value = products.value.filter(p => p.id !== id)
      if (selectedProduct.value?.id === id) {
        selectedProduct.value = null
      }
      if (meta.value) {
        meta.value.total = Math.max(0, meta.value.total - 1)
      }
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        error.value = e.message
      } else {
        error.value = e instanceof Error ? e.message : 'Failed to delete product.'
      }
      throw e
    } finally {
      mutating.value = false
    }
  }

  async function toggleProductStatus(product: Product, targetActive?: boolean) {
    const is_active = targetActive !== undefined ? targetActive : !product.is_active
    return updateProduct(product.id, { is_active })
  }

  async function exportProducts(params: {
    scope: 'filtered' | 'all'
    search?: string
    is_active?: boolean | string
    category_id?: string
    sort_by?: string
    sort_direction?: 'asc' | 'desc'
  }): Promise<string> {
    try {
      const res = await api.get('/products/export', {
        params,
        responseType: 'blob',
      })

      const disposition = String(res.headers?.['content-disposition'] || res.headers?.['Content-Disposition'] || '')
      const match = disposition.match(/filename="?([^"]+)"?/i)
      const fallbackDate = new Date().toISOString().slice(0, 10)
      const filename = match?.[1] || (params.scope === 'all'
        ? `products_export_all_${fallbackDate}.xlsx`
        : `products_export_${fallbackDate}.xlsx`)

      const url = URL.createObjectURL(
        new Blob([res.data], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
      )
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      return filename
    } catch (e: unknown) {
      let msg = e instanceof ApiError ? e.message : 'Failed to export products.'
      const errObj = e as { response?: { data?: Blob } }
      if (errObj?.response?.data instanceof Blob) {
        try {
          const text = await errObj.response.data.text()
          const parsed = JSON.parse(text)
          if (parsed?.message) msg = String(parsed.message)
        } catch {
          // Keep default error message
        }
      }
      error.value = msg
      throw new Error(msg)
    }
  }

  return {
    products,
    selectedProduct,
    meta,
    loading,
    loadingMore,
    mutating,
    error,
    fieldErrors,
    listScrollY,
    listPage,
    listSearch,
    listFilter,
    listCategoryFilter,
    listSort,
    fetchProducts,
    fetchProduct,
    createProduct,
    updateProduct,
    deleteProduct,
    toggleProductStatus,
    exportProducts,
  }
})
