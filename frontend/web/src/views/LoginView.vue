<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAuthStore } from '@/stores/authStore'
import { useBrandingStore } from '@/stores/brandingStore'
import { useRouter, useRoute } from 'vue-router'
import { AlertCircle, Lock, Mail, ArrowRight } from 'lucide-vue-next'
import { useToast } from '@/composables/useToast'
import {
  Button,
  Input,
  Alert,
} from '@/components/ui'

import { usePermissions } from '@/composables/usePermissions'

const authStore = useAuthStore()
const brandingStore = useBrandingStore()
const router = useRouter()
const route = useRoute()
const toast = useToast()
const { can } = usePermissions()

const email = ref('')
const password = ref('')
const error = ref('')
const isLoading = computed(() => authStore.isLoading)

// Get redirect path from query parameter, fallback to role-appropriate home
const redirectPath = computed(() => {
  const target = route.query.redirect as string | undefined
  if (target && target.startsWith('/') && !target.startsWith('//')) {
    if (target === '/dashboard' && !can('reports:view')) {
      return can('pos:checkout') ? '/pos' : '/products'
    }
    return target
  }
  return can('reports:view') ? '/dashboard' : can('pos:checkout') ? '/pos' : '/products'
})

onMounted(() => {
  authStore.initAuth()
  brandingStore.fetchBranding()
  if (authStore.isAuthenticated) {
    router.push(redirectPath.value)
  }
})

const handleLogin = async () => {
  error.value = ''

  if (!email.value || !password.value) {
    error.value = 'Please enter both email and password'
    return
  }

  const result = await authStore.login(email.value, password.value)

  if (result.success) {
    toast.success('Login successful!')
    router.push(redirectPath.value)
  } else {
    error.value = result.error || 'Login failed. Please try again.'
  }
}

const logoUrl = computed(() => brandingStore.branding.logo_url || '/logo.png')
const storeName = computed(() => brandingStore.branding.store_name || 'KC Shop')
const tagline = computed(() => brandingStore.branding.tagline || 'High-Velocity POS & ERP Platform')
</script>

<template>
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-background selection:bg-cta/20 selection:text-foreground">
    <!-- Left Branded Panel (Desktop) -->
    <div class="hidden lg:flex flex-col justify-between p-12 bg-[#0B1917] text-[#EEF5F4] border-r border-border">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-white/10 p-1 flex items-center justify-center border border-white/15">
          <img :src="logoUrl" :alt="`${storeName} Logo`" class="w-full h-full object-contain" />
        </div>
        <div>
          <div class="font-display font-bold text-base leading-tight">{{ storeName }}</div>
          <div class="text-xs text-[#8EA8A3]">{{ tagline }}</div>
        </div>
      </div>

      <div class="max-w-md space-y-4">
        <h1 class="font-display text-3xl font-bold leading-tight tracking-[-0.03em]">
          Run stock, POS checkout, and staff payroll from one calm workspace.
        </h1>
        <p class="text-sm text-[#8EA8A3] leading-relaxed">
          Real-time variant tracking, barcode scanning, KHQR receipts, and role-based access control.
        </p>
      </div>

      <div class="text-xs text-[#6D8883]">
        {{ storeName }} &bull; Point of Sale &amp; Inventory &bull; Encrypted Session
      </div>
    </div>

    <!-- Right Form Panel -->
    <div class="flex flex-col items-center justify-center p-6 sm:p-10 bg-card">
      <div class="w-full max-w-sm flex flex-col gap-6">
        <div class="flex items-center gap-3 lg:hidden">
          <div class="w-10 h-10 rounded-xl bg-surface-subtle border border-border p-1 flex items-center justify-center">
            <img :src="logoUrl" :alt="`${storeName} Logo`" class="w-full h-full object-contain" />
          </div>
          <div>
            <div class="font-display font-bold text-base text-foreground leading-tight">{{ storeName }}</div>
            <div class="text-xs text-muted-foreground">{{ tagline }}</div>
          </div>
        </div>

        <div>
          <h2 class="font-display font-bold text-2xl text-foreground tracking-[-0.025em]">Sign in</h2>
          <p class="text-xs text-muted-foreground mt-1">Enter your staff credentials to continue.</p>
        </div>

        <form class="flex flex-col gap-4" @submit.prevent="handleLogin">
          <div>
            <label for="email-address" class="block text-xs font-medium text-foreground mb-1.5">Email Address</label>
            <div class="relative">
              <Mail :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <Input
                id="email-address"
                v-model="email"
                type="email"
                autocomplete="email"
                required
                placeholder="operator@kcshop.local"
                class="pl-9 h-10 font-mono"
              />
            </div>
          </div>

          <div>
            <label for="password" class="block text-xs font-medium text-foreground mb-1.5">Password</label>
            <div class="relative">
              <Lock :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <Input
                id="password"
                v-model="password"
                type="password"
                autocomplete="current-password"
                required
                placeholder="••••••••"
                class="pl-9 h-10 font-mono"
              />
            </div>
          </div>

          <Alert v-if="error" variant="error">
            <div class="flex items-center gap-2">
              <AlertCircle :size="15" class="flex-shrink-0" />
              <span>{{ error }}</span>
            </div>
          </Alert>

          <Button
            type="submit"
            variant="cta"
            class="h-10 w-full gap-2 text-sm font-semibold mt-1"
            :disabled="isLoading"
          >
            <span v-if="isLoading" class="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin mr-1" />
            <span v-if="!isLoading">Sign In to Workspace</span>
            <span v-else>Authenticating…</span>
            <ArrowRight v-if="!isLoading" :size="15" />
          </Button>
        </form>

        <div class="text-xs text-muted-foreground lg:hidden text-center">
          {{ storeName }} &bull; Encrypted Session
        </div>
      </div>
    </div>
  </div>
</template>
