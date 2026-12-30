<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useOrderStore, type Order, type OrderItem } from '@/stores/orderStore'
import { useToast } from '@/composables/useToast'
import { AlertTriangle, RotateCcw, Loader2, CheckCircle2, XCircle } from 'lucide-vue-next'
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

const PARTIAL_CANCEL_REASONS = [
  'Customer rejected on delivery',
  'Wrong size / color ordered',
  'Customer changed mind',
  'Ordered duplicate item',
  'Item out of stock',
  'Other',
] as const

const props = defineProps<{
  open: boolean
  order: Order | null
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'success', updatedOrder: Order): void
}>()

const orderStore = useOrderStore()
const toast = useToast()

const returnQty = ref<Record<string, number>>({})
const discountMode = ref<'prorate' | 'remove' | 'keep' | 'manual'>('prorate')
const manualDiscount = ref<string>('0')
const refundDelivery = ref(false)
const selectedReason = ref<string>(PARTIAL_CANCEL_REASONS[0])
const extraNotes = ref('')
const submitting = ref(false)
const errorMsg = ref('')

watch(
  () => [props.open, props.order?.id],
  ([isOpen]) => {
    if (isOpen) {
      returnQty.value = {}
      discountMode.value = 'prorate'
      manualDiscount.value = '0'
      refundDelivery.value = false
      selectedReason.value = PARTIAL_CANCEL_REASONS[0]
      extraNotes.value = ''
      errorMsg.value = ''
    }
  }
)

const orderItems = computed(() => props.order?.items || [])

function fmtMoney(n: number | string | undefined | null): string {
  const num = typeof n === 'string' ? parseFloat(n) : Number(n || 0)
  return isNaN(num) ? '$0.00' : `$${num.toFixed(2)}`
}

function itemName(it: OrderItem): string {
  return it.variant?.product?.name || (it as any).product_name || 'Product'
}

function itemMeta(it: OrderItem): string {
  const parts: string[] = []
  if (it.variant?.sku) parts.push(it.variant.sku)
  const attrs = (it.variant?.attribute_values || it.variant?.attributeValues || [])
    .map((av) => av.value_name)
    .filter(Boolean)
  if (attrs.length > 0) parts.push(attrs.join(' / '))
  return parts.join(' • ')
}

function setQty(id: string, max: number, next: number) {
  errorMsg.value = ''
  returnQty.value = {
    ...returnQty.value,
    [id]: Math.max(0, Math.min(max, next)),
  }
}

