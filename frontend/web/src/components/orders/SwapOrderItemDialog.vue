<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useOrderStore, type Order, type OrderItem } from '@/stores/orderStore'
import { useToast } from '@/composables/useToast'
import api from '@/api/axios'
import { sortVariants } from '@/utils/variantSort'
import { ArrowLeftRight, Loader2, CheckCircle2 } from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
} from '@/components/ui'

const SWAP_ITEM_REASONS = [
  'Wrong size tapped at POS',
  'Customer exchanged size',
  'Wrong color option',
  'Other',
] as const

const props = defineProps<{
  open: boolean
  order: Order | null
  item: OrderItem | null
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'success', updatedOrder: Order): void
}>()

const orderStore = useOrderStore()
const toast = useToast()

const loadingProduct = ref(false)
const loadError = ref('')
const productData = ref<any>(null)
const selectedVariantId = ref('')
const selectedOptions = ref<Record<string, string>>({})
const swapQty = ref(1)
const selectedReason = ref<string>(SWAP_ITEM_REASONS[0])
const extraNotes = ref('')
const submitting = ref(false)
const errorMsg = ref('')

function fmtMoney(n: number | string | undefined | null): string {
  const num = typeof n === 'string' ? parseFloat(n) : Number(n || 0)
  return isNaN(num) ? '$0.00' : `$${num.toFixed(2)}`
}

function getItemProductId(it: OrderItem | null): string | null {
  if (!it) return null
  return it.product_id || it.product?.id || it.variant?.product_id || it.variant?.product?.id || null
}

function getVariantLabel(v: any): string {
  if (!v) return 'Default'
  const attrs = (v.attribute_values || v.attributeValues || [])
    .map((av: any) => av.value_name)
    .filter(Boolean)
  if (attrs.length > 0) return attrs.join(' / ')
  if (v.name) return v.name
  if (v.sku) return v.sku
  return 'Default'
}

function parseItemOptions(it: OrderItem | null): Record<string, string> {
  if (!it?.options || typeof it.options !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(it.options)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      out[k] = String(v)
    }
  }
  return out
}

const optionGroups = computed<Array<{ name: string; values: string[] }>>(() => {
  const raw = productData.value?.custom_options
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw
      .filter((g: any) => g?.name && Array.isArray(g.values) && g.values.length > 0)
      .map((g: any) => ({ name: String(g.name), values: g.values.map(String) }))
  }
  return Object.entries(raw)
    .filter(([, vals]) => Array.isArray(vals) && vals.length > 0)
    .map(([name, vals]) => ({ name, values: (vals as unknown[]).map(String) }))
})

const sortedVariants = computed<any[]>(() => {
  const raw = productData.value?.variants || []
  return sortVariants(raw.filter((v: any) => v.is_active !== false))
})

const selectedVariant = computed(() =>
  sortedVariants.value.find((v: any) => v.id === selectedVariantId.value) || null
)

const oldOptions = computed(() => parseItemOptions(props.item))
const variantChanged = computed(() =>
  Boolean(props.item && selectedVariantId.value && selectedVariantId.value !== props.item.variant_id)
)
const optionsChanged = computed(() => {
  const norm = (o: Record<string, string>) =>
    JSON.stringify(
      Object.keys(o)
        .sort()
        .reduce<Record<string, string>>((acc, k) => {
          if (o[k]?.trim()) acc[k] = o[k].trim()
          return acc
        }, {})
    )
  return norm(selectedOptions.value) !== norm(oldOptions.value)
})

const hasChanges = computed(() => variantChanged.value || optionsChanged.value)
const maxQty = computed(() => Number(props.item?.quantity) || 1)
const oldUnitPrice = computed(() => parseFloat(String(props.item?.unit_price ?? 0)) || 0)
const newUnitPrice = computed(() => {
  if (variantChanged.value && selectedVariant.value && (parseFloat(String(selectedVariant.value.selling_price ?? 0)) || 0) > 0) {
    return parseFloat(String(selectedVariant.value.selling_price))
  }
  return oldUnitPrice.value
})
const priceDiff = computed(() => Math.round((newUnitPrice.value - oldUnitPrice.value) * swapQty.value * 100) / 100)

