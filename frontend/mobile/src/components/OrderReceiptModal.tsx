import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Animated,
  Platform,
  Alert,
  TextInput,
  ActivityIndicator,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../theme/tokens'
import {
  printThermalReceipt,
  getPrinterConfig,
  getPrinterDevices,
  printThermalReceiptToDevice,
} from '../utils/thermalPrinter'
import type { PrinterConfig, PrinterDevice } from '../utils/thermalPrinter'
import type { Order, Customer, UserAccount } from '../types'
import { fetchStaffMembers } from '../api/endpoints'
import { DigitalReceipt } from './DigitalReceipt'
import { PrinterPickerModal } from './PrinterPickerModal'
import { SellerPickerModal } from './pos/SellerPickerModal'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../api/queryKeys'
import { PartialCancelModal } from './order/PartialCancelModal'
import { SwapOrderItemModal } from './order/SwapOrderItemModal'
import ViewShot, { captureRef } from 'react-native-view-shot'
import * as Sharing from 'expo-sharing'

export interface OrderReceiptModalProps {
  visible: boolean
  order: Order | null
  matchedCustomer?: Customer | null
  onNewSale?: () => void
  onClose?: () => void
  onNavigateSettings?: () => void
  onUpdateStatus?: (orderId: string, status: string, paymentMethod?: string, notes?: string) => Promise<void>
  onUpdateOrder?: (
    orderId: string,
    updates: {
      notes?: string
      delivery_address?: string
      seller_id?: string | null
      discount?: number
      payment_method?: string
    }
  ) => Promise<Order | void>
}

const CANCELLATION_REASONS = [
  'Customer changed mind',
  'Wrong item / order mistake',
  'Defective / damaged item',
  'Payment issue / failed transaction',
  'Duplicate order',
  'Other reason',
]

