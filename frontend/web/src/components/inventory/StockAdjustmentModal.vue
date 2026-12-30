<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import api, { ApiError } from '@/api/axios'
import { useToast } from '@/composables/useToast'
import {
  SlidersHorizontal,
  CheckCircle2,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Dialog,
  SheetContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui'

export type StockAdjustmentReason = 'Audit' | 'Damaged' | 'Shrinkage' | 'Restock' | 'Return'

interface VariantOption {
  id: string
  product_id?: string
  product_name?: string
  name?: string
  sku: string
  quantity_on_hand: number
}

interface Props {
  open: boolean
  variant?: VariantOption | null
  variants?: VariantOption[]
  productName?: string
}

const props = withDefaults(defineProps<Props>(), {
  open: false,
  variant: null,
  variants: () => [],
  productName: '',
})

const emit = defineEmits<{
  'update:open': [value: boolean]
  'success': [variantId: string, newQty: number]
}>()

const toast = useToast()

const activeVariant = ref<VariantOption | null>(null)
const newQuantity = ref<number>(0)
const selectedReason = ref<StockAdjustmentReason>('Audit')
const notes = ref<string>('')
const loading = ref(false)

const reasons: Array<{ key: StockAdjustmentReason; label: string; desc: string }> = [
  { key: 'Audit', label: 'Physical Audit', desc: 'Routine cycle count verification' },
  { key: 'Damaged', label: 'Damaged / Defect', desc: 'Broken or unsellable stock removal' },
  { key: 'Shrinkage', label: 'Lost / Shrinkage', desc: 'Missing or unaccounted inventory' },
  { key: 'Restock', label: 'Restock Correction', desc: 'Adjust previous supplier delivery discrepancy' },
  { key: 'Return', label: 'Customer Return', desc: 'Item returned to active inventory stock' },
]

const targetVariant = computed(() => activeVariant.value ?? props.variant ?? null)

const currentQty = computed(() => {
  return targetVariant.value?.quantity_on_hand ?? 0
})

const difference = computed(() => {
  return Number(newQuantity.value) - currentQty.value
})

function selectVariant(v: VariantOption) {
  activeVariant.value = v
  newQuantity.value = v.quantity_on_hand ?? 0
}

watch(
  () => [props.open, props.variant, props.variants],
  ([isOpen]) => {
    if (isOpen) {
      const initial = props.variant || (props.variants?.length ? props.variants[0] : null)
      activeVariant.value = initial
      newQuantity.value = initial?.quantity_on_hand ?? 0
      selectedReason.value = 'Audit'
      notes.value = ''
    }
  },
  { immediate: true }
)

async function handleSaveAdjustment() {
  const chosen = targetVariant.value
  if (!chosen?.id) {
    toast.error('No variant selected for adjustment')
    return
  }

  if (newQuantity.value < 0) {
    toast.error('Stock quantity cannot be negative')
    return
  }

  loading.value = true
  try {
    const payload = {
      variant_id: chosen.id,
      new_quantity: Number(newQuantity.value),
      reason: selectedReason.value,
      notes: notes.value.trim() || undefined,
      client_mutation_id: crypto.randomUUID(),
    }

    await api.post('/inventory/adjust', payload)
    toast.success(`Inventory updated for SKU ${chosen.sku}!`)
    emit('success', chosen.id, Number(newQuantity.value))
    emit('update:open', false)
  } catch (err) {
    const e = err as ApiError
    console.error('Stock adjust error:', e)
    toast.error(e.message || 'Failed to adjust stock')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <SheetContent class="sm:max-w-md p-0">
      <div class="px-5 py-4 border-b border-border pr-12">
        <DialogHeader class="border-b-0 pb-0 pr-0">
          <div class="flex items-center gap-2.5">
            <div class="p-1.5 rounded-lg bg-cta-muted text-primary">
              <SlidersHorizontal class="w-4 h-4" />
            </div>
            <div>
              <DialogTitle class="font-display">Adjust Stock</DialogTitle>
              <DialogDescription class="text-xs">
                Update physical count and log a ledger movement.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
      </div>

      <div v-if="targetVariant" class="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        <!-- Multi-Variant / Size Switcher (shown when product has multiple variants) -->
        <div v-if="variants && variants.length > 1" class="space-y-1.5">
          <label class="block text-xs font-medium text-muted-foreground">Select Size / Variant</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="v in variants"
              :key="v.id"
              type="button"
              :class="[
                'h-8 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 tabular-nums',
                targetVariant.id === v.id
                  ? 'bg-cta-muted border-primary text-primary font-semibold'
                  : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-border-strong'
              ]"
              @click="selectVariant(v)"
            >
              <span>{{ v.name || v.sku }}</span>
              <span class="font-mono text-xs opacity-75">({{ v.quantity_on_hand }})</span>
            </button>
          </div>
        </div>

        <!-- Target SKU Summary Strip -->
        <div class="p-3.5 bg-background rounded-lg border border-border flex items-center justify-between gap-3">
          <div class="min-w-0">
            <span class="text-[13px] font-semibold text-foreground block truncate">
              {{ productName || targetVariant.product_name || 'Product Variant' }}
            </span>
            <span class="text-xs text-muted-foreground font-mono">
              {{ targetVariant.sku }}<span v-if="targetVariant.name"> · {{ targetVariant.name }}</span>
            </span>
          </div>

          <div class="text-right shrink-0">
            <span class="text-xs text-muted-foreground block">Current</span>
            <span class="text-base font-bold font-mono text-foreground tabular-nums">{{ currentQty }}</span>
          </div>
        </div>

        <!-- New Quantity Input & Delta Calculation -->
        <div class="grid grid-cols-2 gap-3 items-end">
          <div>
            <label class="block text-xs font-medium text-foreground mb-1.5">New Count</label>
            <Input
              :model-value="newQuantity"
              type="text"
              inputmode="numeric"
              class="h-10 text-sm font-mono font-semibold"
              placeholder="0"
              @update:model-value="(val) => { const n = parseInt(String(val), 10); newQuantity = isNaN(n) ? 0 : Math.max(0, n) }"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-muted-foreground mb-1.5">Change</label>
            <div class="h-10 px-3 rounded-lg border border-border bg-background flex items-center justify-between font-mono font-semibold text-xs tabular-nums">
              <span class="text-muted-foreground">Delta</span>
              <span
                :class="[
                  difference > 0 ? 'text-success-text' : difference < 0 ? 'text-error-text' : 'text-foreground'
                ]"
              >
                {{ difference > 0 ? `+${difference}` : difference }} units
              </span>
            </div>
          </div>
        </div>

        <!-- Adjustment Reason Selector -->
        <div>
          <label class="block text-xs font-medium text-foreground mb-2">Reason</label>
          <div class="border border-border rounded-lg divide-y divide-border overflow-hidden">
            <label
              v-for="r in reasons"
              :key="r.key"
              :class="[
                'px-3 py-2.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors',
                selectedReason === r.key
                  ? 'bg-cta-muted text-foreground font-medium'
                  : 'bg-card text-muted-foreground hover:text-foreground hover:bg-background/60'
              ]"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <input
                  type="radio"
                  name="adj_reason"
                  :value="r.key"
                  v-model="selectedReason"
                  class="accent-[#0F766E] h-3.5 w-3.5 shrink-0"
                />
                <span class="text-foreground">{{ r.label }}</span>
              </div>
              <span class="text-xs text-muted-foreground truncate hidden sm:inline">{{ r.desc }}</span>
            </label>
          </div>
        </div>

        <!-- Optional Notes -->
        <div>
          <label class="block text-xs font-medium text-foreground mb-1.5">Notes (Optional)</label>
          <Input
            v-model="notes"
            type="text"
            placeholder="e.g. Damaged during restock bay B2…"
            class="text-xs"
          />
        </div>
      </div>

      <DialogFooter class="px-5 py-3.5 bg-background border-t border-border mt-auto flex-row items-center justify-end gap-2">
        <Button variant="secondary" size="sm" @click="emit('update:open', false)">
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          class="gap-1.5"
          :disabled="loading || difference === 0"
          @click="handleSaveAdjustment"
        >
          <div v-if="loading" class="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
          <CheckCircle2 v-else class="w-3.5 h-3.5" />
          <span>Apply Adjustment</span>
        </Button>
      </DialogFooter>
    </SheetContent>
  </Dialog>
</template>
