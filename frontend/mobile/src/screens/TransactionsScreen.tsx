import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  View,
  Alert,
} from 'react-native'
import { useDebounce } from '../hooks/useDebounce'
import { useCollapsibleHeader } from '../hooks/useCollapsibleHeader'
import { useInfiniteOrders } from '../hooks/queries/useOrdersQuery'
import { fetchDailyPaymentSummary } from '../api/endpoints'
import { matchSearch } from '../utils/searchHelper'
import type { Order, DailyPaymentSummary } from '../types'
import { styles } from './transactions/TransactionsScreen.styles'
import {
  FilterStatus,
  DateRangeMode,
  TransactionSortOption,
  PaymentMethodFilter,
  computeActiveDateBounds,
  isDateWithinBounds,
  sortOrders,
  matchesPaymentMethod,
  matchesChannel,
  getChannelDisplayName,
  getChannelPlatformMeta,
} from './transactions/transactionUtils'
import { TransactionFilterBar } from './transactions/components/TransactionFilterBar'
import { TransactionFilterModal } from './transactions/components/TransactionFilterModal'
import { TransactionDateRangeModal } from './transactions/components/TransactionDateRangeModal'
import { TransactionListFeed } from './transactions/components/TransactionListFeed'

export interface TransactionsScreenProps {
  onSelectOrder?: (order: Order) => void
  onOpenScanner?: () => void
  refreshTrigger?: number
  onUpdateOrderStatus?: (orderId: string, status: string, paymentMethod?: string) => void
}