watch(
  () => [props.open, props.item?.id],
  async ([isOpen]) => {
    if (!isOpen || !props.item) return
    selectedVariantId.value = props.item.variant_id || ''
    selectedOptions.value = parseItemOptions(props.item)
    swapQty.value = Number(props.item.quantity) || 1
    selectedReason.value = SWAP_ITEM_REASONS[0]
    extraNotes.value = ''
    errorMsg.value = ''
    loadError.value = ''
    productData.value = null

    const productId = getItemProductId(props.item)
    if (!productId) {
      loadError.value = 'Product reference missing for this item.'
      return
    }

    loadingProduct.value = true
    try {
      const res = await api.get(`/products/${productId}`)
      productData.value = res.data.data
    } catch (e: unknown) {
      loadError.value = e instanceof Error ? e.message : 'Failed to load product sizes.'
    } finally {
      loadingProduct.value = false
    }
  }
)

async function handleSubmit() {
  if (!props.order || !props.item) return
  if (!hasChanges.value) {
    errorMsg.value = 'Select a different size or option to swap.'
    return
  }
  const targetId = selectedVariantId.value || props.item.variant_id
  if (variantChanged.value && selectedVariant.value && Number(selectedVariant.value.quantity_on_hand || 0) < swapQty.value) {
    errorMsg.value = `Only ${selectedVariant.value.quantity_on_hand} left in stock for ${getVariantLabel(selectedVariant.value)}.`
    return
  }
  const extra = extraNotes.value.trim()
  if (selectedReason.value === 'Other' && !extra) {
    errorMsg.value = 'Please enter a reason when selecting "Other".'
    return
  }
  const reason =
    selectedReason.value === 'Other'
      ? extra
      : extra
      ? `${selectedReason.value} — ${extra}`
      : selectedReason.value

  submitting.value = true
  errorMsg.value = ''
  try {
    const res = await orderStore.swapOrderItem(props.order.id, props.item.id, {
      new_variant_id: targetId,
      quantity: swapQty.value,
      new_options: optionGroups.value.length > 0 || optionsChanged.value ? selectedOptions.value : undefined,
      reason,
    })
    toast.success(res.message || 'Item swapped and stock updated.')
    emit('success', res.data)
    emit('update:open', false)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Failed to swap item.'
    errorMsg.value = msg
    toast.error(msg)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => { if (!submitting) emit('update:open', val) }">
    <DialogContent class="sm:max-w-lg max-h-[90vh] flex flex-col">
      <DialogHeader>
        <DialogTitle class="font-display flex items-center gap-2 text-foreground">
          <ArrowLeftRight :size="18" class="text-primary" />
          <span>Swap Size / Option</span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          Order <strong class="font-mono text-foreground">#{{ order?.order_number }}</strong> — adjusts stock on both sizes atomically and logs an audit entry.
        </DialogDescription>
      </DialogHeader>

      <div class="flex flex-col gap-3 py-1 overflow-y-auto pr-1 text-xs">
        <div v-if="item" class="p-2.5 rounded-lg border border-border bg-surface-subtle/60">
          <div class="font-bold text-foreground">{{ item.product?.name || item.variant?.product?.name || 'Product' }}</div>
          <div class="text-muted-foreground font-mono">
            Current: {{ getVariantLabel(item.variant) }} · Qty {{ item.quantity }} · {{ fmtMoney(item.unit_price) }} ea
          </div>
        </div>

        <div v-if="maxQty > 1" class="flex items-center justify-between">
          <label class="font-bold uppercase tracking-wider text-muted-foreground">Quantity to Swap</label>
          <div class="inline-flex items-center border border-border rounded-full bg-card overflow-hidden">
            <button
              type="button"
              class="w-7 h-7 flex items-center justify-center hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
              :disabled="swapQty <= 1"
              @click="swapQty = Math.max(1, swapQty - 1)"
            >
              -
            </button>
            <span class="w-8 text-center font-mono font-bold text-foreground">{{ swapQty }}</span>
            <button
              type="button"
              class="w-7 h-7 flex items-center justify-center hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
              :disabled="swapQty >= maxQty"
              @click="swapQty = Math.min(maxQty, swapQty + 1)"
            >
              +
            </button>
          </div>
        </div>

        <!-- Variants -->
        <div class="p-3 rounded-lg border border-border bg-card space-y-2">
          <div class="font-bold uppercase tracking-wider text-muted-foreground">Select New Size</div>
          <div v-if="loadingProduct" class="py-4 flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 :size="15" class="animate-spin" />
            <span>Loading live sizes & stock...</span>
          </div>
          <p v-else-if="loadError" class="text-destructive font-medium">{{ loadError }}</p>
          <div v-else class="grid grid-cols-3 gap-2">
            <button
              v-for="v in sortedVariants"
              :key="v.id"
              type="button"
              class="p-2 rounded-lg border text-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              :class="selectedVariantId === v.id
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-surface-subtle text-foreground border-border hover:border-primary/60'"
              :disabled="v.id !== item?.variant_id && Number(v.quantity_on_hand || 0) < swapQty"
              @click="selectedVariantId = v.id; errorMsg = ''"
            >
              <div class="font-bold text-xs">
                {{ getVariantLabel(v) }}<span v-if="v.id === item?.variant_id"> *</span>
              </div>
              <div
                class="text-[11px] font-mono mt-0.5"
                :class="selectedVariantId === v.id ? 'opacity-90' : (Number(v.quantity_on_hand || 0) <= 0 ? 'text-destructive' : 'text-muted-foreground')"
              >
                {{ v.id === item?.variant_id ? 'Current' : Number(v.quantity_on_hand || 0) <= 0 ? 'Out of stock' : `${v.quantity_on_hand} left` }}
              </div>
            </button>
          </div>
        </div>

        <!-- Custom Options (e.g. Color) -->
        <div v-if="optionGroups.length > 0" class="p-3 rounded-lg border border-border bg-card space-y-2">
          <div v-for="group in optionGroups" :key="group.name" class="space-y-1.5">
            <div class="font-bold uppercase tracking-wider text-muted-foreground">{{ group.name }}</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="val in group.values"
                :key="val"
                type="button"
                class="px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer"
                :class="selectedOptions[group.name] === val
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-surface-subtle text-foreground border-border hover:border-primary/60'"
                @click="selectedOptions = { ...selectedOptions, [group.name]: val }; errorMsg = ''"
              >
                {{ val }}
              </button>
            </div>
          </div>
        </div>

        <!-- Price difference -->
        <div
          v-if="hasChanges"
          class="flex items-center gap-2 p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-medium"
        >
          <CheckCircle2 :size="15" class="shrink-0" />
          <span v-if="priceDiff === 0">Same unit price — order total stays unchanged ($0.00 difference).</span>
          <span v-else-if="priceDiff > 0">Price difference: +{{ fmtMoney(priceDiff) }} (order total & payment increase).</span>
          <span v-else>Price difference: -{{ fmtMoney(Math.abs(priceDiff)) }} (refund to customer).</span>
        </div>

        <!-- Reason -->
        <div class="p-3 rounded-lg border border-border bg-card space-y-2">
          <div class="font-bold text-foreground">Reason *</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="r in SWAP_ITEM_REASONS"
              :key="r"
              type="button"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer"
              :class="selectedReason === r
                ? 'bg-foreground text-background border-foreground'
                : 'bg-surface-subtle text-foreground border-border hover:bg-muted'"
              @click="selectedReason = r; errorMsg = ''"
            >
              {{ r }}
            </button>
          </div>
          <Input
            v-model="extraNotes"
            :placeholder="selectedReason === 'Other' ? 'Enter required reason...' : 'Optional extra note...'"
            class="h-8 text-xs bg-surface"
          />
        </div>

        <p v-if="errorMsg" class="text-xs font-semibold text-destructive text-center">{{ errorMsg }}</p>
      </div>

      <DialogFooter class="gap-2 sm:gap-0 pt-2 border-t border-border">
        <Button variant="outline" size="sm" :disabled="submitting" @click="emit('update:open', false)">
          Cancel
        </Button>
        <Button
          id="btn-confirm-swap-item"
          variant="primary"
          size="sm"
          :disabled="submitting || loadingProduct || !hasChanges"
          class="gap-1.5"
          @click="handleSubmit"
        >
          <Loader2 v-if="submitting" :size="14" class="animate-spin" />
          <ArrowLeftRight v-else :size="14" />
          <span>Confirm Swap</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
