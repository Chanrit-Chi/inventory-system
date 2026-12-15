import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useIsFocused } from '@react-navigation/native'
import { tokens } from '../theme/tokens'
import type { TabType, UserAccount, StaffPerformance } from '../types'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'
import { fetchMyPerformance } from '../api/endpoints'
import { StaffDetailModal } from '../components/StaffDetailModal'

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true)
}

export interface HubScreenProps {
  currentUser: UserAccount
  onSelectTab: (tab: TabType) => void
  onOpenAuth: () => void
  onOpenStockIn?: () => void
  onOpenStockAdjustment?: () => void
  onOpenPurchaseOrder?: (opts?: { mode?: 'list' | 'create'; supplierId?: string }) => void
  onOpenPurchaseOrders?: () => void
}

type IconTone = 'amber' | 'blue' | 'green' | 'neutral'

const TONE_PALETTE: Record<IconTone, { bg: string; fg: string }> = {
  amber: { bg: '#FFF3E0', fg: '#924C00' },
  blue: { bg: '#E0F2FE', fg: '#0369A1' },
  green: { bg: '#E6F4EA', fg: '#15803D' },
  neutral: { bg: '#F2ECE1', fg: '#574335' },
}

interface HubItem {
  id: string
  tab?: TabType
  action?: 'stock-in' | 'stock-adjust' | 'purchase-orders'
  label: string
  subtitle: string
  icon: keyof typeof Ionicons.glyphMap
  tone: IconTone
  badge?: string
  permission?: string
}

interface HubSection {
  key: string
  title: string
  items: HubItem[]
}

const DAILY_SHORTCUTS: HubItem[] = [
  {
    id: 'quotations',
    tab: 'quotations',
    label: 'Quotations',
    subtitle: 'Price estimates',
    icon: 'document-text-outline',
    tone: 'blue',
  },
  {
    id: 'invoices',
    tab: 'invoices',
    label: 'Invoices',
    subtitle: 'Billing & due',
    icon: 'receipt-outline',
    tone: 'green',
  },
  {
    id: 'expenses',
    tab: 'expenses',
    label: 'Expenses',
    subtitle: 'Daily costs',
    icon: 'wallet-outline',
    tone: 'amber',
  },
  {
    id: 'daily-settlements',
    tab: 'daily-settlements',
    label: 'Settlements',
    subtitle: 'End-of-day cash',
    icon: 'checkmark-done-circle-outline',
    tone: 'green',
  },
]

const LIST_SECTIONS: HubSection[] = [
  {
    key: 'operations',
    title: 'Operations & Inventory',
    items: [
      {
        id: 'stock-in',
        action: 'stock-in',
        label: 'Stock In',
        subtitle: 'Receive incoming stock',
        icon: 'arrow-down-circle-outline',
        tone: 'green',
        permission: 'inventory:restock',
      },
      {
        id: 'stock-adjust',
        action: 'stock-adjust',
        label: 'Adjust Stock',
        subtitle: 'Audit counts & damage',
        icon: 'options-outline',
        tone: 'amber',
        permission: 'inventory:adjust',
      },
      {
        id: 'purchase-orders',
        action: 'purchase-orders',
        label: 'Purchase Orders',
        subtitle: 'Track & receive vendor POs',
        icon: 'document-attach-outline',
        tone: 'blue',
        permission: 'purchase-orders:create',
      },
      {
        id: 'suppliers',
        tab: 'suppliers',
        label: 'Suppliers & Vendors',
        subtitle: 'Vendor directory & restock',
        icon: 'briefcase-outline',
        tone: 'amber',
      },
      {
        id: 'price-calculator',
        tab: 'price-calculator',
        label: 'Price Calculator',
        subtitle: 'CNY import pricing & saved history',
        icon: 'calculator-outline',
        tone: 'amber',
      },
    ],
  },
  {
    key: 'customers-reports',
    title: 'Customers & Reports',
    items: [
      {
        id: 'customers',
        tab: 'customers',
        label: 'Customers',
        subtitle: 'CRM profiles & loyalty',
        icon: 'people-outline',
        tone: 'blue',
      },
      {
        id: 'reports',
        tab: 'reports',
        label: 'Reports & Analytics',
        subtitle: 'Sales, profit & KPIs',
        icon: 'bar-chart-outline',
        tone: 'blue',
      },
    ],
  },
  {
    key: 'team-payroll',
    title: 'Team & Payroll',
    items: [
      {
        id: 'admin',
        tab: 'admin',
        label: 'Staff & Permissions',
        subtitle: 'Staff accounts & access',
        icon: 'shield-checkmark-outline',
        tone: 'amber',
      },
      {
        id: 'payroll',
        tab: 'payroll',
        label: 'Staff Payroll',
        subtitle: 'Salaries, commissions & reserves',
        icon: 'cash-outline',
        tone: 'green',
      },
    ],
  },
]

