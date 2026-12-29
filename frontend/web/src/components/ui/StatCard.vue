<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'
import { TrendingUp, TrendingDown } from 'lucide-vue-next'

type IconVariant = 'primary' | 'cta' | 'amber' | 'success' | 'warning' | 'error' | 'purple' | 'neutral'
type TrendVariant = 'up' | 'down' | 'neutral' | 'warning'

interface Props {
  label: string
  value: string | number
  sub?: string
  icon?: any
  iconVariant?: IconVariant
  trend?: string
  trendVariant?: TrendVariant
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  iconVariant: 'primary',
  trendVariant: 'neutral',
})

const trendClass = computed(() => {
  switch (props.trendVariant) {
    case 'up':
      return 'text-success-text'
    case 'down':
      return 'text-error-text'
    case 'warning':
      return 'text-warning-text'
    default:
      return 'text-muted-foreground'
  }
})
</script>

<template>
  <div
    :class="cn(
      'rounded-[10px] border border-border bg-card px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,22,0.04)] flex flex-col gap-1',
      'transition-colors duration-150 hover:border-border-strong',
      $attrs.class as string,
    )"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-medium text-muted-foreground line-clamp-1">{{ label }}</span>
      <component :is="icon" v-if="typeof icon !== 'string' && icon" class="w-3.5 h-3.5 text-muted-foreground/70 shrink-0" />
      <span v-else-if="icon" class="text-xs text-muted-foreground/70">{{ icon }}</span>
    </div>
    <div class="flex items-baseline justify-between gap-2 mt-0.5">
      <span class="text-[22px] font-bold tracking-[-0.025em] tabular-nums text-foreground leading-tight font-sans">{{ value }}</span>
      <span v-if="trend" :class="cn('inline-flex items-center gap-0.5 text-xs font-medium shrink-0', trendClass)">
        <TrendingUp v-if="trendVariant === 'up'" class="w-3 h-3" />
        <TrendingDown v-else-if="trendVariant === 'down'" class="w-3 h-3" />
        {{ trend }}
      </span>
    </div>
    <span v-if="sub" class="text-xs text-muted-foreground/90 line-clamp-1">{{ sub }}</span>
  </div>
</template>
