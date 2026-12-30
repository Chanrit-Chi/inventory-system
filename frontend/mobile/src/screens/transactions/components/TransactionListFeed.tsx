import React from 'react'
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Platform,
  TouchableOpacity,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import { styles } from '../TransactionsScreen.styles'
import { TransactionCard } from '../../../components/TransactionCard'
import { ServerErrorState } from '../../../components/ServerErrorState'
import { PaymentBreakdownCard } from '../../../components/PaymentBreakdownCard'
import type { Order, DailyPaymentSummary } from '../../../types'
import type { DateRangeMode } from '../transactionUtils'

export interface TransactionListFeedProps {
  orders: Order[]
  loading: boolean
  refreshing: boolean
  fetchError: string | null
  headerHeight?: number
  searchQuery: string
  dateRange: DateRangeMode
  dateLabel: string
  summary: { totalSales: number; completedCount: number; avgBasket: number }
  paymentSummary?: DailyPaymentSummary | null
  paymentSummaryLoading?: boolean
  paymentSummarySubtitle?: string
  loadingMore: boolean
  hasMore?: boolean
  onLoadMore?: () => void
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  onRefresh: () => void
  onSelectOrder?: (order: Order) => void
  onClearDateRange: () => void
}

export const TransactionListFeed: React.FC<TransactionListFeedProps> = ({
  orders,
  loading,
  refreshing,
  fetchError,
  searchQuery,
  dateRange,
  dateLabel,
  summary,
  paymentSummary,
  paymentSummaryLoading,
  paymentSummarySubtitle,
  loadingMore,
  hasMore,
  onLoadMore,
  onRefresh,
  onSelectOrder,
  onClearDateRange,
}) => {
  return (
    <FlatList
      style={styles.scrollArea}
      contentContainerStyle={[styles.scrollContent, { paddingTop: 10 }]}
      showsVerticalScrollIndicator={false}
      data={orders}
      keyExtractor={(item) => item.id}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={5}
      removeClippedSubviews={Platform.OS === 'android'}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={tokens.colors.primaryContainer}
          colors={[tokens.colors.primaryContainer]}
        />
      }
      onEndReached={onLoadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <>
          {/* Active Filter Context Banner */}
          {dateRange !== 'all' && (
            <View style={styles.activeFilterBanner}>
              <Ionicons name="time-outline" size={13} color={tokens.colors.primaryContainer} />
              <Text style={styles.activeFilterBannerText}>
                Period: <Text style={styles.activeFilterHighlight}>{dateLabel}</Text>
              </Text>
              <TouchableOpacity
                onPress={onClearDateRange}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={16} color={tokens.colors.secondary} />
              </TouchableOpacity>
            </View>
          )}

          {/* Cash, ABA & Bank Totals (Whole Store) */}
          <PaymentBreakdownCard
            title="Cash, ABA & Bank Totals"
            subtitle={paymentSummarySubtitle || 'Whole Store • Today'}
            methods={paymentSummary?.methods || []}
            totalAmount={paymentSummary?.total_amount ?? 0}
            loading={Boolean(paymentSummaryLoading)}
            collapsible
            defaultExpanded={false}
          />

          {/* Glanceable Summary Banner */}
          <View style={styles.summaryBanner}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>TOTAL REVENUE</Text>
              <Text style={styles.summaryValue}>${summary.totalSales.toFixed(2)}</Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>PAID ORDERS</Text>
              <Text style={styles.summaryValue}>{summary.completedCount}</Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>AVG. BASKET</Text>
              <Text style={styles.summaryValue}>${summary.avgBasket.toFixed(2)}</Text>
            </View>
          </View>

          {/* Section Header */}
          <View style={styles.listSectionHeader}>
            <Text style={styles.listSectionTitle}>
              Orders ({orders.length})
            </Text>
            <Text style={styles.listSectionSub}>Tap for full receipt & details</Text>
          </View>
        </>
      }
      renderItem={({ item: order }) => (
        <TransactionCard order={order} onPress={() => onSelectOrder?.(order)} />
      )}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View style={styles.emptyCard}>
            <ActivityIndicator size="large" color={tokens.colors.primaryContainer} />
            <Text style={styles.loadingText}>Loading orders...</Text>
          </View>
        ) : fetchError ? (
          <ServerErrorState
            message={fetchError}
            onRetry={onRefresh}
            isRetrying={loading || refreshing}
          />
        ) : (
          <View style={styles.emptyCard}>
            <Ionicons
              name="receipt-outline"
              size={44}
              color={tokens.colors.secondaryFixedDim}
            />
            <Text style={styles.emptyTitle}>No matching orders</Text>
            <Text style={styles.emptySub}>
              {searchQuery
                ? 'No results for your search. Try different keywords.'
                : dateRange !== 'all'
                ? `No orders found for the selected period (${dateLabel}).`
                : 'No orders in this status category.'}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.loadingMoreRow}>
            <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
            <Text style={styles.loadingMoreText}>Loading more orders...</Text>
          </View>
        ) : !hasMore && orders.length > 0 ? (
          <View style={styles.loadingMoreRow}>
            <Ionicons name="checkmark-circle-outline" size={14} color={tokens.colors.secondary} />
            <Text style={styles.loadingMoreText}>All orders loaded</Text>
          </View>
        ) : null
      }
    />
  )
}
