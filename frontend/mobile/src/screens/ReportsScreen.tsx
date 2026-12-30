import React, { useState, useMemo, useEffect, useCallback } from 'react'
import {
  View,
  ScrollView,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../theme/tokens'
import {
  getStaffPerformance,
  fetchAnalyticsReport,
  fetchProductAnalytics,
  AnalyticsReportData,
} from '../api/endpoints'
import { usePermissions } from '../hooks/usePermissions'
import type {
  TabType,
  UserRole,
  StaffPerformanceSummary,
  ProductAnalyticsReport,
  StockInPrefillItem,
} from '../types'
import type { ReportsRouteTarget } from '../context/AppContext'
import { styles } from './reports/ReportsScreen.styles'
import {
  DateRangeMode,
  DEFAULT_REPORT_DATA,
  getReportDateLabel,
} from './reports/reportUtils'
import { ReportDateFilterBar } from './reports/components/ReportDateFilterBar'
import { ReportRevenueKPICards } from './reports/components/ReportRevenueKPICards'
import { PaymentBreakdownCard } from '../components/PaymentBreakdownCard'
import { ReportSalesTrendsChart } from './reports/components/ReportSalesTrendsChart'
import { ReportTopSellingProducts } from './reports/components/ReportTopSellingProducts'
import { ReportStaffPerformanceSection } from './reports/components/ReportStaffPerformanceSection'
import { ReportDateRangeModal } from './reports/components/ReportDateRangeModal'
import {
  ReportProductsTab,
  ProductPeriod,
  ProductsSubTab,
} from './reports/components/ReportProductsTab'

export interface ReportsScreenProps {
  onNavigate: (tab: TabType) => void
  userRole?: UserRole
  reportsRouteTarget?: ReportsRouteTarget | null
  onOpenStockIn?: (product?: any, variant?: any, prefillItems?: StockInPrefillItem[] | null) => void
}

export const ReportsScreen: React.FC<ReportsScreenProps> = ({
  userRole = 'ADMIN',
  reportsRouteTarget,
  onOpenStockIn,
}) => {
  const { can } = usePermissions()
  const canSeeProductAnalytics =
    userRole === 'ADMIN' || userRole === 'SUPER_ADMIN' || Boolean(can('reports:products'))

  const [activeTab, setActiveTab] = useState<'overview' | 'products'>('overview')
  const [productsSubTab, setProductsSubTab] = useState<ProductsSubTab>('top')
  const [productPeriod, setProductPeriod] = useState<ProductPeriod>('30d')
  const [productDateFrom, setProductDateFrom] = useState<string>(
    new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)
  )
  const [productDateTo, setProductDateTo] = useState<string>(
    new Date().toISOString().slice(0, 10)
  )
  const [velocityDays, setVelocityDays] = useState<number>(30)
  const [leadDays, setLeadDays] = useState<number>(7)
  const [coverDays, setCoverDays] = useState<number>(30)
  const [productReport, setProductReport] = useState<ProductAnalyticsReport | null>(null)
  const [productLoading, setProductLoading] = useState(false)
  const [productError, setProductError] = useState<string | null>(null)

  useEffect(() => {
    if (reportsRouteTarget && canSeeProductAnalytics) {
      setActiveTab(reportsRouteTarget.tab)
      if (reportsRouteTarget.subTab) {
        setProductsSubTab(reportsRouteTarget.subTab)
      }
    }
  }, [reportsRouteTarget, canSeeProductAnalytics])

  const [dateRange, setDateRange] = useState<DateRangeMode>('30d')
  const [singleDate, setSingleDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  )
  const [customFrom, setCustomFrom] = useState<string>(
    new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0]
  )
  const [customTo, setCustomTo] = useState<string>(
    new Date().toISOString().split('T')[0]
  )

  // Modals
  const [customRangeModalOpen, setCustomRangeModalOpen] = useState(false)
  const [tempMode, setTempMode] = useState<'single' | 'custom'>('custom')
  const [tempSingleDate, setTempSingleDate] = useState(singleDate)
  const [tempCustomFrom, setTempCustomFrom] = useState(customFrom)
  const [tempCustomTo, setTempCustomTo] = useState(customTo)

  // Live Data State
  const [reportData, setReportData] = useState<AnalyticsReportData>(
    DEFAULT_REPORT_DATA
  )
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Staff Performance State
  const [staffPeriod, setStaffPeriod] = useState<'today' | 'week' | 'month'>('today')
  const [staffData, setStaffData] = useState<StaffPerformanceSummary | null>(null)
  const [staffLoading, setStaffLoading] = useState(false)

  // Fetch Live Analytics Report
  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchAnalyticsReport({
        period: dateRange,
        date: dateRange === 'single' ? singleDate : undefined,
        date_from: dateRange === 'custom' ? customFrom : undefined,
        date_to: dateRange === 'custom' ? customTo : undefined,
      })
      if (res && res.data) {
        setReportData(res.data)
      }
    } catch {
      // Fallback baseline reportData retained
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [dateRange, singleDate, customFrom, customTo])

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  const fetchStaffPerformance = useCallback(
    async (period: 'today' | 'week' | 'month') => {
      setStaffLoading(true)
      try {
        const res = await getStaffPerformance(period)
        if (res?.data) setStaffData(res.data)
      } catch {
        // silently fail
      } finally {
        setStaffLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    fetchStaffPerformance(staffPeriod)
  }, [staffPeriod, fetchStaffPerformance])

  const loadProductAnalytics = useCallback(async () => {
    if (!canSeeProductAnalytics) return
    setProductLoading(true)
    setProductError(null)
    try {
      const res = await fetchProductAnalytics({
        period: productPeriod,
        date_from: productDateFrom,
        date_to: productDateTo,
        velocity_days: velocityDays,
        lead_days: leadDays,
        cover_days: coverDays,
      })
      if (res && res.data) {
        setProductReport(res.data)
      }
    } catch (err) {
      setProductError(err instanceof Error ? err.message : 'Could not load product analytics.')
    } finally {
      setProductLoading(false)
      setRefreshing(false)
    }
  }, [canSeeProductAnalytics, productPeriod, productDateFrom, productDateTo, velocityDays, leadDays, coverDays])

  useEffect(() => {
    if (activeTab === 'products' && canSeeProductAnalytics && !productReport) {
      loadProductAnalytics()
    }
  }, [activeTab, canSeeProductAnalytics, productReport, loadProductAnalytics])

  const onRefresh = useCallback(() => {
    setRefreshing(true)
    if (activeTab === 'products' && canSeeProductAnalytics) {
      loadProductAnalytics()
    } else {
      loadAnalytics()
      fetchStaffPerformance(staffPeriod)
    }
  }, [activeTab, canSeeProductAnalytics, loadProductAnalytics, loadAnalytics, staffPeriod, fetchStaffPerformance])

  const maxChartVal = useMemo(() => {
    if (!reportData?.chartBars?.length) return 1
    return Math.max(...reportData.chartBars.map((b) => b.val)) || 1
  }, [reportData])

  const handleExport = (format: 'PDF' | 'Excel') => {
    const label = getReportDateLabel(dateRange, singleDate, customFrom, customTo)

    Alert.alert(
      `Export ${format}`,
      `Generated full analytics report for ${label} in ${format} format.`,
      [{ text: 'Download & Share' }, { text: 'OK' }]
    )
  }

  // Custom Filter Modal Handler
  const handleOpenCustomModal = () => {
    setTempMode(dateRange === 'single' ? 'single' : 'custom')
    setTempSingleDate(singleDate)
    setTempCustomFrom(customFrom)
    setTempCustomTo(customTo)
    setCustomRangeModalOpen(true)
  }

  const handleApplySingleDate = () => {
    if (!tempSingleDate.trim()) {
      Alert.alert('Required', 'Please enter a valid date (YYYY-MM-DD).')
      return
    }
    setSingleDate(tempSingleDate.trim())
    setDateRange('single')
    setCustomRangeModalOpen(false)
  }

  const handleApplyCustomRange = () => {
    if (!tempCustomFrom.trim() || !tempCustomTo.trim()) {
      Alert.alert(
        'Required',
        'Please enter both start date and end date (YYYY-MM-DD).'
      )
      return
    }
    setCustomFrom(tempCustomFrom.trim())
    setCustomTo(tempCustomTo.trim())
    setDateRange('custom')
    setCustomRangeModalOpen(false)
  }

  const filterDisplayLabel = useMemo(() => {
    if (dateRange === 'single') return `Date: ${singleDate}`
    if (dateRange === 'custom') return `${customFrom} → ${customTo}`
    if (dateRange === 'today') return 'Today'
    if (dateRange === '7d') return '7 Days'
    if (dateRange === '30d') return '30 Days'
    return 'This Year'
  }, [dateRange, singleDate, customFrom, customTo])

  return (
    <View style={styles.container}>
      {/* Header & Date Filter Strip (date strip shown on Overview tab) */}
      {activeTab === 'overview' || !canSeeProductAnalytics ? (
        <ReportDateFilterBar
          dateRange={dateRange}
          setDateRange={setDateRange}
          singleDate={singleDate}
          customFrom={customFrom}
          customTo={customTo}
          onOpenCustomModal={handleOpenCustomModal}
          canExport={Boolean(can('reports:export'))}
          onExport={handleExport}
        />
      ) : (
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Reports & Analytics</Text>
            <Text style={styles.subtitle}>Top selling, trends & restock planner</Text>
          </View>
        </View>
      )}

      {/* Top Segmented Tabs — Admin & Super Admin only */}
      {Boolean(canSeeProductAnalytics) && (
        <View style={localStyles.tabBar}>
          <TouchableOpacity
            style={[localStyles.tabBtn, activeTab === 'overview' && localStyles.tabBtnActive]}
            onPress={() => setActiveTab('overview')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="analytics-outline"
              size={15}
              color={activeTab === 'overview' ? tokens.colors.onPrimary : tokens.colors.secondary}
            />
            <Text style={[localStyles.tabText, activeTab === 'overview' && localStyles.tabTextActive]}>
              Overview
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[localStyles.tabBtn, activeTab === 'products' && localStyles.tabBtnActive]}
            onPress={() => setActiveTab('products')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="cube-outline"
              size={15}
              color={activeTab === 'products' ? tokens.colors.onPrimary : tokens.colors.secondary}
            />
            <Text style={[localStyles.tabText, activeTab === 'products' && localStyles.tabTextActive]}>
              Products
            </Text>
            {(productReport?.summary?.restock_now_count ?? 0) > 0 && (
              <View
                style={[
                  localStyles.tabBadge,
                  activeTab === 'products' && localStyles.tabBadgeActive,
                ]}
              >
                <Text
                  style={[
                    localStyles.tabBadgeText,
                    activeTab === 'products' && localStyles.tabBadgeTextActive,
                  ]}
                >
                  {productReport?.summary?.restock_now_count}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[tokens.colors.primaryContainer]}
            tintColor={tokens.colors.primaryContainer}
          />
        }
      >
        {activeTab === 'products' && canSeeProductAnalytics ? (
          <ReportProductsTab
            report={productReport}
            loading={productLoading}
            error={productError}
            period={productPeriod}
            setPeriod={setProductPeriod}
            dateFrom={productDateFrom}
            setDateFrom={setProductDateFrom}
            dateTo={productDateTo}
            setDateTo={setProductDateTo}
            velocityDays={velocityDays}
            setVelocityDays={setVelocityDays}
            leadDays={leadDays}
            setLeadDays={setLeadDays}
            coverDays={coverDays}
            setCoverDays={setCoverDays}
            subTab={productsSubTab}
            setSubTab={setProductsSubTab}
            onApply={loadProductAnalytics}
            onRestockPrefill={
              onOpenStockIn ? (prefill) => onOpenStockIn(null, null, prefill) : undefined
            }
          />
        ) : (
          <>
            {/* Loading Indicator */}
            {Boolean(loading && !refreshing) && (
              <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
              </View>
            )}

            {/* Active Filter Context Banner */}
            <View style={styles.activeFilterBanner}>
              <Ionicons name="time-outline" size={14} color={tokens.colors.primaryContainer} />
              <Text style={styles.activeFilterBannerText}>
                Reporting Period: {filterDisplayLabel}
              </Text>
            </View>

            {/* Hero & 4-Grid Metrics */}
            <ReportRevenueKPICards reportData={reportData} />

            {/* Cash, ABA & Bank Payment Breakdown */}
            <View style={{ paddingHorizontal: tokens.spacing.md }}>
              <PaymentBreakdownCard
                title="Cash, ABA & Bank Totals"
                subtitle={`Whole Store • ${filterDisplayLabel}`}
                methods={reportData.payment_breakdown || reportData.paymentBreakdown || []}
                loading={loading}
              />
            </View>

            {/* Sales Trends Chart */}
            <ReportSalesTrendsChart
              reportData={reportData}
              filterDisplayLabel={filterDisplayLabel}
              maxChartVal={maxChartVal}
            />

            {/* Top Selling Products (kept for Manager/Seller; Admin gets full Products tab) */}
            {!canSeeProductAnalytics ? (
              <ReportTopSellingProducts topProducts={reportData.topProducts} />
            ) : (
              <TouchableOpacity
                style={localStyles.productsLinkCard}
                onPress={() => {
                  setActiveTab('products')
                  setProductsSubTab('top')
                }}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Ionicons name="cube-outline" size={18} color={tokens.colors.primaryContainer} />
                  <View style={{ flex: 1 }}>
                    <Text style={localStyles.productsLinkTitle}>Product Analytics & Restock</Text>
                    <Text style={localStyles.productsLinkSub}>
                      View margins, trends & per-size restock planner
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={tokens.colors.primaryContainer} />
              </TouchableOpacity>
            )}

            {/* Staff Performance Leaderboard */}
            <ReportStaffPerformanceSection
              staffPeriod={staffPeriod}
              setStaffPeriod={setStaffPeriod}
              staffLoading={staffLoading}
              staffData={staffData}
            />
          </>
        )}

        {/* Bottom Spacer */}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Custom Date Range Picker Modal */}
      <ReportDateRangeModal
        visible={customRangeModalOpen}
        tempMode={tempMode}
        setTempMode={setTempMode}
        tempSingleDate={tempSingleDate}
        setTempSingleDate={setTempSingleDate}
        tempCustomFrom={tempCustomFrom}
        setTempCustomFrom={setTempCustomFrom}
        tempCustomTo={tempCustomTo}
        setTempCustomTo={setTempCustomTo}
        onClose={() => setCustomRangeModalOpen(false)}
        onApplySingleDate={handleApplySingleDate}
        onApplyCustomRange={handleApplyCustomRange}
      />
    </View>
  )
}

export default ReportsScreen

const localStyles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: tokens.spacing.md,
    marginBottom: 8,
    padding: 4,
    borderRadius: 12,
    backgroundColor: tokens.colors.surfaceAlt,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  tabBtnActive: {
    backgroundColor: tokens.colors.primaryContainer,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  tabTextActive: {
    color: tokens.colors.onPrimary,
  },
  tabBadge: {
    backgroundColor: '#DC2626',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  tabBadgeActive: {
    backgroundColor: '#FFFFFF',
  },
  tabBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  tabBadgeTextActive: {
    color: '#DC2626',
  },
  productsLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    backgroundColor: tokens.colors.actionPrimaryBg,
    borderWidth: 1,
    borderColor: tokens.colors.primaryFixedDim,
    marginBottom: 12,
  },
  productsLinkTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  productsLinkSub: {
    fontSize: 11.5,
    color: tokens.colors.secondary,
    marginTop: 1,
  },
})