export const TransactionsScreen: React.FC<TransactionsScreenProps> = ({
  onSelectOrder,
  refreshTrigger,
}) => {
  const [orders, setOrders] = useState<Order[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('ALL')
  const [sortBy, setSortBy] = useState<TransactionSortOption>('DEFAULT')
  const [channelFilter, setChannelFilter] = useState<string>('ALL')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('ALL')
  const [filterModalOpen, setFilterModalOpen] = useState(false)
  const [dateRange, setDateRange] = useState<DateRangeMode>('all')
  const [singleDate, setSingleDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  )
  const [customFrom, setCustomFrom] = useState<string>(
    new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0]
  )
  const [customTo, setCustomTo] = useState<string>(
    new Date().toISOString().split('T')[0]
  )

  // Custom Calendar Modal State
  const [customRangeModalOpen, setCustomRangeModalOpen] = useState(false)
  const [tempMode, setTempMode] = useState<'single' | 'custom'>('custom')
  const [tempSingleDate, setTempSingleDate] = useState(singleDate)
  const [tempCustomFrom, setTempCustomFrom] = useState(customFrom)
  const [tempCustomTo, setTempCustomTo] = useState(customTo)

  const [fetchError, setFetchError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [paymentSummary, setPaymentSummary] = useState<DailyPaymentSummary | null>(null)
  const [paymentSummaryLoading, setPaymentSummaryLoading] = useState(false)

  const debouncedSearchQuery = useDebounce(searchQuery, 500)

  // Collapsible Search & Filter Toolbar on Scroll
  const {
    headerTranslateY,
    headerOpacity,
    onScroll,
    onLayoutHeader,
    headerHeight,
  } = useCollapsibleHeader({ initialHeaderHeight: 54 })

  // Calculate active date bounds for backend and client filtering
  const activeDateBounds = useMemo(() => {
    return computeActiveDateBounds(dateRange, singleDate, customFrom, customTo)
  }, [dateRange, singleDate, customFrom, customTo])

  const loadPaymentSummary = useCallback(async () => {
    setPaymentSummaryLoading(true)
    try {
      const params =
        activeDateBounds.from || activeDateBounds.to
          ? { date_from: activeDateBounds.from, date_to: activeDateBounds.to }
          : undefined
      const res = await fetchDailyPaymentSummary(params)
      if (res?.data) {
        setPaymentSummary(res.data)
      }
    } catch {
      // keep previous summary silently
    } finally {
      setPaymentSummaryLoading(false)
    }
  }, [activeDateBounds.from, activeDateBounds.to])

  useEffect(() => {
    loadPaymentSummary()
  }, [loadPaymentSummary])

  const {
    data: infiniteOrdersData,
    isLoading: isQueryOrdersLoading,
    isFetchingNextPage: loadingMore,
    hasNextPage: hasMore,
    error: queryOrdersError,
    fetchNextPage,
    refetch: refetchOrders,
  } = useInfiniteOrders({
    per_page: 25,
    search: debouncedSearchQuery.trim() || undefined,
    status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
    date_from: activeDateBounds.from,
    date_to: activeDateBounds.to,
  })

  const queryOrders = useMemo(() => {
    if (!infiniteOrdersData?.pages) return []
    const items: Order[] = []
    const seen = new Set<string>()
    for (const page of infiniteOrdersData.pages) {
      const list = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : []
      for (const o of list) {
        if (o?.id && !seen.has(o.id)) {
          seen.add(o.id)
          items.push(o)
        }
      }
    }
    return items
  }, [infiniteOrdersData])

  const loadMoreOrders = useCallback(() => {
    if (hasMore && !loadingMore && !isQueryOrdersLoading) {
      fetchNextPage()
    }
  }, [hasMore, loadingMore, isQueryOrdersLoading, fetchNextPage])

  useEffect(() => {
    if (queryOrders && Array.isArray(queryOrders)) {
      setOrders(queryOrders)
      setLoading(false)
      setFetchError(null)
    }
  }, [queryOrders])

  useEffect(() => {
    if (queryOrdersError) {
      setFetchError(
        (queryOrdersError as Error).message ||
          'Could not connect to server to load transactions.'
      )
    }
  }, [queryOrdersError])

  useEffect(() => {
    if (refreshTrigger) {
      refetchOrders()
      loadPaymentSummary()
    }
  }, [refreshTrigger, refetchOrders, loadPaymentSummary])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([refetchOrders(), loadPaymentSummary()])
    setRefreshing(false)
  }, [refetchOrders, loadPaymentSummary])

  // Unique available sales channels extracted from current orders
  const availableChannels = useMemo(() => {
    const options = [{ key: 'ALL', label: 'All Channels' }]
    const seen = new Set<string>()
    orders.forEach((o) => {
      const cleanName = getChannelDisplayName(o)
      const platform = getChannelPlatformMeta(o.channel, o.channel_id)?.label
      const key = cleanName || platform || o.channel?.name
      if (key && !seen.has(key)) {
        seen.add(key)
        options.push({ key, label: key })
      }
    })
    return options
  }, [orders])

  // Count of active filters to show on the Filter button badge
  const activeFiltersCount = useMemo(() => {
    let count = 0
    if (sortBy !== 'DEFAULT') count++
    if (statusFilter !== 'ALL') count++
    if (dateRange !== 'all') count++
    if (channelFilter !== 'ALL') count++
    if (paymentMethodFilter !== 'ALL') count++
    return count
  }, [sortBy, statusFilter, dateRange, channelFilter, paymentMethodFilter])

  const resetFilters = useCallback(() => {
    setSortBy('DEFAULT')
    setStatusFilter('ALL')
    setDateRange('all')
    setChannelFilter('ALL')
    setPaymentMethodFilter('ALL')
  }, [])

  // Filtered and sorted orders list
  const filteredOrders = useMemo(() => {
    const result = orders.filter((order) => {
      const statusLower = (order.status || '').toLowerCase()

      // Status filter
      if (statusFilter === 'COMPLETED' && statusLower !== 'completed' && statusLower !== 'paid')
        return false
      if (statusFilter === 'PENDING' && statusLower !== 'pending' && statusLower !== 'unpaid')
        return false
      if (statusFilter === 'CANCELLED' && statusLower !== 'cancelled' && statusLower !== 'refunded')
        return false

      // Date range filter
      if (!isDateWithinBounds(order.created_at, activeDateBounds.from, activeDateBounds.to)) {
        return false
      }

      // Channel filter
      if (!matchesChannel(order, channelFilter)) {
        return false
      }

      // Payment method filter
      if (!matchesPaymentMethod(order, paymentMethodFilter)) {
        return false
      }

      // Search query filter
      if (searchQuery.trim()) {
        const itemNames =
          order.items?.map(
            (i) =>
              i.product_name ||
              i.productName ||
              (i.variant as any)?.product?.name ||
              (i.variant as any)?.name ||
              ''
          ) || []
        const itemSkus =
          order.items?.map((i) => i.sku || i.variant?.sku || '') || []
        const match = matchSearch(
          searchQuery,
          order.order_number || order.id,
          order.customer?.name,
          order.customer?.phone,
          order.customer?.email,
          order.note || '',
          order.notes || '',
          order.delivery_address || '',
          order.channel?.name || '',
          order.salesChannel?.name || '',
          order.user?.name || '',
          order.seller?.name || '',
          itemNames,
          itemSkus
        )
        if (!match) return false
      }

      return true
    })

    return sortOrders(result, sortBy)
  }, [
    orders,
    statusFilter,
    searchQuery,
    activeDateBounds,
    channelFilter,
    paymentMethodFilter,
    sortBy,
  ])

  // Counts for filter badges within current date range
  const counts = useMemo(() => {
    let completed = 0
    let pending = 0
    let cancelled = 0
    let totalInRange = 0

    orders.forEach((o) => {
      if (!isDateWithinBounds(o.created_at, activeDateBounds.from, activeDateBounds.to)) return
      totalInRange++
      const st = (o.status || '').toLowerCase()
      if (st === 'completed' || st === 'paid') completed++
      else if (st === 'pending' || st === 'unpaid') pending++
      else if (st === 'cancelled' || st === 'refunded') cancelled++
    })

    return {
      all: totalInRange,
      completed,
      pending,
      cancelled,
    }
  }, [orders, activeDateBounds])

  // Summary Metrics for filtered view
  const summary = useMemo(() => {
    const completedOrders = filteredOrders.filter((o) => {
      const st = (o.status || '').toLowerCase()
      return st === 'completed' || st === 'paid'
    })
    const totalSales = completedOrders.reduce((sum, o) => {
      const rawTotal = o.total_amount ?? 0
      const amt =
        typeof rawTotal === 'number'
          ? rawTotal
          : parseFloat(String(rawTotal || '0')) || 0
      return sum + amt
    }, 0)
    const avgBasket =
      completedOrders.length > 0 ? totalSales / completedOrders.length : 0
    return {
      totalSales,
      completedCount: completedOrders.length,
      avgBasket,
    }
  }, [filteredOrders])

  const getDateLabel = () => {
    if (dateRange === 'single') return singleDate
    if (dateRange === 'custom') {
      return `${new Date(customFrom).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      })} - ${new Date(customTo).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      })}`
    }
    if (dateRange === 'today') return 'Today'
    if (dateRange === 'yesterday') return 'Yesterday'
    if (dateRange === '7d') return '7 Days'
    if (dateRange === '30d') return '30 Days'
    if (dateRange === 'year') return 'Year'
    return 'All Time'
  }

  const handleOpenCustomModal = () => {
    setTempMode(dateRange === 'single' ? 'single' : 'custom')
    setTempSingleDate(singleDate)
    setTempCustomFrom(customFrom)
    setTempCustomTo(customTo)
    setCustomRangeModalOpen(true)
  }

  const handleApplySingleDate = () => {
    if (!tempSingleDate.trim()) {
      Alert.alert('Required', 'Please select or enter a valid date.')
      return
    }
    setSingleDate(tempSingleDate.trim())
    setDateRange('single')
    setCustomRangeModalOpen(false)
  }

  const handleApplyCustomRange = () => {
    if (!tempCustomFrom.trim() || !tempCustomTo.trim()) {
      Alert.alert('Required', 'Please select both start date and end date.')
      return
    }
    setCustomFrom(tempCustomFrom.trim())
    setCustomTo(tempCustomTo.trim())
    setDateRange('custom')
    setCustomRangeModalOpen(false)
  }

  return (
    <View style={styles.container}>
      {/* Animated Collapsible Header Toolbar */}
      <TransactionFilterBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        activeFiltersCount={activeFiltersCount}
        onOpenFilterModal={() => setFilterModalOpen(true)}
        headerTranslateY={headerTranslateY}
        headerOpacity={headerOpacity}
        onLayoutHeader={onLayoutHeader}
        sortBy={sortBy}
        onResetSort={() => setSortBy('DEFAULT')}
        dateRange={dateRange}
        dateLabel={getDateLabel()}
        onResetDate={() => setDateRange('all')}
        statusFilter={statusFilter}
        onResetStatus={() => setStatusFilter('ALL')}
        channelFilter={channelFilter}
        onResetChannel={() => setChannelFilter('ALL')}
        paymentMethodFilter={paymentMethodFilter}
        onResetPaymentMethod={() => setPaymentMethodFilter('ALL')}
        onSelectDateRange={(mode) => setDateRange(mode)}
        onSelectStatus={(st) => setStatusFilter(st)}
        onResetAll={resetFilters}
        counts={counts}
      />

      {/* Main Content Area */}
      <TransactionListFeed
        orders={filteredOrders}
        loading={loading || isQueryOrdersLoading}
        refreshing={refreshing}
        fetchError={fetchError}
        headerHeight={headerHeight}
        searchQuery={searchQuery}
        dateRange={dateRange}
        dateLabel={getDateLabel()}
        summary={summary}
        paymentSummary={paymentSummary}
        paymentSummaryLoading={paymentSummaryLoading}
        paymentSummarySubtitle={
          dateRange === 'all'
            ? 'Whole Store • Today'
            : `Whole Store • ${getDateLabel()}`
        }
        loadingMore={loadingMore}
        hasMore={Boolean(hasMore)}
        onLoadMore={loadMoreOrders}
        onScroll={onScroll}
        onRefresh={onRefresh}
        onSelectOrder={onSelectOrder}
        onClearDateRange={() => setDateRange('all')}
      />

      {/* Modern Filter & Sort Modal */}
      <TransactionFilterModal
        visible={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        sortBy={sortBy}
        setSortBy={setSortBy}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        dateRange={dateRange}
        setDateRange={setDateRange}
        dateLabel={getDateLabel()}
        onOpenCustomDateModal={handleOpenCustomModal}
        channelFilter={channelFilter}
        setChannelFilter={setChannelFilter}
        availableChannels={availableChannels}
        paymentMethodFilter={paymentMethodFilter}
        setPaymentMethodFilter={setPaymentMethodFilter}
        counts={counts}
        onResetAll={resetFilters}
        activeFiltersCount={activeFiltersCount}
      />

      {/* Custom Date Range Calendar Modal */}
      <TransactionDateRangeModal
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

export default TransactionsScreen
