<script setup lang="ts">
import { ref, computed } from 'vue'
import { SlidersHorizontal, Plus, X, Check } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { sortAttributeValues } from '@/utils/variantSort'

export interface ProductOptionItem {
  name: string
  values: string[]
}

export interface AvailableAttribute {
  id: string
  name: string
  values: Array<{ id?: string; value_name?: string; value?: string; sort_order?: number | string | null } | string>
}

interface Props {
  modelValue: ProductOptionItem[]
  attributes?: AvailableAttribute[]
}

const props = withDefaults(defineProps<Props>(), {
  attributes: () => [],
})

const emit = defineEmits<{
  'update:modelValue': [value: ProductOptionItem[]]
}>()

const showAddRow = ref(false)
const customOptionName = ref('')
const newValueDrafts = ref<Record<string, string>>({})

const existingNames = computed(() =>
  new Set(props.modelValue.map((o) => o.name.trim().toLowerCase()))
)

const unusedAttributes = computed(() =>
  props.attributes.filter((a) => !existingNames.value.has(a.name.trim().toLowerCase()))
)

function getAttributeSuggestions(optionName: string): string[] {
  const match = props.attributes.find(
    (a) => a.name.trim().toLowerCase() === optionName.trim().toLowerCase()
  )
  if (!match) return []
  const sorted = sortAttributeValues(
    match.values.map((v) =>
      typeof v === 'string'
        ? { value_name: v, sort_order: 0 }
        : { value_name: v.value_name || v.value || '', sort_order: v.sort_order ?? 0 }
    ),
    match.name
  )
  return sorted.map((v) => String(v.value_name || '').trim()).filter(Boolean)
}

function addOptionByName(rawName: string) {
  const name = rawName.trim()
  if (!name || existingNames.value.has(name.toLowerCase())) return
  emit('update:modelValue', [...props.modelValue, { name, values: [] }])
  customOptionName.value = ''
  showAddRow.value = false
}

function removeOption(name: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((o) => o.name !== name)
  )
}

function toggleValue(optionName: string, val: string) {
  const next = props.modelValue.map((o) => {
    if (o.name !== optionName) return o
    const exists = o.values.some((v) => v.toLowerCase() === val.toLowerCase())
    return {
      ...o,
      values: exists
        ? o.values.filter((v) => v.toLowerCase() !== val.toLowerCase())
        : [...o.values, val],
    }
  })
  emit('update:modelValue', next)
}

function addCustomValue(optionName: string) {
  const draft = (newValueDrafts.value[optionName] || '').trim()
  if (!draft) return
  const parts = draft
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  const next = props.modelValue.map((o) => {
    if (o.name !== optionName) return o
    const merged = [...o.values]
    for (const part of parts) {
      if (!merged.some((v) => v.toLowerCase() === part.toLowerCase())) {
        merged.push(part)
      }
    }
    return { ...o, values: merged }
  })
  emit('update:modelValue', next)
  newValueDrafts.value[optionName] = ''
}

function selectAllValues(optionName: string) {
  const suggestions = getAttributeSuggestions(optionName)
  if (suggestions.length === 0) return
  const next = props.modelValue.map((o) => {
    if (o.name !== optionName) return o
    const merged = [...o.values]
    for (const val of suggestions) {
      if (!merged.some((v) => v.toLowerCase() === val.toLowerCase())) {
        merged.push(val)
      }
    }
    return { ...o, values: merged }
  })
  emit('update:modelValue', next)
}

function clearValues(optionName: string) {
  emit(
    'update:modelValue',
    props.modelValue.map((o) => (o.name === optionName ? { ...o, values: [] } : o))
  )
}

function getAllDisplayValues(opt: ProductOptionItem): string[] {
  const suggestions = getAttributeSuggestions(opt.name)
  const combined = [...suggestions]
  for (const v of opt.values) {
    if (!combined.some((c) => c.toLowerCase() === v.toLowerCase())) {
      combined.push(v)
    }
  }
  return combined
}

