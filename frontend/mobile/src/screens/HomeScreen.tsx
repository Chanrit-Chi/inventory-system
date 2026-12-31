import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  ScrollView,
  RefreshControl,
  Alert,
  TouchableOpacity,
  View,
  Text,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useIsFocused } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../theme/tokens'
import { getDashboardSummary, fetchProductAnalytics, fetchDailyPaymentSummary, getOrders, scanBarcode, fetchProductById } from '../api/endpoints'
import { usePermissions } from '../hooks/usePermissions'
import { useAuth } from '../context/AuthContext'
import { ServerErrorState } from '../components/ServerErrorState'
import { PaymentBreakdownCard } from '../components/PaymentBreakdownCard'
import { CameraScannerModal } from '../components/CameraScannerModal'
import type {
  Order,
  TabType,
  DashboardSummary,
  DailyPaymentSummary,
  ScanResult,
  ScanSuggestionItem,
  ScannedVariant,
  ScannedProduct,
} from '../types'
import { styles } from './home/HomeScreen.styles'
import { HeroFinancialCard } from './home/components/HeroFinancialCard'
import { LowStockBanner } from './home/components/LowStockBanner'
import { QuickOperationsGrid } from './home/components/QuickOperationsGrid'
import { ManagementModulesGrid, ModuleItem } from './home/components/ManagementModulesGrid'
import { DailyTargetModal } from './home/components/DailyTargetModal'
import { RecentTransactionsFeed } from './home/components/RecentTransactionsFeed'
import {
  QuickStockCheckCard,
  type RecentStockCheckItem,
} from './home/components/QuickStockCheckCard'
import {
  QuickStockCheckModal,
  type QuickStockCheckProductState,
} from './home/components/QuickStockCheckModal'

const RECENT_STOCK_CHECKS_KEY = '@kc_seller_recent_stock_checks'

function getCambodiaTodayStr(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Phnom_Penh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return new Date().toISOString().split('T')[0]
  }
}

import type { PosProductTarget } from '../context/AppContext'

