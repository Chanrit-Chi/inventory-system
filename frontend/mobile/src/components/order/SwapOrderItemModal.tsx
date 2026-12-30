import React, { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../theme/tokens'
import { fetchProductById, swapOrderItem } from '../../api/endpoints'
import { sortVariants } from '../../utils/variantSort'
import type { Order, OrderItem, Product, ProductVariant } from '../../types'

export const SWAP_ITEM_REASONS = [
  'Wrong size tapped at POS',
  'Customer exchanged size',
  'Wrong color option',
  'Other',
] as const

export interface SwapOrderItemModalProps {
  visible: boolean
  order: Order | null
  onClose: () => void
  onSuccess: (updatedOrder: Order, message?: string) => void
  onError?: (message: string) => void
  embedded?: boolean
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

function parseItemOptions(item: OrderItem | null): Record<string, string> {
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

export const SwapOrderItemModal: React.FC<SwapOrderItemModalProps> = ({
  visible,
  order,
  onClose,
  onSuccess,
  onError,
  embedded = false,
}) => {
  const items = order?.items ?? []

  const [selectedItemId, setSelectedItemId] = useState<string>('')
  const [productData, setProductData] = useState<Product | null>(null)
  const [loadingProduct, setLoadingProduct] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedVariantId, setSelectedVariantId] = useState<string>('')
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({})
  const [swapQty, setSwapQty] = useState<number>(1)
  const [selectedReason, setSelectedReason] = useState<string>(SWAP_ITEM_REASONS[0])
  const [extraNotes, setExtraNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const activeItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) || items[0] || null,
    [items, selectedItemId]
  )

  useEffect(() => {
    if (!visible) return
    const first = items[0] || null
    setSelectedItemId(first?.id || '')
    setSelectedVariantId(first?.variant_id || '')
    setSelectedOptions(parseItemOptions(first))
    setSwapQty(Number(first?.quantity) || 1)
    setSelectedReason(SWAP_ITEM_REASONS[0])
    setExtraNotes('')
    setValidationError(null)
    setLoadError(null)
  }, [visible, order?.id])

  useEffect(() => {
    if (!visible || !activeItem) return
    const productId = getItemProductId(activeItem)
    setSelectedVariantId(activeItem.variant_id || '')
    setSelectedOptions(parseItemOptions(activeItem))
    setSwapQty(Number(activeItem.quantity) || 1)
    setValidationError(null)
    setProductData(null)

    if (!productId) {
      setLoadError('Product reference missing for this line item.')
      return
    }

    let cancelled = false
    setLoadingProduct(true)
    setLoadError(null)
    fetchProductById(productId)
      .then((prod) => {
        if (!cancelled) setProductData(prod)
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load product sizes.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProduct(false)
      })

    return () => {
      cancelled = true
    }
  }, [visible, activeItem?.id])

  const sortedVariants = useMemo(() => {
    const raw = productData?.variants || []
    return sortVariants(raw.filter((v) => v.is_active !== false))
  }, [productData])

  const optionGroups = useMemo(
    () => normalizeCustomOptions(productData?.custom_options),
    [productData]
  )

  const selectedVariant = useMemo(
    () => sortedVariants.find((v) => v.id === selectedVariantId) || null,
    [sortedVariants, selectedVariantId]
  )

  const oldOptions = useMemo(() => parseItemOptions(activeItem), [activeItem])
  const variantChanged = Boolean(activeItem && selectedVariantId && selectedVariantId !== activeItem.variant_id)
  const optionsChanged = useMemo(() => {
    const norm = (o: Record<string, string>) =>
      JSON.stringify(
        Object.keys(o)
          .sort()
          .reduce<Record<string, string>>((acc, k) => {
            if (o[k]?.trim()) acc[k] = o[k].trim()
            return acc
          }, {})
      )
    return norm(selectedOptions) !== norm(oldOptions)
  }, [selectedOptions, oldOptions])

  const hasChanges = variantChanged || optionsChanged
  const maxQty = Number(activeItem?.quantity) || 1
  const oldUnitPrice = parseFloat(String(activeItem?.unit_price ?? 0)) || 0
  const newUnitPrice =
    variantChanged && selectedVariant && (parseFloat(String(selectedVariant.selling_price ?? 0)) || 0) > 0
      ? parseFloat(String(selectedVariant.selling_price))
      : oldUnitPrice
  const priceDiff = Math.round((newUnitPrice - oldUnitPrice) * swapQty * 100) / 100

  const handleSubmit = async () => {
    if (!order || !activeItem) return
    if (!hasChanges) {
      setValidationError('Pick a different size or option to swap.')
      return
    }
    const targetVariantId = selectedVariantId || activeItem.variant_id
    if (!targetVariantId) {
      setValidationError('Target size/variant is required.')
      return
    }
    if (variantChanged && selectedVariant && Number(selectedVariant.quantity_on_hand || 0) < swapQty) {
      setValidationError(
        `Only ${selectedVariant.quantity_on_hand} left in stock for ${getVariantLabel(selectedVariant)}.`
      )
      return
    }

    const trimmedExtra = extraNotes.trim()
    if (selectedReason === 'Other' && !trimmedExtra) {
      setValidationError('Please enter a reason when selecting "Other".')
      return
    }
    const finalReason =
      selectedReason === 'Other'
        ? trimmedExtra
        : trimmedExtra
        ? `${selectedReason} — ${trimmedExtra}`
        : selectedReason

    setSubmitting(true)
    setValidationError(null)
    try {
      const res = await swapOrderItem(order.id, activeItem.id, {
        new_variant_id: targetVariantId,
        quantity: swapQty,
        new_options: optionGroups.length > 0 || optionsChanged ? selectedOptions : undefined,
        reason: finalReason,
      })
      onSuccess(res.data, res.message)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to swap item.'
      setValidationError(msg)
      onError?.(msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (!order) return null

  const body = (
    <>
          <ScrollView
            style={[styles.scroll, embedded && { maxHeight: 420 }]}
            contentContainerStyle={[styles.scrollContent, embedded && { padding: 4, paddingBottom: 12 }]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Item selector (when order has >1 item) */}
            {items.length > 1 && (
              <View>
                <Text style={styles.sectionLabel}>1. Select Item</Text>
                <View style={styles.chipRow}>
                  {items.map((it) => {
                    const active = it.id === activeItem?.id
                    const meta = getVariantLabel(it.variant)
                    return (
                      <TouchableOpacity
                        key={it.id}
                        style={[styles.itemChip, active && styles.itemChipActive]}
                        onPress={() => setSelectedItemId(it.id)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[styles.itemChipText, active && styles.itemChipTextActive]}
                          numberOfLines={1}
                        >
                          {it.quantity}× {getItemTitle(it)} ({meta})
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              </View>
            )}

            {/* Current item info */}
            {activeItem && (
              <View style={styles.currentCard}>
                <Text style={styles.currentTitle}>{getItemTitle(activeItem)}</Text>
                <Text style={styles.currentMeta}>
                  Current: {getVariantLabel(activeItem.variant)}
                  {Object.keys(oldOptions).length > 0
                    ? ` • ${Object.entries(oldOptions)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(', ')}`
                    : ''}
                  {' • '}Qty {activeItem.quantity}
                </Text>
              </View>
            )}

            {/* Quantity stepper (when item qty > 1) */}
            {maxQty > 1 && (
              <View style={styles.qtyRow}>
                <Text style={styles.sectionLabel}>Quantity to Swap</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => setSwapQty((q) => Math.max(1, q - 1))}
                    disabled={swapQty <= 1}
                  >
                    <Ionicons
                      name="remove"
                      size={14}
                      color={swapQty <= 1 ? tokens.colors.textDisabled : tokens.colors.onBackground}
                    />
                  </TouchableOpacity>
                  <Text style={styles.stepperVal}>{swapQty}</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => setSwapQty((q) => Math.min(maxQty, q + 1))}
                    disabled={swapQty >= maxQty}
                  >
                    <Ionicons
                      name="add"
                      size={14}
                      color={swapQty >= maxQty ? tokens.colors.textDisabled : tokens.colors.onBackground}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Sizes / Variants */}
            <View style={styles.cardSection}>
              <Text style={styles.sectionLabel}>Select New Size</Text>
              {loadingProduct ? (
                <View style={{ paddingVertical: 18, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
                  <Text style={styles.helperText}>Loading live sizes & stock...</Text>
                </View>
              ) : loadError ? (
                <Text style={styles.errorText}>{loadError}</Text>
              ) : (
                <View style={styles.variantGrid}>
                  {sortedVariants.map((v) => {
                    const isCurrent = v.id === activeItem?.variant_id
                    const isSelected = v.id === selectedVariantId
                    const stock = Number(v.quantity_on_hand || 0)
                    const outOfStock = !isCurrent && stock < swapQty
                    return (
                      <TouchableOpacity
                        key={v.id}
                        style={[
                          styles.variantPill,
                          isSelected && styles.variantPillSelected,
                          outOfStock && styles.variantPillDisabled,
                        ]}
                        onPress={() => {
                          if (!outOfStock) {
                            setSelectedVariantId(v.id)
                            setValidationError(null)
                          }
                        }}
                        disabled={outOfStock}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.variantPillTitle,
                            isSelected && styles.variantPillTitleSelected,
                            outOfStock && { color: tokens.colors.textDisabled },
                          ]}
                        >
                          {getVariantLabel(v)}
                          {isCurrent ? ' (Current)' : ''}
                        </Text>
                        <Text
                          style={[
                            styles.variantPillStock,
                            isSelected && { color: '#E0F2FE' },
                            outOfStock && { color: tokens.colors.statusError },
                          ]}
                        >
                          {isCurrent ? 'In order' : stock <= 0 ? 'Out of stock' : `${stock} in stock`}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              )}
            </View>

            {/* Non-stock Options (e.g. Color) */}
            {optionGroups.length > 0 && (
              <View style={styles.cardSection}>
                {optionGroups.map((group) => (
                  <View key={group.name} style={{ marginBottom: 6 }}>
                    <Text style={styles.sectionLabel}>{group.name}</Text>
                    <View style={styles.chipRow}>
                      {group.values.map((val) => {
                        const active = selectedOptions[group.name] === val
                        return (
                          <TouchableOpacity
                            key={val}
                            style={[styles.optionChip, active && styles.optionChipActive]}
                            onPress={() => {
                              setSelectedOptions((prev) => ({ ...prev, [group.name]: val }))
                              setValidationError(null)
                            }}
                            activeOpacity={0.8}
                          >
                            <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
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

            {/* Price impact notice */}
            {hasChanges && (
              <View style={styles.priceBanner}>
                <Ionicons
                  name={priceDiff === 0 ? 'checkmark-circle-outline' : 'swap-horizontal'}
                  size={15}
                  color={priceDiff === 0 ? '#0F766E' : '#B45309'}
                />
                <Text style={styles.priceBannerText}>
                  {priceDiff === 0
                    ? 'Same unit price — order total stays unchanged ($0.00 difference).'
                    : priceDiff > 0
                    ? `Price difference: +$${priceDiff.toFixed(2)} (order total & payment increase).`
                    : `Price difference: -$${Math.abs(priceDiff).toFixed(2)} (refund to customer).`}
                </Text>
              </View>
            )}

            {/* Reason */}
            <View style={styles.cardSection}>
              <Text style={styles.sectionLabel}>Reason *</Text>
              <View style={styles.chipRow}>
                {SWAP_ITEM_REASONS.map((r) => {
                  const active = selectedReason === r
                  return (
                    <TouchableOpacity
                      key={r}
                      style={[styles.reasonChip, active && styles.reasonChipActive]}
                      onPress={() => {
                        setSelectedReason(r)
                        setValidationError(null)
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
                style={styles.notesInput}
                placeholder={
                  selectedReason === 'Other'
                    ? 'Enter required reason...'
                    : 'Optional note...'
                }
                placeholderTextColor={tokens.colors.textMuted}
                value={extraNotes}
                onChangeText={(t) => {
                  setExtraNotes(t)
                  setValidationError(null)
                }}
                multiline
              />
            </View>

            {Boolean(validationError) && (
              <Text style={styles.errorText}>{validationError}</Text>
            )}
          </ScrollView>

          <View style={[styles.footer, embedded && { paddingHorizontal: 0, paddingBottom: 0, marginTop: 8 }]}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={submitting}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="btn-confirm-swap-item"
              style={[styles.confirmBtn, (!hasChanges || loadingProduct) && styles.confirmBtnDisabled]}
              onPress={handleSubmit}
              disabled={submitting || loadingProduct || !hasChanges}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmBtnText}>Confirm Swap</Text>
              )}
            </TouchableOpacity>
          </View>
    </>
  )

  if (embedded) {
    return body
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Swap Size / Option</Text>
              <Text style={styles.subtitle}>
                Order #{order.order_number} • Adjusts stock & logs an audit entry
              </Text>
            </View>
            <TouchableOpacity
              testID="btn-close-swap-modal"
              style={styles.closeBtn}
              onPress={onClose}
              disabled={submitting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={tokens.colors.secondary} />
            </TouchableOpacity>
          </View>
          {body}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: tokens.colors.surfaceCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.borderSubtle,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  subtitle: {
    fontSize: 11.5,
    color: tokens.colors.secondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 20,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
  },
  itemChipActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  itemChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  itemChipTextActive: {
    color: '#FFFFFF',
  },
  currentCard: {
    padding: 11,
    borderRadius: 12,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  currentTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  currentMeta: {
    fontSize: 11.5,
    color: tokens.colors.secondary,
    marginTop: 2,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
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
    gap: 8,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperVal: {
    fontSize: 13.5,
    fontWeight: '800',
    minWidth: 20,
    textAlign: 'center',
    color: tokens.colors.onBackground,
  },
  cardSection: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceContainerLowest,
  },
  variantGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  variantPill: {
    minWidth: '29%',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
  },
  variantPillSelected: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  variantPillDisabled: {
    opacity: 0.55,
  },
  variantPillTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  variantPillTitleSelected: {
    color: '#FFFFFF',
  },
  variantPillStock: {
    fontSize: 10.5,
    color: tokens.colors.secondary,
    marginTop: 1,
  },
  optionChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
  },
  optionChipActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  optionChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  optionChipTextActive: {
    color: '#FFFFFF',
  },
  priceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  priceBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#115E59',
  },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
  },
  reasonChipActive: {
    backgroundColor: tokens.colors.onBackground,
    borderColor: tokens.colors.onBackground,
  },
  reasonChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  reasonChipTextActive: {
    color: '#FFFFFF',
  },
  notesInput: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
    color: tokens.colors.onBackground,
    textAlignVertical: 'top',
  },
  helperText: {
    fontSize: 11,
    color: tokens.colors.secondary,
    marginTop: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.statusError,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceCard,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colors.surfaceAlt,
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  confirmBtn: {
    flex: 1.5,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colors.primaryContainer,
  },
  confirmBtnDisabled: {
    opacity: 0.45,
  },
  confirmBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
})
