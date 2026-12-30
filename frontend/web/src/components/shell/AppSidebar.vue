<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import {
  CreditCard,
  Receipt,
  Package,
  FolderTree,
  ChevronDown,
  SlidersHorizontal,
  ArrowDownToLine,
  Truck,
  MapPin,
  Users,
  FileText,
  DollarSign,
  Building2,
  Coins,
  Radio,
  TrendingUp,
  ScrollText,
  UserCheck,
  Shield,
  KeyRound,
  Settings,
  LayoutDashboard,
  Boxes,
  FileSpreadsheet,
  LogOut,
  ShieldCheck,
  Upload,
  X,
  Search,
} from 'lucide-vue-next'

import { usePermissions } from '@/composables/usePermissions'

export interface NavItem {
  to: string
  label: string
  icon: any
  badge?: string
  badgeVariant?: 'primary' | 'orange' | 'success' | 'warning' | 'info'
  highlight?: boolean
  roles?: ('SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'SELLER')[]
  permission?: string
}

export interface NavGroup {
  id: string
  title: string
  items: NavItem[]
}

export interface StoreBranding {
  store_name: string
  tagline?: string
  logo_url?: string | null
}

const props = withDefaults(
  defineProps<{
    collapsed: boolean
    branding?: StoreBranding
  }>(),
  {
    collapsed: false,
    branding: () => ({
      store_name: 'KC Shop',
      tagline: 'High-Velocity POS & ERP Platform',
      logo_url: '/logo.png',
    }),
  }
)

const emit = defineEmits<{
  (e: 'logout'): void
  (e: 'close'): void
  (e: 'open-search'): void
}>()

function handleNavClick() {
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    emit('close')
  }
}

const route = useRoute()
const authStore = useAuthStore()
const { can } = usePermissions()

// Navigation Groups — calm Daily Ops + collapsible Administration & Settings
const navGroups: NavGroup[] = [
  {
    id: 'pos-sales',
    title: 'Daily Ops',
    items: [
      {
        to: '/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        permission: 'reports:view',
      },
      {
        to: '/pos',
        label: 'POS Terminal',
        icon: CreditCard,
        highlight: true,
        permission: 'pos:checkout',
      },
      {
        to: '/orders',
        label: 'Orders',
        icon: Receipt,
        permission: 'transactions:view',
      },
      {
        to: '/daily-settlements',
        label: 'Shift Settlements',
        icon: ShieldCheck,
        permission: 'settlements:view',
      },
    ],
  },
  {
    id: 'catalog-matrix',
    title: 'Catalog & Matrix',
    items: [
      {
        to: '/products',
        label: 'Products',
        icon: Package,
        permission: 'products:read',
      },
      {
        to: '/categories',
        label: 'Categories',
        icon: FolderTree,
        permission: 'categories:manage',
      },
      {
        to: '/attributes',
        label: 'Attributes',
        icon: SlidersHorizontal,
        permission: 'attributes:manage',
      },
    ],
  },
  {
    id: 'operations-stock',
    title: 'Operations & Inventory',
    items: [
      {
        to: '/inventory',
        label: 'Inventory Ledger',
        icon: Boxes,
        badge: 'Stock',
        badgeVariant: 'warning',
        permission: 'inventory:adjust',
      },
      {
        to: '/purchase-orders',
        label: 'Purchase Orders',
        icon: FileText,
        badge: 'PO',
        badgeVariant: 'info',
        permission: 'purchase-orders:create',
      },
      {
        to: '/restock',
        label: 'Restock Intake',
        icon: ArrowDownToLine,
        permission: 'inventory:restock',
      },
      {
        to: '/import',
        label: 'Import Data',
        icon: Upload,
        badge: 'XLSX',
        badgeVariant: 'info',
        permission: 'products:create',
      },
      {
        to: '/suppliers',
        label: 'Suppliers & Vendors',
        icon: Truck,
        permission: 'suppliers:view',
      },
      {
        to: '/delivery-settings',
        label: 'Delivery & Shipping',
        icon: MapPin,
        permission: 'delivery:view',
      },
    ],
  },
  {
    id: 'financials-crm',
    title: 'Financials & CRM',
    items: [
      {
        to: '/customers',
        label: 'Customer Loyalty',
        icon: Users,
        permission: 'customers:view',
      },
      {
        to: '/quotations',
        label: 'Quotations',
        icon: FileText,
        permission: 'quotations:create',
      },
      {
        to: '/invoices',
        label: 'Tax Invoices',
        icon: FileSpreadsheet,
        permission: 'invoices:view',
      },
      {
        to: '/expenses',
        label: 'Expenses & Costs',
        icon: DollarSign,
        permission: 'expenses:view',
      },
      {
        to: '/bank-accounts',
        label: 'Bank Accounts',
        icon: Building2,
        permission: 'payment-methods:view',
      },
      {
        to: '/payroll',
        label: 'Staff Payroll',
        icon: Coins,
        permission: 'payroll:view',
      },
      {
        to: '/sales-channels',
        label: 'Sales Channels',
        icon: Radio,
        permission: 'channels:view',
      },
    ],
  },
  {
    id: 'admin-analytics',
    title: 'Settings & Admin',
    items: [
      {
        to: '/reports',
        label: 'Reports & Analytics',
        icon: TrendingUp,
        permission: 'reports:view',
      },
      {
        to: '/audit-logs',
        label: 'Security Audit Logs',
        icon: ScrollText,
        permission: 'audit:view',
      },
      {
        to: '/settings',
        label: 'Store Settings',
        icon: Settings,
        permission: 'settings:*',
      },
      {
        to: '/users',
        label: 'Admin Users',
        icon: UserCheck,
        permission: 'users:view',
      },
      {
        to: '/roles',
        label: 'Roles Management',
        icon: Shield,
        permission: 'roles:manage',
      },
      {
        to: '/permissions',
        label: 'Permissions Matrix',
        icon: KeyRound,
        permission: 'roles:manage',
      },
    ],
  },
]

