import React, { useState, useMemo, useEffect } from 'react'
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
  Switch,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../theme/tokens'
import { partialCancelOrder } from '../../api/endpoints'
import type { Order, OrderItem, PartialCancelPayload } from '../../types'

export const PARTIAL_CANCEL_REASONS = [
  'Customer rejected on delivery',
  'Wrong size / color ordered',
  'Customer changed mind',
  'Ordered duplicate item',
  'Item out of stock',
  'Other',
] as const

export interface PartialCancelModalProps {
  visible: boolean
  order: Order | null
  onClose: () => void
  onSuccess: (updatedOrder: Order, message?: string) => void
  onError?: (message: string) => void
}

function getItemTitle(item: OrderItem): string {
  return (
    item.product?.name ||
    (item.variant as { product?: { name?: string } } | undefined)?.product?.name ||
    (item as any).product_name ||
    'Product'
  )
}

function getItemMeta(item: OrderItem): string {
  const parts: string[] = []
  const sku = item.variant?.sku || (item as any).sku
  if (sku) parts.push(sku)
  const attrs = item.variant?.attribute_values
    ?.map((av) => av.value_name)
    .filter(Boolean)
  if (attrs && attrs.length > 0) parts.push(attrs.join(' / '))
  return parts.join(' • ')
}

