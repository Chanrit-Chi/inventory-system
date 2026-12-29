<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps<{ class?: string }>()
</script>

<template>
  <th :class="cn('h-10 px-4 text-left align-middle font-medium text-xs text-muted-foreground bg-background border-b border-border [&:has([role=checkbox])]:pr-0', $props.class)">
    <slot />
  </th>
</template>
