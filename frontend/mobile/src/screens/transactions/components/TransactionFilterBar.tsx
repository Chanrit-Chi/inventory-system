import React from 'react'
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Animated,
  LayoutChangeEvent,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import { styles } from '../TransactionsScreen.styles'
import type {
  FilterStatus,
  DateRangeMode,
  TransactionSortOption,
  PaymentMethodFilter,
} from '../transactionUtils'

export interface TransactionFilterBarProps {
  searchQuery: string
  setSearchQuery: (q: string) => void
  activeFiltersCount: number
  onOpenFilterModal: () => void
  headerTranslateY?: Animated.AnimatedInterpolation<string | number>
  headerOpacity?: Animated.AnimatedInterpolation<string | number>
  onLayoutHeader?: (e: LayoutChangeEvent) => void
  // Active Filter Removers
  sortBy?: TransactionSortOption
  onResetSort?: () => void
  dateRange?: DateRangeMode
  dateLabel?: string
  onResetDate?: () => void
  statusFilter?: FilterStatus
  onResetStatus?: () => void
  channelFilter?: string
  onResetChannel?: () => void
  paymentMethodFilter?: PaymentMethodFilter
  onResetPaymentMethod?: () => void
  onSelectDateRange?: (mode: DateRangeMode) => void
  onSelectStatus?: (status: FilterStatus) => void
  onResetAll?: () => void
  counts?: { all: number; completed: number; pending: number; cancelled: number }
}