const preview = computed(() => {
  const items = orderItems.value
  const oldSubtotal =
    Math.round(
      items.reduce(
        (sum, it) => sum + (parseFloat(String(it.unit_price)) || 0) * (Number(it.quantity) || 0),
        0
      ) * 100
    ) / 100
  const rawDiscount = parseFloat(String(props.order?.discount ?? 0)) || 0
  const rawDiscountAmount = parseFloat(String(props.order?.discount_amount ?? 0)) || 0
  const oldDiscount = Math.round((rawDiscount > 0 ? rawDiscount : rawDiscountAmount) * 100) / 100
  const oldDelivery = Math.round((parseFloat(String(props.order?.delivery_cost ?? 0)) || 0) * 100) / 100
  const oldTaxRate = parseFloat(String(props.order?.tax_rate ?? 0)) || 0
  const oldTaxAmount = Math.round((parseFloat(String(props.order?.tax_amount ?? 0)) || 0) * 100) / 100
  const oldTotal = Math.round((parseFloat(String(props.order?.total_amount ?? 0)) || 0) * 100) / 100

  let totalOriginalUnits = 0
  let totalReturnedUnits = 0
  let returnedSubtotal = 0

  for (const it of items) {
    const qty = Number(it.quantity) || 0
    const ret = Math.min(Math.max(returnQty.value[it.id] || 0, 0), qty)
    totalOriginalUnits += qty
    totalReturnedUnits += ret
    returnedSubtotal += ret * (parseFloat(String(it.unit_price)) || 0)
  }

  returnedSubtotal = Math.round(returnedSubtotal * 100) / 100
  const remainingSubtotal = Math.max(0, Math.round((oldSubtotal - returnedSubtotal) * 100) / 100)
  const allReturned = totalOriginalUnits > 0 && totalReturnedUnits === totalOriginalUnits

  let newDiscount = 0
  let deliveryRefunded = 0
  let newDelivery = oldDelivery
  let newTaxAmount = 0
  let newTotal = oldTotal
  let refundTotal = 0

  if (allReturned) {
    newDiscount = 0
    deliveryRefunded = oldDelivery
    newDelivery = 0
    newTaxAmount = 0
    newTotal = 0
    refundTotal = oldTotal
  } else if (totalReturnedUnits > 0) {
    if (discountMode.value === 'remove') {
      newDiscount = 0
    } else if (discountMode.value === 'keep') {
      newDiscount = Math.min(oldDiscount, remainingSubtotal)
    } else if (discountMode.value === 'manual') {
      const parsed = parseFloat(manualDiscount.value)
      const clean = isNaN(parsed) || parsed < 0 ? 0 : parsed
      newDiscount = Math.round(Math.min(clean, remainingSubtotal) * 100) / 100
    } else {
      newDiscount =
        oldSubtotal > 0
          ? Math.round(Math.min(oldDiscount * (remainingSubtotal / oldSubtotal), remainingSubtotal) * 100) / 100
          : 0
    }

    deliveryRefunded = refundDelivery.value ? oldDelivery : 0
    newDelivery = Math.max(0, Math.round((oldDelivery - deliveryRefunded) * 100) / 100)
    const taxable = Math.max(0, Math.round((remainingSubtotal - newDiscount) * 100) / 100)
    newTaxAmount =
      oldTaxRate > 0
        ? Math.round(taxable * (oldTaxRate / 100) * 100) / 100
        : oldTaxAmount > 0 && oldSubtotal > 0
        ? Math.round(oldTaxAmount * (remainingSubtotal / oldSubtotal) * 100) / 100
        : 0
    newTotal = Math.max(0, Math.round((taxable + newTaxAmount + newDelivery) * 100) / 100)
    refundTotal = Math.max(0, Math.round((oldTotal - newTotal) * 100) / 100)
  }

  return {
    oldDiscount,
    oldDelivery,
    oldTotal,
    remainingSubtotal,
    totalReturnedUnits,
    allReturned,
    newDiscount,
    deliveryRefunded,
    newDelivery,
    newTotal,
    refundTotal,
  }
})

function selectDiscountMode(mode: 'prorate' | 'remove' | 'keep' | 'manual') {
  discountMode.value = mode
  if (mode === 'manual') {
    manualDiscount.value = preview.value.newDiscount.toFixed(2)
  }
}

