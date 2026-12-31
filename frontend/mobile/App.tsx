import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native'
import { Image } from 'expo-image'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import * as NavigationBar from 'expo-navigation-bar'
import * as ExpoSplashScreen from 'expo-splash-screen'
import { SplashScreen } from './src/components/SplashScreen'

ExpoSplashScreen.preventAutoHideAsync().catch(() => {})
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  DMSans_900Black,
} from '@expo-google-fonts/dm-sans'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from './src/theme/tokens'
import { usePermissions } from './src/hooks/usePermissions'
import { useBarcodeScan } from './src/hooks/useBarcodeScan'
import { useNetworkStatus } from './src/hooks/useNetworkStatus'
import { updateOrderStatus, updateOrder } from './src/api/endpoints'
import { BottomTabBar } from './src/components/BottomTabBar'
import { NetworkStatusBanner } from './src/components/NetworkStatusBanner'
import { CameraScannerModal } from './src/components/CameraScannerModal'
import { OrderReceiptModal } from './src/components/OrderReceiptModal'
import { StockInModal } from './src/components/StockInModal'
import { StockAdjustmentModal } from './src/components/StockAdjustmentModal'
import { PurchaseOrderModal } from './src/components/PurchaseOrderModal'
import { VariantPickerModal } from './src/components/VariantPickerModal'
import { AuthModal } from './src/components/AuthModal'
import { ForceChangePasswordModal } from './src/components/ForceChangePasswordModal'
import { HubScreen } from './src/screens/HubScreen'
import { AuthProvider, useAuth } from './src/context/AuthContext'
import { BrandingProvider, useBranding } from './src/context/BrandingContext'
import { CartProvider, useCartContext } from './src/context/CartContext'
import { OfflineQueueProvider, useOfflineQueueContext } from './src/context/OfflineQueueContext'
import { PurchaseOrderProvider, usePurchaseOrderContext } from './src/context/PurchaseOrderContext'
import { ModalManagerProvider, useModalManager } from './src/context/ModalManagerContext'
import NetInfo from '@react-native-community/netinfo'
import LoginScreen from './src/screens/LoginScreen'
import HomeScreen from './src/screens/HomeScreen'
import PosScreen from './src/screens/PosScreen'
import TransactionsScreen from './src/screens/TransactionsScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import QuotationsScreen from './src/screens/QuotationsScreen'
import InvoicesScreen from './src/screens/InvoicesScreen'
import ProductsScreen from './src/screens/ProductsScreen'
import { PurchaseOrdersScreen } from './src/screens/PurchaseOrdersScreen'
import CustomersScreen from './src/screens/CustomersScreen'
import SuppliersScreen from './src/screens/SuppliersScreen'
import ExpensesScreen from './src/screens/ExpensesScreen'
import ReportsScreen from './src/screens/ReportsScreen'
import AdminUsersScreen from './src/screens/AdminUsersScreen'
import AdminRolesScreen from './src/screens/AdminRolesScreen'
import CategoriesAttributesScreen from './src/screens/CategoriesAttributesScreen'
import BankAccountsScreen from './src/screens/BankAccountsScreen'
import { DeliveryCompaniesScreen } from './src/screens/DeliveryCompaniesScreen'
import { DeliveryZonesScreen } from './src/screens/DeliveryZonesScreen'
import { SalesChannelsScreen } from './src/screens/SalesChannelsScreen'
import PayrollScreen from './src/screens/PayrollScreen'
import DailySettlementsScreen from './src/screens/DailySettlementsScreen'
import PriceCalculatorScreen from './src/screens/PriceCalculatorScreen'
import type {
  TabType,
  Order,
  Product,
  QuotationItem,
  Customer,
} from './src/types'

import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { queryClient, asyncStoragePersister } from './src/api/queryClient'
import { queryKeys } from './src/api/queryKeys'
import { ErrorBoundary } from './src/components/ErrorBoundary'
import { NotificationHandler } from './src/components/NotificationHandler'
import { AppUpdateHandler } from './src/components/AppUpdateHandler'
import { ToastProvider } from './src/context/ToastContext'

export default function App() {
  return (
    <ErrorBoundary>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: asyncStoragePersister, maxAge: 1000 * 60 * 60 * 24 }}
      >
        <AuthProvider>
          <BrandingProvider>
            <CartProvider>
              <OfflineQueueProvider>
                <PurchaseOrderProvider>
                  <ModalManagerProvider>
                    <ToastProvider>
                      <NotificationHandler />
                      <AppUpdateHandler />
                      <AppShell />
                    </ToastProvider>
                  </ModalManagerProvider>
                </PurchaseOrderProvider>
              </OfflineQueueProvider>
            </CartProvider>
          </BrandingProvider>
        </AuthProvider>
      </PersistQueryClientProvider>
    </ErrorBoundary>
  )
}

