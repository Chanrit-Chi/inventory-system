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
import { getDashboardSummary, fetchMyPerformance, fetchProductAnalytics } from '../api/endpoints'
import { usePermissions } from '../hooks/usePermissions'
import { useAuth } from '../context/AuthContext'
import { StaffDetailModal } from '../components/StaffDetailModal'
import { SellerDailySummaryModal } from '../components/seller/SellerDailySummaryModal'
import { ServerErrorState } from '../components/ServerErrorState'
import type { Order, TabType, DashboardSummary, StaffPerformance, UserAccount } from '../types'
import { styles } from './home/HomeScreen.styles'
import { HeroFinancialCard } from './home/components/HeroFinancialCard'
import { PersonalShiftCard } from './home/components/PersonalShiftCard'
import { LowStockBanner } from './home/components/LowStockBanner'
import { QuickOperationsGrid } from './home/components/QuickOperationsGrid'
import { ManagementModulesGrid, ModuleItem } from './home/components/ManagementModulesGrid'
import { DailyTargetModal } from './home/components/DailyTargetModal'

export interface HomeScreenProps {
  onNavigate: (tab: TabType) => void
  onOpenStockIn?: () => void
  onOpenStockAdjustment?: () => void
  onOpenReportsProducts?: (subTab?: 'top' | 'trending' | 'restock') => void
  onSelectOrder?: (order: Order) => void
  storeName?: string
  staffName?: string
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  onOpenStockIn,
  onOpenStockAdjustment,
  onOpenReportsProducts,
}) => {
  const { can, canAccessTab } = usePermissions()
  const { currentUser } = useAuth()
  const isFocused = useIsFocused()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [dashboardError, setDashboardError] = useState<string | null>(null)
  const [orderSoonCount, setOrderSoonCount] = useState<number>(0)
  const [myPerformance, setMyPerformance] = useState<StaffPerformance | null>(null)
  const [myPerfPeriod, setMyPerfPeriod] = useState<'today' | '7d' | 'month'>('today')
  const [myPerfModalOpen, setMyPerfModalOpen] = useState(false)
  const [dailySettlementModalOpen, setDailySettlementModalOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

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

  // Module items with permission gating
  const allModules: ModuleItem[] = useMemo(
    () => [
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

  // Exclude modules that are already prominently shown in Quick Operations to prevent redundancy
  const quickOpTabs = useMemo<TabType[]>(() => {
    if (hasInventoryControls) {
      return ['pos']
    }
    return ['pos', 'quotations', 'invoices']
  }, [hasInventoryControls])

  const visibleModules = useMemo(() => {
    return allModules.filter((m) => canAccessTab(m.tab) && !quickOpTabs.includes(m.tab))
  }, [allModules, canAccessTab, quickOpTabs])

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

  // Fetch logged in staff personal shift & performance KPIs
  const fetchMyPerformanceData = useCallback(async (period: 'today' | '7d' | 'month' = 'today') => {
    try {
      const res = await fetchMyPerformance({ period })
      if (res && res.data) {
        setMyPerformance(res.data)
      }
    } catch {
      // Retain previous gracefully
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

  useEffect(() => {
    if (isFocused) {
      if (canViewFinancials) {
        fetchDashboardData()
      }
      if (canSeeProductAnalytics) {
        fetchOrderSoonCount()
      }
      fetchMyPerformanceData(myPerfPeriod)
    }
  }, [isFocused, myPerfPeriod, canViewFinancials, canSeeProductAnalytics, fetchDashboardData, fetchOrderSoonCount, fetchMyPerformanceData])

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
    const tasks: Promise<unknown>[] = [fetchMyPerformanceData(myPerfPeriod)]
    if (canViewFinancials) {
      tasks.push(fetchDashboardData())
    }
    if (canSeeProductAnalytics) {
      tasks.push(fetchOrderSoonCount())
    }
    await Promise.all(tasks)
  }, [myPerfPeriod, canViewFinancials, canSeeProductAnalytics, fetchDashboardData, fetchOrderSoonCount, fetchMyPerformanceData])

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

      {/* Personal Staff Shift & Earnings Card (Hero for Sellers, compact strip for Admins/Managers) */}
      <PersonalShiftCard
        currentUser={currentUser}
        myPerformance={myPerformance}
        myPerfPeriod={myPerfPeriod}
        setMyPerfPeriod={setMyPerfPeriod}
        onOpenMyPerfModal={() => setMyPerfModalOpen(true)}
        onOpenDailySettlement={() => setDailySettlementModalOpen(true)}
        compact={canViewFinancials}
      />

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

      {/* Daily Target Customizer Modal */}
      <DailyTargetModal
        visible={targetModalOpen}
        dailyTarget={dailyTarget}
        targetInput={targetInput}
        setTargetInput={setTargetInput}
        onClose={() => setTargetModalOpen(false)}
        onSaveTarget={handleSaveTarget}
      />

      {/* Staff Personal Performance & Incentives Sheet */}
      <StaffDetailModal
        visible={myPerfModalOpen}
        user={currentUser || null}
        onClose={() => setMyPerfModalOpen(false)}
      />

      {/* Seller End-of-Day Reconciliation & Settlement Modal */}
      <SellerDailySummaryModal
        visible={dailySettlementModalOpen}
        onClose={() => {
          setDailySettlementModalOpen(false)
          // Refresh performance stats
          fetchMyPerformance({ period: myPerfPeriod })
            .then((res) => {
              if (res?.data) setMyPerformance(res.data)
            })
            .catch(() => null)
        }}
        currentUser={currentUser || null}
      />
    </ScrollView>
  )
}

export default HomeScreen
