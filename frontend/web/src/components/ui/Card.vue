<script setup lang="ts">
import { cn } from '@/lib/utils'

interface Props {
  class?: string
  padded?: boolean
  elevated?: boolean
  interactive?: boolean
}

withDefaults(defineProps<Props>(), {
  padded: true,
  elevated: false,
  interactive: false,
})
</script>

<template>
  <div
    :class="cn(
      'rounded-[10px] border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgba(15,23,22,0.04)] transition-colors duration-150',
      padded && 'p-4 sm:p-5',
      elevated && 'shadow-sm',
      interactive && 'cursor-pointer hover:border-border-strong',
      $attrs.class as string,
    )"
  >
    <slot />
  </div>
</template>