const PAYMENT_METHODS = [
  { id: 'ABA QR', label: 'ABA / KHQR', icon: 'qr-code' as const, color: '#005F83', bg: '#E0F2FE' },
  { id: 'Cash', label: 'Cash', icon: 'cash' as const, color: '#16A34A', bg: '#DCFCE7' },
  { id: 'ACLEDA', label: 'ACLEDA', icon: 'business' as const, color: '#0D3880', bg: '#E6EDF8' },
  { id: 'Wing', label: 'Wing Bank', icon: 'phone-portrait' as const, color: '#6EBE44', bg: '#EDF8E6' },
  { id: 'Card', label: 'Card / POS', icon: 'card' as const, color: '#7C3AED', bg: '#EDE9FE' },
]

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({
  visible,
  order,
  matchedCustomer,
  onNewSale,
  onClose = onNewSale,
  onNavigateSettings,
  onUpdateStatus,
  onUpdateOrder,
}) => {
  const { showToast } = useToast()
  const { currentUser } = useAuth()
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const canCancelOrder = can('orders:cancel')
  const canReassignSeller = ['ADMIN', 'SUPER_ADMIN'].includes(
    String(currentUser?.role || '').trim().toUpperCase()
  )
  const [showPartialCancelModal, setShowPartialCancelModal] = useState(false)
  const [editModalTab, setEditModalTab] = useState<'info' | 'swap'>('info')
  const [editPaymentMethod, setEditPaymentMethod] = useState('ABA QR')
  const bounceAnim = useRef(new Animated.Value(0)).current
  const [localOrder, setLocalOrder] = useState<Order | null>(order)
  const [isUpdating, setIsUpdating] = useState(false)
  const [showSettleModal, setShowSettleModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [selectedCancelReason, setSelectedCancelReason] = useState(CANCELLATION_REASONS[0])
  const [customCancelNotes, setCustomCancelNotes] = useState('')
  const [selectedMethod, setSelectedMethod] = useState('ABA QR')
  const [editNotes, setEditNotes] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editDiscountText, setEditDiscountText] = useState('0.00')
  const [editDiscountError, setEditDiscountError] = useState<string | null>(null)
  const [editSeller, setEditSeller] = useState<{ id: string; name: string; role?: string; email?: string; isActive?: boolean } | null>(null)
  const [staffUsers, setStaffUsers] = useState<UserAccount[]>([])
  const [sellerPickerOpen, setSellerPickerOpen] = useState(false)
  const [isCapturing, setIsCapturing] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [devices, setDevices] = useState<PrinterDevice[]>([])
  const [showPrinterPicker, setShowPrinterPicker] = useState(false)
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig | null>(null)
  const receiptRef = useRef<View>(null)
  const hiddenReceiptRef = useRef<View>(null)

  const activeOrder = localOrder || order
  const items = activeOrder?.items ?? []

  const receiptItems = useMemo(() => {
    return items.map((item, index) => {
      // Format options string (Color, Material, etc.)
      const optionsList: string[] = []
      const rawOpts = item.options || (item as any).selectedOptions
      let parsedOptions: any = rawOpts
      if (typeof parsedOptions === 'string') {
        try {
          parsedOptions = JSON.parse(parsedOptions)
        } catch {
          parsedOptions = null
        }
      }

      if (parsedOptions) {
        if (typeof parsedOptions === 'object' && !Array.isArray(parsedOptions)) {
          Object.entries(parsedOptions).forEach(([k, v]) => {
            if (v) optionsList.push(`${k}: ${v}`)
          })
        } else if (Array.isArray(parsedOptions)) {
          parsedOptions.forEach((o: any) => {
            if (o.name && o.value) optionsList.push(`${o.name}: ${o.value}`)
            else if (o.name && Array.isArray(o.values)) optionsList.push(`${o.name}: ${o.values.join(', ')}`)
          })
        }
      }

      const baseAttrs = item.variant?.attribute_values && item.variant.attribute_values.length > 0
        ? item.variant.attribute_values.map((a) => a.value_name).join(' • ')
        : (item.variant?.name && item.variant.name !== 'Standard' && item.variant.name !== 'Default Variant')
        ? item.variant.name
        : undefined

      const fullDescription = [baseAttrs, ...optionsList].filter(Boolean).join(' • ')

      const prodName =
        item.product?.name ||
        item.product_name ||
        item.productName ||
        item.variant?.name ||
        item.variant?.sku ||
        `Item #${index + 1}`

      const unitPriceNum =
        typeof item.unit_price === 'number'
          ? item.unit_price
          : parseFloat(String(item.unit_price || '0')) || 0

      const totalPriceNum =
        typeof item.line_total === 'number'
          ? item.line_total
          : parseFloat(String(item.line_total || '0')) || item.quantity * unitPriceNum

      return {
        id: item.id || `item-${index}`,
        name: prodName,
        sku: fullDescription || item.sku || undefined,
        quantity: item.quantity,
        unitPrice: unitPriceNum,
        totalPrice: totalPriceNum,
      }
    })
  }, [items])

  const orderDate = useMemo(() => {
    if (!activeOrder?.created_at) return new Date().toLocaleString()
    try {
      const d = new Date(activeOrder.created_at)
      return d.toLocaleString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
    } catch {
      return String(activeOrder.created_at)
    }
  }, [activeOrder?.created_at])

  useEffect(() => {
    setLocalOrder(order)
    if (order) {
      setEditNotes(order.notes || '')
      setEditAddress(order.delivery_address || '')
      setEditSeller(order.seller || null)
      const d = parseFloat(String(order.discount ?? 0)) || 0
      const da = parseFloat(String(order.discount_amount ?? 0)) || 0
      setEditDiscountText((d > 0 ? d : da).toFixed(2))
      setEditDiscountError(null)
      setEditPaymentMethod(order.payments?.[0]?.payment_method || 'ABA QR')
    }
  }, [order])

  useEffect(() => {
    if (visible) {
      getPrinterConfig().then(setPrinterConfig)
      getPrinterDevices().then(setDevices)
      if (canReassignSeller) {
        fetchStaffMembers().then((res) => {
          if (Array.isArray(res)) setStaffUsers(res)
        }).catch(() => null)
      }
      bounceAnim.setValue(0)
      Animated.spring(bounceAnim, {
        toValue: 1,
        friction: 4,
        tension: 50,
        useNativeDriver: true,
      }).start()
      const current = order
      if (current) {
        setEditNotes(current.notes || current.note || '')
        setEditAddress(current.delivery_address || '')
        setSelectedMethod(current.payments?.[0]?.payment_method || 'ABA QR')
        const d = parseFloat(String(current.discount ?? 0)) || 0
        const da = parseFloat(String(current.discount_amount ?? 0)) || 0
        setEditDiscountText((d > 0 ? d : da).toFixed(2))
        setEditDiscountError(null)
        setEditPaymentMethod(current.payments?.[0]?.payment_method || 'ABA QR')
      }
    }
  }, [visible, bounceAnim, order, canReassignSeller])

  const handlePrintReceipt = async () => {
    if (!order) return
    const printerList = devices.length > 0 ? devices : await getPrinterDevices()
    if (printerList.length > 1) {
      setDevices(printerList)
      setShowPrinterPicker(true)
      return
    }

    if (isPrinting) return
    setIsPrinting(true)
    try {
      if (printerList.length === 1) {
        await printThermalReceiptToDevice(order, printerList[0])
      } else {
        await printThermalReceipt(order)
      }
    } catch (err: unknown) {
      Alert.alert('Print Notice', err instanceof Error ? err.message : 'Could not send receipt to printer.')
    } finally {
      setIsPrinting(false)
    }
  }

  const handleSelectPrinterDevice = async (device: PrinterDevice) => {
    setShowPrinterPicker(false)
    if (!order || isPrinting) return
    setIsPrinting(true)
    try {
      await printThermalReceiptToDevice(order, device)
    } catch (err: unknown) {
      Alert.alert('Print Notice', err instanceof Error ? err.message : 'Could not send ticket to printer.')
    } finally {
      setIsPrinting(false)
    }
  }

  const handlePrintAllStations = async () => {
    setShowPrinterPicker(false)
    if (!order || isPrinting) return
    setIsPrinting(true)
    try {
      for (const dev of devices) {
        await printThermalReceiptToDevice(order, dev)
      }
    } catch (err: unknown) {
      Alert.alert('Print Notice', err instanceof Error ? err.message : 'Error dispatching to all printers.')
    } finally {
      setIsPrinting(false)
    }
  }

  if (!activeOrder) return null

  const statusLower = (activeOrder.status || 'completed').toLowerCase()
  const isPending = statusLower === 'pending'
  const isCancelled = statusLower === 'cancelled'
  const isCompleted = statusLower === 'completed' || statusLower === 'paid'

  const totalPaid =
    typeof activeOrder.total_amount === 'number'
      ? activeOrder.total_amount
      : parseFloat(String(activeOrder.total_amount || '0')) || 0

  const paymentMethod = activeOrder.payments?.[0]?.payment_method || 'Cash'
  const roleUpper = String(currentUser?.role || '').trim().toUpperCase()
  const isPrivilegedPaymentEditor = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(roleUpper)
  const isOrderWithin3DaysCambodia = (() => {
    if (!activeOrder.created_at) return false
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Phnom_Penh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
      const orderDay = fmt.format(new Date(activeOrder.created_at))
      const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
      return orderDay >= fmt.format(cutoff)
    } catch {
      return false
    }
  })()
  const canChangePaymentMethod =
    !isCancelled &&
    (activeOrder.payments?.length ?? 0) > 0 &&
    (isPrivilegedPaymentEditor || isOrderWithin3DaysCambodia)

  // Resolve customer loyalty tier styling
  const customerObj = activeOrder.customer || matchedCustomer
  const totalSpentNum = customerObj
    ? typeof customerObj.total_spent === 'number'
      ? customerObj.total_spent
      : parseFloat(String(customerObj.total_spent || '0')) || 0
    : 0

  let tierName = 'Bronze'
  let tierColor = tokens.colors.tierBronze
  let tierBg = tokens.colors.tierBronzeBg

  if (totalSpentNum >= 1000) {
    tierName = 'Platinum'
    tierColor = tokens.colors.tierPlatinum
    tierBg = tokens.colors.tierPlatinumBg
  } else if (totalSpentNum >= 500) {
    tierName = 'Gold'
    tierColor = tokens.colors.tierGold
    tierBg = tokens.colors.tierGoldBg
  } else if (totalSpentNum >= 200) {
    tierName = 'Silver'
    tierColor = tokens.colors.tierSilver
    tierBg = tokens.colors.tierSilverBg
  }

  // Payment method badge styling (Cambodia context: ABA, Acleda, Wing, Bank Transfer, Cash)
  const pmLower = paymentMethod.toLowerCase()
  const isAba = pmLower.includes('aba') || pmLower.includes('khqr')
  const isAcleda = pmLower.includes('acleda')
  const isWing = pmLower.includes('wing')
  const isBank = pmLower.includes('bank') || pmLower.includes('transfer') || isAcleda || isWing
  const isCash = pmLower.includes('cash')

  const methodBg = isAba
    ? tokens.colors.accentAbaBg
    : isAcleda
    ? tokens.colors.accentAcledaBg
    : isWing
    ? tokens.colors.accentWingBg
    : isBank
    ? tokens.colors.accentBankBg
    : isCash
    ? tokens.colors.accentCashBg
    : tokens.colors.badgeNeutralBg

  const methodColor = isAba
    ? tokens.colors.accentAba
    : isAcleda
    ? tokens.colors.accentAcleda
    : isWing
    ? tokens.colors.accentWing
    : isBank
    ? tokens.colors.accentBank
    : isCash
    ? tokens.colors.accentCash
    : tokens.colors.onBackground

  const receiptSubtotal = typeof activeOrder.subtotal === 'number' ? activeOrder.subtotal : parseFloat(String(activeOrder.subtotal || '0')) || totalPaid
  const receiptTax = typeof activeOrder.tax_amount === 'number' ? activeOrder.tax_amount : parseFloat(String(activeOrder.tax_amount || '0')) || 0
  const rawOrderDiscount = typeof activeOrder.discount === 'number' ? activeOrder.discount : parseFloat(String(activeOrder.discount || '0')) || 0
  const rawOrderDiscountAmount = typeof activeOrder.discount_amount === 'number' ? activeOrder.discount_amount : parseFloat(String(activeOrder.discount_amount || '0')) || 0
  const receiptDiscount = rawOrderDiscount > 0 ? rawOrderDiscount : rawOrderDiscountAmount
  const receiptDeliveryCost = typeof activeOrder.delivery_cost === 'number' ? activeOrder.delivery_cost : parseFloat(String(activeOrder.delivery_cost || '0')) || 0
  const editDiscountSubtotal =
    items.length > 0
      ? Math.round(
          items.reduce(
            (sum, it) => sum + (parseFloat(String(it.unit_price)) || 0) * (Number(it.quantity) || 0),
            0
          ) * 100
        ) / 100
      : receiptSubtotal
  const parsedEditDiscount = (() => {
    const trimmed = editDiscountText.trim()
    if (!trimmed) return 0
    const n = parseFloat(trimmed)
    return isNaN(n) ? NaN : Math.round(n * 100) / 100
  })()
  const editTaxRate = parseFloat(String(activeOrder.tax_rate ?? 0)) || 0
  const editPreviewTotal = (() => {
    if (isNaN(parsedEditDiscount) || parsedEditDiscount < 0 || parsedEditDiscount > editDiscountSubtotal) {
      return null
    }
    const taxable = Math.max(0, Math.round((editDiscountSubtotal - parsedEditDiscount) * 100) / 100)
    const tax = editTaxRate > 0 ? Math.round(taxable * (editTaxRate / 100) * 100) / 100 : receiptTax
    return Math.max(0, Math.round((taxable + tax + receiptDeliveryCost) * 100) / 100)
  })()
  const deliveryCompany = activeOrder.delivery_company
  const deliveryAddress = activeOrder.delivery_address || editAddress

  const handleShareReceipt = async () => {
    try {
      const targetRef = hiddenReceiptRef.current || receiptRef.current
      if (targetRef) {
        setIsCapturing(true)
        // Add a slight delay to ensure UI layout is settled and views are rasterized
        await new Promise(resolve => setTimeout(resolve, 150))
        const uri = await captureRef(targetRef, {
          format: 'png',
          quality: 1,
          result: 'tmpfile',
        })
        setIsCapturing(false)
        const canShare = await Sharing.isAvailableAsync()
        if (canShare) {
          await Sharing.shareAsync(uri, {
            dialogTitle: `Share Receipt #${activeOrder.order_number}`,
            mimeType: 'image/png',
          })
        } else {
          Alert.alert('Share Unavailable', 'File sharing is not available on this device.')
        }
      }
    } catch (err: unknown) {
      setIsCapturing(false)
      Alert.alert('Share Notice', err instanceof Error ? err.message : 'Could not generate or open share dialog.')
    }
  }

  const handleSettleConfirm = async () => {
    try {
      setIsUpdating(true)
      if (onUpdateStatus) {
        await onUpdateStatus(activeOrder.id, 'completed', selectedMethod)
      }
      setLocalOrder((prev) => (prev ? { ...prev, status: 'completed' } : null))
      setShowSettleModal(false)
      showToast(`Order #${activeOrder.order_number} marked as Paid via ${selectedMethod}.`, 'success')
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update order status.', 'error')
    } finally {
      setIsUpdating(false)
    }
  }

  const handleOpenCancelModal = () => {
    if (isCancelled) {
      showToast('This order is already cancelled.', 'info')
      return
    }
    setSelectedCancelReason(CANCELLATION_REASONS[0])
    setCustomCancelNotes('')
    setShowCancelModal(true)
  }

  const handleConfirmCancel = async () => {
    if (!activeOrder) return

    let finalReason = selectedCancelReason
    if (selectedCancelReason === 'Other reason') {
      finalReason = customCancelNotes.trim() ? customCancelNotes.trim() : 'Other reason'
    } else if (customCancelNotes.trim()) {
      finalReason = `${selectedCancelReason} - ${customCancelNotes.trim()}`
    }

    try {
      setIsUpdating(true)
      if (onUpdateStatus) {
        await onUpdateStatus(activeOrder.id, 'cancelled', undefined, finalReason)
      }
      setLocalOrder((prev) => (prev ? { ...prev, status: 'cancelled', notes: finalReason } : null))
      setShowCancelModal(false)
      showToast(`Order #${activeOrder.order_number} has been cancelled and stock restored.`, 'info')
    } catch (err: unknown) {
      const error = err as { message?: string }
      showToast(error?.message || 'Failed to cancel order.', 'error')
    } finally {
      setIsUpdating(false)
    }
  }

  const handleSaveDetails = async () => {
    const discountChanged =
      canCancelOrder &&
      !isCancelled &&
      (isNaN(parsedEditDiscount) || Math.abs(parsedEditDiscount - receiptDiscount) >= 0.005)

    if (canCancelOrder && !isCancelled) {
      if (isNaN(parsedEditDiscount) || parsedEditDiscount < 0) {
        setEditDiscountError('Enter a valid discount amount ($0.00 or higher).')
        return
      }
      if (parsedEditDiscount > editDiscountSubtotal) {
        setEditDiscountError(`Discount cannot exceed subtotal ($${editDiscountSubtotal.toFixed(2)}).`)
        return
      }
    }

    try {
      setIsUpdating(true)
      setEditDiscountError(null)
      let updatedOrder: Order | void
      if (onUpdateOrder) {
        const updatePayload: {
          notes?: string
          delivery_address?: string
          seller_id?: string | null
          discount?: number
          payment_method?: string
        } = {
          notes: editNotes,
          delivery_address: editAddress,
        }
        if (canReassignSeller) {
          updatePayload.seller_id = editSeller?.id || null
        }
        if (discountChanged) {
          updatePayload.discount = parsedEditDiscount
        }
        const paymentChanged =
          canChangePaymentMethod &&
          editPaymentMethod.trim() !== '' &&
          editPaymentMethod.trim().toLowerCase() !== paymentMethod.trim().toLowerCase()
        if (paymentChanged) {
          updatePayload.payment_method = editPaymentMethod.trim()
        }
        updatedOrder = await onUpdateOrder(activeOrder.id, updatePayload)
      }
      setLocalOrder((prev) => {
        if (updatedOrder) return updatedOrder
        return prev
          ? {
              ...prev,
              notes: editNotes,
              delivery_address: editAddress,
              ...(canReassignSeller
                ? { seller: editSeller, seller_id: editSeller?.id || null }
                : {}),
              ...(discountChanged
                ? {
                    discount: parsedEditDiscount,
                    discount_amount: parsedEditDiscount,
                    ...(editPreviewTotal !== null ? { total_amount: editPreviewTotal } : {}),
                  }
                : {}),
            }
          : null
      })
      setShowEditModal(false)
      showToast(`Order #${activeOrder.order_number} details updated.`, 'success')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update details.'
      setEditDiscountError(msg)
      showToast(msg, 'error')
    } finally {
      setIsUpdating(false)
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onNewSale}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          {/* Header Banner with Dynamic Status */}
          <View style={styles.header}>
            <Animated.View
              style={[
                styles.successIconCircle,
                isPending && { backgroundColor: '#F59E0B' },
                isCancelled && { backgroundColor: '#DC2626' },
                {
                  transform: [
                    { scale: bounceAnim },
                    {
                      translateY: bounceAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-20, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Ionicons
                name={
                  isPending
                    ? 'hourglass'
                    : isCancelled
                    ? 'close'
                    : 'checkmark'
                }
                size={32}
                color={tokens.colors.onPrimary}
              />
            </Animated.View>
            <Text style={styles.successTitle}>
              {isPending
                ? 'Order Pending Payment'
                : isCancelled
                ? 'Order Cancelled'
                : 'Transaction Complete!'}
            </Text>
            <View style={styles.orderNumberPill}>
              <Text style={styles.orderNumberLabel}>Order</Text>
              <Text style={styles.orderNumberText}>#{activeOrder.order_number}</Text>
            </View>
            <View style={styles.orderDateTimeBadge}>
              <Ionicons name="time-outline" size={13} color={tokens.colors.secondary} />
              <Text style={styles.orderDateText}>{orderDate}</Text>
            </View>
          </View>

          {/* Receipt Scroll Area */}
          <ScrollView
            style={styles.receiptScroll}
            contentContainerStyle={styles.receiptContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Modern Redesigned Status Card (2 clean rows: status header + equal action strip) */}
            <View style={styles.statusControlCard}>
              <View style={styles.statusCardTopRow}>
                <View style={styles.statusCardHeaderLine}>
                  <View style={[
                    styles.statusPill,
                    isPending && styles.statusPillPending,
                    isCancelled && styles.statusPillCancelled,
                    isCompleted && styles.statusPillCompleted,
                  ]}>
                    <Ionicons
                      name={
                        isPending
                          ? 'time-outline'
                          : isCancelled
                          ? 'close-circle'
                          : 'checkmark-circle'
                      }
                      size={13}
                      color={
                        isPending
                          ? '#D97706'
                          : isCancelled
                          ? '#DC2626'
                          : '#16A34A'
                      }
                    />
                    <Text
                      style={[
                        styles.statusPillText,
                        isPending && { color: '#B45309' },
                        isCancelled && { color: '#B91C1C' },
                        isCompleted && { color: '#15803D' },
                      ]}
                    >
                      {isPending
                        ? `Pending • $${totalPaid.toFixed(2)}`
                        : isCancelled
                        ? 'Cancelled'
                        : 'Paid in Full'}
                    </Text>
                  </View>

                  <View style={[styles.methodPill, { backgroundColor: methodBg }]}>
                    <Ionicons
                      name={isCash ? 'cash-outline' : isAba ? 'qr-code-outline' : 'card-outline'}
                      size={11}
                      color={methodColor}
                    />
                    <Text style={[styles.methodPillText, { color: methodColor }]}>
                      {paymentMethod}
                    </Text>
                  </View>
                </View>

                {Boolean(activeOrder.notes || activeOrder.delivery_address) && (
                  <Text style={styles.hasNotesIndicator} numberOfLines={2}>
                    {activeOrder.notes || activeOrder.delivery_address}
                  </Text>
                )}
              </View>

              {!isCancelled && (
                <View style={styles.statusCardActionsRow}>
                  <TouchableOpacity
                    testID="btn-edit-order"
                    style={[styles.editInfoIconBtn, { flex: 1, justifyContent: 'center' }]}
                    onPress={() => {
                      setEditDiscountText(receiptDiscount.toFixed(2))
                      setEditDiscountError(null)
                      setEditPaymentMethod(activeOrder.payments?.[0]?.payment_method || 'ABA QR')
                      setEditModalTab('info')
                      setShowEditModal(true)
                    }}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Edit Order Details"
                  >
                    <Ionicons name="create-outline" size={13} color={tokens.colors.primary} />
                    <Text style={styles.editInfoBtnText}>Edit</Text>
                  </TouchableOpacity>

                  {isPending ? (
                    <TouchableOpacity
                      style={[styles.settlePaymentPillBtn, { flex: 1.4, justifyContent: 'center' }]}
                      onPress={() => setShowSettleModal(true)}
                      disabled={isUpdating}
                      activeOpacity={0.8}
                    >
                      {isUpdating ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="checkmark-done" size={13} color="#FFFFFF" />
                          <Text style={styles.settlePaymentPillText}>Settle</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  ) : canCancelOrder ? (
                    <>
                      {items.length > 0 && (
                        <TouchableOpacity
                          testID="btn-partial-cancel-order"
                          style={[styles.partialCancelOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                          onPress={() => setShowPartialCancelModal(true)}
                          disabled={isUpdating}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel="Partial Cancel Order"
                        >
                          <Ionicons name="return-up-back-outline" size={13} color="#B45309" />
                          <Text style={styles.partialCancelText}>Partial</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[styles.cancelOrderOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                        onPress={handleOpenCancelModal}
                        disabled={isUpdating}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel="Cancel Order"
                      >
                        <Ionicons name="close-circle-outline" size={13} color={tokens.colors.statusError} />
                        <Text style={styles.cancelOrderText}>Cancel</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </View>
              )}
            </View>

            <DigitalReceipt
              ref={receiptRef}
              documentType="Receipt"
              documentNumber={activeOrder.order_number || activeOrder.id || 'N/A'}
              customerName={customerObj?.name || 'Walk-in Customer'}
              customerPhone={customerObj?.phone}
              items={receiptItems}
              subtotal={receiptSubtotal}
              tax={receiptTax}
              discount={receiptDiscount}
              deliveryCost={receiptDeliveryCost}
              deliveryCompany={deliveryCompany}
              deliveryAddress={deliveryAddress}
              amountPaid={totalPaid}
              balanceDue={0}
              paymentMethod={paymentMethod}
              orderDate={orderDate}
              createdAt={activeOrder.created_at}
              channelName={activeOrder.channel?.name || activeOrder.channel_id || 'Store POS'}
              channel={activeOrder.channel}
              channelId={activeOrder.channel_id}
              sellerName={activeOrder.seller?.name}
              cashierName={activeOrder.user?.name}
            />

            {/* Returned Items Audit Section */}
            {Boolean(activeOrder.returns && activeOrder.returns.length > 0) && (
              <View style={styles.returnedSectionCard}>
                <View style={styles.returnedSectionHeader}>
                  <Ionicons name="return-up-back-outline" size={15} color="#B45309" />
                  <Text style={styles.returnedSectionTitle}>
                    Returned Items ({activeOrder.returns?.length})
                  </Text>
                </View>
                {(activeOrder.returns || []).map((ret) => (
                  <View key={ret.id} style={styles.returnedRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.returnedItemTitle}>
                        {ret.quantity_returned}× {ret.product_name}
                        {ret.variant_label ? ` (${ret.variant_label})` : ret.sku ? ` (${ret.sku})` : ''}
                      </Text>
                      <Text style={styles.returnedItemMeta}>
                        {ret.reason}
                        {ret.cancelled_by_user?.name ? ` • by ${ret.cancelled_by_user.name}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.returnedItemAmount}>
                      -${Number(ret.line_refund || 0).toFixed(2)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Secondary Actions: Print & Share (Outside the receipt capture) */}
            {Boolean(!isCapturing) && (
              <View style={styles.secondaryActionsRow}>
                <TouchableOpacity
                  testID="btn-print-receipt"
                  style={[styles.secondaryBtn, (isPrinting || isCapturing) && { opacity: 0.7 }]}
                  onPress={handlePrintReceipt}
                  activeOpacity={0.8}
                  disabled={isPrinting || isCapturing}
                  accessibilityRole="button"
                  accessibilityLabel="Print receipt"
                >
                  {isPrinting ? (
                    <ActivityIndicator size="small" color={tokens.colors.primary} />
                  ) : (
                    <Ionicons name="print-outline" size={16} color={tokens.colors.primary} />
                  )}
                  <Text style={styles.secondaryBtnText}>{isPrinting ? 'Printing...' : 'Print'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="btn-share-receipt"
                  style={[styles.secondaryBtn, (isPrinting || isCapturing) && { opacity: 0.7 }]}
                  onPress={handleShareReceipt}
                  activeOpacity={0.8}
                  disabled={isPrinting || isCapturing}
                  accessibilityRole="button"
                  accessibilityLabel="Share receipt"
                >
                  {isCapturing ? (
                    <ActivityIndicator size="small" color={tokens.colors.primary} />
                  ) : (
                    <Ionicons name="share-social-outline" size={16} color={tokens.colors.primary} />
                  )}
                  <Text style={styles.secondaryBtnText}>{isCapturing ? 'Preparing...' : 'Share'}</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>

          {/* Loading Overlay HUD */}
          {Boolean(isPrinting) && (
            <View style={styles.loadingOverlayHUD}>
              <View style={styles.loadingCardHUD}>
                <ActivityIndicator size="large" color={tokens.colors.primaryContainer} />
                <Text style={styles.loadingTitleHUD}>Printing Receipt</Text>
                <Text style={styles.loadingSubtitleHUD}>Connecting to Thermal ESC/POS Printer...</Text>
              </View>
            </View>
          )}

          {/* Sticky Bottom Primary CTAs */}
          <View style={styles.footer}>
            <View style={styles.footerButtonsRow}>
              <TouchableOpacity
                style={styles.closeFooterButton}
                onPress={onClose}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Close receipt"
              >
                <Text style={styles.closeFooterButtonText}>Close Receipt</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="btn-new-sale"
                style={styles.newSaleButton}
                onPress={onNewSale}
                accessibilityRole="button"
                accessibilityLabel="Start a new sale"
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={20} color={tokens.colors.onPrimary} />
                <Text style={styles.newSaleButtonText}>New Sale</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* 1. Settle / Collect Payment Sub-Modal */}
        <Modal
          visible={showSettleModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowSettleModal(false)}
        >
          <View style={styles.subModalOverlay}>
            <View style={styles.subModalContent}>
              <View style={styles.subModalHeader}>
                <View style={styles.subModalTitleRow}>
                  <View style={styles.subModalIconBox}>
                    <Ionicons name="card" size={18} color={tokens.colors.primaryContainer} />
                  </View>
                  <View>
                    <Text style={styles.subModalTitle}>Settle Payment</Text>
                    <Text style={styles.subModalSub}>Order #{activeOrder.order_number}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setShowSettleModal(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={24} color={tokens.colors.secondary} />
                </TouchableOpacity>
              </View>

              <View style={styles.amountDueBox}>
                <Text style={styles.amountDueLabel}>TOTAL AMOUNT DUE</Text>
                <Text style={styles.amountDueValue}>${totalPaid.toFixed(2)}</Text>
              </View>

              <Text style={styles.selectMethodLabel}>Select Payment Method:</Text>
              <View style={styles.methodList}>
                {PAYMENT_METHODS.map((pm) => {
                  const isSelected = selectedMethod === pm.id
                  return (
                    <TouchableOpacity
                      key={pm.id}
                      style={[styles.methodOption, isSelected && styles.methodOptionActive]}
                      onPress={() => setSelectedMethod(pm.id)}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.methodIconBadge, { backgroundColor: pm.bg }]}>
                        <Ionicons name={pm.icon} size={18} color={pm.color} />
                      </View>
                      <Text style={[styles.methodOptionText, isSelected && styles.methodOptionTextActive]}>
                        {pm.label}
                      </Text>
                      {Boolean(isSelected) && (
                        <Ionicons name="checkmark-circle" size={20} color={tokens.colors.primaryContainer} />
                      )}
                    </TouchableOpacity>
                  )
                })}
              </View>

              <View style={styles.subModalActions}>
                <TouchableOpacity
                  style={styles.subModalCancelBtn}
                  onPress={() => setShowSettleModal(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.subModalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.subModalConfirmBtn}
                  onPress={handleSettleConfirm}
                  disabled={isUpdating}
                  activeOpacity={0.8}
                >
                  {isUpdating ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                      <Text style={styles.subModalConfirmText}>Confirm & Settle</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* 2. Edit Order Details Sub-Modal */}
        <Modal
          visible={showEditModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowEditModal(false)}
        >
          <View style={styles.subModalOverlay}>
            <View style={styles.subModalContent}>
              <View style={styles.subModalHeader}>
                <View style={styles.subModalTitleRow}>
                  <View style={styles.subModalIconBox}>
                    <Ionicons name="create" size={18} color={tokens.colors.primaryContainer} />
                  </View>
                  <View>
                    <Text style={styles.subModalTitle}>Edit Order</Text>
                    <Text style={styles.subModalSub}>Order #{activeOrder.order_number}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setShowEditModal(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={24} color={tokens.colors.secondary} />
                </TouchableOpacity>
              </View>

              {/* Tab Switcher: Order Info vs Swap Size / Option */}
              {Boolean(!isCancelled && canCancelOrder && items.length > 0) && (
                <View style={styles.editTabBar}>
                  <TouchableOpacity
                    testID="tab-edit-order-info"
                    style={[styles.editTabBtn, editModalTab === 'info' && styles.editTabBtnActive]}
                    onPress={() => setEditModalTab('info')}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="create-outline"
                      size={14}
                      color={editModalTab === 'info' ? tokens.colors.primaryContainer : tokens.colors.secondary}
                    />
                    <Text style={[styles.editTabText, editModalTab === 'info' && styles.editTabTextActive]}>
                      Order Info
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="tab-edit-swap-size"
                    style={[styles.editTabBtn, editModalTab === 'swap' && styles.editTabBtnActive]}
                    onPress={() => setEditModalTab('swap')}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="swap-horizontal-outline"
                      size={14}
                      color={editModalTab === 'swap' ? tokens.colors.primaryContainer : tokens.colors.secondary}
                    />
                    <Text style={[styles.editTabText, editModalTab === 'swap' && styles.editTabTextActive]}>
                      Swap Size / Color
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {editModalTab === 'swap' && !isCancelled && canCancelOrder && items.length > 0 ? (
                <SwapOrderItemModal
                  visible={showEditModal}
                  order={activeOrder}
                  embedded
                  onClose={() => setShowEditModal(false)}
                  onSuccess={(updatedOrder, message) => {
                    setLocalOrder(updatedOrder)
                    setShowEditModal(false)
                    showToast(message || 'Item swapped and stock updated.', 'success')
                    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all })
                    queryClient.invalidateQueries({ queryKey: queryKeys.products.all })
                    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all })
                    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all })
                    queryClient.invalidateQueries({ queryKey: queryKeys.customers.all })
                  }}
                  onError={(msg) => showToast(msg, 'error')}
                />
              ) : (
                <>
              <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Order Notes / Remarks</Text>
                  <TextInput
                    style={[styles.textInput, styles.textArea]}
                    placeholder="Add special instructions, notes, or tags..."
                    placeholderTextColor={tokens.colors.secondary}
                    value={editNotes}
                    onChangeText={setEditNotes}
                    multiline
                    numberOfLines={3}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Delivery Address / Location</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter delivery destination or table..."
                    placeholderTextColor={tokens.colors.secondary}
                    value={editAddress}
                    onChangeText={setEditAddress}
                  />
                </View>

                {/* Order Discount ($ — Update or Remove) */}
                {Boolean(canCancelOrder && !isCancelled) && (
                  <View style={styles.inputGroup}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={[styles.inputLabel, { marginBottom: 0 }]}>
                        Order Discount ($)
                      </Text>
                      {!isNaN(parsedEditDiscount) && parsedEditDiscount > 0 && (
                        <TouchableOpacity
                          testID="btn-clear-order-discount"
                          onPress={() => {
                            setEditDiscountText('0.00')
                            setEditDiscountError(null)
                          }}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: tokens.colors.statusError }}>
                            Remove ($0)
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <TextInput
                      testID="input-edit-order-discount"
                      style={[
                        styles.textInput,
                        editDiscountError ? { borderColor: tokens.colors.statusError } : null,
                      ]}
                      placeholder="0.00"
                      placeholderTextColor={tokens.colors.secondary}
                      keyboardType="decimal-pad"
                      value={editDiscountText}
                      onChangeText={(t) => {
                        setEditDiscountText(t)
                        setEditDiscountError(null)
                      }}
                    />
                    {editDiscountError ? (
                      <Text style={{ fontSize: 11.5, color: tokens.colors.statusError, marginTop: 4, fontWeight: '600' }}>
                        {editDiscountError}
                      </Text>
                    ) : editPreviewTotal !== null ? (
                      <Text style={{ fontSize: 11.5, color: tokens.colors.secondary, marginTop: 4 }}>
                        Subtotal ${editDiscountSubtotal.toFixed(2)}
                        {receiptDeliveryCost > 0 ? ` • Delivery $${receiptDeliveryCost.toFixed(2)}` : ''}
                        {' • '}
                        <Text style={{ fontWeight: '700', color: tokens.colors.onBackground }}>
                          New Total ${editPreviewTotal.toFixed(2)}
                        </Text>
                      </Text>
                    ) : (
                      <Text style={{ fontSize: 11.5, color: tokens.colors.statusError, marginTop: 4 }}>
                        Max discount is ${editDiscountSubtotal.toFixed(2)}.
                      </Text>
                    )}
                  </View>
                )}

                {/* Payment Method (3 days for Sellers, anytime for Admin/Super Admin/Manager) */}
                {Boolean(!isCancelled && (activeOrder.payments?.length ?? 0) > 0) && (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Payment Method</Text>
                    {canChangePaymentMethod ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {PAYMENT_METHODS.map((pm) => {
                          const isSelected = editPaymentMethod.toLowerCase() === pm.id.toLowerCase()
                          return (
                            <TouchableOpacity
                              key={pm.id}
                              testID={`btn-edit-pm-${pm.id}`}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: tokens.borderRadius.pill,
                                borderWidth: 1,
                                borderColor: isSelected ? tokens.colors.primaryContainer : tokens.colors.borderSubtle,
                                backgroundColor: isSelected ? tokens.colors.primaryContainer : tokens.colors.surfaceAlt,
                              }}
                              onPress={() => setEditPaymentMethod(pm.id)}
                              activeOpacity={0.8}
                            >
                              <Ionicons
                                name={pm.icon}
                                size={13}
                                color={isSelected ? '#FFFFFF' : pm.color}
                              />
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: '700',
                                  color: isSelected ? '#FFFFFF' : tokens.colors.onBackground,
                                }}
                              >
                                {pm.id}
                              </Text>
                            </TouchableOpacity>
                          )
                        })}
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.textInput,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            paddingHorizontal: 12,
                            backgroundColor: tokens.colors.surfaceAlt,
                          },
                        ]}
                      >
                        <Ionicons name="lock-closed-outline" size={14} color={tokens.colors.secondary} />
                        <Text style={{ fontSize: 12, color: tokens.colors.secondary, flex: 1 }}>
                          {paymentMethod} — older than 3 days. Please contact a Manager or Admin with a reason to update.
                        </Text>
                      </View>
                    )}
                  </View>
                )}

                {/* Recorded Seller (Admin / Super Admin Reassignment Only) */}
                {canReassignSeller ? (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Recorded Seller</Text>
                    <TouchableOpacity
                      testID="btn-order-reassign-seller"
                      style={[
                        styles.textInput,
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12,
                        },
                      ]}
                      onPress={() => setSellerPickerOpen(true)}
                      activeOpacity={0.8}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons name="person-outline" size={16} color={tokens.colors.primary} />
                        <Text style={{ ...tokens.typography.body, color: tokens.colors.onBackground }}>
                          {editSeller?.name || 'Unassigned / General Register'}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: tokens.colors.primary }}>
                        Change
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Recorded By</Text>
                    <View
                      style={[
                        styles.textInput,
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingHorizontal: 12,
                          backgroundColor: tokens.colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Ionicons name="person-outline" size={15} color={tokens.colors.secondary} />
                      <Text style={{ ...tokens.typography.body, color: tokens.colors.secondary }}>
                        {activeOrder.seller?.name || activeOrder.user?.name || 'General Register'}
                      </Text>
                    </View>
                  </View>
                )}
              </ScrollView>

              <View style={styles.subModalActions}>
                <TouchableOpacity
                  style={styles.subModalCancelBtn}
                  onPress={() => setShowEditModal(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.subModalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.subModalConfirmBtn}
                  onPress={handleSaveDetails}
                  disabled={isUpdating}
                  activeOpacity={0.8}
                >
                  {isUpdating ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="save-outline" size={18} color="#FFFFFF" />
                      <Text style={styles.subModalConfirmText}>Save Changes</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
                </>
              )}
            </View>
          </View>
        </Modal>

        {/* 3. Cancel Order Sub-Modal */}
        <Modal
          visible={showCancelModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowCancelModal(false)}
        >
          <View style={styles.subModalOverlay}>
            <View style={styles.subModalContent}>
              <View style={styles.subModalHeader}>
                <View style={styles.subModalTitleRow}>
                  <View style={[styles.subModalIconBox, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="alert-circle" size={18} color={tokens.colors.statusError} />
                  </View>
                  <View>
                    <Text style={styles.subModalTitle}>Cancel Order</Text>
                    <Text style={styles.subModalSub}>Order #{activeOrder.order_number}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setShowCancelModal(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close-circle" size={24} color={tokens.colors.secondary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                <View style={styles.cancelWarningBanner}>
                  <Ionicons name="warning-outline" size={16} color="#DC2626" style={{ marginTop: 1 }} />
                  <Text style={styles.cancelWarningText}>
                    Cancelling will restore all items back to stock and record an audited ledger reversal.
                  </Text>
                </View>

                <Text style={styles.inputLabel}>Reason for Cancellation *</Text>
                <View style={styles.cancelReasonOptions}>
                  {CANCELLATION_REASONS.map((reason) => {
                    const isSelected = selectedCancelReason === reason
                    return (
                      <TouchableOpacity
                        key={reason}
                        style={[
                          styles.cancelReasonOption,
                          isSelected && styles.cancelReasonOptionSelected,
                        ]}
                        onPress={() => setSelectedCancelReason(reason)}
                        activeOpacity={0.7}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                      >
                        <Ionicons
                          name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                          size={16}
                          color={isSelected ? tokens.colors.statusError : tokens.colors.secondary}
                        />
                        <Text
                          style={[
                            styles.cancelReasonOptionText,
                            isSelected && styles.cancelReasonOptionTextSelected,
                          ]}
                        >
                          {reason}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    {selectedCancelReason === 'Other reason'
                      ? 'Specify Reason *'
                      : 'Additional Notes (Optional)'}
                  </Text>
                  <TextInput
                    style={[styles.textInput, styles.textArea]}
                    placeholder={
                      selectedCancelReason === 'Other reason'
                        ? 'Please enter cancellation reason...'
                        : 'Add optional explanation or details...'
                    }
                    placeholderTextColor={tokens.colors.secondary}
                    value={customCancelNotes}
                    onChangeText={setCustomCancelNotes}
                    multiline
                    numberOfLines={2}
                  />
                </View>
              </ScrollView>

              <View style={styles.subModalActions}>
                <TouchableOpacity
                  style={styles.subModalCancelBtn}
                  onPress={() => setShowCancelModal(false)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Keep Order"
                >
                  <Text style={styles.subModalCancelText}>Keep Order</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.subModalConfirmBtn, { backgroundColor: tokens.colors.statusError }]}
                  onPress={handleConfirmCancel}
                  disabled={isUpdating || (selectedCancelReason === 'Other reason' && !customCancelNotes.trim())}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm Cancel Order"
                >
                  {isUpdating ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="close-circle" size={18} color="#FFFFFF" />
                      <Text style={styles.subModalConfirmText}>Confirm Cancel</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* 4. Multi-Station Printer Picker Modal */}
        <PrinterPickerModal
          visible={showPrinterPicker}
          devices={devices}
          onSelectDevice={handleSelectPrinterDevice}
          onPrintAll={handlePrintAllStations}
          onManagePrinters={() => {
            if (onNavigateSettings) {
              onClose?.()
              onNavigateSettings()
            }
          }}
          onClose={() => setShowPrinterPicker(false)}
        />

        {/* Off-screen Full-Height Container for High-Res Unclipped Image Capture (Option A) */}
        <View style={styles.offscreenCaptureContainer} pointerEvents="none">
          <DigitalReceipt
            ref={hiddenReceiptRef}
            documentType="Receipt"
            documentNumber={activeOrder.order_number || activeOrder.id || 'N/A'}
            customerName={customerObj?.name || 'Walk-in Customer'}
            customerPhone={customerObj?.phone}
            items={receiptItems}
            subtotal={receiptSubtotal}
            tax={receiptTax}
            discount={receiptDiscount}
            deliveryCost={receiptDeliveryCost}
            deliveryCompany={deliveryCompany}
            deliveryAddress={deliveryAddress}
            amountPaid={totalPaid}
            balanceDue={0}
            paymentMethod={paymentMethod}
            channelName={activeOrder.channel?.name || activeOrder.channel_id || 'Store POS'}
            channel={activeOrder.channel}
            channelId={activeOrder.channel_id}
            sellerName={activeOrder.seller?.name}
            cashierName={activeOrder.user?.name}
          />
        </View>
      </SafeAreaView>

      {/* Partial Cancel / Return Modal */}
      <PartialCancelModal
        visible={showPartialCancelModal}
        order={activeOrder}
        onClose={() => setShowPartialCancelModal(false)}
        onSuccess={(updatedOrder, message) => {
          setLocalOrder(updatedOrder)
          showToast(message || 'Partial cancellation saved and stock restored.', 'success')
          queryClient.invalidateQueries({ queryKey: queryKeys.orders.all })
          queryClient.invalidateQueries({ queryKey: queryKeys.products.all })
          queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all })
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all })
        }}
        onError={(msg) => showToast(msg, 'error')}
      />

      {/* Seller Picker for Editing Order (Admin / Super Admin Only) */}
      {Boolean(canReassignSeller) && (
        <SellerPickerModal
          visible={sellerPickerOpen}
          onClose={() => setSellerPickerOpen(false)}
          users={staffUsers}
          selectedSellerId={editSeller?.id || null}
          onSelectSeller={(user) => {
            setEditSeller(user)
            setSellerPickerOpen(false)
          }}
          onResetToMe={() => {
            setSellerPickerOpen(false)
          }}
        />
      )}
    </Modal>
  )
}

const styles = StyleSheet.create({
  offscreenCaptureContainer: {
    position: 'absolute',
    left: -9999,
    top: 0,
    width: 380,
    zIndex: -999,
  },
  safeArea: {
    flex: 1,
    backgroundColor: tokens.colors.surfaceContainerLowest,
  },
  container: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  header: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    alignItems: 'center',
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.borderSubtle,
    position: 'relative',
  },
  successIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: tokens.colors.primaryContainer,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: tokens.spacing.xs + 2,
    ...tokens.shadows.card,
  },
  successTitle: {
    color: tokens.colors.onBackground,
    fontSize: tokens.typography.headlineMedium.fontSize,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  orderNumberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.colors.primaryFixed,
    paddingHorizontal: tokens.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: tokens.borderRadius.pill,
    marginTop: tokens.spacing.xs,
    gap: 6,
  },
  orderNumberLabel: {
    color: tokens.colors.primary,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  orderNumberText: {
    color: tokens.colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  orderDateTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: tokens.borderRadius.pill,
    marginTop: tokens.spacing.xs + 2,
    gap: 5,
  },
  orderDateText: {
    color: tokens.colors.secondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  statusControlCard: {
    marginBottom: tokens.spacing.md,
    padding: tokens.spacing.sm + 2,
    borderRadius: tokens.borderRadius.card,
    backgroundColor: tokens.colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    ...tokens.shadows.card,
  },
  statusCardTopRow: {
    gap: 6,
  },
  statusCardHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusCardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
  },
  editTabBar: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 10,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    marginBottom: 12,
  },
  editTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: 8,
  },
  editTabBtnActive: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    ...tokens.shadows.card,
  },
  editTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  editTabTextActive: {
    color: tokens.colors.primaryContainer,
  },
  statusCardLeft: {
    flex: 1,
    gap: 4,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: tokens.borderRadius.pill,
    alignSelf: 'flex-start',
  },
  statusPillPending: {
    backgroundColor: '#FEF3C7',
  },
  statusPillCancelled: {
    backgroundColor: '#FEE2E2',
  },
  statusPillCompleted: {
    backgroundColor: '#DCFCE7',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  paymentMethodMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  methodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: tokens.borderRadius.xs,
  },
  methodPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  hasNotesIndicator: {
    fontSize: 11,
    color: tokens.colors.secondary,
  },
  statusCardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editInfoIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  editInfoBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.primary,
  },
  settlePaymentPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: tokens.colors.primaryContainer,
    borderRadius: tokens.borderRadius.pill,
    ...tokens.shadows.card,
  },
  settlePaymentPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  cancelOrderOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelOrderText: {
    color: tokens.colors.statusError,
    fontSize: 11,
    fontWeight: '700',
  },
  swapOrderOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.primaryContainer,
    backgroundColor: '#F0FDFA',
  },
  swapOrderText: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.primaryContainer,
  },
  partialCancelOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  partialCancelText: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '700',
  },
  returnedSectionCard: {
    marginTop: 12,
    marginHorizontal: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 8,
  },
  returnedSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  returnedSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  returnedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#FEF3C7',
  },
  returnedItemTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  returnedItemMeta: {
    fontSize: 11,
    color: '#92400E',
    marginTop: 1,
  },
  returnedItemAmount: {
    fontSize: 12.5,
    fontWeight: '800',
    color: tokens.colors.statusError,
  },
  voidOrderOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  voidOrderText: {
    color: tokens.colors.statusError,
    fontSize: 11,
    fontWeight: '700',
  },
  cancelWarningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: tokens.borderRadius.md,
    padding: 10,
    marginBottom: tokens.spacing.md,
  },
  cancelWarningText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: '#991B1B',
    fontWeight: '500',
  },
  cancelReasonOptions: {
    gap: 6,
    marginBottom: tokens.spacing.md,
  },
  cancelReasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: tokens.borderRadius.md,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceContainerLowest,
  },
  cancelReasonOptionSelected: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  cancelReasonOptionText: {
    fontSize: 13,
    color: tokens.colors.onBackground,
    fontWeight: '500',
  },
  cancelReasonOptionTextSelected: {
    color: '#991B1B',
    fontWeight: '700',
  },
  receiptScroll: {
    flex: 1,
  },
  receiptContent: {
    padding: tokens.spacing.md,
    paddingBottom: tokens.spacing.xl + 20,
  },
  receiptPaper: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    borderRadius: tokens.borderRadius.xl,
    padding: tokens.spacing.lg,
    ...tokens.shadows.card,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  receiptBrandHeader: {
    alignItems: 'center',
    paddingBottom: tokens.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.borderSubtle,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs + 2,
  },
  brandLogoBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: tokens.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandStoreName: {
    color: tokens.colors.onBackground,
    fontSize: tokens.typography.section.fontSize,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  brandSubtitle: {
    color: tokens.colors.secondary,
    fontSize: tokens.typography.caption.fontSize,
    marginTop: 2,
    fontWeight: '500',
  },
  infoSection: {
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.xs + 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    color: tokens.colors.secondary,
    fontSize: tokens.typography.caption.fontSize,
    fontWeight: '500',
  },
  infoValue: {
    color: tokens.colors.onBackground,
    fontSize: tokens.typography.caption.fontSize,
    fontWeight: '600',
  },
  methodBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: tokens.borderRadius.pill,
  },
  methodBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    marginTop: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    height: 40,
    gap: 6,
  },
  secondaryBtnText: {
    color: tokens.colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    padding: tokens.spacing.md,
    paddingBottom: Platform.OS === 'ios' ? tokens.spacing.lg : tokens.spacing.md,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    ...tokens.shadows.actionSheet,
  },
  footerButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  closeFooterButton: {
    flex: 1,
    height: tokens.touchTarget.actionButtonHeight,
    backgroundColor: tokens.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: tokens.borderRadius.pill,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeFooterButtonText: {
    color: tokens.colors.onBackground,
    fontSize: 13,
    fontWeight: '700',
  },
  newSaleButton: {
    flex: 1.2,
    height: tokens.touchTarget.actionButtonHeight,
    backgroundColor: tokens.colors.primaryContainer,
    borderRadius: tokens.borderRadius.pill,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    ...tokens.shadows.card,
  },
  newSaleButtonText: {
    color: tokens.colors.onPrimary,
    fontSize: tokens.typography.section.fontSize,
    fontWeight: '700',
  },
  // Sub-Modal Styles
  subModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: tokens.spacing.lg,
  },
  subModalContent: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: tokens.colors.surfaceContainerLowest,
    borderRadius: tokens.borderRadius.xl,
    padding: tokens.spacing.lg,
    ...tokens.shadows.modal,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  subModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: tokens.spacing.md,
  },
  subModalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subModalIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.colors.primaryFixed,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  subModalSub: {
    fontSize: 12,
    color: tokens.colors.secondary,
    fontWeight: '500',
  },
  amountDueBox: {
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: tokens.borderRadius.lg,
    padding: tokens.spacing.md,
    alignItems: 'center',
    marginBottom: tokens.spacing.md,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  amountDueLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: tokens.colors.secondary,
    letterSpacing: 0.5,
  },
  amountDueValue: {
    fontSize: 26,
    fontWeight: '800',
    color: tokens.colors.primaryContainer,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  selectMethodLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    marginBottom: tokens.spacing.xs + 2,
  },
  methodList: {
    gap: 8,
    marginBottom: tokens.spacing.md,
  },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: tokens.spacing.sm + 2,
    borderRadius: tokens.borderRadius.md,
    borderWidth: 1.5,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceContainerLowest,
    gap: 10,
  },
  methodOptionActive: {
    borderColor: tokens.colors.primaryContainer,
    backgroundColor: tokens.colors.primaryFixed,
  },
  methodIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  methodOptionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  methodOptionTextActive: {
    fontWeight: '800',
    color: tokens.colors.primary,
  },
  inputGroup: {
    marginBottom: tokens.spacing.md,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: tokens.borderRadius.md,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm + 2,
    fontSize: 14,
    color: tokens.colors.onBackground,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  subModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: tokens.spacing.xs,
  },
  subModalCancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subModalCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  subModalConfirmBtn: {
    flex: 1.3,
    height: 42,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.primaryContainer,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    ...tokens.shadows.card,
  },
  subModalConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  loadingOverlayHUD: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  loadingCardHUD: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    paddingVertical: tokens.spacing.lg,
    paddingHorizontal: tokens.spacing.xl,
    borderRadius: tokens.borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...tokens.shadows.actionSheet,
    minWidth: 220,
  },
  loadingTitleHUD: {
    fontSize: 15,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    marginTop: 4,
  },
  loadingSubtitleHUD: {
    fontSize: 12,
    color: tokens.colors.secondary,
    textAlign: 'center',
  },
})
