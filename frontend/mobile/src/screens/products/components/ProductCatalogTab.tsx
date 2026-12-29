import React, { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  FlatList,
  ScrollView,
  Animated,
  LayoutChangeEvent,
  NativeSyntheticEvent,
  NativeScrollEvent,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import { styles } from '../ProductsScreen.styles'
import { usePermissions } from '../../../hooks/usePermissions'
import { ProductCatalogRow } from './ProductCatalogRow'
import { ProductGridCard } from './ProductGridCard'
import { ProductFilterModal } from './ProductFilterModal'
import { ServerErrorState } from '../../../components/ServerErrorState'
import type { Product } from '../../../types'

interface ProductCatalogTabProps {
  filteredProducts: Product[]
  filterCategoryOptions: string[]
  categoryFilter: string
  setCategoryFilter: (v: string) => void
  statusFilter: 'ALL' | 'ACTIVE' | 'DEACTIVATED'
  setStatusFilter: (v: 'ALL' | 'ACTIVE' | 'DEACTIVATED') => void
  stockFilter: 'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK'
  setStockFilter: (v: 'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK') => void
  sortBy: 'DEFAULT' | 'NAME_ASC' | 'NAME_DESC' | 'STOCK_ASC' | 'STOCK_DESC'
  setSortBy: (v: 'DEFAULT' | 'NAME_ASC' | 'NAME_DESC' | 'STOCK_ASC' | 'STOCK_DESC') => void
  viewMode: 'grid' | 'list'
  setViewMode: (v: 'grid' | 'list') => void
  activeFiltersCount: number
  resetFilters: () => void
  missingBarcodeCount: number
  lowStockCount?: number
  outOfStockCount?: number
  search: string
  setSearch: (v: string) => void
  loading?: boolean
  loadingMore?: boolean
  hasMore?: boolean
  onLoadMore?: () => void
  refreshing: boolean
  catalogError?: string | null
  onRefresh: () => void
  loadProducts?: () => void
  headerTranslateY?: Animated.AnimatedInterpolation<number>
  headerOpacity?: Animated.AnimatedInterpolation<number>
  onLayoutHeader?: (e: LayoutChangeEvent) => void
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  headerHeight?: number
  handleOpenCreateProduct: () => void
  handleOpenProductDetail: (product: Product) => void
  handleQuickScanFromCard: (product: Product) => void
}

export function ProductCatalogTab({
  filteredProducts,
  filterCategoryOptions,
  categoryFilter,
  setCategoryFilter,
  statusFilter,
  setStatusFilter,
  stockFilter,
  setStockFilter,
  sortBy,
  setSortBy,
  viewMode,
  setViewMode,
  activeFiltersCount,
  resetFilters,
  missingBarcodeCount,
  lowStockCount = 0,
  outOfStockCount = 0,
  search,
  setSearch,
  loading = false,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  refreshing,
  catalogError,
  onRefresh,
  loadProducts,
  handleOpenCreateProduct,
  handleOpenProductDetail,
  handleQuickScanFromCard,
}: ProductCatalogTabProps) {
  const { can } = usePermissions()
  const [filterModalOpen, setFilterModalOpen] = useState(false)

  const isAllActive =
    stockFilter === 'ALL' &&
    categoryFilter === 'ALL' &&
    statusFilter === 'ACTIVE' &&
    sortBy === 'DEFAULT'
  const isLowActive = stockFilter === 'LOW_STOCK'
  const isOutActive = stockFilter === 'OUT_OF_STOCK'
  const isBarcodeActive = categoryFilter === 'NEEDS_BARCODE'

  return (
    <View style={{ flex: 1 }}>
      {/* Always-Visible Search + Filter + View Toggle + Quick Filter Chips */}
      <View style={styles.catalogToolbar}>
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={16} color={tokens.colors.secondary} style={{ marginRight: 2 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products..."
              value={search}
              onChangeText={setSearch}
              placeholderTextColor={tokens.colors.secondary}
            />
            {search.length > 0 ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={16} color={tokens.colors.secondary} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Filter Trigger Button */}
          <TouchableOpacity
            style={[styles.filterTriggerBtn, activeFiltersCount > 0 && styles.filterTriggerBtnActive]}
            onPress={() => setFilterModalOpen(true)}
            activeOpacity={0.75}
            accessibilityLabel="Open filter and sort menu"
          >
            <Ionicons
              name="filter"
              size={15}
              color={activeFiltersCount > 0 ? tokens.colors.primaryContainer : tokens.colors.secondary}
            />
            <Text style={[styles.filterTriggerText, activeFiltersCount > 0 && styles.filterTriggerTextActive]}>
              Filter
            </Text>
            {activeFiltersCount > 0 ? (
              <View style={styles.filterBadgeCount}>
                <Text style={styles.filterBadgeCountText}>{activeFiltersCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>

          {/* View Mode Toggle (2-column Grid vs List) */}
          <TouchableOpacity
            style={styles.viewModeBtn}
            onPress={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
            activeOpacity={0.75}
            accessibilityLabel={`Switch to ${viewMode === 'grid' ? 'list' : 'grid'} view`}
          >
            <Ionicons
              name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
              size={18}
              color={tokens.colors.onBackground}
            />
          </TouchableOpacity>
        </View>

        {/* 1-Tap Quick Filter Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickFilterRow}
        >
          <TouchableOpacity
            style={[styles.quickFilterChip, isAllActive && styles.quickFilterChipActive]}
            onPress={resetFilters}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          >
            <Text style={[styles.quickFilterChipText, isAllActive && styles.quickFilterChipTextActive]}>
              All
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickFilterChip, isLowActive && styles.quickFilterChipAmberActive]}
            onPress={() => setStockFilter(isLowActive ? 'ALL' : 'LOW_STOCK')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          >
            <Text style={[styles.quickFilterChipText, isLowActive && styles.quickFilterChipTextActive]}>
              Low Stock
            </Text>
            {lowStockCount > 0 ? (
              <View style={[styles.quickFilterCountPill, isLowActive && styles.quickFilterCountPillActive]}>
                <Text style={[styles.quickFilterCountText, isLowActive && styles.quickFilterCountTextActive]}>
                  {lowStockCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickFilterChip, isOutActive && styles.quickFilterChipRedActive]}
            onPress={() => setStockFilter(isOutActive ? 'ALL' : 'OUT_OF_STOCK')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          >
            <Text style={[styles.quickFilterChipText, isOutActive && styles.quickFilterChipTextActive]}>
              Out of Stock
            </Text>
            {outOfStockCount > 0 ? (
              <View style={[styles.quickFilterCountPill, isOutActive && styles.quickFilterCountPillActive]}>
                <Text style={[styles.quickFilterCountText, isOutActive && styles.quickFilterCountTextActive]}>
                  {outOfStockCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          {(missingBarcodeCount > 0 || isBarcodeActive) ? (
            <TouchableOpacity
              style={[styles.quickFilterChip, isBarcodeActive && styles.quickFilterChipAmberActive]}
              onPress={() => setCategoryFilter(isBarcodeActive ? 'ALL' : 'NEEDS_BARCODE')}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            >
              <Ionicons
                name="barcode-outline"
                size={13}
                color={isBarcodeActive ? tokens.colors.onPrimary : '#B45309'}
              />
              <Text style={[styles.quickFilterChipText, isBarcodeActive && styles.quickFilterChipTextActive]}>
                Needs Barcode
              </Text>
              {missingBarcodeCount > 0 ? (
                <View style={[styles.quickFilterCountPill, isBarcodeActive && styles.quickFilterCountPillActive]}>
                  <Text style={[styles.quickFilterCountText, isBarcodeActive && styles.quickFilterCountTextActive]}>
                    {missingBarcodeCount}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          ) : null}

          {categoryFilter !== 'ALL' && categoryFilter !== 'NEEDS_BARCODE' ? (
            <TouchableOpacity
              style={[styles.quickFilterChip, styles.quickFilterChipActive]}
              onPress={() => setCategoryFilter('ALL')}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            >
              <Text style={[styles.quickFilterChipText, styles.quickFilterChipTextActive]}>
                {categoryFilter} ×
              </Text>
            </TouchableOpacity>
          ) : null}

          {statusFilter !== 'ALL' ? (
            <TouchableOpacity
              style={[styles.quickFilterChip, styles.quickFilterChipActive]}
              onPress={() => setStatusFilter('ALL')}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            >
              <Text style={[styles.quickFilterChipText, styles.quickFilterChipTextActive]}>
                {statusFilter === 'ACTIVE' ? 'Active' : 'Deactivated'} ×
              </Text>
            </TouchableOpacity>
          ) : null}

          {sortBy !== 'DEFAULT' ? (
            <TouchableOpacity
              style={[styles.quickFilterChip, styles.quickFilterChipActive]}
              onPress={() => setSortBy('DEFAULT')}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            >
              <Text style={[styles.quickFilterChipText, styles.quickFilterChipTextActive]}>
                Sorted ×
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </View>

      {/* Product Items: 2-Column Grid or List */}
      <FlatList
        key={viewMode}
        numColumns={viewMode === 'grid' ? 2 : 1}
        columnWrapperStyle={viewMode === 'grid' ? styles.gridColumnWrapper : undefined}
        style={styles.list}
        contentContainerStyle={[
          styles.gridContent,
          { paddingTop: 10, paddingBottom: 96 },
        ]}
        data={filteredProducts}
        extraData={filteredProducts}
        keyExtractor={(item) => item.id}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={true}
        showsVerticalScrollIndicator={false}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tokens.colors.primaryContainer}
            colors={[tokens.colors.primaryContainer]}
          />
        }
        renderItem={({ item }) =>
          viewMode === 'grid' ? (
            <ProductGridCard
              product={item}
              onPress={handleOpenProductDetail}
              onQuickScanBarcode={handleQuickScanFromCard}
            />
          ) : (
            <ProductCatalogRow
              product={item}
              onPress={handleOpenProductDetail}
              onQuickScanBarcode={handleQuickScanFromCard}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
              <Text style={styles.footerLoaderText}>Loading more products...</Text>
            </View>
          ) : !hasMore && filteredProducts.length > 0 ? (
            <View style={styles.footerLoader}>
              <Ionicons name="checkmark-circle-outline" size={14} color={tokens.colors.secondary} />
              <Text style={styles.footerLoaderText}>All products loaded</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          loading && !refreshing ? null : catalogError ? (
            <ServerErrorState
              message={catalogError}
              onRetry={loadProducts || onRefresh}
              isRetrying={loading || refreshing}
            />
          ) : (
            <View style={styles.movEmptyContainer}>
              <Ionicons name="cube-outline" size={48} color={tokens.colors.borderSubtle} />
              <Text style={styles.movEmptyTitle}>No Products Found</Text>
              <Text style={styles.movEmptyText}>
                {search ? `No results matching "${search}"` : 'Your product catalog is empty.'}
              </Text>
            </View>
          )
        }
      />

      {/* Always-Reachable Add Product FAB */}
      {can('products:create') ? (
        <TouchableOpacity
          testID="btn-add-product-fab"
          style={styles.fabAddBtn}
          onPress={handleOpenCreateProduct}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Create product"
        >
          <Ionicons name="add" size={20} color={tokens.colors.onPrimary} />
          <Text style={styles.fabAddBtnText}>New</Text>
        </TouchableOpacity>
      ) : null}

      {/* Filter & Sort Bottom Sheet Modal */}
      <ProductFilterModal
        visible={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        filterCategoryOptions={filterCategoryOptions}
        categoryFilter={categoryFilter}
        setCategoryFilter={setCategoryFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        stockFilter={stockFilter}
        setStockFilter={setStockFilter}
        sortBy={sortBy}
        setSortBy={setSortBy}
        missingBarcodeCount={missingBarcodeCount}
        onResetAll={resetFilters}
        activeFiltersCount={activeFiltersCount}
      />
    </View>
  )
}
