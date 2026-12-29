<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps<{ class?: string }>()
</script>

<template>
  <div :class="cn('relative w-full overflow-auto rounded-[10px] border border-border bg-card shadow-[0_1px_2px_rgba(15,23,22,0.04)]', $props.class)">
    <table class="w-full caption-bottom text-[13px] text-left border-collapse">
      <slot />
    </table>
  </div>
</template>