import { NavigationContainer } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { AppProvider, useAppActions, ReportsRouteTarget, PosProductTarget } from './src/context/AppContext'

const Tab = createBottomTabNavigator()

const PRIMARY_ROUTE_SET = new Set(['home', 'pos', 'products', 'transactions', 'hub'])

const SECONDARY_ROUTE_TITLES: Record<string, string> = {
  quotations: 'Quotations',
  invoices: 'Invoices & Billing',
  'purchase-orders': 'Purchase Orders',
  categories: 'Categories & Attributes',
  suppliers: 'Suppliers & Vendors',
  customers: 'Customers',
  expenses: 'Expenses',
  reports: 'Reports & Analytics',
  admin: 'Staff & Permissions',
  roles: 'Role Permissions',
  'sales-channels': 'Sales Channels',
  'bank-accounts': 'Bank & QR Accounts',
  'delivery-companies': 'Delivery Companies',
  'delivery-zones': 'Delivery Zones',
  settings: 'App Settings',
  payroll: 'Staff Payroll',
  'daily-settlements': 'Daily Settlements',
  'price-calculator': 'Price Calculator',
}

import { useNavigation } from '@react-navigation/native'

const noop = () => {}

const ScreenWrapper = React.memo(({ ScreenComponent }: { ScreenComponent: any }) => {
  const actions = useAppActions()
  const navigation = useNavigation<any>()
  const { canAccessTab } = usePermissions()
  const navigateToTab = React.useCallback(
    (tab: any) => {
      if (typeof tab !== 'string') {
        return
      }
      if (!canAccessTab(tab as any)) {
        Alert.alert('Access Restricted', 'You do not have permission to access this module.')
        return
      }
      navigation.navigate(tab)
    },
    [navigation, canAccessTab]
  )
  return (
    <ScreenComponent
      onNavigate={navigateToTab}
      onOpenStockIn={actions.onOpenStockIn}
      onOpenStockAdjustment={actions.onOpenStockAdjustment}
      onOpenPurchaseOrder={actions.onOpenPurchaseOrder}
      onOpenPurchaseOrders={actions.onOpenPurchaseOrders}
      initialSubTab={actions.productsSubTab}
      reportsRouteTarget={actions.reportsRouteTarget}
      posProductTarget={actions.posProductTarget}
      onOpenReportsProducts={(subTab: 'top' | 'trending' | 'restock' = 'restock') => {
        actions.onOpenReportsProducts?.(subTab)
        navigation.navigate('reports')
      }}
      onOpenProductInPOS={(target: Omit<PosProductTarget, 'nonce'>) => {
        actions.onOpenProductInPOS?.(target)
        navigation.navigate('pos')
      }}
      onOpenScanner={actions.onOpenScanner}
      onSelectOrder={actions.onSelectOrder}
      onConvertQuoteToCart={actions.onConvertQuoteToCart}
      onCheckoutStateChange={actions.onCheckoutStateChange}
      onOpenAuth={actions.onAuthModalOpen}
      onSelectCustomerForPOS={actions.onSelectCustomerForPOS}
      onOpenSidebar={noop}
      cartHook={actions.cartHook}
      offlineQueueHook={actions.offlineQueueHook}
      purchaseOrders={actions.purchaseOrders}
      onAddPO={actions.addPurchaseOrder}
      onMarkPoReceived={actions.markPoReceived}
      staffName={actions.currentUser?.name}
      currentUser={actions.currentUser}
      userRole={actions.currentUser?.role}
      refreshTrigger={actions.orderRefreshTrigger}
      activeCartCount={actions.cartHook?.totalItemCount}
      onSelectTab={(tab: any) => {
        if (typeof tab === 'string') navigation.navigate(tab)
      }}
    />
  )
})