// Determine role and capability visibility
const userRole = computed(() => authStore.user?.role ?? 'SELLER')

const visibleNavGroups = computed(() => {
  if (!authStore.user || userRole.value === 'SUPER_ADMIN') {
    return navGroups
  }

  return navGroups
    .map(group => {
      return {
        ...group,
        items: group.items.filter(item => {
          if (item.permission && !can(item.permission)) {
            return false
          }
          if (item.roles && !item.roles.includes(userRole.value as any)) {
            return false
          }
          return true
        }),
      }
    })
    .filter(group => group.items.length > 0)
})

const homeRoute = computed(() => (can('reports:view') ? '/dashboard' : '/pos'))

// Route active matching helper
function isRouteActive(targetPath: string): boolean {
  if (targetPath === '/dashboard') {
    return route.path === '/dashboard' || (route.path === '/' && can('reports:view'))
  }
  if (targetPath === '/products') {
    return route.path === '/products' || (route.path.startsWith('/products/') && !route.path.startsWith('/products/create'))
  }
  if (targetPath === '/pos') {
    return route.path.startsWith('/pos') || (route.path === '/' && !can('reports:view'))
  }
  return route.path === targetPath || route.path.startsWith(`${targetPath}/`)
}

// User Initials
const userInitials = computed(() => {
  if (!authStore.user?.name) return 'OP'
  const parts = authStore.user.name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return authStore.user.name.slice(0, 2).toUpperCase()
})

function formatRole(role: string) {
  const map: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: 'Administrator',
    MANAGER: 'Manager',
    SELLER: 'Cashier / Seller',
  }
  return map[role] || role
}

const adminGroupExpanded = ref(false)

watch(
  () => route.path,
  (path) => {
    const adminGroup = navGroups.find((g) => g.id === 'admin-analytics')
    if (adminGroup?.items.some((it) => path === it.to || path.startsWith(`${it.to}/`))) {
      adminGroupExpanded.value = true
    }
  },
  { immediate: true }
)

function isGroupExpanded(groupId: string): boolean {
  if (props.collapsed || groupId !== 'admin-analytics') return true
  return adminGroupExpanded.value
}

function toggleGroup(groupId: string) {
  if (groupId === 'admin-analytics') {
    adminGroupExpanded.value = !adminGroupExpanded.value
  }
}

function handleLogout() {
  emit('logout')
}
</script>