function isSelected(opt: ProductOptionItem, val: string): boolean {
  return opt.values.some((v) => v.toLowerCase() === val.toLowerCase())
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <div class="flex items-center gap-1.5">
          <SlidersHorizontal class="h-4 w-4 text-primary" />
          <h3 class="font-display font-bold text-sm text-foreground">
            Product Options
          </h3>
        </div>
        <p class="text-[11px] text-muted-foreground">
          Non-stock choices picked at POS (e.g. Color, Material, Fit) without creating extra SKU rows.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="h-8 text-xs shrink-0"
        @click="showAddRow = !showAddRow"
      >
        <Plus class="h-3.5 w-3.5 mr-1" />
        Add Option
      </Button>
    </div>

    <!-- Add Option Picker / Custom Input -->
    <div
      v-if="showAddRow"
      class="p-3 rounded-xl border border-primary/30 bg-primary/5 space-y-2.5"
    >
      <div v-if="unusedAttributes.length > 0" class="flex flex-wrap gap-1.5">
        <button
          v-for="attr in unusedAttributes"
          :key="attr.id"
          type="button"
          class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-card border border-border hover:border-primary hover:text-primary transition-colors cursor-pointer"
          @click="addOptionByName(attr.name)"
        >
          + {{ attr.name }}
        </button>
      </div>
      <div class="flex items-center gap-2">
        <Input
          v-model="customOptionName"
          type="text"
          placeholder="Or type custom option (e.g. Color, Flavor, Material)..."
          class="h-8 text-xs bg-card"
          @keydown.enter.prevent="addOptionByName(customOptionName)"
        />
        <Button
          type="button"
          size="sm"
          class="h-8 text-xs shrink-0"
          :disabled="!customOptionName.trim()"
          @click="addOptionByName(customOptionName)"
        >
          Add
        </Button>
      </div>
    </div>

    <!-- Empty State -->
    <button
      v-if="modelValue.length === 0 && !showAddRow"
      type="button"
      class="w-full p-3 rounded-xl border border-dashed border-border bg-surface-subtle/50 text-xs text-muted-foreground hover:border-primary hover:text-foreground transition-colors cursor-pointer"
      @click="showAddRow = true"
    >
      + Add options (e.g. Color, Material, Flavor, Fit)
    </button>

    <!-- Option Cards -->
    <div v-else class="space-y-2.5">
      <div
        v-for="opt in modelValue"
        :key="opt.name"
        class="p-3 rounded-xl border border-border bg-card space-y-2.5"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-foreground">{{ opt.name }}</span>
            <span class="text-[11px] font-mono text-muted-foreground">
              {{ opt.values.length }} selected
            </span>
          </div>
          <div class="flex items-center gap-2">
            <button
              v-if="getAttributeSuggestions(opt.name).length > 0"
              type="button"
              class="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              @click="selectAllValues(opt.name)"
            >
              All
            </button>
            <button
              v-if="opt.values.length > 0"
              type="button"
              class="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
              @click="clearValues(opt.name)"
            >
              Clear
            </button>
            <button
              type="button"
              class="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
              title="Remove option"
              @click="removeOption(opt.name)"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- Value Pills -->
        <div v-if="getAllDisplayValues(opt).length > 0" class="flex flex-wrap gap-1.5">
          <button
            v-for="val in getAllDisplayValues(opt)"
            :key="val"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer"
            :class="isSelected(opt, val)
              ? 'bg-cta text-cta-foreground shadow-2xs'
              : 'bg-surface-subtle border border-border text-muted-foreground hover:border-cta hover:text-foreground'"
            @click="toggleValue(opt.name, val)"
          >
            <Check v-if="isSelected(opt, val)" class="h-3 w-3" />
            {{ val }}
          </button>
        </div>

        <!-- Add Custom Value Input -->
        <div class="flex items-center gap-2 pt-1">
          <Input
            v-model="newValueDrafts[opt.name]"
            type="text"
            :placeholder="`Add ${opt.name} value (comma-separated)...`"
            class="h-8 text-xs"
            @keydown.enter.prevent="addCustomValue(opt.name)"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-8 text-xs shrink-0"
            :disabled="!(newValueDrafts[opt.name] || '').trim()"
            @click="addCustomValue(opt.name)"
          >
            Add
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
