<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import Toast from '@/components/ui/Toast.vue'
import AppSidebar from '@/components/shell/AppSidebar.vue'
import AppHeader from '@/components/shell/AppHeader.vue'
import CommandPalette from '@/components/shell/CommandPalette.vue'

const cachedViews = [
  'ProductListView',
  'InventoryLedgerView',
  'CustomersView',
  'SuppliersView',
  'OrdersView',
  'InvoicesView',
  'ExpensesView',
  'QuotationsView',
  'AuditLogsView',
]

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()

// Check if currently on authentication route (login/register)
const isAuthRoute = computed(() => {
  return route.path === '/login' || route.name === 'login'
})

// Collapsible Sidebar State (persisted to localStorage)
const isSidebarCollapsed = ref<boolean>(
  window.innerWidth < 1024 ? true : localStorage.getItem('omnipos_sidebar_collapsed') === 'true'
)

function toggleSidebar() {
  isSidebarCollapsed.value = !isSidebarCollapsed.value
  if (window.innerWidth >= 1024) {
    localStorage.setItem('omnipos_sidebar_collapsed', String(isSidebarCollapsed.value))
  }
}

// Auto-collapse sidebar on route changes for small screens
watch(() => route.path, () => {
  if (window.innerWidth < 1024) {
    isSidebarCollapsed.value = true
  }
})

// Global Command Palette (Ctrl+K) State
const isCommandPaletteOpen = ref(false)

function openCommandPalette() {
  isCommandPaletteOpen.value = true
}

// Store Branding State (Synced across devices)
import { useBrandingStore, type StoreBranding } from '@/stores/brandingStore'
export type { StoreBranding }

const brandingStore = useBrandingStore()
const branding = computed(() => brandingStore.branding)

// Logout Handler
function handleLogout() {
  authStore.logout()
  router.push('/login')
}

// Global Keyboard Shortcut: Ctrl+B / Cmd+B to toggle sidebar
function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    toggleSidebar()
  }
}

onMounted(() => {
  themeStore.initTheme()
  window.addEventListener('keydown', handleGlobalKeydown)
  brandingStore.fetchBranding()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<template>
  <!-- Isolated Auth / Login Shell -->
  <div v-if="isAuthRoute" class="app-auth-shell">
    <RouterView />
    <Toast />
  </div>

  <!-- Authenticated Application Shell -->
  <div v-else class="app-layout" :class="{ 'app-layout--collapsed': isSidebarCollapsed }">
    <!-- Backdrop for Mobile Slide-over Drawer (< 1024px) -->
    <div
      v-if="!isSidebarCollapsed"
      class="lg:hidden fixed inset-0 bg-black/50 z-40 backdrop-blur-xs transition-opacity"
      @click="isSidebarCollapsed = true"
    />

    <!-- Collapsible Modern Sidebar Navigation -->
    <AppSidebar
      :collapsed="isSidebarCollapsed"
      :branding="branding"
      @close="isSidebarCollapsed = true"
      @open-search="openCommandPalette"
      @logout="handleLogout"
    />

    <!-- Main Content Shell Wrapper -->
    <div
      class="app-main-wrapper"
      :class="{
        'app-main-wrapper--collapsed': isSidebarCollapsed,
        'app-main-wrapper--pos': route.path === '/pos',
      }"
    >
      <!-- Modern Sticky Top Bar -->
      <AppHeader
        :branding="branding"
        :sidebar-collapsed="isSidebarCollapsed"
        @open-search="openCommandPalette"
        @toggle-sidebar="toggleSidebar"
        @logout="handleLogout"
      />

      <!-- Main View Content Area -->
      <main
        class="app-main-content"
        :class="{ 'app-main-content--pos': route.path === '/pos' }"
      >
        <RouterView v-slot="{ Component }">
          <keep-alive :include="cachedViews">
            <component :is="Component" />
          </keep-alive>
        </RouterView>
        <Toast />
      </main>
    </div>

    <!-- Global Command Palette (Ctrl+K / Cmd+K / /) -->
    <CommandPalette
      v-model="isCommandPaletteOpen"
      @toggle-sidebar="toggleSidebar"
    />
  </div>
</template>

<style scoped>
.app-auth-shell {
  min-height: 100vh;
  background-color: var(--color-background, #F6F8F9);
  display: flex;
  flex-direction: column;
}

.app-layout {
  display: flex;
  min-height: 100vh;
  background-color: #ECEFED;
  color: var(--color-foreground, #0F1716);
  position: relative;
}

:global(.dark) .app-layout {
  background-color: #080B0A;
}

.app-main-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 8px 8px 8px 232px;
  min-height: calc(100vh - 16px);
  border-radius: 14px;
  border: 1px solid var(--color-border, #E2E8E7);
  background-color: var(--color-card, #FFFFFF);
  box-shadow: 0 1px 3px rgba(15, 23, 22, 0.04);
  transition: margin-left 200ms cubic-bezier(0.4, 0, 0.2, 1);
  overflow-x: clip;
}

.app-main-wrapper--collapsed {
  margin-left: 68px;
}

.app-main-wrapper--pos {
  overflow: hidden;
  height: calc(100vh - 16px);
}

.app-main-content {
  flex: 1;
  padding: 20px 28px 48px;
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  box-sizing: border-box;
}

/* Streamlined zero-padding full-height layout for POS view */
.app-main-content--pos {
  padding: 0;
  max-width: none;
  width: 100%;
  height: calc(100vh - 66px);
  overflow: hidden;
}

@media (max-width: 1023px) {
  .app-main-wrapper,
  .app-main-wrapper--collapsed {
    margin: 0;
    min-height: 100vh;
    border-radius: 0;
    border: 0;
  }
  .app-main-wrapper--pos {
    height: 100vh;
  }
  .app-main-content {
    padding: 16px 16px 48px;
  }
  .app-main-content--pos {
    height: calc(100vh - 48px);
  }
}
</style>