<template>
  <aside
    class="app-sidebar"
    :class="{ 'app-sidebar--collapsed': collapsed }"
    aria-label="Main Navigation"
  >
    <!-- Brand Header -->
    <div class="sidebar-brand-container">
      <RouterLink :to="homeRoute" class="sidebar-brand-link" :title="branding.store_name" @click="handleNavClick">
        <div class="sidebar-brand-logo-wrap">
          <img
            :src="branding.logo_url || '/logo.png'"
            alt="KC Shop Logo"
            class="sidebar-brand-logo-img"
            @error="(e: any) => { e.target.style.display = 'none' }"
          />
        </div>
        <div v-if="!collapsed" class="sidebar-brand-text">
          <span class="sidebar-brand-name">{{ branding.store_name || 'KC Shop' }}</span>
          <span class="sidebar-brand-tagline">{{ branding.tagline || 'Retail Suite' }}</span>
        </div>
      </RouterLink>

      <!-- Dedicated Mobile Close Button -->
      <button
        v-if="!collapsed"
        type="button"
        class="sidebar-mobile-close-btn"
        title="Close Navigation Menu"
        @click="emit('close')"
      >
        <X :size="18" />
      </button>
    </div>

    <!-- Inline Command Search Pill (Linear / Attio Pattern) -->
    <div v-if="!collapsed" class="px-3 pb-2.5">
      <button
        type="button"
        class="w-full h-8 px-2.5 rounded-lg bg-card border border-border/90 hover:border-border-strong text-muted-foreground hover:text-foreground flex items-center justify-between text-xs transition-colors cursor-pointer shadow-[0_1px_2px_rgba(15,23,22,0.03)]"
        @click="emit('open-search')"
      >
        <span class="flex items-center gap-2">
          <Search :size="13" class="opacity-75" />
          <span>Search…</span>
        </span>
        <kbd class="font-mono text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground leading-none">⌘K</kbd>
      </button>
    </div>
    <div v-else class="px-2 pb-2 flex justify-center">
      <button
        type="button"
        class="w-9 h-9 rounded-lg bg-card border border-border hover:border-border-strong text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
        title="Quick Search (⌘K)"
        @click="emit('open-search')"
      >
        <Search :size="15" />
      </button>
    </div>

    <!-- Navigation Scroll Container -->
    <nav class="sidebar-nav-scroll">
      <div v-for="group in visibleNavGroups" :key="group.id" class="sidebar-nav-group">
        <!-- Group Header in Expanded Mode -->
        <button
          v-if="!collapsed && group.id === 'admin-analytics'"
          type="button"
          class="sidebar-group-header w-full flex items-center justify-between cursor-pointer hover:text-foreground transition-colors bg-transparent border-0"
          @click="toggleGroup(group.id)"
        >
          <span>{{ group.title }}</span>
          <ChevronDown
            :size="13"
            class="transition-transform duration-150"
            :class="{ 'rotate-180': adminGroupExpanded }"
          />
        </button>
        <div v-else-if="!collapsed" class="sidebar-group-header">
          <span>{{ group.title }}</span>
        </div>
        <!-- Divider in Collapsed Mode -->
        <div v-else class="sidebar-group-divider" :title="group.title"></div>

        <!-- Nav Items -->
        <div v-show="isGroupExpanded(group.id)" class="sidebar-group-items">
          <RouterLink
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            class="sidebar-nav-link"
            :class="{
              'sidebar-nav-link--active': isRouteActive(item.to),
              'sidebar-nav-link--highlight': item.highlight && !isRouteActive(item.to),
            }"
            :title="collapsed ? `${item.label} (${group.title})` : undefined"
            @click="handleNavClick"
          >
            <!-- Nav Icon -->
            <span class="sidebar-nav-icon-wrap">
              <component :is="item.icon" :size="17" class="sidebar-nav-icon" />
            </span>

            <!-- Nav Label (Expanded) -->
            <span v-if="!collapsed" class="sidebar-nav-label">{{ item.label }}</span>

            <!-- Nav Badge (Expanded) -->
            <span
              v-if="false && !collapsed && item.badge"
              class="sidebar-nav-badge"
              :class="`sidebar-nav-badge--${item.badgeVariant || 'primary'}`"
            >
              {{ item.badge }}
            </span>

            <!-- Active Indicator Pill -->
            <span v-if="isRouteActive(item.to)" class="sidebar-active-indicator"></span>

            <!-- Floating Tooltip for Collapsed Mode -->
            <div v-if="collapsed" class="sidebar-collapsed-tooltip">
              <span class="tooltip-title">{{ item.label }}</span>
              <span class="tooltip-group">{{ group.title }}</span>
            </div>
          </RouterLink>
        </div>
      </div>
    </nav>

    <!-- Sidebar Bottom User Profile & Actions -->
    <div class="sidebar-footer">
      <div class="sidebar-user-card" :class="{ 'sidebar-user-card--collapsed': collapsed }">
        <div class="sidebar-user-avatar" :title="`${authStore.user?.name || 'Guest User'} (${formatRole(authStore.user?.role || 'SELLER')})`">
          <span>{{ userInitials }}</span>
          <span class="sidebar-user-status-dot"></span>
        </div>

        <div v-if="!collapsed" class="sidebar-user-info">
          <span class="sidebar-user-name">{{ authStore.user?.name || 'Cashier / Admin' }}</span>
          <span class="sidebar-user-role">{{ formatRole(authStore.user?.role || 'SELLER') }}</span>
        </div>

        <button
          v-if="!collapsed"
          type="button"
          class="sidebar-logout-btn"
          title="Sign out of KC Shop"
          @click="handleLogout"
        >
          <LogOut :size="15" />
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.app-sidebar {
  width: 232px;
  background-color: #ECEFED;
  border-right: none;
  display: flex;
  flex-direction: column;
  position: fixed;
  inset-block: 0;
  left: 0;
  z-index: 40;
  transition: width 200ms cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: none;
}