const STORE_SETUP_ITEMS: HubItem[] = [
  {
    id: 'categories',
    tab: 'categories',
    label: 'Categories & Attributes',
    subtitle: 'Product taxonomy & variants',
    icon: 'pricetags-outline',
    tone: 'neutral',
  },
  {
    id: 'sales-channels',
    tab: 'sales-channels',
    label: 'Sales Channels',
    subtitle: 'In-store, Facebook & online',
    icon: 'share-social-outline',
    tone: 'neutral',
  },
  {
    id: 'bank-accounts',
    tab: 'bank-accounts',
    label: 'Bank & QR Accounts',
    subtitle: 'ABA, ACLEDA & payment QR',
    icon: 'business-outline',
    tone: 'neutral',
  },
  {
    id: 'delivery-companies',
    tab: 'delivery-companies',
    label: 'Delivery Companies',
    subtitle: 'Courier partners & fees',
    icon: 'car-outline',
    tone: 'neutral',
  },
  {
    id: 'delivery-zones',
    tab: 'delivery-zones',
    label: 'Delivery Zones',
    subtitle: 'Shipping areas & rates',
    icon: 'map-outline',
    tone: 'neutral',
  },
  {
    id: 'roles',
    tab: 'roles',
    label: 'Role Permissions',
    subtitle: 'Role access matrix',
    icon: 'key-outline',
    tone: 'neutral',
    badge: 'Super Admin',
  },
]

const SETTINGS_ITEM: HubItem = {
  id: 'settings',
  tab: 'settings',
  label: 'App Settings',
  subtitle: 'Printers, branding & diagnostics',
  icon: 'settings-outline',
  tone: 'neutral',
}