const HomeTab = () => <ScreenWrapper ScreenComponent={HomeScreen} />
const PosTab = () => <ScreenWrapper ScreenComponent={PosScreen} />
const QuotationsTab = () => <ScreenWrapper ScreenComponent={QuotationsScreen} />
const InvoicesTab = () => <ScreenWrapper ScreenComponent={InvoicesScreen} />
const ProductsTab = () => <ScreenWrapper ScreenComponent={ProductsScreen} />
const PurchaseOrdersTab = () => <ScreenWrapper ScreenComponent={PurchaseOrdersScreen} />
const CategoriesTab = () => <ScreenWrapper ScreenComponent={CategoriesAttributesScreen} />
const SuppliersTab = () => <ScreenWrapper ScreenComponent={SuppliersScreen} />
const CustomersTab = () => <ScreenWrapper ScreenComponent={CustomersScreen} />
const ExpensesTab = () => <ScreenWrapper ScreenComponent={ExpensesScreen} />
const ReportsTab = () => <ScreenWrapper ScreenComponent={ReportsScreen} />
const AdminUsersTab = () => <ScreenWrapper ScreenComponent={AdminUsersScreen} />
const AdminRolesTab = () => <ScreenWrapper ScreenComponent={AdminRolesScreen} />
const TransactionsTab = () => <ScreenWrapper ScreenComponent={TransactionsScreen} />
const SalesChannelsTab = () => <ScreenWrapper ScreenComponent={SalesChannelsScreen} />
const BankAccountsTab = () => <ScreenWrapper ScreenComponent={BankAccountsScreen} />
const DeliveryCompaniesTab = () => <ScreenWrapper ScreenComponent={DeliveryCompaniesScreen} />
const DeliveryZonesTab = () => <ScreenWrapper ScreenComponent={DeliveryZonesScreen} />
const SettingsTab = () => <ScreenWrapper ScreenComponent={SettingsScreen} />
const HubTab = () => <ScreenWrapper ScreenComponent={HubScreen} />
const PayrollTab = () => <ScreenWrapper ScreenComponent={PayrollScreen} />
const DailySettlementsTab = () => <ScreenWrapper ScreenComponent={DailySettlementsScreen} />
const PriceCalculatorTab = () => <ScreenWrapper ScreenComponent={PriceCalculatorScreen} />

