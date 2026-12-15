import React from 'react'
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import { styles } from '../PosScreen.styles'
import { ProductCard } from '../../../components/ProductCard'
import { ServerErrorState } from '../../../components/ServerErrorState'
import type { Product } from '../../../types'

export interface PosProductCatalogGridProps {
  products: Product[]
  isLoadingProducts: boolean
  productsError: string | null
  headerHeight?: number
  refreshing?: boolean
  onRefresh?: () => void
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  onRetry: () => void
  onSelectProduct: (prod: Product) => void
  cartQuantityMap?: Record<string, number>
  onIncreaseProduct?: (prod: Product) => void
  onDecreaseProduct?: (prod: Product) => void
  onSetProductQuantity?: (prod: Product, quantity: number) => void
  onLoadMore?: () => void
  loadingMore?: boolean
  hasMore?: boolean
}

export const PosProductCatalogGrid: React.FC<PosProductCatalogGridProps> = ({
  products,
  isLoadingProducts,
  productsError,
  refreshing = false,
  onRefresh,
  onRetry,
  onSelectProduct,
  cartQuantityMap,
  onIncreaseProduct,
  onDecreaseProduct,
  onSetProductQuantity,
  onLoadMore,
  loadingMore = false,
  hasMore = false,
}) => {
  return (
    <View style={styles.gridContainer}>
      {isLoadingProducts && products.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={tokens.colors.primaryContainer} />
          <Text style={styles.loadingText}>Loading catalog items...</Text>
        </View>
      ) : productsError && products.length === 0 ? (
        <ServerErrorState
          message={productsError}
          onRetry={onRetry}
          isRetrying={isLoadingProducts}
        />
      ) : products.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="cube-outline" size={48} color={tokens.colors.secondaryFixedDim} />
          <Text style={styles.emptyTitle}>No Products Found</Text>
          <Text style={styles.emptySub}>Try searching for another keyword or category.</Text>
        </View>
      ) : (
        <FlatList
          data={products}
          extraData={cartQuantityMap}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={[
            styles.gridContent,
            { paddingTop: 10, paddingBottom: 110 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[tokens.colors.primaryContainer]}
                tintColor={tokens.colors.primaryContainer}
              />
            ) : undefined
          }
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              cartQuantity={cartQuantityMap?.[item.id] ?? 0}
              onPress={() => onSelectProduct(item)}
              onIncrease={onIncreaseProduct}
              onDecrease={onDecreaseProduct}
              onSetQuantity={onSetProductQuantity}
            />
          )}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
                <Text style={{ fontSize: 13, color: tokens.colors.secondary, fontFamily: tokens.fonts.medium }}>
                  Loading more products...
                </Text>
              </View>
            ) : !hasMore && products.length > 0 ? (
              <View style={{ paddingVertical: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
                <Ionicons name="checkmark-circle-outline" size={14} color={tokens.colors.secondary} />
                <Text style={{ fontSize: 13, color: tokens.colors.secondary, fontFamily: tokens.fonts.medium }}>
                  All products loaded
                </Text>
              </View>
            ) : null
          }
        />
      )}
    </View>
  )
}