export const PartialCancelModal: React.FC<PartialCancelModalProps> = ({
  visible,
  order,
  onClose,
  onSuccess,
  onError,
}) => {
  const items = order?.items ?? []

  const [returnQtyById, setReturnQtyById] = useState<Record<string, number>>({})
  const [discountMode, setDiscountMode] = useState<'prorate' | 'remove' | 'keep' | 'manual'>('prorate')
  const [manualDiscountText, setManualDiscountText] = useState('0')
  const [refundDelivery, setRefundDelivery] = useState(false)
  const [selectedReason, setSelectedReason] = useState<string>(PARTIAL_CANCEL_REASONS[0])
  const [extraNotes, setExtraNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  useEffect(() => {
    if (visible) {
      setReturnQtyById({})
      setDiscountMode('prorate')
      setManualDiscountText('0')
      setRefundDelivery(false)
      setSelectedReason(PARTIAL_CANCEL_REASONS[0])
      setExtraNotes('')
      setValidationError(null)
    }
  }, [visible, order?.id])

  const preview = useMemo(() => {
    const oldSubtotal = Math.round(
      items.reduce((sum, it) => sum + (parseFloat(String(it.unit_price)) || 0) * (Number(it.quantity) || 0), 0) * 100
    ) / 100
    const rawDiscount = parseFloat(String(order?.discount ?? 0)) || 0
    const rawDiscountAmount = parseFloat(String(order?.discount_amount ?? 0)) || 0
    const oldDiscount = Math.round((rawDiscount > 0 ? rawDiscount : rawDiscountAmount) * 100) / 100
    const oldDelivery = Math.round((parseFloat(String(order?.delivery_cost ?? 0)) || 0) * 100) / 100
    const oldTaxRate = parseFloat(String(order?.tax_rate ?? 0)) || 0
    const oldTaxAmount = Math.round((parseFloat(String(order?.tax_amount ?? 0)) || 0) * 100) / 100
    const oldTotal = Math.round((parseFloat(String(order?.total_amount ?? 0)) || 0) * 100) / 100

    let totalOriginalUnits = 0
    let totalReturnedUnits = 0
    let returnedSubtotal = 0

    for (const it of items) {
      const qty = Number(it.quantity) || 0
      const ret = Math.min(Math.max(returnQtyById[it.id] || 0, 0), qty)
      totalOriginalUnits += qty
      totalReturnedUnits += ret
      returnedSubtotal += ret * (parseFloat(String(it.unit_price)) || 0)
    }

    returnedSubtotal = Math.round(returnedSubtotal * 100) / 100
    const remainingSubtotal = Math.max(0, Math.round((oldSubtotal - returnedSubtotal) * 100) / 100)
    const allReturned = totalOriginalUnits > 0 && totalReturnedUnits === totalOriginalUnits

    let newDiscount = 0
    let deliveryRefunded = 0
    let newDelivery = oldDelivery
    let newTaxAmount = 0
    let newTotal = oldTotal
    let refundTotal = 0

    if (allReturned) {
      newDiscount = 0
      deliveryRefunded = oldDelivery
      newDelivery = 0
      newTaxAmount = 0
      newTotal = 0
      refundTotal = oldTotal
    } else if (totalReturnedUnits > 0) {
      if (discountMode === 'remove') {
        newDiscount = 0
      } else if (discountMode === 'keep') {
        newDiscount = Math.min(oldDiscount, remainingSubtotal)
      } else if (discountMode === 'manual') {
        const parsed = parseFloat(manualDiscountText)
        const clean = isNaN(parsed) || parsed < 0 ? 0 : parsed
        newDiscount = Math.round(Math.min(clean, remainingSubtotal) * 100) / 100
      } else {
        newDiscount =
          oldSubtotal > 0
            ? Math.round(Math.min(oldDiscount * (remainingSubtotal / oldSubtotal), remainingSubtotal) * 100) / 100
            : 0
      }

      deliveryRefunded = refundDelivery ? oldDelivery : 0
      newDelivery = Math.max(0, Math.round((oldDelivery - deliveryRefunded) * 100) / 100)
      const taxable = Math.max(0, Math.round((remainingSubtotal - newDiscount) * 100) / 100)
      newTaxAmount =
        oldTaxRate > 0
          ? Math.round(taxable * (oldTaxRate / 100) * 100) / 100
          : oldTaxAmount > 0 && oldSubtotal > 0
          ? Math.round(oldTaxAmount * (remainingSubtotal / oldSubtotal) * 100) / 100
          : 0
      newTotal = Math.max(0, Math.round((taxable + newTaxAmount + newDelivery) * 100) / 100)
      refundTotal = Math.max(0, Math.round((oldTotal - newTotal) * 100) / 100)
    }

    return {
      oldSubtotal,
      oldDiscount,
      oldDelivery,
      oldTotal,
      returnedSubtotal,
      remainingSubtotal,
      totalReturnedUnits,
      totalOriginalUnits,
      allReturned,
      newDiscount,
      deliveryRefunded,
      newDelivery,
      newTaxAmount,
      newTotal,
      refundTotal,
    }
  }, [items, order, returnQtyById, discountMode, manualDiscountText, refundDelivery])

  const setItemReturnQty = (id: string, maxQty: number, nextQty: number) => {
    setValidationError(null)
    const clamped = Math.max(0, Math.min(maxQty, nextQty))
    setReturnQtyById((prev) => ({ ...prev, [id]: clamped }))
  }

  const handleSelectDiscountMode = (mode: 'prorate' | 'remove' | 'keep' | 'manual') => {
    setDiscountMode(mode)
    if (mode === 'manual') {
      setManualDiscountText(preview.newDiscount.toFixed(2))
    }
  }

  const handleSubmit = async () => {
    if (!order) return
    if (preview.totalReturnedUnits <= 0) {
      setValidationError('Select at least one item or unit to remove.')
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

    const payloadItems = items
      .map((it) => ({
        order_item_id: it.id,
        quantity: Math.min(Math.max(returnQtyById[it.id] || 0, 0), Number(it.quantity) || 0),
      }))
      .filter((it) => it.quantity > 0)

    const payload: PartialCancelPayload = {
      items: payloadItems,
      discount_mode: discountMode,
      refund_delivery: preview.allReturned ? true : refundDelivery,
      reason: finalReason,
    }
    if (discountMode === 'manual') {
      payload.new_discount = preview.newDiscount
    }

    setSubmitting(true)
    setValidationError(null)
    try {
      const res = await partialCancelOrder(order.id, payload)
      onSuccess(res.data, res.message)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to process partial cancellation.'
      setValidationError(msg)
      onError?.(msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (!order) return null

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Partial Cancel / Return</Text>
              <Text style={styles.subtitle}>Order #{order.order_number} • Returned items go back to stock</Text>
            </View>
            <TouchableOpacity
              testID="btn-close-partial-cancel"
              style={styles.closeBtn}
              onPress={onClose}
              disabled={submitting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={tokens.colors.secondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {/* Step 1: Select items */}
            <Text style={styles.sectionLabel}>1. Select Items to Remove</Text>
            <View style={styles.itemsList}>
              {items.map((item) => {
                const maxQty = Number(item.quantity) || 0
                const retQty = Math.min(returnQtyById[item.id] || 0, maxQty)
                const isSingle = maxQty === 1
                const isSelected = retQty > 0
                const unitPrice = parseFloat(String(item.unit_price)) || 0

                return (
                  <View
                    key={item.id}
                    style={[styles.itemCard, isSelected && styles.itemCardSelected]}
                  >
                    <View style={styles.itemLeft}>
                      <Text style={styles.itemName} numberOfLines={2}>
                        {getItemTitle(item)}
                      </Text>
                      <Text style={styles.itemMeta} numberOfLines={1}>
                        {getItemMeta(item)}
                        {getItemMeta(item) ? ' • ' : ''}
                        ${unitPrice.toFixed(2)} ea • {maxQty} bought
                      </Text>
                    </View>

                    {isSingle ? (
                      <TouchableOpacity
                        testID={`btn-toggle-remove-${item.id}`}
                        style={[styles.removeToggleBtn, isSelected && styles.removeToggleBtnActive]}
                        onPress={() => setItemReturnQty(item.id, 1, isSelected ? 0 : 1)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'close-circle-outline'}
                          size={15}
                          color={isSelected ? '#FFFFFF' : tokens.colors.statusError}
                        />
                        <Text style={[styles.removeToggleText, isSelected && styles.removeToggleTextActive]}>
                          {isSelected ? 'Removed' : 'Remove'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.qtyControlWrap}>
                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => setItemReturnQty(item.id, maxQty, retQty - 1)}
                            disabled={retQty <= 0}
                          >
                            <Ionicons name="remove" size={14} color={retQty <= 0 ? tokens.colors.textDisabled : tokens.colors.onBackground} />
                          </TouchableOpacity>
                          <Text style={[styles.stepperVal, isSelected && { color: tokens.colors.statusError }]}>
                            {retQty}
                          </Text>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => setItemReturnQty(item.id, maxQty, retQty + 1)}
                            disabled={retQty >= maxQty}
                          >
                            <Ionicons name="add" size={14} color={retQty >= maxQty ? tokens.colors.textDisabled : tokens.colors.onBackground} />
                          </TouchableOpacity>
                        </View>
                        <TouchableOpacity
                          onPress={() => setItemReturnQty(item.id, maxQty, retQty === maxQty ? 0 : maxQty)}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        >
                          <Text style={styles.allChipText}>{retQty === maxQty ? 'Clear' : 'All'}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )
              })}
            </View>

            {/* Full cancel notice if all items selected */}
            {preview.allReturned && (
              <View style={styles.fullCancelBanner}>
                <Ionicons name="warning" size={16} color="#B45309" />
                <Text style={styles.fullCancelBannerText}>
                  All items selected — confirming will cancel the entire order and restore all stock.
                </Text>
              </View>
            )}

            {/* Step 2: Flexible discount (when partial remains) */}
            {!preview.allReturned && preview.totalReturnedUnits > 0 && (
              <View style={styles.cardSection}>
                <Text style={styles.sectionLabel}>
                  {preview.oldDiscount > 0
                    ? `2. Remaining Order Discount (Was $${preview.oldDiscount.toFixed(2)})`
                    : '2. Order Discount (Optional)'}
                </Text>
                <View style={styles.chipRow}>
                  {(preview.oldDiscount > 0
                    ? ([
                        { key: 'prorate', label: 'Pro-rate' },
                        { key: 'remove', label: 'Remove ($0)' },
                        { key: 'keep', label: 'Keep Original' },
                        { key: 'manual', label: 'Manual ($)' },
                      ] as const)
                    : ([
                        { key: 'remove', label: 'None ($0)' },
                        { key: 'manual', label: 'Manual ($)' },
                      ] as const)
                  ).map((opt) => {
                    const active =
                      preview.oldDiscount === 0 && discountMode === 'prorate'
                        ? opt.key === 'remove'
                        : discountMode === opt.key
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        style={[styles.optionChip, active && styles.optionChipActive]}
                        onPress={() => handleSelectDiscountMode(opt.key)}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>

                {discountMode === 'manual' ? (
                  <View style={styles.manualDiscRow}>
                    <Text style={styles.manualDiscLabel}>New Discount ($)</Text>
                    <TextInput
                      style={styles.manualDiscInput}
                      value={manualDiscountText}
                      onChangeText={setManualDiscountText}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                    />
                  </View>
                ) : (
                  <Text style={styles.helperText}>
                    {preview.oldDiscount === 0
                      ? 'No discount applied to remaining items ($0.00).'
                      : discountMode === 'remove'
                      ? 'Lost bundle promo — kept items billed at full price ($0.00 discount).'
                      : discountMode === 'keep'
                      ? `Original discount kept (capped at remaining subtotal: $${preview.newDiscount.toFixed(2)}).`
                      : `Scaled proportionally to $${preview.newDiscount.toFixed(2)} for remaining items.`}
                  </Text>
                )}
              </View>
            )}

            {/* Delivery refund toggle */}
            {preview.oldDelivery > 0 && !preview.allReturned && preview.totalReturnedUnits > 0 && (
              <View style={styles.deliveryToggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.deliveryToggleTitle}>Refund Delivery Fee (${preview.oldDelivery.toFixed(2)})</Text>
                  <Text style={styles.helperText}>Leave off if the courier already delivered kept items.</Text>
                </View>
                <Switch
                  value={refundDelivery}
                  onValueChange={setRefundDelivery}
                  trackColor={{ false: tokens.colors.surfaceMuted, true: tokens.colors.primaryContainer }}
                  thumbColor="#FFFFFF"
                />
              </View>
            )}

            {/* Step 3: Reason presets */}
            <View style={styles.cardSection}>
              <Text style={styles.sectionLabel}>Reason *</Text>
              <View style={styles.chipRow}>
                {PARTIAL_CANCEL_REASONS.map((r) => {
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
                    : 'Optional note (e.g. customer requested size exchange)...'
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

            {/* Live Refund Preview */}
            <View style={styles.previewCard}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Previous Order Total</Text>
                <Text style={styles.previewVal}>${preview.oldTotal.toFixed(2)}</Text>
              </View>
              {preview.totalReturnedUnits > 0 && !preview.allReturned && (
                <>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>Remaining Items</Text>
                    <Text style={styles.previewVal}>${preview.remainingSubtotal.toFixed(2)}</Text>
                  </View>
                  {(preview.oldDiscount > 0 || preview.newDiscount > 0) && (
                    <View style={styles.previewRow}>
                      <Text style={styles.previewLabel}>Remaining Discount</Text>
                      <Text style={styles.previewVal}>-${preview.newDiscount.toFixed(2)}</Text>
                    </View>
                  )}
                  {preview.newDelivery > 0 && (
                    <View style={styles.previewRow}>
                      <Text style={styles.previewLabel}>Delivery Fee Kept</Text>
                      <Text style={styles.previewVal}>${preview.newDelivery.toFixed(2)}</Text>
                    </View>
                  )}
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>New Remaining Total</Text>
                    <Text style={styles.previewValBold}>${preview.newTotal.toFixed(2)}</Text>
                  </View>
                </>
              )}
              <View style={[styles.previewRow, styles.refundRow]}>
                <Text style={styles.refundLabel}>Refund to Customer</Text>
                <Text style={styles.refundAmount}>${preview.refundTotal.toFixed(2)}</Text>
              </View>
            </View>

            {Boolean(validationError) && (
              <Text style={styles.errorText}>{validationError}</Text>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={submitting}
            >
              <Text style={styles.cancelBtnText}>Keep Order</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="btn-confirm-partial-cancel"
              style={[
                styles.confirmBtn,
                preview.totalReturnedUnits === 0 && styles.confirmBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={submitting || preview.totalReturnedUnits === 0}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmBtnText}>
                  {preview.allReturned
                    ? 'Cancel Full Order'
                    : preview.totalReturnedUnits > 0
                    ? `Return ${preview.totalReturnedUnits} (−$${preview.refundTotal.toFixed(2)})`
                    : 'Select Items'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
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
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  itemsList: {
    gap: 8,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  itemCardSelected: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  itemLeft: {
    flex: 1,
  },
  itemName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  itemMeta: {
    fontSize: 11,
    color: tokens.colors.secondary,
    marginTop: 2,
  },
  removeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  removeToggleBtnActive: {
    backgroundColor: tokens.colors.statusError,
    borderColor: tokens.colors.statusError,
  },
  removeToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.statusError,
  },
  removeToggleTextActive: {
    color: '#FFFFFF',
  },
  qtyControlWrap: {
    alignItems: 'center',
    gap: 4,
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
    gap: 6,
  },
  stepperBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperVal: {
    fontSize: 13,
    fontWeight: '800',
    minWidth: 20,
    textAlign: 'center',
    color: tokens.colors.onBackground,
  },
  allChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: tokens.colors.primaryContainer,
  },
  fullCancelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  fullCancelBannerText: {
    flex: 1,
    fontSize: 11.5,
    color: '#92400E',
    fontWeight: '600',
  },
  cardSection: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceContainerLowest,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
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
  manualDiscRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 10,
  },
  manualDiscLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  manualDiscInput: {
    width: 110,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  helperText: {
    fontSize: 11,
    color: tokens.colors.secondary,
    marginTop: 6,
  },
  deliveryToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceContainerLowest,
  },
  deliveryToggleTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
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
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
    color: tokens.colors.onBackground,
  },
  previewCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    gap: 5,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 12,
    color: tokens.colors.secondary,
  },
  previewVal: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  previewValBold: {
    fontSize: 12.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  refundRow: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
  },
  refundLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.statusError,
  },
  refundAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: tokens.colors.statusError,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.statusError,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceCard,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  confirmBtn: {
    flex: 1.6,
    height: 44,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.statusError,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  confirmBtnDisabled: {
    opacity: 0.45,
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
})