const GlobalHeader = ({
  branding,
  pendingCount,
  isSyncing,
  handleSyncOffline,
  handleOpenScanner,
  setAuthModalOpen,
  isCheckoutActive,
  currentRoute,
  lastPrimaryTab,
}: any) => {
  const navigation = useNavigation<any>()

  if (currentRoute === 'pos' && isCheckoutActive) {
    return null
  }

  const secondaryTitle = SECONDARY_ROUTE_TITLES[currentRoute]

  return (
    <View style={styles.globalHeader}>
      <View style={styles.headerLeftGroup}>
        <View style={styles.headerLeft}>
          {secondaryTitle ? (
            <TouchableOpacity
              testID="btn-global-back"
              style={styles.backHeaderBtn}
              onPress={() => navigation.navigate(lastPrimaryTab || 'hub')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Back to ${lastPrimaryTab === 'hub' ? 'More' : lastPrimaryTab}`}
              activeOpacity={0.75}
            >
              <View style={styles.backIconWrap}>
                <Ionicons name="arrow-back" size={18} color={tokens.colors.onBackground} />
              </View>
              <Text style={styles.brandName} numberOfLines={1}>
                {secondaryTitle}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.brandRow}>
              {branding.logo_url ? (
                <Image
                  source={{ uri: branding.logo_url }}
                  style={styles.brandLogoImg}
                  contentFit="contain"
                />
              ) : (
                <Image
                  source={require('./assets/KC SHOP-No BG.png')}
                  style={styles.brandLogoImg}
                  contentFit="contain"
                />
              )}
              <Text style={styles.brandName} numberOfLines={1}>
                {branding.store_name || 'KC Shop'}
              </Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.headerRight}>
        {Boolean(pendingCount > 0) && (
          <TouchableOpacity
            testID="btn-global-sync-queue"
            style={styles.offlineQueueBtn}
            onPress={handleSyncOffline}
            disabled={isSyncing}
            accessibilityRole="button"
            activeOpacity={0.8}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={tokens.colors.statusWarning} />
            ) : (
              <>
                <Ionicons name="sync" size={14} color={tokens.colors.statusWarning} />
                <Text style={styles.offlineQueueText}>{pendingCount}</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity
          testID="btn-global-scanner"
          style={styles.scannerBtn}
          onPress={handleOpenScanner}
          accessibilityRole="button"
          activeOpacity={0.85}
        >
          <Ionicons name="barcode-outline" size={18} color={tokens.colors.onPrimary} />
          <Text style={styles.scannerBtnText}>Scan</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const RootNavigator = React.memo(
  ({
    branding,
    pendingCount,
    isSyncing,
    handleSyncOffline,
    handleOpenScanner,
    setAuthModalOpen,
    isCheckoutActive,
    totalItemCount,
    currentRoute,
    lastPrimaryTab,
    networkStatus,
  }: any) => {
    return (
      <View style={styles.screenContainer}>
        <GlobalHeader
          branding={branding}
          pendingCount={pendingCount}
          isSyncing={isSyncing}
          handleSyncOffline={handleSyncOffline}
          handleOpenScanner={handleOpenScanner}
          setAuthModalOpen={setAuthModalOpen}
          isCheckoutActive={isCheckoutActive}
          currentRoute={currentRoute}
          lastPrimaryTab={lastPrimaryTab}
        />
        {Boolean(networkStatus) && (
          <NetworkStatusBanner
            connectionState={networkStatus.connectionState}
            isChecking={networkStatus.isChecking}
            onRetry={networkStatus.checkConnection}
            customMessage={networkStatus.errorMessage}
          />
        )}
        <Tab.Navigator
          tabBar={(props) => {
            const activeRouteName = props.state.routes[props.state.index].name
            return (
              <BottomTabBar
                activeTab={activeRouteName as any}
                onSelectTab={(tab) => props.navigation.navigate(tab)}
                cartItemCount={totalItemCount}
                pendingSyncCount={pendingCount}
              />
            )
          }}
          screenOptions={{ headerShown: false }}
        >
          <Tab.Screen name="home" component={HomeTab} />
          <Tab.Screen name="pos" component={PosTab} />
          <Tab.Screen name="products" component={ProductsTab} />
          <Tab.Screen name="purchase-orders" component={PurchaseOrdersTab} />
          <Tab.Screen name="transactions" component={TransactionsTab} />
          <Tab.Screen name="hub" component={HubTab} />
          <Tab.Screen name="quotations" component={QuotationsTab} />
          <Tab.Screen name="invoices" component={InvoicesTab} />
          <Tab.Screen name="categories" component={CategoriesTab} />
          <Tab.Screen name="suppliers" component={SuppliersTab} />
          <Tab.Screen name="customers" component={CustomersTab} />
          <Tab.Screen name="expenses" component={ExpensesTab} />
          <Tab.Screen name="reports" component={ReportsTab} />
          <Tab.Screen name="admin" component={AdminUsersTab} />
          <Tab.Screen name="roles" component={AdminRolesTab} />
          <Tab.Screen name="sales-channels" component={SalesChannelsTab} />
          <Tab.Screen name="bank-accounts" component={BankAccountsTab} />
          <Tab.Screen name="delivery-companies" component={DeliveryCompaniesTab} />
          <Tab.Screen name="delivery-zones" component={DeliveryZonesTab} />
          <Tab.Screen name="settings" component={SettingsTab} />
          <Tab.Screen name="payroll" component={PayrollTab} />
          <Tab.Screen name="daily-settlements" component={DailySettlementsTab} />
          <Tab.Screen name="price-calculator" component={PriceCalculatorTab} />
        </Tab.Navigator>
      </View>
    )
  }
)

function AppShell() {
  const [fontsLoaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
    DMSans_900Black,
  })

  const { currentUser, isAuthenticated, isRestoring, updateProfile } = useAuth()
  const { branding } = useBranding()
  const [currentRoute, setCurrentRoute] = useState<string>('home')
  const [lastPrimaryTab, setLastPrimaryTab] = useState<string>('hub')
  const { canAccessTab } = usePermissions()
  const [activeTab, setActiveTab] = useState<TabType>('home')
  const [isCheckoutActive, setIsCheckoutActive] = useState(false)

  // Context hooks
  const cartContext = useCartContext()
  const offlineQueueContext = useOfflineQueueContext()
  const purchaseOrderContext = usePurchaseOrderContext()
  const modalManager = useModalManager()

  // Ensure activeTab is accessible by current user
  React.useEffect(() => {
    if (currentUser && !canAccessTab(activeTab)) {
      setActiveTab('home')
    }
  }, [activeTab, canAccessTab, currentUser])

  // Configure Android System Navigation Bar
  React.useEffect(() => {
    if (Platform.OS === 'android') {
      try {
        NavigationBar.setButtonStyleAsync('dark').catch(() => {})
      } catch {
        // Safe fallback
      }
    }
  }, [])

  // Global Network & Backend Connection Status
  const networkStatus = useNetworkStatus()

  // Products SubTab State for Direct Navigation (e.g. from Hub Purchase Orders)
  const [productsSubTab, setProductsSubTab] = useState<'catalog' | 'movements' | 'purchaseOrders'>(
    'catalog'
  )
  const [reportsRouteTarget, setReportsRouteTarget] = useState<ReportsRouteTarget | null>(null)
  const handleOpenReportsProducts = useCallback(
    (subTab: 'top' | 'trending' | 'restock' = 'restock') => {
      setReportsRouteTarget({ tab: 'products', subTab, nonce: Date.now() })
    },
    []
  )
  const [posProductTarget, setPosProductTarget] = useState<PosProductTarget | null>(null)
  const handleOpenProductInPOS = useCallback(
    (target: Omit<PosProductTarget, 'nonce'>) => {
      setPosProductTarget({ ...target, nonce: Date.now() })
    },
    []
  )

  // Order updates state
  const [orderRefreshTrigger, setOrderRefreshTrigger] = useState(0)
  const [orderUpdateError, setOrderUpdateError] = useState<{
    message: string
    onRetry: () => void
  } | null>(null)

  // Global Scanner & Variant Picker Hook
  const {
    scannerOpen,
    setScannerOpen,
    openScanner: handleOpenScanner,
    loading: scanLoading,
    pickerOpen,
    setPickerOpen,
    pickerProduct,
    pickerVariants,
    closePicker,
    consumePickerFromScanner,
    handleScanCode,
    suggestions: scanSuggestions,
    suggestionsQuery: scanSuggestionsQuery,
    selectSuggestion: selectScanSuggestion,
    clearSuggestions: clearScanSuggestions,
    lastFeedback: scanFeedback,
  } = useBarcodeScan({
    mode: 'cart',
    closeScannerOnFound: false,
    onFoundVariant: (variant, product) => {
      return cartContext.addVariantToCart(variant, product?.name || 'Product', product?.image_url)
    },
  })

  const handleSyncOffline = useCallback(async () => {
    const success = await offlineQueueContext.syncQueue()
    if (success) {
      Alert.alert('Sync Successful', 'All offline transactions have been synchronized.')
    } else {
      Alert.alert(
        'Sync Incomplete',
        'Some transactions could not be synced. Will retry automatically.'
      )
    }
  }, [offlineQueueContext])

  // Auto-sync offline queue when network connectivity is restored
  useEffect(() => {
    let wasOffline = false
    const unsubscribe = NetInfo.addEventListener((state) => {
      const isConnected = state.isConnected && state.isInternetReachable !== false
      if (isConnected && wasOffline && offlineQueueContext.pendingCount > 0) {
        offlineQueueContext.syncQueue()
      }
      wasOffline = !isConnected
    })
    return () => unsubscribe()
  }, [offlineQueueContext])

  // Conversion: Quotation Items -> POS Cart
  const handleConvertQuoteToCart = useCallback(
    (quoteItems: QuotationItem[], quoteNumber?: string, preset?: any) => {
      const cartItems = quoteItems.map((item, idx) => ({
        variantId: item.variant_id || item.id || `quote-item-${idx}`,
        sku: item.sku || 'SKU-CUSTOM',
        productName: item.product_name || 'Quoted Product',
        quantity:
          typeof item.quantity === 'number' ? item.quantity : Number(item.quantity) || 1,
        unitPrice:
          typeof item.unit_price === 'number' ? item.unit_price : Number(item.unit_price) || 0,
        availableStock: (item as any).available_stock ?? 0,
      }))

      cartContext.replaceCartWithItems(cartItems, preset)
      setActiveTab('pos')
      Alert.alert(
        'Quotation Loaded',
        `Transferred ${quoteItems.length} items from quotation ${
          quoteNumber || ''
        } into active POS Register cart.`,
        [{ text: 'View Register', onPress: () => setActiveTab('pos') }]
      )
    },
    [cartContext]
  )

  const handleSelectOrder = useCallback(
    (order: Order) => {
      modalManager.openReceipt(order)
    },
    [modalManager]
  )

  const handleUpdateOrderStatus = useCallback(
    async (orderId: string, newStatus: string, paymentMethod?: string, notes?: string) => {
      setOrderUpdateError(null)
      try {
        await updateOrderStatus(orderId, newStatus, paymentMethod, notes)

        modalManager.openReceipt({
          ...modalManager.viewingOrder!,
          status: newStatus,
          notes: notes !== undefined ? notes : modalManager.viewingOrder!.notes,
          payments:
            paymentMethod && modalManager.viewingOrder!.payments && modalManager.viewingOrder!.payments.length > 0
              ? [{ ...modalManager.viewingOrder!.payments[0], payment_method: paymentMethod }]
              : modalManager.viewingOrder!.payments,
        })
        setOrderRefreshTrigger((t) => t + 1)
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: queryKeys.orders.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        ])
      } catch (err: any) {
        const errorMsg = err?.message || 'Could not update order status.'
        setOrderUpdateError({
          message: errorMsg,
          onRetry: () => handleUpdateOrderStatus(orderId, newStatus, paymentMethod, notes),
        })
        Alert.alert('Update Failed', errorMsg)
      }
    },
    [modalManager]
  )

  const handleUpdateOrder = useCallback(
    async (
      orderId: string,
      payload: {
        status?: string
        payment_method?: string
        notes?: string
        delivery_address?: string
        region?: string
        seller_id?: string | null
      }
    ) => {
      setOrderUpdateError(null)
      try {
        const updated = await updateOrder(orderId, payload)

        if (modalManager.viewingOrder && modalManager.viewingOrder.id === orderId) {
          modalManager.openReceipt(updated || {
            ...modalManager.viewingOrder,
            notes: payload.notes !== undefined ? payload.notes : modalManager.viewingOrder.notes,
            delivery_address:
              payload.delivery_address !== undefined
                ? payload.delivery_address
                : modalManager.viewingOrder.delivery_address,
            region:
              payload.region !== undefined ? payload.region : modalManager.viewingOrder.region,
            seller_id:
              payload.seller_id !== undefined ? payload.seller_id : modalManager.viewingOrder.seller_id,
          })
        }
        setOrderRefreshTrigger((t) => t + 1)
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: queryKeys.orders.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        ])
      } catch (err: any) {
        const errorMsg = err?.message || 'Could not update order details.'
        setOrderUpdateError({
          message: errorMsg,
          onRetry: () => handleUpdateOrder(orderId, payload),
        })
        Alert.alert('Update Failed', errorMsg)
      }
    },
    [modalManager]
  )

  const handleNewSaleFromReceipt = useCallback(() => {
    modalManager.closeReceipt()
    setActiveTab('pos')
  }, [modalManager])

  const handleNavigate = useCallback(
    (tab: TabType) => {
      if (!canAccessTab(tab)) {
        Alert.alert('Access Restricted', 'You do not have permission to access this module.')
        return
      }
      setActiveTab(tab)
    },
    [canAccessTab]
  )

  const handleSelectCustomerForPOS = useCallback(
    (customer: Customer) => {
      if (customer && cartContext.setCheckoutPreset) {
        cartContext.setCheckoutPreset({
          customerName: customer.name,
          customerPhone: customer.phone,
          deliveryAddress: customer.address || '',
        })
      }
    },
    [cartContext]
  )

  const appContextValue = useMemo(
    () => ({
      onNavigate: noop as (tab: any) => void,
      onOpenScanner: handleOpenScanner,
      onOpenStockIn: modalManager.openStockIn,
      onOpenStockAdjustment: modalManager.openStockAdjustment,
      onOpenPurchaseOrder: modalManager.openPurchaseOrder,
      productsSubTab: productsSubTab,
      setProductsSubTab: setProductsSubTab,
      reportsRouteTarget: reportsRouteTarget,
      onOpenReportsProducts: handleOpenReportsProducts,
      posProductTarget: posProductTarget,
      onOpenProductInPOS: handleOpenProductInPOS,
      onSelectOrder: handleSelectOrder,
      onConvertQuoteToCart: handleConvertQuoteToCart,
      onCheckoutStateChange: setIsCheckoutActive,
      onAuthModalOpen: modalManager.openAuthModal,
      onSelectCustomerForPOS: handleSelectCustomerForPOS,
      cartHook: cartContext,
      offlineQueueHook: offlineQueueContext,
      purchaseOrders: purchaseOrderContext.purchaseOrders,
      addPurchaseOrder: purchaseOrderContext.addPurchaseOrder,
      markPoReceived: purchaseOrderContext.markPoReceived,
      currentUser: currentUser,
      orderRefreshTrigger: orderRefreshTrigger,
    }),
    [
      handleOpenScanner,
      modalManager,
      productsSubTab,
      reportsRouteTarget,
      handleOpenReportsProducts,
      posProductTarget,
      handleOpenProductInPOS,
      handleSelectOrder,
      handleConvertQuoteToCart,
      handleSelectCustomerForPOS,
      cartContext,
      offlineQueueContext,
      purchaseOrderContext,
      currentUser,
      orderRefreshTrigger,
    ]
  )

  const [splashReady, setSplashReady] = useState(false)

  useEffect(() => {
    // Ensure splash is visible for at least 800ms to allow smooth fade & brand impression
    const timer = setTimeout(() => {
      setSplashReady(true)
    }, 800)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!isRestoring && fontsLoaded && splashReady) {
      ExpoSplashScreen.hideAsync().catch(() => {})
    }
  }, [isRestoring, fontsLoaded, splashReady])

  if (isRestoring || !fontsLoaded || !splashReady) {
    return (
      <SafeAreaProvider>
        <SplashScreen
          storeName={branding.store_name}
          logoUrl={branding.logo_url}
        />
      </SafeAreaProvider>
    )
  }

  if (!isAuthenticated || !currentUser) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.safeArea}>
          <StatusBar style="dark" backgroundColor={tokens.colors.background} />
          <LoginScreen />
        </SafeAreaView>
      </SafeAreaProvider>
    )
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" backgroundColor={tokens.colors.background} />

        <View style={styles.root}>
          {Boolean(orderUpdateError) && (
            <View style={styles.orderErrorBanner}>
              <Ionicons name="alert-circle" size={18} color="#DC2626" />
              <Text style={styles.orderErrorText} numberOfLines={2}>
                {orderUpdateError?.message}
              </Text>
              <TouchableOpacity
                style={styles.orderRetryBtn}
                onPress={() => {
                  const retry = orderUpdateError?.onRetry
                  setOrderUpdateError(null)
                  retry?.()
                }}
              >
                <Text style={styles.orderRetryText}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.orderDismissBtn}
                onPress={() => setOrderUpdateError(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>
          )}
          <AppProvider value={appContextValue as any}>
            <NavigationContainer
              onStateChange={(state) => {
                const route = state?.routes[state.index]?.name
                if (route) {
                  setCurrentRoute(route)
                  if (PRIMARY_ROUTE_SET.has(route)) {
                    setLastPrimaryTab(route)
                  }
                }
              }}
            >
              <RootNavigator
                branding={branding}
                pendingCount={offlineQueueContext.pendingCount}
                isSyncing={offlineQueueContext.isSyncing}
                handleSyncOffline={handleSyncOffline}
                handleOpenScanner={handleOpenScanner}
                setAuthModalOpen={modalManager.openAuthModal}
                isCheckoutActive={isCheckoutActive}
                totalItemCount={cartContext.totalItemCount}
                currentRoute={currentRoute}
                lastPrimaryTab={lastPrimaryTab}
                networkStatus={networkStatus}
              />
            </NavigationContainer>
          </AppProvider>

          {/* Global Continuous Barcode Scanner Modal */}
          {Boolean(scannerOpen) && (
            <CameraScannerModal
              visible={scannerOpen}
              onClose={() => {
                clearScanSuggestions()
                setScannerOpen(false)
              }}
              onScanCode={async (code: string) => {
                return await handleScanCode(code)
              }}
              isLoading={scanLoading}
              scannedItems={cartContext.cart.map((item) => ({
                id: item.variantId,
                name: item.productName,
                sku: item.sku,
                quantity: item.quantity,
                priceOrCost: item.unitPrice,
                imageUrl: item.imageUrl,
              }))}
              totalCount={cartContext.totalItemCount}
              totalValue={cartContext.cartTotal}
              onUpdateItemQuantity={(id, delta) => cartContext.updateQuantity(id, delta)}
              onRemoveItem={(id) => cartContext.removeFromCart(id)}
              primaryActionLabel="Go to Register"
              onPrimaryAction={() => {
                clearScanSuggestions()
                setScannerOpen(false)
                cartContext.requestOpenCheckout()
                setActiveTab('pos')
              }}
              feedback={scanFeedback}
              suggestions={scanSuggestions}
              suggestionsQuery={scanSuggestionsQuery}
              onSelectSuggestion={selectScanSuggestion}
              onDismissSuggestions={clearScanSuggestions}
            />
          )}

          {/* Global Stock Intake / Receiving Modal */}
          {Boolean(modalManager.stockInOpen) && (
            <StockInModal
              visible={modalManager.stockInOpen}
              product={modalManager.stockInProduct}
              variant={modalManager.stockInVariant}
              prefillItems={modalManager.stockInPrefillItems}
              onClose={modalManager.closeStockIn}
              pendingPurchaseOrders={purchaseOrderContext.pendingPurchaseOrders}
              onLinkPoReceived={purchaseOrderContext.markPoReceived}
            />
          )}

          {/* Global Inventory Count Adjustment Modal */}
          {Boolean(modalManager.stockAdjOpen) && (
            <StockAdjustmentModal
              visible={modalManager.stockAdjOpen}
              product={modalManager.stockAdjProduct}
              variant={modalManager.stockAdjVariant}
              onClose={modalManager.closeStockAdjustment}
            />
          )}

          {/* Global Purchase Orders Dialog Modal */}
          {Boolean(modalManager.purchaseOrderModalOpen) && (
            <PurchaseOrderModal
              visible={modalManager.purchaseOrderModalOpen}
              onClose={modalManager.closePurchaseOrder}
              purchaseOrders={purchaseOrderContext.purchaseOrders}
              onAddPO={purchaseOrderContext.addPurchaseOrder}
              onMarkPoReceived={purchaseOrderContext.markPoReceived}
              onOpenStockIn={modalManager.openStockIn}
              initialMode={modalManager.poModalConfig.mode || 'list'}
              preSelectedSupplierId={modalManager.poModalConfig.supplierId}
            />
          )}

          {/* Global Auth / Profile Modal */}
          {Boolean(modalManager.authModalOpen) && (
            <AuthModal
              visible={modalManager.authModalOpen}
              currentUser={currentUser}
              onClose={modalManager.closeAuthModal}
              onUpdateProfile={updateProfile}
            />
          )}

          {/* Mandatory First-Login Password Change Modal */}
          {Boolean(currentUser && (currentUser.mustChangePassword || currentUser.must_change_password)) && (
            <ForceChangePasswordModal
              visible={true}
              currentUser={currentUser}
            />
          )}

          {/* Global Variant Picker Modal */}
          {Boolean(pickerOpen) && (
            <VariantPickerModal
              visible={pickerOpen}
              product={pickerProduct}
              variants={pickerVariants}
              onAddMultipleVariants={(items) => {
                if (pickerProduct) {
                  const itemsToAdd = items.map(({ variant, quantity, selectedColor, selectedOptions }) => {
                    const rawPrice =
                      variant.selling_price_override ??
                      variant.selling_price ??
                      variant.product?.selling_price ??
                      pickerProduct.selling_price ??
                      '0'
                    const unitPrice = parseFloat(String(rawPrice)) || 0
                    const availableStock = variant.quantity_on_hand ?? 0
                    const baseAttrs = variant.attribute_values
                      ?.map((av) => `${av.attribute?.name ? av.attribute.name + ': ' : ''}${av.value_name}`)
                      .join(', ')
                    const optionsSummary = selectedOptions
                      ? Object.entries(selectedOptions).map(([k, v]) => `${k}: ${v}`).join(', ')
                      : selectedColor ? `Color: ${selectedColor}` : ''
                    const attrs = [baseAttrs, optionsSummary].filter(Boolean).join(', ')
                    const options = selectedOptions || (selectedColor ? { Color: selectedColor } : undefined)
                    return {
                      variantId: variant.id,
                      sku: variant.sku,
                      productName: pickerProduct.name,
                      quantity,
                      unitPrice,
                      availableStock,
                      imageUrl: pickerProduct.image_url,
                      attributesSummary: attrs || undefined,
                      selectedOptions: options,
                    }
                  })
                  cartContext.addMultipleItemsToCart(itemsToAdd)
                }
                const shouldReopen = consumePickerFromScanner()
                closePicker()
                if (shouldReopen) {
                  setScannerOpen(true)
                } else if (pickerProduct) {
                  setActiveTab('pos')
                }
              }}
              onSelectVariant={(variant) => {
                if (pickerProduct) {
                  cartContext.addVariantToCart(variant, pickerProduct.name)
                }
                const shouldReopen = consumePickerFromScanner()
                closePicker()
                if (shouldReopen) {
                  setScannerOpen(true)
                } else if (pickerProduct) {
                  setActiveTab('pos')
                }
              }}
              onClose={() => {
                const shouldReopen = consumePickerFromScanner()
                closePicker()
                if (shouldReopen) {
                  setScannerOpen(true)
                }
              }}
            />
          )}

          {/* Order Receipt Modal (for viewing historical or recent orders) */}
          {Boolean(modalManager.receiptOpen) && (
            <OrderReceiptModal
              visible={modalManager.receiptOpen}
              order={modalManager.viewingOrder}
              onClose={modalManager.closeReceipt}
              onNewSale={handleNewSaleFromReceipt}
              onNavigateSettings={() => handleNavigate('settings')}
              onUpdateStatus={handleUpdateOrderStatus}
              onUpdateOrder={handleUpdateOrder}
            />
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  root: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  globalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.sm + 4,
    paddingBottom: tokens.spacing.sm + 4,
    backgroundColor: tokens.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.borderSubtle,
  },
  headerLeftGroup: {
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  headerLeft: {
    flexDirection: 'column',
    flexShrink: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    flexShrink: 1,
  },
  backIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImg: {
    width: 32,
    height: 32,
  },
  brandName: {
    fontSize: tokens.typography.headlineMedium.fontSize,
    fontWeight: '700',
    color: tokens.colors.onBackground,
    letterSpacing: -0.5,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  offlineQueueBtn: {
    minHeight: 36,
    paddingHorizontal: tokens.spacing.sm + 2,
    backgroundColor: tokens.colors.badgeWarningBg,
    borderRadius: tokens.borderRadius.pill,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: tokens.colors.statusWarning,
    gap: 4,
  },
  offlineQueueText: {
    color: tokens.colors.statusWarning,
    fontSize: 11,
    fontWeight: '700',
  },
  scannerBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colors.primaryContainer,
    paddingHorizontal: tokens.spacing.md,
    borderRadius: tokens.borderRadius.pill,
    gap: 4,
    ...tokens.shadows.card,
  },
  scannerBtnText: {
    color: tokens.colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  screenContainer: {
    flex: 1,
  },
  orderErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    zIndex: 999,
  },
  orderErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
  },
  orderRetryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  orderRetryText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  orderDismissBtn: {
    padding: 4,
  },
})