export interface HomeScreenProps {
  onNavigate: (tab: TabType) => void
  onOpenStockIn?: () => void
  onOpenStockAdjustment?: () => void
  onOpenReportsProducts?: (subTab?: 'top' | 'trending' | 'restock') => void
  onOpenProductInPOS?: (target: Omit<PosProductTarget, 'nonce'>) => void
  onSelectOrder?: (order: Order) => void
  storeName?: string
  staffName?: string
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  onOpenStockIn,
  onOpenStockAdjustment,
  onOpenReportsProducts,
  onOpenProductInPOS,
  onSelectOrder,
}) => {
  const { can, canAccessTab } = usePermissions()
  const { currentUser } = useAuth()
  const isFocused = useIsFocused()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [dashboardError, setDashboardError] = useState<string | null>(null)
  const [orderSoonCount, setOrderSoonCount] = useState<number>(0)
  const [refreshing, setRefreshing] = useState(false)

  // Seller-only state (Admin/Super Admin/Manager Home remains unchanged)
  const [sellerPaymentSummary, setSellerPaymentSummary] = useState<DailyPaymentSummary | null>(null)
  const [sellerPayLoading, setSellerPayLoading] = useState(false)
  const [sellerOrders, setSellerOrders] = useState<Order[]>([])
  const [sellerOrdersLoading, setSellerOrdersLoading] = useState(false)
  const [sellerOrderFilter, setSellerOrderFilter] = useState<'all' | 'completed' | 'pending'>('all')

  // Seller Quick Stock Check state
  const [stockCheckLoading, setStockCheckLoading] = useState(false)
  const [stockCheckError, setStockCheckError] = useState<string | null>(null)
  const [stockScannerOpen, setStockScannerOpen] = useState(false)
  const [stockModalOpen, setStockModalOpen] = useState(false)
  const [stockProductState, setStockProductState] = useState<QuickStockCheckProductState | null>(null)
  const [stockSuggestions, setStockSuggestions] = useState<ScanSuggestionItem[]>([])
  const [stockSuggestionsQuery, setStockSuggestionsQuery] = useState<string>('')
  const [recentStockChecks, setRecentStockChecks] = useState<RecentStockCheckItem[]>([])

  const canViewFinancials = useMemo(() => {
    return (
      can('reports:view') ||
      currentUser?.role === 'ADMIN' ||
      currentUser?.role === 'SUPER_ADMIN' ||
      currentUser?.role === 'MANAGER'
    )
  }, [currentUser?.role, can])

  const canSeeProductAnalytics = useMemo(() => {
    return (
      currentUser?.role === 'ADMIN' ||
      currentUser?.role === 'SUPER_ADMIN' ||
      Boolean(can('reports:products'))
    )
  }, [currentUser?.role, can])

  const isSeller = !canViewFinancials || currentUser?.role === 'SELLER'

  const canEditTarget = useMemo(() => {
    return (
      currentUser?.role !== 'SELLER' &&
      (can('reports:view') ||
        can('settings:*') ||
        currentUser?.role === 'ADMIN' ||
        currentUser?.role === 'SUPER_ADMIN' ||
        currentUser?.role === 'MANAGER')
    )
  }, [currentUser?.role, can])

  const handleQuickStockIn = useCallback(() => {
    if (can('inventory:restock')) {
      onOpenStockIn?.()
    } else {
      Alert.alert('Access Restricted', 'Stock In intake requires inventory restocking permissions.')
    }
  }, [can, onOpenStockIn])

  const handleQuickStockAdj = useCallback(() => {
    if (can('inventory:adjust')) {
      onOpenStockAdjustment?.()
    } else {
      Alert.alert('Access Restricted', 'Stock Adjustment requires inventory management permissions.')
    }
  }, [can, onOpenStockAdjustment])

  // Customizable Daily Target
  const [dailyTarget, setDailyTarget] = useState<number>(2500)
  const [targetModalOpen, setTargetModalOpen] = useState(false)
  const [targetInput, setTargetInput] = useState('2500')

  useEffect(() => {
    AsyncStorage.getItem('@kc_daily_target_amount')
      .then((val) => {
        if (val) {
          const num = parseFloat(val)
          if (!isNaN(num) && num > 0) {
            setDailyTarget(num)
            setTargetInput(String(num))
          }
        }
      })
      .catch((err) => console.warn('Failed to load daily target from storage:', err))
  }, [])

  const handleSaveTarget = async (newVal: number) => {
    const valid = Math.max(100, newVal)
    setDailyTarget(valid)
    setTargetInput(String(valid))
    setTargetModalOpen(false)
    try {
      await AsyncStorage.setItem('@kc_daily_target_amount', String(valid))
    } catch (err) {
      console.warn('Failed to save daily target to storage:', err)
    }
  }

  // Calculate dynamic target progress
  const targetProgress = useMemo(() => {
    if (!dailyTarget || dailyTarget <= 0) return 0
    return ((summary?.net_revenue ?? 0) / dailyTarget) * 100
  }, [summary?.net_revenue, dailyTarget])

  // Module items with permission gating (Orders shown for Sellers alongside Customers)
  const allModules: ModuleItem[] = useMemo(
    () => [
      { tab: 'transactions', title: 'Orders', sub: 'History & edits', icon: 'receipt-outline', color: '#0369A1', bg: '#E0F2FE' },
      { tab: 'quotations', title: 'Quotations', sub: 'Price estimates', icon: 'document-text-outline', color: '#0369A1', bg: '#E0F2FE' },
      { tab: 'invoices', title: 'Invoices', sub: 'Payments & due', icon: 'receipt-outline', color: '#15803D', bg: '#E6F4EA' },
      { tab: 'customers', title: 'Customers', sub: 'CRM & loyalty', icon: 'people-outline', color: '#0369A1', bg: '#E0F2FE' },
      { tab: 'expenses', title: 'Expenses', sub: 'Daily costs', icon: 'wallet-outline', color: '#924C00', bg: '#FFF3E0' },
      { tab: 'reports', title: 'Reports', sub: 'Sales & KPIs', icon: 'bar-chart-outline', color: '#0369A1', bg: '#E0F2FE' },
      { tab: 'admin', title: 'Staff & Access', sub: 'Team & permissions', icon: 'shield-checkmark-outline', color: '#924C00', bg: '#FFF3E0' },
    ],
    []
  )

  const hasInventoryControls = Boolean(can('inventory:restock') || can('inventory:adjust'))

  // Exclude modules already shown in Quick Operations; keep Orders shortcut Seller-only so Admin Home stays untouched
  const quickOpTabs = useMemo<TabType[]>(() => {
    if (hasInventoryControls) {
      return ['pos']
    }
    return ['pos', 'quotations', 'invoices']
  }, [hasInventoryControls])

  const visibleModules = useMemo(() => {
    return allModules.filter((m) => {
      if (m.tab === 'transactions' && !isSeller) return false
      return canAccessTab(m.tab) && !quickOpTabs.includes(m.tab)
    })
  }, [allModules, canAccessTab, quickOpTabs, isSeller])

  // Fetch dashboard summary KPIs from backend
  const fetchDashboardData = useCallback(async () => {
    try {
      const res = await getDashboardSummary()
      if (res && res.data) {
        setSummary(res.data)
        setDashboardError(null)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not connect to backend to load dashboard summary.'
      setDashboardError(message)
    }
  }, [])

  const fetchOrderSoonCount = useCallback(async () => {
    if (!canSeeProductAnalytics) return
    try {
      const res = await fetchProductAnalytics({ period: '30d', velocity_days: 30, lead_days: 7, cover_days: 30 })
      if (res?.data?.summary) {
        setOrderSoonCount(
          (res.data.summary.restock_now_count || 0) + (res.data.summary.plan_ahead_count || 0)
        )
      }
    } catch {
      // Non-blocking shortcut
    }
  }, [canSeeProductAnalytics])

  const fetchSellerHomeData = useCallback(async () => {
    if (!isSeller) return
    setSellerPayLoading(true)
    setSellerOrdersLoading(true)
    const today = getCambodiaTodayStr()
    try {
      const [payRes, ordersRes] = await Promise.all([
        fetchDailyPaymentSummary({ date: today }).catch(() => null),
        getOrders({ per_page: 5, page: 1 }).catch(() => null),
      ])
      if (payRes?.data) {
        setSellerPaymentSummary(payRes.data)
      }
      if (Array.isArray(ordersRes?.data)) {
        setSellerOrders(ordersRes.data)
      }
    } finally {
      setSellerPayLoading(false)
      setSellerOrdersLoading(false)
    }
  }, [isSeller])

  // Load recent stock checks from device AsyncStorage (0 DB queries)
  useEffect(() => {
    if (!isSeller) return
    AsyncStorage.getItem(RECENT_STOCK_CHECKS_KEY)
      .then((raw) => {
        if (!raw) return
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) setRecentStockChecks(parsed.slice(0, 5))
      })
      .catch(() => null)
  }, [isSeller])

  const pushRecentStockCheck = useCallback((product: ScannedProduct, variants: ScannedVariant[]) => {
    const totalStock = variants.reduce((sum, v) => sum + Math.max(0, v.quantity_on_hand), 0)
    const entry: RecentStockCheckItem = {
      id: product.id,
      name: product.name,
      code: (product.barcode || product.sku || product.name || '').trim(),
      totalStock,
    }
    setRecentStockChecks((prev) => {
      const next = [entry, ...prev.filter((x) => x.id !== entry.id)].slice(0, 5)
      AsyncStorage.setItem(RECENT_STOCK_CHECKS_KEY, JSON.stringify(next)).catch(() => null)
      return next
    })
  }, [])

  const resolveProductVariants = useCallback(
    async (
      product: ScannedProduct,
      initialVariants?: ScannedVariant[],
      highlightedVariantId?: string | null
    ) => {
      // If scan returned only 1 variant (no sibling sizes), load full product once so S->5XL always shows
      let variants = initialVariants || []
      let resolvedProduct = product
      if (variants.length <= 1 && product.id) {
        try {
          const full = await fetchProductById(product.id)
          if (full?.variants && full.variants.length > 0) {
            variants = full.variants.map((fv) => ({
              id: fv.id,
              product_id: fv.product_id,
              name: fv.name,
              sku: fv.sku,
              barcode: fv.barcode,
              quantity_on_hand: fv.quantity_on_hand,
              selling_price_override: fv.selling_price_override ?? null,
              selling_price: fv.selling_price ?? null,
              is_active: fv.is_active,
              attribute_values: fv.attribute_values,
            }))
            resolvedProduct = {
              ...product,
              image_url: full.image_url ?? product.image_url,
              selling_price: String(full.selling_price ?? product.selling_price ?? '0'),
              custom_options: (full.custom_options as ScannedProduct['custom_options']) ?? product.custom_options,
              reorder_level: full.default_reorder_level ?? product.reorder_level,
            }
          }
        } catch {
          // Keep whatever variant(s) scan already returned
        }
      }
      setStockSuggestions([])
      setStockSuggestionsQuery('')
      setStockProductState({
        product: resolvedProduct,
        variants,
        highlightedVariantId: highlightedVariantId ?? null,
      })
      pushRecentStockCheck(resolvedProduct, variants)
    },
    [pushRecentStockCheck]
  )

  const runQuickStockLookup = useCallback(
    async (code: string, fromScanner = false): Promise<ScanResult | null> => {
      const clean = code.trim()
      if (!clean) return null
      setStockCheckLoading(true)
      setStockCheckError(null)
      if (!fromScanner) {
        setStockProductState(null)
        setStockSuggestions([])
      }
      try {
        const res = await scanBarcode(clean)
        setStockScannerOpen(false)
        setStockModalOpen(true)
        if (res.type === 'product') {
          await resolveProductVariants(res.product, res.variants || [], res.variant?.id ?? null)
        } else if (res.type === 'variant') {
          await resolveProductVariants(
            res.product,
            res.variants && res.variants.length > 0 ? res.variants : [res.variant],
            res.variant.id
          )
        } else if (res.type === 'suggestions') {
          setStockProductState(null)
          setStockSuggestions(res.suggestions || [])
          setStockSuggestionsQuery(res.query || clean)
        }
        return res
      } catch (err) {
        const msg = err instanceof Error ? err.message : `No product found matching "${clean}".`
        setStockCheckError(msg)
        if (fromScanner) {
          setStockScannerOpen(false)
        }
        return null
      } finally {
        setStockCheckLoading(false)
      }
    },
    [resolveProductVariants]
  )

  const handleSelectStockSuggestion = useCallback(
    async (item: ScanSuggestionItem) => {
      setStockCheckLoading(true)
      setStockModalOpen(true)
      try {
        const initVars =
          item.variants && item.variants.length > 0
            ? item.variants
            : item.variant
              ? [item.variant]
              : []
        await resolveProductVariants(item.product, initVars, item.variant?.id ?? null)
      } finally {
        setStockCheckLoading(false)
      }
    },
    [resolveProductVariants]
  )

  const handleSelectRecentStockCheck = useCallback(
    async (item: RecentStockCheckItem) => {
      setStockCheckLoading(true)
      setStockCheckError(null)
      setStockModalOpen(true)
      setStockProductState(null)
      setStockSuggestions([])
      try {
        const full = await fetchProductById(item.id)
        const mappedVars: ScannedVariant[] = (full.variants || []).map((fv) => ({
          id: fv.id,
          product_id: fv.product_id,
          name: fv.name,
          sku: fv.sku,
          barcode: fv.barcode,
          quantity_on_hand: fv.quantity_on_hand,
          selling_price_override: fv.selling_price_override ?? null,
          selling_price: fv.selling_price ?? null,
          is_active: fv.is_active,
          attribute_values: fv.attribute_values,
        }))
        const prod: ScannedProduct = {
          id: full.id,
          name: full.name,
          sku: full.sku,
          barcode: full.barcode,
          selling_price: String(full.selling_price ?? '0'),
          image_url: full.image_url,
          custom_options: full.custom_options as ScannedProduct['custom_options'],
          reorder_level: full.default_reorder_level,
        }
        setStockProductState({ product: prod, variants: mappedVars })
        pushRecentStockCheck(prod, mappedVars)
      } catch {
        setStockModalOpen(false)
        setStockCheckError(`Could not load "${item.name}".`)
      } finally {
        setStockCheckLoading(false)
      }
    },
    [pushRecentStockCheck]
  )

  const filteredSellerOrders = useMemo(() => {
    if (sellerOrderFilter === 'all') return sellerOrders
    return sellerOrders.filter((o) => (o.status || '').toLowerCase() === sellerOrderFilter)
  }, [sellerOrders, sellerOrderFilter])

  useEffect(() => {
    if (isFocused) {
      if (canViewFinancials) {
        fetchDashboardData()
      }
      if (canSeeProductAnalytics) {
        fetchOrderSoonCount()
      }
      if (isSeller) {
        fetchSellerHomeData()
      }
    }
  }, [isFocused, canViewFinancials, canSeeProductAnalytics, isSeller, fetchDashboardData, fetchOrderSoonCount, fetchSellerHomeData])

  const handleLowStockPress = useCallback(() => {
    if (can('products:read')) {
      onNavigate('products')
    } else if (can('inventory:restock')) {
      onOpenStockIn?.()
    } else if (can('inventory:adjust')) {
      onOpenStockAdjustment?.()
    } else {
      Alert.alert(
        'Access Restricted',
        'Viewing low-stock inventory details or restocking requires inventory permissions.'
      )
    }
  }, [can, onNavigate, onOpenStockIn, onOpenStockAdjustment])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    const tasks: Promise<unknown>[] = []
    if (canViewFinancials) {
      tasks.push(fetchDashboardData())
    }
    if (canSeeProductAnalytics) {
      tasks.push(fetchOrderSoonCount())
    }
    if (isSeller) {
      tasks.push(fetchSellerHomeData())
    }
    await Promise.all(tasks)
    setRefreshing(false)
  }, [canViewFinancials, canSeeProductAnalytics, isSeller, fetchDashboardData, fetchOrderSoonCount, fetchSellerHomeData])

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={tokens.colors.primaryContainer}
          colors={[tokens.colors.primaryContainer]}
        />
      }
    >
      {Boolean(dashboardError && !summary) && (
        <ServerErrorState
          compact
          message={dashboardError}
          onRetry={onRefresh}
          isRetrying={refreshing}
        />
      )}

      {/* Hero Financial Performance Card (Admins & Managers with Financial Reporting access) */}
      {Boolean(canViewFinancials) && (
        <HeroFinancialCard
          summary={summary}
          dailyTarget={dailyTarget}
          targetProgress={targetProgress}
          canEditTarget={canEditTarget}
          onOpenTargetModal={() => {
            setTargetInput(String(dailyTarget))
            setTargetModalOpen(true)
          }}
        />
      )}

      {/* Low-Stock Attention Alert Strip */}
      <LowStockBanner
        lowStockSkus={summary?.low_stock_skus ?? 0}
        canRestock={Boolean(can('inventory:restock'))}
        canReadProducts={Boolean(can('products:read'))}
        onPress={handleLowStockPress}
      />

      {/* Admin-Only Demand-Based Restock Shortcut */}
      {Boolean(canSeeProductAnalytics && orderSoonCount > 0) && (
        <TouchableOpacity
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#FEF3C7',
            borderColor: '#FDE68A',
            borderWidth: 1,
            borderRadius: 14,
            paddingHorizontal: 12,
            paddingVertical: 10,
            marginBottom: 10,
          }}
          onPress={() => {
            if (onOpenReportsProducts) {
              onOpenReportsProducts('restock')
            } else {
              onNavigate('reports')
            }
          }}
          activeOpacity={0.85}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <Ionicons name="time-outline" size={16} color="#B45309" />
            <Text style={{ fontSize: 12.5, color: '#92400E', fontWeight: '700' }}>
              Restock Now ({orderSoonCount})
              <Text style={{ fontWeight: '500' }}> products need attention</Text>
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={14} color="#B45309" />
        </TouchableOpacity>
      )}

      {/* Seller-Only Whole-Store Today Payment Breakdown (Cash, ABA & Banks) */}
      {Boolean(isSeller) && (
        <View style={{ marginBottom: 14 }}>
          <PaymentBreakdownCard
            title="Today's Sales & Payment Totals"
            subtitle="Whole Store"
            metaLine={
              sellerPaymentSummary
                ? `${sellerPaymentSummary.total_orders} paid • $${(
                    sellerPaymentSummary.total_orders > 0
                      ? sellerPaymentSummary.total_amount / sellerPaymentSummary.total_orders
                      : 0
                  ).toFixed(2)} avg`
                : undefined
            }
            methods={sellerPaymentSummary?.methods || []}
            totalAmount={sellerPaymentSummary?.total_amount ?? 0}
            loading={sellerPayLoading && !sellerPaymentSummary}
            collapsible
            defaultExpanded={false}
          />
        </View>
      )}

      {/* Seller-Only Fast Read-Only Stock Checker (Search / Scan / Recent 5) */}
      {Boolean(isSeller) && (
        <QuickStockCheckCard
          loading={stockCheckLoading}
          error={stockCheckError}
          recentItems={recentStockChecks}
          onSearch={(code) => {
            void runQuickStockLookup(code, false)
          }}
          onOpenScanner={() => {
            setStockCheckError(null)
            setStockScannerOpen(true)
          }}
          onSelectRecent={(item) => {
            void handleSelectRecentStockCheck(item)
          }}
          onClearError={() => setStockCheckError(null)}
        />
      )}

      {/* Quick Operations Grid */}
      <QuickOperationsGrid
        onNavigate={onNavigate}
        onQuickStockIn={handleQuickStockIn}
        onQuickStockAdj={handleQuickStockAdj}
        canRestock={Boolean(can('inventory:restock'))}
        canAdjustStock={Boolean(can('inventory:adjust'))}
      />

      {/* Feature Modules Grid */}
      <ManagementModulesGrid
        visibleModules={visibleModules}
        onNavigate={onNavigate}
      />

      {/* Seller-Only Recent Orders Feed (5 latest orders) */}
      {Boolean(isSeller) && (
        <RecentTransactionsFeed
          orders={sellerOrders}
          filteredOrders={filteredSellerOrders}
          statusFilter={sellerOrderFilter}
          setStatusFilter={setSellerOrderFilter}
          loading={sellerOrdersLoading}
          refreshing={refreshing}
          onNavigate={onNavigate}
          onSelectOrder={onSelectOrder}
        />
      )}

      {/* Seller Quick Stock Check Camera Scanner */}
      {Boolean(isSeller) && (
        <CameraScannerModal
          visible={stockScannerOpen}
          onClose={() => setStockScannerOpen(false)}
          onScanCode={(code) => runQuickStockLookup(code, true)}
          isLoading={stockCheckLoading}
          title="Quick Stock Check"
          subtitle="Scan barcode or SKU to view S → 5XL sizes"
        />
      )}

      {/* Seller Quick Stock Check Result Modal */}
      {Boolean(isSeller) && (
        <QuickStockCheckModal
          visible={stockModalOpen}
          loading={stockCheckLoading}
          productState={stockProductState}
          suggestions={stockSuggestions}
          suggestionsQuery={stockSuggestionsQuery}
          onClose={() => setStockModalOpen(false)}
          onSelectSuggestion={(item) => {
            void handleSelectStockSuggestion(item)
          }}
          onScanNext={() => {
            setStockModalOpen(false)
            setTimeout(() => setStockScannerOpen(true), 180)
          }}
          onGoToSale={(selectedVariant, hasCustomOptions) => {
            const ps = stockProductState
            setStockModalOpen(false)
            if (ps && onOpenProductInPOS) {
              const mode = selectedVariant && !hasCustomOptions ? 'add' : 'picker'
              onOpenProductInPOS({
                product: ps.product,
                variants: ps.variants,
                selectedVariantId: selectedVariant?.id ?? null,
                mode,
              })
            } else {
              onNavigate('pos')
            }
          }}
        />
      )}

      {/* Daily Target Customizer Modal */}
      <DailyTargetModal
        visible={targetModalOpen}
        dailyTarget={dailyTarget}
        targetInput={targetInput}
        setTargetInput={setTargetInput}
        onClose={() => setTargetModalOpen(false)}
        onSaveTarget={handleSaveTarget}
      />
    </ScrollView>
  )
}

export default HomeScreen
