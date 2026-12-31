import React, { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../theme/tokens'
import { fetchProductById, reviseOrder } from '../../api/endpoints'
import { sortVariants } from '../../utils/variantSort'
import type {
  Order,
  OrderItem,
  Product,
  ProductVariant,
  ReviseOrderItemPayload,
  ReviseOrderPayload,
} from '../../types'

export const REVISE_ORDER_REASONS = [
  'Customer requested change',
  'Wrong size tapped at POS',
  'Customer cancelled item',
  'Wrong color option',
  'Other',
] as const

const PAYMENT_METHODS = [
  { id: 'ABA QR', label: 'ABA / KHQR', icon: 'qr-code' as const, color: '#005F83' },
  { id: 'Cash', label: 'Cash', icon: 'cash' as const, color: '#16A34A' },
  { id: 'ACLEDA', label: 'ACLEDA', icon: 'business' as const, color: '#0D3880' },
  { id: 'Wing', label: 'Wing', icon: 'phone-portrait' as const, color: '#6EBE44' },
  { id: 'Card', label: 'Card', icon: 'card' as const, color: '#7C3AED' },
]

export interface SellerRef {
  id: string
  name: string
  role?: string
  email?: string
  isActive?: boolean
}

export interface UnifiedOrderEditFormProps {
  order: Order
  canEditItems: boolean
  canChangePaymentMethod: boolean
  canReassignSeller: boolean
  selectedSeller: SellerRef | null
  onOpenSellerPicker?: () => void
  onClose: () => void
  onSuccess: (updatedOrder: Order, message?: string) => void
  onError?: (message: string) => void
}

interface DraftItemState {
  orderItemId: string
  productId: string | null
  productName: string
  origVariantId: string
  origVariantLabel: string
  origQuantity: number
  origUnitPrice: number
  origOptions: Record<string, string>
  variantId: string
  quantity: number
  options: Record<string, string>
  clampNotice?: string | null
}

function getItemTitle(item: OrderItem): string {
  return (
    item.product?.name ||
    (item.variant as { product?: { name?: string } } | undefined)?.product?.name ||
    item.product_name ||
    item.productName ||
    'Product'
  )
}

function getItemProductId(item: OrderItem): string | null {
  return (
    item.product_id ||
    item.product?.id ||
    (item.variant as { product_id?: string; product?: { id?: string } } | undefined)?.product_id ||
    (item.variant as { product?: { id?: string } } | undefined)?.product?.id ||
    null
  )
}

function getVariantLabel(v?: {
  name?: string | null
  sku?: string | null
  attribute_values?: Array<{ value_name?: string | null }> | null
} | null): string {
  if (!v) return 'Default'
  const attrs = (v.attribute_values || [])
    .map((av) => av.value_name)
    .filter(Boolean)
  if (attrs.length > 0) return attrs.join(' / ')
  if (v.name) return v.name
  if (v.sku) return v.sku
  return 'Default'
}

function parseItemOptions(item: OrderItem): Record<string, string> {
  if (!item?.options) return {}
  if (Array.isArray(item.options)) {
    const map: Record<string, string> = {}
    for (const entry of item.options) {
      if (entry?.name && entry?.value) map[entry.name] = String(entry.value)
    }
    return map
  }
  const map: Record<string, string> = {}
  for (const [k, v] of Object.entries(item.options)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      map[k] = String(v)
    }
  }
  return map
}

function normalizeCustomOptions(
  raw: Product['custom_options']
): Array<{ name: string; values: string[] }> {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw
      .filter((g) => g?.name && Array.isArray(g.values) && g.values.length > 0)
      .map((g) => ({ name: g.name, values: g.values.map(String) }))
  }
  return Object.entries(raw)
    .filter(([, vals]) => Array.isArray(vals) && vals.length > 0)
    .map(([name, vals]) => ({ name, values: vals.map(String) }))
}

function normOptionsKey(o: Record<string, string>): string {
  const sorted = Object.keys(o)
    .sort()
    .reduce<Record<string, string>>((acc, k) => {
      const val = o[k]?.trim()
      if (val) acc[k] = val
      return acc
    }, {})
  return JSON.stringify(sorted)
}

function resolveVariantUnitPrice(v: ProductVariant | undefined, fallback: number): number {
  if (!v) return Math.round(fallback * 100) / 100
  const override = parseFloat(String(v.selling_price_override ?? ''))
  if (Number.isFinite(override) && override > 0) return Math.round(override * 100) / 100
  const base = parseFloat(String(v.selling_price ?? ''))
  if (Number.isFinite(base) && base > 0) return Math.round(base * 100) / 100
  return Math.round(fallback * 100) / 100
}

