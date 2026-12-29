<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps<{ class?: string }>()
</script>

<template>
  <div :class="cn('flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3.5 border-t border-border', $props.class)">
    <slot />
  </div>
</template>
