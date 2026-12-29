<script setup lang="ts">
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui'

interface Props {
  open: boolean
  activeStaffUsers: any[]
  salaryDrafts: Record<string, number>
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
}>()

function formatAmount(userId: string): number {
  const val = Number(props.salaryDrafts[userId] ?? 0)
  return isNaN(val) ? 0 : val
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-xl max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle class="font-display">Staff Base Salary Rates</DialogTitle>
        <DialogDescription>
          Read-only overview of active staff base salary rates. To update or grant a salary raise, edit the employee in Staff &amp; Users.
        </DialogDescription>
      </DialogHeader>

      <div class="py-2 space-y-2 text-xs">
        <div class="rounded-lg border border-border divide-y divide-border bg-surface">
          <div
            v-for="u in activeStaffUsers"
            :key="u.id"
            class="flex items-center justify-between p-3 gap-3"
          >
            <div>
              <div class="font-semibold text-foreground text-xs">{{ u.name }}</div>
              <div class="text-xs text-muted-foreground">{{ u.role }} • {{ u.department || 'Operations' }}</div>
            </div>

            <div class="text-right tabular-nums">
              <div class="font-mono font-bold text-foreground text-xs">
                ${{ formatAmount(u.id).toFixed(2) }} <span class="text-muted-foreground font-normal">/ mo</span>
              </div>
              <div class="text-xs text-muted-foreground font-mono">
                ${{ (formatAmount(u.id) / 26).toFixed(2) }}/day · +${{ (formatAmount(u.id) / 12).toFixed(2) }}/mo 13th
              </div>
            </div>
          </div>
        </div>
      </div>

      <DialogFooter class="mt-4">
        <Button variant="outline" @click="emit('update:open', false)">Done</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
