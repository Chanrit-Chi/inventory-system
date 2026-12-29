<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps<{ class?: string }>()
</script>

<template>
  <div :class="cn('flex flex-col space-y-1 text-left pb-3.5 border-b border-border pr-8', $props.class)">
    <slot />
  </div>
</template>