function buildInitialDrafts(items: OrderItem[]): DraftItemState[] {
  return items.map((it) => {
    const opts = parseItemOptions(it)
    return {
      orderItemId: it.id,
      productId: getItemProductId(it),
      productName: getItemTitle(it),
      origVariantId: it.variant_id || '',
      origVariantLabel: getVariantLabel(it.variant),
      origQuantity: Number(it.quantity) || 1,
      origUnitPrice: parseFloat(String(it.unit_price ?? 0)) || 0,
      origOptions: opts,
      variantId: it.variant_id || '',
      quantity: Number(it.quantity) || 1,
      options: { ...opts },
      clampNotice: null,
    }
  })
}

export const UnifiedOrderEditForm: React.FC<UnifiedOrderEditFormProps> = ({
  order,
  canEditItems,
  canChangePaymentMethod,
  canReassignSeller,
  selectedSeller,
  onOpenSellerPicker,
  onClose,
  onSuccess,
  onError,
}) => {
  const orderItems = order.items ?? []
  const origPaymentMethod = order.payments?.[0]?.payment_method || 'ABA QR'
  const origNotes = order.notes || order.note || ''
  const origAddress = order.delivery_address || ''
  const origDiscount = (() => {
    const d = parseFloat(String(order.discount ?? 0)) || 0
    const da = parseFloat(String(order.discount_amount ?? 0)) || 0
    return Math.round((d > 0 ? d : da) * 100) / 100
  })()
  const origDelivery = Math.round((parseFloat(String(order.delivery_cost ?? 0)) || 0) * 100) / 100
  const origTaxRate = parseFloat(String(order.tax_rate ?? 0)) || 0
  const origTaxAmt = Math.round((parseFloat(String(order.tax_amount ?? 0)) || 0) * 100) / 100
  const origTotal = Math.round((parseFloat(String(order.total_amount ?? 0)) || 0) * 100) / 100
  const origSubtotal = useMemo(
    () =>
      orderItems.length > 0
        ? Math.round(
            orderItems.reduce(
              (sum, it) => sum + (parseFloat(String(it.unit_price)) || 0) * (Number(it.quantity) || 0),
              0
            ) * 100
          ) / 100
        : Math.round((parseFloat(String(order.subtotal ?? 0)) || origTotal) * 100) / 100,
    [orderItems, order.subtotal, origTotal]
  )

  const [drafts, setDrafts] = useState<DraftItemState[]>(() => buildInitialDrafts(orderItems))
  const [productsById, setProductsById] = useState<Record<string, Product>>({})
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [productErrors, setProductErrors] = useState<Record<string, string>>({})

  const [notesText, setNotesText] = useState(origNotes)
  const [addressText, setAddressText] = useState(origAddress)
  const [discountText, setDiscountText] = useState(origDiscount.toFixed(2))
  const [discountDirty, setDiscountDirty] = useState(false)
  const [deliveryText, setDeliveryText] = useState(origDelivery.toFixed(2))
  const [deliveryDirty, setDeliveryDirty] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState(origPaymentMethod)

  const [selectedReason, setSelectedReason] = useState<string>(REVISE_ORDER_REASONS[0])
  const [extraReasonNotes, setExtraReasonNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    setDrafts(buildInitialDrafts(order.items ?? []))
    setNotesText(order.notes || order.note || '')
    setAddressText(order.delivery_address || '')
    const d = parseFloat(String(order.discount ?? 0)) || 0
    const da = parseFloat(String(order.discount_amount ?? 0)) || 0
    setDiscountText((d > 0 ? d : da).toFixed(2))
    setDiscountDirty(false)
    setDeliveryText((parseFloat(String(order.delivery_cost ?? 0)) || 0).toFixed(2))
    setDeliveryDirty(false)
    setPaymentMethod(order.payments?.[0]?.payment_method || 'ABA QR')
    setSelectedReason(REVISE_ORDER_REASONS[0])
    setExtraReasonNotes('')
    setFormError(null)
  }, [order.id])

  const uniqueProductIds = useMemo(() => {
    const set = new Set<string>()
    for (const it of orderItems) {
      const pid = getItemProductId(it)
      if (pid) set.add(pid)
    }
    return Array.from(set)
  }, [orderItems])

  useEffect(() => {
    if (!canEditItems || uniqueProductIds.length === 0) return
    let cancelled = false
    setLoadingProducts(true)
    setProductErrors({})

    Promise.allSettled(uniqueProductIds.map((pid) => fetchProductById(pid)))
      .then((results) => {
        if (cancelled) return
        const loaded: Record<string, Product> = {}
        const errs: Record<string, string> = {}
        results.forEach((res, idx) => {
          const pid = uniqueProductIds[idx]
          if (res.status === 'fulfilled' && res.value) {
            loaded[pid] = res.value
          } else {
            errs[pid] = 'Could not load live sizes & stock.'
          }
        })
        setProductsById(loaded)
        setProductErrors(errs)
      })
      .finally(() => {
        if (!cancelled) setLoadingProducts(false)
      })

    return () => {
      cancelled = true
    }
  }, [canEditItems, order.id, uniqueProductIds.join(',')])

  const variantsById = useMemo(() => {
    const map: Record<string, ProductVariant> = {}
    Object.values(productsById).forEach((prod) => {
      ;(prod.variants || []).forEach((v) => {
        map[v.id] = v
      })
    })
    return map
  }, [productsById])

  // Net remaining stock available for any variant_id after accounting for ALL draft items
  const getVariantAvailableAfterDrafts = (
    variantId: string,
    draftList: DraftItemState[],
    excludeOrderItemId?: string
  ): number | null => {
    const variant = variantsById[variantId]
    if (!variant) return null
    const baseStock = Number(variant.quantity_on_hand || 0)
    let origHeld = 0
    let draftHeld = 0
    for (const d of draftList) {
      if (d.origVariantId === variantId) {
        origHeld += d.origQuantity
      }
      if (excludeOrderItemId && d.orderItemId === excludeOrderItemId) {
        continue
      }
      if (d.quantity > 0 && d.variantId === variantId) {
        draftHeld += d.quantity
      }
    }
    return baseStock + origHeld - draftHeld
  }

  const getDraftUnitPrice = (d: DraftItemState): number => {
    if (d.variantId !== d.origVariantId) {
      return resolveVariantUnitPrice(variantsById[d.variantId], d.origUnitPrice)
    }
    return d.origUnitPrice
  }

  const changedItems = useMemo(() => {
    return drafts.filter((d) => {
      const variantChanged = d.variantId !== d.origVariantId
      const qtyChanged = d.quantity !== d.origQuantity
      const optsChanged = normOptionsKey(d.options) !== normOptionsKey(d.origOptions)
      return variantChanged || qtyChanged || optsChanged
    })
  }, [drafts])

  const anyItemChanged = changedItems.length > 0
  const remainingUnits = useMemo(
    () => drafts.reduce((sum, d) => sum + (d.quantity > 0 ? d.quantity : 0), 0),
    [drafts]
  )
  const allRemoved = drafts.length > 0 && remainingUnits === 0

  const newSubtotal = useMemo(() => {
    return Math.round(
      drafts.reduce((sum, d) => sum + (d.quantity > 0 ? getDraftUnitPrice(d) * d.quantity : 0), 0) * 100
    ) / 100
  }, [drafts, variantsById])

  const parsedDiscountInput = useMemo(() => {
    const trimmed = discountText.trim()
    if (!trimmed) return 0
    const n = parseFloat(trimmed)
    return Number.isNaN(n) ? NaN : Math.round(n * 100) / 100
  }, [discountText])

  const parsedDeliveryInput = useMemo(() => {
    const trimmed = deliveryText.trim()
    if (!trimmed) return 0
    const n = parseFloat(trimmed)
    return Number.isNaN(n) ? NaN : Math.round(n * 100) / 100
  }, [deliveryText])

  const discountInvalid =
    canEditItems &&
    !allRemoved &&
    discountDirty &&
    (Number.isNaN(parsedDiscountInput) || parsedDiscountInput < 0 || parsedDiscountInput > newSubtotal)

  const discountAutoClamped =
    canEditItems && !allRemoved && !discountDirty && origDiscount > newSubtotal

  const deliveryInvalid =
    canEditItems && !allRemoved && deliveryDirty && (Number.isNaN(parsedDeliveryInput) || parsedDeliveryInput < 0)

  const effectiveDiscount = allRemoved
    ? 0
    : discountDirty
    ? Number.isNaN(parsedDiscountInput)
      ? 0
      : parsedDiscountInput
    : Math.min(origDiscount, newSubtotal)

  const effectiveDelivery = allRemoved
    ? 0
    : deliveryDirty
    ? Number.isNaN(parsedDeliveryInput)
      ? 0
      : parsedDeliveryInput
    : origDelivery

  const effectiveTax = useMemo(() => {
    if (allRemoved) return 0
    const taxable = Math.max(0, Math.round((newSubtotal - effectiveDiscount) * 100) / 100)
    if (origTaxRate > 0) {
      return Math.round(taxable * (origTaxRate / 100) * 100) / 100
    }
    if (origTaxAmt > 0 && origSubtotal > 0) {
      return Math.round(origTaxAmt * (newSubtotal / origSubtotal) * 100) / 100
    }
    return 0
  }, [allRemoved, newSubtotal, effectiveDiscount, origTaxRate, origTaxAmt, origSubtotal])

  const newTotal = allRemoved
    ? 0
    : Math.max(0, Math.round((newSubtotal - effectiveDiscount + effectiveTax + effectiveDelivery) * 100) / 100)
  const totalDelta = Math.round((newTotal - origTotal) * 100) / 100

  const handleSelectVariant = (orderItemId: string, targetVariantId: string) => {
    setFormError(null)
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.orderItemId !== orderItemId) return d
        const maxForTarget = getVariantAvailableAfterDrafts(targetVariantId, prev, orderItemId)
        if (maxForTarget !== null && maxForTarget <= 0 && targetVariantId !== d.variantId) {
          return d
        }
        let nextQty = d.quantity > 0 ? d.quantity : 1
        let notice: string | null = null
        if (maxForTarget !== null && nextQty > maxForTarget) {
          nextQty = Math.max(0, maxForTarget)
          notice = `Qty adjusted to ${nextQty} (max available stock).`
        }
        return {
          ...d,
          variantId: targetVariantId,
          quantity: nextQty,
          clampNotice: notice,
        }
      })
    )
  }

  const handleStepQty = (orderItemId: string, delta: -1 | 1) => {
    setFormError(null)
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.orderItemId !== orderItemId) return d
        if (delta === -1) {
          return {
            ...d,
            quantity: Math.max(0, d.quantity - 1),
            clampNotice: null,
          }
        }
        const remaining = getVariantAvailableAfterDrafts(d.variantId, prev)
        if (remaining !== null && remaining < 1) {
          return {
            ...d,
            clampNotice: 'No more stock available for this size.',
          }
        }
        return {
          ...d,
          quantity: Math.min(9999, d.quantity + 1),
          clampNotice: null,
        }
      })
    )
  }

  const handleRestoreItem = (orderItemId: string) => {
    setFormError(null)
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.orderItemId !== orderItemId) return d
        const maxAvail = getVariantAvailableAfterDrafts(d.variantId, prev, orderItemId)
        const target = d.origQuantity > 0 ? d.origQuantity : 1
        if (maxAvail !== null && maxAvail <= 0) {
          return { ...d, clampNotice: 'Out of stock — cannot restore.' }
        }
        const restored = maxAvail !== null ? Math.min(target, maxAvail) : target
        return {
          ...d,
          quantity: restored,
          clampNotice: restored < target ? `Restored ${restored} (max available stock).` : null,
        }
      })
    )
  }

  const handleSelectOption = (orderItemId: string, groupName: string, value: string) => {
    setFormError(null)
    setDrafts((prev) =>
      prev.map((d) =>
        d.orderItemId === orderItemId
          ? { ...d, options: { ...d.options, [groupName]: value } }
          : d
      )
    )
  }

  const handleSave = async () => {
    if (discountInvalid) {
      setFormError(`Discount must be between $0.00 and $${newSubtotal.toFixed(2)}.`)
      return
    }
    if (deliveryInvalid) {
      setFormError('Enter a valid delivery cost ($0.00 or higher).')
      return
    }

    let finalReason: string | undefined
    if (anyItemChanged) {
      const trimmedExtra = extraReasonNotes.trim()
      if (selectedReason === 'Other' && !trimmedExtra) {
        setFormError('Please enter a reason when selecting "Other".')
        return
      }
      finalReason =
        selectedReason === 'Other'
          ? trimmedExtra
          : trimmedExtra
          ? `${selectedReason} — ${trimmedExtra}`
          : selectedReason
    }

    const payload: ReviseOrderPayload = {}
    if (canEditItems && anyItemChanged) {
      const itemsPayload: ReviseOrderItemPayload[] = changedItems.map((d) => ({
        order_item_id: d.orderItemId,
        variant_id: d.variantId || d.origVariantId,
        quantity: d.quantity,
        options:
          Object.keys(d.options).length > 0 || normOptionsKey(d.options) !== normOptionsKey(d.origOptions)
            ? d.options
            : undefined,
      }))
      payload.items = itemsPayload
      payload.reason = finalReason
    }
    if (canEditItems && !allRemoved && discountDirty) {
      payload.discount = parsedDiscountInput
    }
    if (canEditItems && !allRemoved && deliveryDirty) {
      payload.delivery_cost = parsedDeliveryInput
    }
    if (addressText !== origAddress) {
      payload.delivery_address = addressText
    }
    if (notesText !== origNotes) {
      payload.notes = notesText
    }
    if (
      canChangePaymentMethod &&
      paymentMethod.trim() !== '' &&
      paymentMethod.trim().toLowerCase() !== origPaymentMethod.trim().toLowerCase()
    ) {
      payload.payment_method = paymentMethod.trim()
    }
    if (canReassignSeller && (selectedSeller?.id || null) !== (order.seller_id || null)) {
      payload.seller_id = selectedSeller?.id || null
    }

    if (Object.keys(payload).length === 0) {
      onClose()
      return
    }

    setSubmitting(true)
    setFormError(null)
    try {
      const res = await reviseOrder(order.id, payload)
      onSuccess(res.data, res.message)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update order.'
      setFormError(msg)
      onError?.(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Order Items Section */}
        {drafts.length > 0 && (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>Order Items ({drafts.length})</Text>
              {loadingProducts && (
                <View style={styles.loadingPill}>
                  <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
                  <Text style={styles.loadingPillText}>Checking stock...</Text>
                </View>
              )}
            </View>

            {drafts.map((d) => {
              const product = d.productId ? productsById[d.productId] : undefined
              const loadErr = d.productId ? productErrors[d.productId] : undefined
              const sortedVariants = sortVariants(
                (product?.variants || []).filter((v) => v.is_active !== false || v.id === d.origVariantId)
              )
              const optionGroups = normalizeCustomOptions(product?.custom_options)
              const isRemoved = d.quantity <= 0
              const unitPrice = getDraftUnitPrice(d)
              const priceChanged = Math.abs(unitPrice - d.origUnitPrice) >= 0.005
              const lineTotal = Math.round(unitPrice * d.quantity * 100) / 100
              const variantModified =
                d.variantId !== d.origVariantId ||
                d.quantity !== d.origQuantity ||
                normOptionsKey(d.options) !== normOptionsKey(d.origOptions)
              const remainingForCurrent = getVariantAvailableAfterDrafts(d.variantId, drafts)
              const cannotAddMore = remainingForCurrent !== null && remainingForCurrent < 1

              if (!canEditItems) {
                return (
                  <View key={d.orderItemId} style={styles.itemCardReadOnly}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {d.origQuantity}× {d.productName} ({d.origVariantLabel})
                    </Text>
                    <Text style={styles.itemPrice}>${(d.origUnitPrice * d.origQuantity).toFixed(2)}</Text>
                  </View>
                )
              }

              if (isRemoved) {
                return (
                  <View key={d.orderItemId} style={[styles.itemCard, styles.itemCardRemoved]}>
                    <View style={styles.removedRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.removedTitle} numberOfLines={1}>
                          {d.productName} ({d.origVariantLabel})
                        </Text>
                        <Text style={styles.removedMeta}>
                          Removed — {d.origQuantity} unit{d.origQuantity > 1 ? 's' : ''} returned to stock
                        </Text>
                        {Boolean(d.clampNotice) && (
                          <Text style={styles.clampNoticeText}>{d.clampNotice}</Text>
                        )}
                      </View>
                      <TouchableOpacity
                        testID={`btn-restore-item-${d.orderItemId}`}
                        style={styles.restoreBtn}
                        onPress={() => handleRestoreItem(d.orderItemId)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="refresh" size={13} color={tokens.colors.primary} />
                        <Text style={styles.restoreBtnText}>Restore</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )
              }

              return (
                <View
                  key={d.orderItemId}
                  style={[styles.itemCard, variantModified && styles.itemCardModified]}
                >
                  {/* Item header */}
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={2}>
                        {d.productName}
                      </Text>
                      <Text style={styles.itemSub}>
                        {priceChanged
                          ? `$${d.origUnitPrice.toFixed(2)} → $${unitPrice.toFixed(2)} ea`
                          : `$${unitPrice.toFixed(2)} ea`}
                        {variantModified ? ' • Edited' : ''}
                      </Text>
                    </View>
                    <Text style={styles.itemLineTotal}>${lineTotal.toFixed(2)}</Text>
                  </View>

                  {/* Size / Variant pills */}
                  {sortedVariants.length > 0 ? (
                    <View style={styles.variantGrid}>
                      {sortedVariants.map((v) => {
                        const isSelected = v.id === d.variantId
                        const maxForV = getVariantAvailableAfterDrafts(v.id, drafts, d.orderItemId)
                        const stockDisplay = maxForV ?? Number(v.quantity_on_hand || 0)
                        const disabled = !isSelected && stockDisplay <= 0
                        return (
                          <TouchableOpacity
                            key={v.id}
                            testID={`btn-item-${d.orderItemId}-var-${v.id}`}
                            style={[
                              styles.variantPill,
                              isSelected && styles.variantPillSelected,
                              disabled && styles.variantPillDisabled,
                            ]}
                            onPress={() => handleSelectVariant(d.orderItemId, v.id)}
                            disabled={disabled}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.variantPillTitle,
                                isSelected && styles.variantPillTitleSelected,
                                disabled && { color: tokens.colors.textDisabled },
                              ]}
                            >
                              {getVariantLabel(v)}
                            </Text>
                            <Text
                              style={[
                                styles.variantPillStock,
                                isSelected && { color: '#CCFBF1' },
                                disabled && { color: tokens.colors.statusError },
                              ]}
                            >
                              {stockDisplay <= 0 ? 'Out' : `${stockDisplay} left`}
                            </Text>
                          </TouchableOpacity>
                        )
                      })}
                    </View>
                  ) : loadErr ? (
                    <Text style={styles.helperWarnText}>{loadErr}</Text>
                  ) : loadingProducts ? null : (
                    <Text style={styles.helperMutedText}>Size: {d.origVariantLabel}</Text>
                  )}

                  {/* Color / Custom options */}
                  {optionGroups.length > 0 && (
                    <View style={styles.optionsBlock}>
                      {optionGroups.map((group) => (
                        <View key={group.name} style={styles.optionGroupRow}>
                          <Text style={styles.optionGroupLabel}>{group.name}:</Text>
                          <View style={styles.chipRow}>
                            {group.values.map((val) => {
                              const active = d.options[group.name] === val
                              return (
                                <TouchableOpacity
                                  key={val}
                                  style={[styles.optionChip, active && styles.optionChipActive]}
                                  onPress={() => handleSelectOption(d.orderItemId, group.name, val)}
                                  activeOpacity={0.8}
                                >
                                  <Text
                                    style={[
                                      styles.optionChipText,
                                      active && styles.optionChipTextActive,
                                    ]}
                                  >
                                    {val}
                                  </Text>
                                </TouchableOpacity>
                              )
                            })}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Quantity Stepper (- [ qty ] +) */}
                  <View style={styles.qtyBar}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.qtyLabel}>Qty</Text>
                      {d.origQuantity !== d.quantity && (
                        <Text style={styles.qtyDiffHint}>
                          (was {d.origQuantity})
                        </Text>
                      )}
                      {cannotAddMore && (
                        <Text style={styles.maxStockHint}>Max stock</Text>
                      )}
                    </View>
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        testID={`btn-item-dec-${d.orderItemId}`}
                        style={[styles.stepperBtn, d.quantity === 1 && styles.stepperBtnRemove]}
                        onPress={() => handleStepQty(d.orderItemId, -1)}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={d.quantity === 1 ? 'trash-outline' : 'remove'}
                          size={14}
                          color={d.quantity === 1 ? tokens.colors.statusError : tokens.colors.onBackground}
                        />
                      </TouchableOpacity>
                      <Text testID={`txt-item-qty-${d.orderItemId}`} style={styles.stepperVal}>
                        {d.quantity}
                      </Text>
                      <TouchableOpacity
                        testID={`btn-item-inc-${d.orderItemId}`}
                        style={[styles.stepperBtn, cannotAddMore && styles.stepperBtnDisabled]}
                        onPress={() => handleStepQty(d.orderItemId, 1)}
                        disabled={cannotAddMore}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name="add"
                          size={14}
                          color={cannotAddMore ? tokens.colors.textDisabled : tokens.colors.onBackground}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {Boolean(d.clampNotice) && (
                    <Text style={styles.clampNoticeText}>{d.clampNotice}</Text>
                  )}
                </View>
              )
            })}
          </View>
        )}

        {/* Order Pricing & Totals Live Banner */}
        <View style={[styles.summaryBanner, allRemoved && styles.summaryBannerDanger]}>
          {allRemoved ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="warning" size={18} color="#DC2626" />
              <Text style={styles.summaryDangerText}>
                All items set to 0 — saving will CANCEL this order and restore all stock.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.summaryTopRow}>
                <Text style={styles.summaryMeta}>
                  Sub ${newSubtotal.toFixed(2)}
                  {effectiveDiscount > 0 ? ` • Disc -$${effectiveDiscount.toFixed(2)}` : ''}
                  {effectiveDelivery > 0 ? ` • Del $${effectiveDelivery.toFixed(2)}` : ''}
                  {effectiveTax > 0 ? ` • Tax $${effectiveTax.toFixed(2)}` : ''}
                </Text>
              </View>
              <View style={styles.summaryBottomRow}>
                <Text style={styles.summaryTotalLabel}>
                  Total: <Text style={styles.summaryOldVal}>${origTotal.toFixed(2)}</Text>
                  {' → '}
                  <Text style={styles.summaryNewVal}>${newTotal.toFixed(2)}</Text>
                </Text>
                <View
                  style={[
                    styles.deltaBadge,
                    totalDelta > 0.004
                      ? styles.deltaBadgeUp
                      : totalDelta < -0.004
                      ? styles.deltaBadgeDown
                      : styles.deltaBadgeNeutral,
                  ]}
                >
                  <Text
                    style={[
                      styles.deltaBadgeText,
                      totalDelta > 0.004
                        ? { color: '#15803D' }
                        : totalDelta < -0.004
                        ? { color: '#B45309' }
                        : { color: tokens.colors.secondary },
                    ]}
                  >
                    {Math.abs(totalDelta) < 0.005
                      ? 'No change'
                      : totalDelta > 0
                      ? `+$${totalDelta.toFixed(2)}`
                      : `-$${Math.abs(totalDelta).toFixed(2)}`}
                  </Text>
                </View>
              </View>
            </>
          )}
        </View>

        {/* Discount & Delivery */}
        {canEditItems && !allRemoved && (
          <View style={styles.twoColRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.labelRow}>
                <Text style={styles.inputLabel}>Discount ($)</Text>
                {effectiveDiscount > 0 && (
                  <TouchableOpacity
                    testID="btn-clear-order-discount"
                    onPress={() => {
                      setDiscountText('0.00')
                      setDiscountDirty(true)
                      setFormError(null)
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.clearLink}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
              <TextInput
                testID="input-edit-order-discount"
                style={[styles.textInput, discountInvalid && styles.textInputError]}
                placeholder="0.00"
                placeholderTextColor={tokens.colors.secondary}
                keyboardType="decimal-pad"
                value={discountDirty ? discountText : effectiveDiscount.toFixed(2)}
                onChangeText={(t) => {
                  setDiscountText(t)
                  setDiscountDirty(true)
                  setFormError(null)
                }}
              />
              {discountInvalid ? (
                <Text style={styles.inlineErrText}>Max ${newSubtotal.toFixed(2)}</Text>
              ) : discountAutoClamped ? (
                <Text style={styles.helperMutedText}>Auto-capped to subtotal</Text>
              ) : null}
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Delivery ($)</Text>
              <TextInput
                testID="input-edit-order-delivery"
                style={[styles.textInput, deliveryInvalid && styles.textInputError]}
                placeholder="0.00"
                placeholderTextColor={tokens.colors.secondary}
                keyboardType="decimal-pad"
                value={deliveryText}
                onChangeText={(t) => {
                  setDeliveryText(t)
                  setDeliveryDirty(true)
                  setFormError(null)
                }}
              />
            </View>
          </View>
        )}

        {/* Payment Method */}
        {(order.payments?.length ?? 0) > 0 && (
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Payment Method</Text>
            {canChangePaymentMethod ? (
              <View style={styles.chipRow}>
                {PAYMENT_METHODS.map((pm) => {
                  const isSelected = paymentMethod.toLowerCase() === pm.id.toLowerCase()
                  return (
                    <TouchableOpacity
                      key={pm.id}
                      testID={`btn-edit-pm-${pm.id}`}
                      style={[styles.pmChip, isSelected && styles.pmChipActive]}
                      onPress={() => setPaymentMethod(pm.id)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={pm.icon}
                        size={13}
                        color={isSelected ? '#FFFFFF' : pm.color}
                      />
                      <Text style={[styles.pmChipText, isSelected && styles.pmChipTextActive]}>
                        {pm.id}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            ) : (
              <View style={styles.lockedBox}>
                <Ionicons name="lock-closed-outline" size={14} color={tokens.colors.secondary} />
                <Text style={styles.lockedText}>
                  {origPaymentMethod} — older than 3 days. Please contact a Manager or Admin with a reason to update.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Delivery Address */}
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Delivery Address / Location</Text>
          <TextInput
            style={styles.textInput}
            placeholder="Enter delivery destination or table..."
            placeholderTextColor={tokens.colors.secondary}
            value={addressText}
            onChangeText={setAddressText}
          />
        </View>

        {/* Order Notes */}
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Order Notes / Remarks</Text>
          <TextInput
            style={[styles.textInput, styles.textArea]}
            placeholder="Add special instructions, notes, or tags..."
            placeholderTextColor={tokens.colors.secondary}
            value={notesText}
            onChangeText={setNotesText}
            multiline
            numberOfLines={2}
          />
        </View>

        {/* Recorded Seller */}
        {canReassignSeller ? (
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Recorded Seller</Text>
            <TouchableOpacity
              testID="btn-order-reassign-seller"
              style={styles.sellerBtn}
              onPress={onOpenSellerPicker}
              activeOpacity={0.8}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="person-outline" size={16} color={tokens.colors.primary} />
                <Text style={styles.sellerBtnName}>
                  {selectedSeller?.name || 'Unassigned / General Register'}
                </Text>
              </View>
              <Text style={styles.sellerBtnAction}>Change</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Recorded By</Text>
            <View style={styles.lockedBox}>
              <Ionicons name="person-outline" size={15} color={tokens.colors.secondary} />
              <Text style={styles.lockedText}>
                {order.seller?.name || order.user?.name || 'General Register'}
              </Text>
            </View>
          </View>
        )}

        {/* Reason (ONLY shown when any item changed) */}
        {anyItemChanged && (
          <View style={styles.reasonCard}>
            <Text style={styles.sectionLabel}>Reason for Item Change *</Text>
            <View style={styles.chipRow}>
              {REVISE_ORDER_REASONS.map((r) => {
                const active = selectedReason === r
                return (
                  <TouchableOpacity
                    key={r}
                    testID={`btn-revise-reason-${r}`}
                    style={[styles.reasonChip, active && styles.reasonChipActive]}
                    onPress={() => {
                      setSelectedReason(r)
                      setFormError(null)
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.reasonChipText, active && styles.reasonChipTextActive]}>
                      {r}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </View>
            <TextInput
              style={styles.reasonInput}
              placeholder={
                selectedReason === 'Other' ? 'Enter required reason...' : 'Optional note...'
              }
              placeholderTextColor={tokens.colors.secondary}
              value={extraReasonNotes}
              onChangeText={(t) => {
                setExtraReasonNotes(t)
                setFormError(null)
              }}
              multiline
            />
          </View>
        )}

        {Boolean(formError) && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={15} color={tokens.colors.statusError} />
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={submitting}>
          <Text style={styles.cancelBtnText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="btn-save-unified-order-edit"
          style={[
            styles.saveBtn,
            allRemoved && { backgroundColor: tokens.colors.statusError },
            (submitting || discountInvalid || deliveryInvalid) && styles.saveBtnDisabled,
          ]}
          onPress={handleSave}
          disabled={submitting || discountInvalid || deliveryInvalid}
          activeOpacity={0.85}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons
                name={allRemoved ? 'close-circle-outline' : 'save-outline'}
                size={17}
                color="#FFFFFF"
              />
              <Text style={styles.saveBtnText}>
                {allRemoved ? 'Cancel Order' : 'Save Changes'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
  },
  scroll: {
    maxHeight: 480,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 12,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loadingPillText: {
    fontSize: 11,
    color: tokens.colors.secondary,
    fontWeight: '600',
  },
  itemCard: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    gap: 8,
  },
  itemCardModified: {
    borderColor: tokens.colors.primaryContainer,
    backgroundColor: '#F0FDFA',
  },
  itemCardRemoved: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  itemCardReadOnly: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 10,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    gap: 8,
  },
  removedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  removedTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#991B1B',
    textDecorationLine: 'line-through',
  },
  removedMeta: {
    fontSize: 11,
    color: '#B91C1C',
    marginTop: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  restoreBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.primary,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  itemSub: {
    fontSize: 11,
    color: tokens.colors.secondary,
    marginTop: 1,
    fontWeight: '600',
  },
  itemPrice: {
    fontSize: 12.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  itemLineTotal: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  variantGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  variantPill: {
    minWidth: 54,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  variantPillSelected: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  variantPillDisabled: {
    backgroundColor: tokens.colors.surfaceMuted,
    opacity: 0.6,
  },
  variantPillTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  variantPillTitleSelected: {
    color: '#FFFFFF',
  },
  variantPillStock: {
    fontSize: 9.5,
    color: tokens.colors.secondary,
    marginTop: 1,
  },
  optionsBlock: {
    gap: 6,
  },
  optionGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionGroupLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: '#FFFFFF',
  },
  optionChipActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  optionChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  optionChipTextActive: {
    color: '#FFFFFF',
  },
  qtyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(15, 23, 42, 0.06)',
  },
  qtyLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  qtyDiffHint: {
    fontSize: 11,
    color: tokens.colors.primaryContainer,
    fontWeight: '700',
  },
  maxStockHint: {
    fontSize: 10.5,
    color: '#B45309',
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    paddingHorizontal: 3,
    paddingVertical: 2,
    gap: 10,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnRemove: {
    backgroundColor: '#FEF2F2',
  },
  stepperBtnDisabled: {
    opacity: 0.45,
  },
  stepperVal: {
    fontSize: 13.5,
    fontWeight: '800',
    minWidth: 22,
    textAlign: 'center',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  clampNoticeText: {
    fontSize: 11,
    color: '#B45309',
    fontWeight: '600',
  },
  helperWarnText: {
    fontSize: 11,
    color: '#B45309',
    fontWeight: '600',
  },
  helperMutedText: {
    fontSize: 11,
    color: tokens.colors.secondary,
  },
  summaryBanner: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    gap: 4,
  },
  summaryBannerDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  summaryDangerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryMeta: {
    fontSize: 11,
    color: tokens.colors.secondary,
    fontWeight: '600',
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryTotalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  summaryOldVal: {
    color: tokens.colors.secondary,
    fontWeight: '600',
  },
  summaryNewVal: {
    color: tokens.colors.onBackground,
    fontWeight: '800',
  },
  deltaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: tokens.borderRadius.pill,
  },
  deltaBadgeUp: {
    backgroundColor: '#DCFCE7',
  },
  deltaBadgeDown: {
    backgroundColor: '#FEF3C7',
  },
  deltaBadgeNeutral: {
    backgroundColor: '#E2E8F0',
  },
  deltaBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  clearLink: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.statusError,
  },
  inputGroup: {
    gap: 4,
  },
  inputLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  textInput: {
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    color: tokens.colors.onBackground,
  },
  textInputError: {
    borderColor: tokens.colors.statusError,
  },
  inlineErrText: {
    fontSize: 11,
    color: tokens.colors.statusError,
    fontWeight: '600',
    marginTop: 2,
  },
  textArea: {
    minHeight: 54,
    textAlignVertical: 'top',
  },
  pmChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
  },
  pmChipActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  pmChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  pmChipTextActive: {
    color: '#FFFFFF',
  },
  lockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  lockedText: {
    fontSize: 12,
    color: tokens.colors.secondary,
    flex: 1,
  },
  sellerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  sellerBtnName: {
    fontSize: 13,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  sellerBtnAction: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.primary,
  },
  reasonCard: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
    gap: 8,
  },
  reasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFFFF',
  },
  reasonChipActive: {
    backgroundColor: tokens.colors.onBackground,
    borderColor: tokens.colors.onBackground,
  },
  reasonChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  reasonChipTextActive: {
    color: '#FFFFFF',
  },
  reasonInput: {
    minHeight: 40,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
    color: tokens.colors.onBackground,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 9,
    borderRadius: 9,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    flex: 1,
    fontSize: 11.5,
    color: tokens.colors.statusError,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
  },
  cancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  saveBtn: {
    flex: 1.4,
    height: 42,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.primaryContainer,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    ...tokens.shadows.card,
  },
  saveBtnDisabled: {
    opacity: 0.55,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
})