async function handleSubmit() {
  if (!props.order) return
  if (preview.value.totalReturnedUnits <= 0) {
    errorMsg.value = 'Select at least one item or unit to remove.'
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

  const itemsPayload = orderItems.value
    .map((it) => ({
      order_item_id: it.id,
      quantity: Math.min(Math.max(returnQty.value[it.id] || 0, 0), Number(it.quantity) || 0),
    }))
    .filter((it) => it.quantity > 0)

  submitting.value = true
  errorMsg.value = ''
  try {
    const res = await orderStore.partialCancelOrder(props.order.id, {
      items: itemsPayload,
      discount_mode: discountMode.value,
      new_discount: discountMode.value === 'manual' ? preview.value.newDiscount : undefined,
      refund_delivery: preview.value.allReturned ? true : refundDelivery.value,
      reason,
    })
    toast.success(res.message || 'Partial cancellation complete.')
    emit('success', res.data)
    emit('update:open', false)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Failed to partially cancel order.'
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
          <RotateCcw :size="18" class="text-destructive" />
          <span>Partial Cancel / Return</span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          Order <strong class="font-mono text-foreground">#{{ order?.order_number }}</strong> — returned units go straight back to stock and are logged in return history.
        </DialogDescription>
      </DialogHeader>

      <div class="flex flex-col gap-3 py-1 overflow-y-auto pr-1 text-xs">
        <!-- Items selection -->
        <div>
          <label class="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
            1. Select Items to Remove
          </label>
          <div class="space-y-2">
            <div
              v-for="it in orderItems"
              :key="it.id"
              class="flex items-center justify-between gap-3 p-2.5 rounded-lg border transition-colors"
              :class="(returnQty[it.id] || 0) > 0
                ? 'border-destructive/50 bg-destructive/5'
                : 'border-border bg-surface-subtle/50'"
            >
              <div class="min-w-0 flex-1">
                <div class="font-semibold text-foreground truncate">{{ itemName(it) }}</div>
                <div class="text-xs text-muted-foreground truncate font-mono">
                  {{ itemMeta(it) }}<span v-if="itemMeta(it)"> · </span>{{ fmtMoney(it.unit_price) }} ea · {{ it.quantity }} bought
                </div>
              </div>

              <!-- 1-tap toggle for qty = 1 -->
              <button
                v-if="Number(it.quantity) === 1"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer shrink-0"
                :class="(returnQty[it.id] || 0) > 0
                  ? 'bg-destructive text-destructive-foreground border-destructive'
                  : 'bg-card text-destructive border-destructive/40 hover:bg-destructive/10'"
                @click="setQty(it.id, 1, (returnQty[it.id] || 0) > 0 ? 0 : 1)"
              >
                <CheckCircle2 v-if="(returnQty[it.id] || 0) > 0" :size="13" />
                <XCircle v-else :size="13" />
                <span>{{ (returnQty[it.id] || 0) > 0 ? 'Removed' : 'Remove' }}</span>
              </button>

              <!-- Stepper + All for qty > 1 -->
              <div v-else class="flex items-center gap-2 shrink-0">
                <div class="inline-flex items-center border border-border rounded-full bg-card overflow-hidden">
                  <button
                    type="button"
                    class="w-7 h-7 flex items-center justify-center hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
                    :disabled="(returnQty[it.id] || 0) <= 0"
                    @click="setQty(it.id, Number(it.quantity), (returnQty[it.id] || 0) - 1)"
                  >
                    -
                  </button>
                  <span class="w-7 text-center font-mono font-bold text-foreground">
                    {{ returnQty[it.id] || 0 }}
                  </span>
                  <button
                    type="button"
                    class="w-7 h-7 flex items-center justify-center hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
                    :disabled="(returnQty[it.id] || 0) >= Number(it.quantity)"
                    @click="setQty(it.id, Number(it.quantity), (returnQty[it.id] || 0) + 1)"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  class="text-xs font-bold text-primary hover:underline cursor-pointer"
                  @click="setQty(it.id, Number(it.quantity), (returnQty[it.id] || 0) === Number(it.quantity) ? 0 : Number(it.quantity))"
                >
                  {{ (returnQty[it.id] || 0) === Number(it.quantity) ? 'Clear' : 'All' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Warning if all items returned -->
        <div
          v-if="preview.allReturned"
          class="flex items-center gap-2 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs font-medium"
        >
          <AlertTriangle :size="15" class="shrink-0" />
          <span>All items selected — confirming will cancel the entire order and restore all stock.</span>
        </div>

        <!-- Flexible remaining discount -->
        <div
          v-if="!preview.allReturned && preview.totalReturnedUnits > 0"
          class="p-3 rounded-lg border border-border bg-card space-y-2"
        >
          <div class="font-bold text-foreground">
            <template v-if="preview.oldDiscount > 0">
              2. Remaining Order Discount <span class="text-muted-foreground font-normal">(was {{ fmtMoney(preview.oldDiscount) }})</span>
            </template>
            <template v-else>
              2. Order Discount <span class="text-muted-foreground font-normal">(Optional)</span>
            </template>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="opt in (preview.oldDiscount > 0
                ? ([
                    { key: 'prorate', label: 'Pro-rate' },
                    { key: 'remove', label: 'Remove ($0)' },
                    { key: 'keep', label: 'Keep Original' },
                    { key: 'manual', label: 'Manual ($)' },
                  ] as const)
                : ([
                    { key: 'remove', label: 'None ($0)' },
                    { key: 'manual', label: 'Manual ($)' },
                  ] as const))"
              :key="opt.key"
              type="button"
              class="px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer"
              :class="(preview.oldDiscount === 0 && discountMode === 'prorate' ? opt.key === 'remove' : discountMode === opt.key)
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-surface-subtle text-muted-foreground border-border hover:text-foreground'"
              @click="selectDiscountMode(opt.key)"
            >
              {{ opt.label }}
            </button>
          </div>

          <div v-if="discountMode === 'manual'" class="flex items-center justify-between gap-2 pt-1">
            <label class="text-muted-foreground font-medium">New Remaining Discount ($)</label>
            <Input
              v-model="manualDiscount"
              type="text"
              inputmode="decimal"
              class="h-8 w-28 text-right font-mono text-xs"
              placeholder="0.00"
            />
          </div>
          <p v-else class="text-xs text-muted-foreground">
            <template v-if="preview.oldDiscount === 0">
              No discount applied to remaining items ($0.00).
            </template>
            <template v-else-if="discountMode === 'remove'">
              Lost bundle discount — kept items charged at full price ($0.00 discount).
            </template>
            <template v-else-if="discountMode === 'keep'">
              Original discount kept (capped at {{ fmtMoney(preview.newDiscount) }}).
            </template>
            <template v-else>
              Scaled proportionally to {{ fmtMoney(preview.newDiscount) }} for remaining items.
            </template>
          </p>
        </div>

        <!-- Delivery fee checkbox -->
        <label
          v-if="preview.oldDelivery > 0 && !preview.allReturned && preview.totalReturnedUnits > 0"
          class="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card cursor-pointer"
        >
          <div>
            <div class="font-semibold text-foreground">Refund Delivery Fee ({{ fmtMoney(preview.oldDelivery) }})</div>
            <div class="text-xs text-muted-foreground">Leave unchecked if the courier still delivered kept items.</div>
          </div>
          <input
            v-model="refundDelivery"
            type="checkbox"
            class="h-4 w-4 rounded border-border text-primary focus:ring-primary"
          />
        </label>

        <!-- Preset reasons -->
        <div class="p-3 rounded-lg border border-border bg-card space-y-2">
          <div class="font-bold text-foreground">Reason *</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="r in PARTIAL_CANCEL_REASONS"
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

        <!-- Live Refund Preview -->
        <div class="p-3 rounded-lg border border-border bg-surface-subtle/60 space-y-1">
          <div class="flex justify-between text-muted-foreground">
            <span>Previous Total</span>
            <span class="font-mono font-semibold text-foreground">{{ fmtMoney(preview.oldTotal) }}</span>
          </div>
          <template v-if="preview.totalReturnedUnits > 0 && !preview.allReturned">
            <div class="flex justify-between text-muted-foreground">
              <span>Remaining Items</span>
              <span class="font-mono text-foreground">{{ fmtMoney(preview.remainingSubtotal) }}</span>
            </div>
            <div v-if="preview.oldDiscount > 0 || preview.newDiscount > 0" class="flex justify-between text-muted-foreground">
              <span>Remaining Discount</span>
              <span class="font-mono text-foreground">- {{ fmtMoney(preview.newDiscount) }}</span>
            </div>
            <div v-if="preview.newDelivery > 0" class="flex justify-between text-muted-foreground">
              <span>Delivery Fee Kept</span>
              <span class="font-mono text-foreground">{{ fmtMoney(preview.newDelivery) }}</span>
            </div>
            <div class="flex justify-between text-foreground font-semibold">
              <span>New Remaining Total</span>
              <span class="font-mono">{{ fmtMoney(preview.newTotal) }}</span>
            </div>
          </template>
          <div class="flex justify-between border-t border-border pt-1.5 text-sm font-bold text-destructive">
            <span>Refund to Customer</span>
            <span class="font-mono">{{ fmtMoney(preview.refundTotal) }}</span>
          </div>
        </div>

        <p v-if="errorMsg" class="text-xs font-semibold text-destructive text-center">{{ errorMsg }}</p>
      </div>

      <DialogFooter class="gap-2 sm:gap-0 pt-2 border-t border-border">
        <Button variant="outline" size="sm" :disabled="submitting" @click="emit('update:open', false)">
          Keep Order
        </Button>
        <Button
          id="btn-confirm-partial-cancel"
          variant="destructive"
          size="sm"
          :disabled="submitting || preview.totalReturnedUnits === 0"
          class="gap-1.5"
          @click="handleSubmit"
        >
          <Loader2 v-if="submitting" :size="14" class="animate-spin" />
          <RotateCcw v-else :size="14" />
          <span v-if="preview.allReturned">Cancel Full Order</span>
          <span v-else-if="preview.totalReturnedUnits > 0">
            Return {{ preview.totalReturnedUnits }} (-{{ fmtMoney(preview.refundTotal) }})
          </span>
          <span v-else>Select Items</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