:global(.dark) .app-sidebar {
  background-color: #080B0A;
}

.app-sidebar--collapsed {
  width: 68px;
}

@media (max-width: 1023px) {
  .app-sidebar {
    background-color: var(--color-card, #FFFFFF);
    border-right: 1px solid var(--color-border, #E2E8E7);
    box-shadow: 4px 0 24px rgba(15, 23, 22, 0.14);
  }
}

/* Brand Header */
.sidebar-brand-container {
  height: 54px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: none;
  background: transparent;
  flex-shrink: 0;
}

.app-sidebar--collapsed .sidebar-brand-container {
  padding: 0;
  justify-content: center;
}

.app-sidebar--collapsed .sidebar-brand-link {
  justify-content: center;
  flex: none;
}

.sidebar-brand-link {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: inherit;
  min-width: 0;
  flex: 1;
}

.sidebar-brand-logo-wrap {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: none;
  overflow: hidden;
}

.sidebar-brand-logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.sidebar-brand-text {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  white-space: nowrap;
}

.sidebar-brand-name {
  font-family: var(--font-display, 'Poppins', sans-serif);
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.01em;
  color: var(--color-foreground, #1A1C1C);
  line-height: 1.2;
}

.sidebar-brand-tagline {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-muted-foreground, #6B6358);
}

/* Nav Scroll Area */
.sidebar-nav-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sidebar-nav-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar-group-header {
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--color-muted-foreground, #4B5D5A);
  padding: 4px 10px;
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-group-divider {
  height: 1px;
  background-color: var(--color-border, #E2E8E7);
  margin: 6px 8px;
}

.sidebar-group-items {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

/* Nav Link — Flat Linear/Attio Pill Style */
.sidebar-nav-link {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 32px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  color: var(--color-secondary-foreground, #2D3C3A);
  text-decoration: none;
  font-weight: 500;
  font-size: 13px;
  transition: background-color 120ms ease, color 120ms ease;
  position: relative;
  white-space: nowrap;
}

.sidebar-nav-link:hover {
  background-color: rgba(15, 23, 22, 0.045);
  color: var(--color-foreground, #0F1716);
}

:global(.dark) .sidebar-nav-link:hover {
  background-color: rgba(255, 255, 255, 0.055);
}

.sidebar-nav-link--highlight {
  color: var(--color-primary, #0F766E);
  font-weight: 600;
}

.sidebar-nav-link--active {
  background-color: var(--color-card, #FFFFFF);
  border-color: var(--color-border, #E2E8E7);
  color: var(--color-foreground, #0F1716);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 22, 0.05);
}

.sidebar-nav-link--active .sidebar-nav-icon-wrap {
  color: var(--color-primary, #0F766E);
}

.sidebar-nav-link--active:hover {
  background-color: var(--color-card, #FFFFFF);
}

.sidebar-active-indicator {
  display: none;
}

.sidebar-nav-icon-wrap {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: inherit;
}

.sidebar-nav-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-nav-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 9999px;
  white-space: nowrap;
  letter-spacing: 0.02em;
}

.sidebar-nav-badge--primary {
  background-color: var(--color-cta-muted, #FFF3E0);
  color: var(--color-primary, #0F766E);
  border: 1px solid var(--color-border, #FFDCC4);
}

.sidebar-nav-badge--orange {
  background-color: var(--color-cta, #0F766E);
  color: var(--color-cta-foreground, #FFFFFF);
}

.sidebar-nav-badge--success {
  background-color: var(--color-success-bg, #ECFDF5);
  color: var(--color-success-text, #065F46);
  border: 1px solid var(--color-success-border, #A7F3D0);
}

.sidebar-nav-badge--warning {
  background-color: var(--color-warning-bg, #FFFBEB);
  color: var(--color-warning-text, #92400E);
  border: 1px solid var(--color-warning-border, #FDE68A);
}

.sidebar-nav-badge--info {
  background-color: var(--color-info-bg, #E0F2FE);
  color: var(--color-info-text, #0369A1);
  border: 1px solid var(--color-info-border, #BAE6FD);
}

/* Collapsed Tooltip */
.sidebar-collapsed-tooltip {
  position: absolute;
  left: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
  background-color: var(--color-surface-inverse, #1D1B16);
  color: var(--color-surface, #FFFFFF);
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: all 120ms ease;
  z-index: 100;
  box-shadow: var(--shadow-md, 0 4px 12px rgba(0, 0, 0, 0.2));
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.sidebar-collapsed-tooltip .tooltip-title {
  font-weight: 600;
  color: inherit;
}

.sidebar-collapsed-tooltip .tooltip-group {
  font-size: 10px;
  color: var(--color-muted-foreground, #C7C2B8);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.app-sidebar--collapsed .sidebar-nav-link:hover .sidebar-collapsed-tooltip {
  opacity: 1;
  visibility: visible;
  left: calc(100% + 10px);
}

/* Footer & User Profile — Seamless Rail Strip */
.sidebar-footer {
  padding: 10px 10px 12px;
  border-top: 1px solid rgba(15, 23, 22, 0.06);
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

:global(.dark) .sidebar-footer {
  border-top-color: rgba(255, 255, 255, 0.07);
}

.sidebar-user-card {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 8px;
  border-radius: 8px;
  background: transparent;
  border: 1px solid transparent;
  transition: background-color 120ms ease;
}

.sidebar-user-card:hover {
  background: rgba(15, 23, 22, 0.045);
}

:global(.dark) .sidebar-user-card:hover {
  background: rgba(255, 255, 255, 0.05);
}

.sidebar-user-card--collapsed {
  justify-content: center;
  padding: 6px;
}

.sidebar-user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--color-accent, #FFF3E0);
  color: var(--color-primary, #0F766E);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--color-border, #FFDCC4);
  position: relative;
  flex-shrink: 0;
}

.sidebar-user-status-dot {
  position: absolute;
  bottom: -1px;
  right: -1px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--color-success, #10B981);
  border: 1.5px solid var(--color-card, #FFFFFF);
}

.sidebar-user-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}

.sidebar-user-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-foreground, #1A1C1C);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-user-role {
  font-size: 11px;
  color: var(--color-muted-foreground, #6B6358);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-logout-btn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-muted-foreground, #6B6358);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 150ms ease;
  flex-shrink: 0;
}

.sidebar-logout-btn:hover {
  background: var(--color-error-bg, #FFDAD6);
  color: var(--color-destructive, #BA1A1A);
  border-color: var(--color-error-border, #FFDAD6);
}

.sidebar-mobile-close-btn {
  display: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid var(--color-border, #E8E2D9);
  background: var(--color-surface-subtle, #F6F8F9);
  color: var(--color-muted-foreground, #6B6358);
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 150ms ease;
  flex-shrink: 0;
}

.sidebar-mobile-close-btn:hover {
  background: var(--color-accent, #FFF3E0);
  color: var(--color-primary, #0F766E);
  border-color: var(--color-border-strong, #FFDCC4);
}

@media (max-width: 1023px) {
  .sidebar-mobile-close-btn {
    display: flex;
  }
  .app-sidebar {
    transform: translateX(-100%);
    transition: transform 220ms cubic-bezier(0.4, 0, 0.2, 1);
    box-shadow: 4px 0 24px rgba(0, 0, 0, 0.2);
    z-index: 50;
  }
  .app-sidebar:not(.app-sidebar--collapsed) {
    transform: translateX(0);
    width: 260px;
  }
  .app-sidebar--collapsed {
    transform: translateX(-100%);
    width: 260px;
  }
}
</style>