export const TransactionFilterBar: React.FC<TransactionFilterBarProps> = ({
  searchQuery,
  setSearchQuery,
  activeFiltersCount,
  onOpenFilterModal,
  sortBy = 'DEFAULT',
  onResetSort,
  dateRange = 'all',
  dateLabel,
  onResetDate,
  statusFilter = 'ALL',
  onResetStatus,
  channelFilter = 'ALL',
  onResetChannel,
  paymentMethodFilter = 'ALL',
  onResetPaymentMethod,
  onSelectDateRange,
  onSelectStatus,
  counts,
}) => {
  const getSortLabel = (key: TransactionSortOption) => {
    switch (key) {
      case 'OLDEST':
        return 'Oldest'
      case 'AMOUNT_DESC':
        return 'Amount: High → Low'
      case 'AMOUNT_ASC':
        return 'Amount: Low → High'
      case 'ORDER_NUM_ASC':
        return 'Order #: A → Z'
      default:
        return 'Newest'
    }
  }

  const getPaymentLabel = (key: PaymentMethodFilter) => {
    switch (key) {
      case 'CASH':
        return 'Cash'
      case 'ABA':
        return 'ABA QR'
      case 'CARD':
        return 'Card'
      case 'BANK':
        return 'Bank Transfer'
      default:
        return 'All Payments'
    }
  }

  const isAllQuickActive = dateRange === 'all' && statusFilter === 'ALL'
  const isTodayActive = dateRange === 'today'
  const isYesterdayActive = dateRange === 'yesterday'
  const isPaidActive = statusFilter === 'COMPLETED'
  const isPendingActive = statusFilter === 'PENDING'
  const isCancelledActive = statusFilter === 'CANCELLED'

  const hasCustomDateChip =
    dateRange !== 'all' && dateRange !== 'today' && dateRange !== 'yesterday'
  const hasExtraModalFilters =
    sortBy !== 'DEFAULT' ||
    channelFilter !== 'ALL' ||
    paymentMethodFilter !== 'ALL' ||
    hasCustomDateChip

  return (
    <View style={styles.persistentHeaderWrap}>
      {/* Row 1: Spacious Search + Filter Trigger */}
      <View style={styles.topToolbar}>
        <View style={styles.searchBox}>
          <Ionicons
            name="search"
            size={17}
            color={tokens.colors.secondary}
            style={{ marginRight: 6 }}
          />
          <TextInput
            testID="input-orders-search"
            style={styles.searchInput}
            placeholder="Search order #, customer, phone..."
            placeholderTextColor={tokens.colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {Boolean(searchQuery) && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={17} color={tokens.colors.secondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter & Sort Trigger Button */}
        <TouchableOpacity
          testID="btn-orders-filter"
          style={[
            styles.filterTriggerBtn,
            activeFiltersCount > 0 && styles.filterTriggerBtnActive,
          ]}
          onPress={onOpenFilterModal}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open filter and sort menu"
        >
          <Ionicons
            name="filter"
            size={15}
            color={
              activeFiltersCount > 0
                ? tokens.colors.primaryContainer
                : tokens.colors.secondary
            }
          />
          <Text
            style={[
              styles.filterTriggerText,
              activeFiltersCount > 0 && styles.filterTriggerTextActive,
            ]}
          >
            Filter
          </Text>
          {Boolean(activeFiltersCount > 0) && (
            <View style={styles.filterBadgeCount}>
              <Text style={styles.filterBadgeCountText}>{activeFiltersCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Row 2: 1-Tap Date & Status Quick Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.quickFilterStrip}
        contentContainerStyle={styles.quickFilterStripContent}
      >
        <TouchableOpacity
          style={[styles.quickChip, isAllQuickActive && styles.quickChipActive]}
          onPress={() => {
            onResetDate?.()
            onResetStatus?.()
          }}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        >
          <Text style={[styles.quickChipText, isAllQuickActive && styles.quickChipTextActive]}>
            All
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickChip, isTodayActive && styles.quickChipActive]}
          onPress={() => onSelectDateRange?.(isTodayActive ? 'all' : 'today')}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Filter today's orders"
        >
          <Text style={[styles.quickChipText, isTodayActive && styles.quickChipTextActive]}>
            Today
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickChip, isYesterdayActive && styles.quickChipActive]}
          onPress={() => onSelectDateRange?.(isYesterdayActive ? 'all' : 'yesterday')}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Filter yesterday's orders"
        >
          <Text style={[styles.quickChipText, isYesterdayActive && styles.quickChipTextActive]}>
            Yesterday
          </Text>
        </TouchableOpacity>

        <View style={styles.chipDivider} />

        <TouchableOpacity
          style={[styles.quickChip, isPaidActive && styles.quickChipGreenActive]}
          onPress={() => onSelectStatus?.(isPaidActive ? 'ALL' : 'COMPLETED')}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        >
          <Text style={[styles.quickChipText, isPaidActive && styles.quickChipTextActive]}>
            Paid
          </Text>
          {counts && counts.completed > 0 ? (
            <View style={[styles.quickChipCount, isPaidActive && styles.quickChipCountActive]}>
              <Text style={[styles.quickChipCountText, isPaidActive && styles.quickChipCountTextActive]}>
                {counts.completed}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickChip, isPendingActive && styles.quickChipAmberActive]}
          onPress={() => onSelectStatus?.(isPendingActive ? 'ALL' : 'PENDING')}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        >
          <Text style={[styles.quickChipText, isPendingActive && styles.quickChipTextActive]}>
            Pending
          </Text>
          {counts && counts.pending > 0 ? (
            <View style={[styles.quickChipCount, isPendingActive && styles.quickChipCountActive]}>
              <Text style={[styles.quickChipCountText, isPendingActive && styles.quickChipCountTextActive]}>
                {counts.pending}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickChip, isCancelledActive && styles.quickChipRedActive]}
          onPress={() => onSelectStatus?.(isCancelledActive ? 'ALL' : 'CANCELLED')}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        >
          <Text style={[styles.quickChipText, isCancelledActive && styles.quickChipTextActive]}>
            Cancelled
          </Text>
          {counts && counts.cancelled > 0 ? (
            <View style={[styles.quickChipCount, isCancelledActive && styles.quickChipCountActive]}>
              <Text style={[styles.quickChipCountText, isCancelledActive && styles.quickChipCountTextActive]}>
                {counts.cancelled}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </ScrollView>

      {/* Row 3: Extra Modal Filter Chips (Sort, Custom Date, Channel, Payment) */}
      {hasExtraModalFilters && (
        <View style={styles.activeChipsRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeChipsContent}
          >
            {sortBy !== 'DEFAULT' && (
              <View style={styles.filterChip}>
                <Ionicons name="swap-vertical" size={12} color={tokens.colors.primaryContainer} />
                <Text style={styles.filterChipText}>{getSortLabel(sortBy)}</Text>
                {Boolean(onResetSort) && (
                  <TouchableOpacity onPress={onResetSort} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Ionicons name="close" size={13} color={tokens.colors.primaryContainer} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {hasCustomDateChip && (
              <View style={styles.filterChip}>
                <Ionicons name="calendar-outline" size={12} color={tokens.colors.primaryContainer} />
                <Text style={styles.filterChipText}>{dateLabel || dateRange}</Text>
                {Boolean(onResetDate) && (
                  <TouchableOpacity onPress={onResetDate} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Ionicons name="close" size={13} color={tokens.colors.primaryContainer} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {channelFilter !== 'ALL' && (
              <View style={styles.filterChip}>
                <Ionicons name="storefront-outline" size={12} color={tokens.colors.primaryContainer} />
                <Text style={styles.filterChipText}>{channelFilter}</Text>
                {Boolean(onResetChannel) && (
                  <TouchableOpacity onPress={onResetChannel} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Ionicons name="close" size={13} color={tokens.colors.primaryContainer} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {paymentMethodFilter !== 'ALL' && (
              <View style={styles.filterChip}>
                <Ionicons name="wallet-outline" size={12} color={tokens.colors.primaryContainer} />
                <Text style={styles.filterChipText}>{getPaymentLabel(paymentMethodFilter)}</Text>
                {Boolean(onResetPaymentMethod) && (
                  <TouchableOpacity onPress={onResetPaymentMethod} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Ionicons name="close" size={13} color={tokens.colors.primaryContainer} />
                  </TouchableOpacity>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  )
}