export const HubScreen: React.FC<HubScreenProps> = ({
  currentUser,
  onSelectTab,
  onOpenAuth,
  onOpenStockIn,
  onOpenStockAdjustment,
  onOpenPurchaseOrder,
  onOpenPurchaseOrders,
}) => {
  const { logout } = useAuth()
  const isFocused = useIsFocused()
  const { can, canAccessTab } = usePermissions()
  const [loggingOut, setLoggingOut] = useState(false)
  const [myPerfData, setMyPerfData] = useState<StaffPerformance | null>(null)
  const [perfModalVisible, setPerfModalVisible] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [setupExpanded, setSetupExpanded] = useState(false)

  const loadPersonalPerf = useCallback(async () => {
    try {
      const res = await fetchMyPerformance({ period: 'today' })
      if (res && res.data) {
        setMyPerfData(res.data)
      }
    } catch {
      // Graceful fallback
    }
  }, [])

  useEffect(() => {
    if (isFocused) {
      loadPersonalPerf()
    }
  }, [isFocused, loadPersonalPerf])

  const isItemVisible = useCallback(
    (item: HubItem): boolean => {
      if (item.action === 'stock-in') return can('inventory:restock')
      if (item.action === 'stock-adjust') return can('inventory:adjust')
      if (item.action === 'purchase-orders') {
        return (
          can('purchase-orders:create') ||
          can('purchase-orders:*') ||
          can('suppliers:view') ||
          can('suppliers:manage')
        )
      }
      if (item.permission) return can(item.permission)
      if (item.tab) return canAccessTab(item.tab)
      return true
    },
    [can, canAccessTab]
  )

  const handlePressItem = useCallback(
    (item: HubItem) => {
      if (item.action === 'stock-in') {
        onOpenStockIn?.()
      } else if (item.action === 'stock-adjust') {
        onOpenStockAdjustment?.()
      } else if (item.action === 'purchase-orders') {
        if (onOpenPurchaseOrder) {
          onOpenPurchaseOrder({ mode: 'list' })
        } else {
          onOpenPurchaseOrders?.()
        }
      } else if (item.tab) {
        onSelectTab(item.tab)
      }
    },
    [onOpenStockIn, onOpenStockAdjustment, onOpenPurchaseOrder, onOpenPurchaseOrders, onSelectTab]
  )

  const visibleShortcuts = useMemo(
    () => DAILY_SHORTCUTS.filter(isItemVisible),
    [isItemVisible]
  )

  const visibleListSections = useMemo(
    () =>
      LIST_SECTIONS.map((sec) => ({
        ...sec,
        items: sec.items.filter(isItemVisible),
      })).filter((sec) => sec.items.length > 0),
    [isItemVisible]
  )

  const visibleSetupItems = useMemo(
    () => STORE_SETUP_ITEMS.filter(isItemVisible),
    [isItemVisible]
  )

  const showSettingsItem = useMemo(
    () => isItemVisible(SETTINGS_ITEM),
    [isItemVisible]
  )

  const allPermittedItems = useMemo(() => {
    const combined: HubItem[] = [
      ...visibleShortcuts,
      ...visibleListSections.flatMap((s) => s.items),
      ...visibleSetupItems,
    ]
    if (showSettingsItem) {
      combined.push(SETTINGS_ITEM)
    }
    return combined
  }, [visibleShortcuts, visibleListSections, visibleSetupItems, showSettingsItem])

  const showSearchBar = allPermittedItems.length >= 8

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return allPermittedItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    )
  }, [searchQuery, allPermittedItems])

  const handleToggleSetup = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    setSetupExpanded((prev) => !prev)
  }

  const handleLogout = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of your account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            setLoggingOut(true)
            try {
              await logout()
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Logout failed'
              Alert.alert('Logout Error', msg)
            } finally {
              setLoggingOut(false)
            }
          },
        },
      ]
    )
  }

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'SUPER_ADMIN':
        return { bg: '#EDE9FE', text: '#5B21B6' }
      case 'ADMIN':
        return { bg: '#E0F2FE', text: '#0369A1' }
      case 'MANAGER':
        return { bg: '#FEF3C7', text: '#B45309' }
      default:
        return { bg: '#E6F4EA', text: '#15803D' }
    }
  }

  const roleBadge = getRoleBadgeColor(currentUser.role)
  const todaySales = myPerfData
    ? Number(myPerfData.summary?.total_revenue ?? myPerfData.total_revenue ?? 0)
    : null
  const todayComm = myPerfData
    ? Number(myPerfData.summary?.total_incentive ?? myPerfData.total_incentive ?? 0)
    : null

  const renderListRow = (item: HubItem, isLast: boolean) => {
    const palette = TONE_PALETTE[item.tone]
    return (
      <TouchableOpacity
        key={item.id}
        testID={`hub-row-${item.id}`}
        style={[styles.listRow, !isLast && styles.listRowBorder]}
        onPress={() => handlePressItem(item)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${item.label}. ${item.subtitle}`}
      >
        <View style={[styles.rowIconBox, { backgroundColor: palette.bg }]}>
          <Ionicons name={item.icon} size={19} color={palette.fg} />
        </View>
        <View style={styles.rowTextWrap}>
          <View style={styles.rowTitleLine}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {item.label}
            </Text>
            {Boolean(item.badge) && (
              <View style={styles.rowBadgePill}>
                <Text style={styles.rowBadgeText}>{item.badge}</Text>
              </View>
            )}
          </View>
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {item.subtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={tokens.colors.secondaryFixedDim} />
      </TouchableOpacity>
    )
  }

  const isSearching = showSearchBar && searchQuery.trim().length > 0

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>More</Text>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Compact Profile + Inline Performance Card */}
        <View style={styles.profileCard}>
          <TouchableOpacity
            style={styles.profileTopRow}
            onPress={onOpenAuth}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Account profile for ${currentUser.name}`}
          >
            <View style={styles.userInfo}>
              <View style={styles.userAvatar}>
                <Text style={styles.userInitials}>
                  {currentUser.name.substring(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={styles.userDetails}>
                <Text style={styles.userName} numberOfLines={1}>
                  {currentUser.name}
                </Text>
                <View style={[styles.roleBadge, { backgroundColor: roleBadge.bg }]}>
                  <Ionicons
                    name="shield-checkmark"
                    size={11}
                    color={roleBadge.text}
                    style={styles.roleIcon}
                  />
                  <Text style={[styles.roleText, { color: roleBadge.text }]}>
                    {currentUser.role.replace('_', ' ')}
                  </Text>
                </View>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={tokens.colors.secondaryFixedDim} />
          </TouchableOpacity>

          <View style={styles.profileDivider} />

          <TouchableOpacity
            style={styles.perfStripRow}
            onPress={() => setPerfModalVisible(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="View my performance and earnings"
          >
            <View style={styles.perfLeft}>
              <View style={[styles.perfIconPill, { backgroundColor: TONE_PALETTE.amber.bg }]}>
                <Ionicons name="stats-chart-outline" size={15} color={TONE_PALETTE.amber.fg} />
              </View>
              <Text style={styles.perfLabel}>My Performance</Text>
            </View>
            <View style={styles.perfRight}>
              <Text style={styles.perfSummaryText} numberOfLines={1}>
                {todaySales !== null && todayComm !== null
                  ? `$${todaySales.toFixed(0)} sales · $${todayComm.toFixed(2)} comm`
                  : 'View earnings'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={tokens.colors.secondaryFixedDim} />
            </View>
          </TouchableOpacity>
        </View>

        {/* Conditional Quick Search Bar */}
        {showSearchBar && (
          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={18} color={tokens.colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search tools & settings..."
              placeholderTextColor={tokens.colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              autoCorrect={false}
              clearButtonMode="never"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={18} color={tokens.colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        )}

        {isSearching ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Search Results</Text>
            <View style={styles.groupCard}>
              {searchResults.length > 0 ? (
                searchResults.map((item, idx) =>
                  renderListRow(item, idx === searchResults.length - 1)
                )
              ) : (
                <View style={styles.emptySearchState}>
                  <Ionicons name="search-outline" size={22} color={tokens.colors.textMuted} />
                  <Text style={styles.emptySearchText}>No matching tools found</Text>
                </View>
              )}
            </View>
          </View>
        ) : (
          <>
            {/* Compact 2x2 Daily Shortcuts */}
            {visibleShortcuts.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Daily Shortcuts</Text>
                <View style={styles.shortcutGrid}>
                  {visibleShortcuts.map((item) => {
                    const palette = TONE_PALETTE[item.tone]
                    return (
                      <TouchableOpacity
                        key={item.id}
                        testID={`hub-shortcut-${item.id}`}
                        style={styles.shortcutCard}
                        onPress={() => handlePressItem(item)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.label}. ${item.subtitle}`}
                      >
                        <View style={[styles.rowIconBox, { backgroundColor: palette.bg }]}>
                          <Ionicons name={item.icon} size={19} color={palette.fg} />
                        </View>
                        <View style={styles.shortcutTextWrap}>
                          <Text style={styles.shortcutLabel} numberOfLines={1}>
                            {item.label}
                          </Text>
                          <Text style={styles.shortcutSubtitle} numberOfLines={1}>
                            {item.subtitle}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              </View>
            )}

            {/* Grouped List Sections */}
            {visibleListSections.map((section) => (
              <View key={section.key} style={styles.section}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <View style={styles.groupCard}>
                  {section.items.map((item, idx) =>
                    renderListRow(item, idx === section.items.length - 1)
                  )}
                </View>
              </View>
            ))}

            {/* Store Setup (Collapsible when > 2 items, flat rows when 1-2 items) */}
            {visibleSetupItems.length > 2 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Configuration</Text>
                <View style={styles.groupCard}>
                  <TouchableOpacity
                    testID="hub-store-setup-toggle"
                    style={[styles.listRow, setupExpanded && styles.listRowBorder]}
                    onPress={handleToggleSetup}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: setupExpanded }}
                    accessibilityLabel={`Store Setup. ${visibleSetupItems.length} configuration tools`}
                  >
                    <View
                      style={[
                        styles.rowIconBox,
                        { backgroundColor: TONE_PALETTE.neutral.bg },
                      ]}
                    >
                      <Ionicons
                        name="construct-outline"
                        size={19}
                        color={TONE_PALETTE.neutral.fg}
                      />
                    </View>
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.rowTitle}>Store Setup</Text>
                      <Text style={styles.rowSubtitle}>
                        {visibleSetupItems.length} configuration tools
                      </Text>
                    </View>
                    <Ionicons
                      name={setupExpanded ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={tokens.colors.secondary}
                    />
                  </TouchableOpacity>

                  {setupExpanded &&
                    visibleSetupItems.map((item, idx) =>
                      renderListRow(item, idx === visibleSetupItems.length - 1)
                    )}
                </View>
              </View>
            ) : visibleSetupItems.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Store Setup</Text>
                <View style={styles.groupCard}>
                  {visibleSetupItems.map((item, idx) =>
                    renderListRow(item, idx === visibleSetupItems.length - 1)
                  )}
                </View>
              </View>
            ) : null}

            {/* App Settings (Always 1-tap row when permitted) */}
            {showSettingsItem && (
              <View style={styles.section}>
                <View style={styles.groupCard}>
                  {renderListRow(SETTINGS_ITEM, true)}
                </View>
              </View>
            )}
          </>
        )}

        {/* Session / Logout Section */}
        <View style={styles.logoutSection}>
          <TouchableOpacity
            testID="btn-hub-logout"
            style={styles.logoutButton}
            onPress={handleLogout}
            disabled={loggingOut}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
          >
            {loggingOut ? (
              <ActivityIndicator size="small" color={tokens.colors.actionDestructive} />
            ) : (
              <>
                <Ionicons name="log-out-outline" size={18} color={tokens.colors.actionDestructive} />
                <Text style={styles.logoutButtonText}>Sign Out</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Staff Personal Performance & Incentives Sheet */}
      <StaffDetailModal
        visible={perfModalVisible}
        user={currentUser}
        onClose={() => setPerfModalVisible(false)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  header: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.sm,
    paddingBottom: tokens.spacing.xs,
    backgroundColor: tokens.colors.background,
  },
  headerTitle: {
    fontFamily: tokens.fonts.extraBold,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.lg,
  },
  profileCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.lg,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    marginBottom: tokens.spacing.md,
    ...tokens.shadows.card,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: 12,
    minHeight: 64,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: tokens.spacing.sm,
  },
  userAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: tokens.colors.primaryContainer,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  userInitials: {
    fontFamily: tokens.fonts.bold,
    fontSize: 16,
    fontWeight: '700',
    color: tokens.colors.onPrimary,
  },
  userDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  userName: {
    fontFamily: tokens.fonts.bold,
    fontSize: 15,
    fontWeight: '700',
    color: tokens.colors.onSurface,
    marginBottom: 4,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  roleIcon: {
    marginRight: 4,
  },
  roleText: {
    fontFamily: tokens.fonts.bold,
    fontSize: 10,
    fontWeight: '700',
  },
  profileDivider: {
    height: 1,
    backgroundColor: tokens.colors.borderSubtle,
    marginHorizontal: tokens.spacing.md,
  },
  perfStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: 10,
  },
  perfLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  perfIconPill: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perfLabel: {
    fontFamily: tokens.fonts.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: tokens.colors.onSurface,
  },
  perfRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    marginLeft: tokens.spacing.sm,
  },
  perfSummaryText: {
    fontFamily: tokens.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: tokens.colors.textSecondary,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: tokens.borderRadius.md,
    paddingHorizontal: 12,
    minHeight: 44,
    marginBottom: tokens.spacing.md,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: tokens.fonts.regular,
    fontSize: 14,
    color: tokens.colors.onSurface,
    paddingVertical: 8,
  },
  section: {
    marginBottom: tokens.spacing.md,
  },
  sectionTitle: {
    ...tokens.typography.labelCaps,
    fontSize: 11,
    color: tokens.colors.secondary,
    marginBottom: 8,
    marginLeft: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  shortcutCard: {
    width: '48.4%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    padding: 12,
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.md,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    gap: 10,
  },
  shortcutTextWrap: {
    flex: 1,
  },
  shortcutLabel: {
    fontFamily: tokens.fonts.bold,
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onSurface,
    marginBottom: 1,
  },
  shortcutSubtitle: {
    fontFamily: tokens.fonts.regular,
    fontSize: 11,
    color: tokens.colors.textSecondary,
  },
  groupCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.md,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
  },
  listRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.borderSubtle,
  },
  rowIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowTitle: {
    fontFamily: tokens.fonts.semiBold,
    fontSize: 14,
    fontWeight: '600',
    color: tokens.colors.onSurface,
    flexShrink: 1,
  },
  rowBadgePill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  rowBadgeText: {
    fontFamily: tokens.fonts.bold,
    fontSize: 10,
    fontWeight: '700',
    color: '#5B21B6',
  },
  rowSubtitle: {
    fontFamily: tokens.fonts.regular,
    fontSize: 12,
    color: tokens.colors.textSecondary,
    marginTop: 1,
  },
  emptySearchState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.lg,
    gap: 6,
  },
  emptySearchText: {
    fontFamily: tokens.fonts.medium,
    fontSize: 13,
    color: tokens.colors.textSecondary,
  },
  logoutSection: {
    marginTop: tokens.spacing.xs,
    marginBottom: tokens.spacing.md,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colors.actionDestructiveBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    minHeight: 48,
    borderRadius: tokens.borderRadius.md,
    gap: 8,
  },
  logoutButtonText: {
    fontFamily: tokens.fonts.bold,
    color: tokens.colors.actionDestructive,
    fontSize: 14,
    fontWeight: '700',
  },
  bottomSpacer: {
    height: 24,
  },
})

export default HubScreen
