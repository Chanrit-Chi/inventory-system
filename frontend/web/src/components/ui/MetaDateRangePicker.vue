<script setup lang="ts">
import { ref, shallowRef, computed, watch } from 'vue'
import { CalendarDate } from '@internationalized/date'
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { Popover, PopoverContent, PopoverTrigger, Button } from './index'
import { cn } from '@/lib/utils'
import {
  DATE_PRESET_OPTIONS,
  DEFAULT_ORDER_PRESETS,
  DEFAULT_STORE_TIMEZONE,
  getPresetLabel,
  getPresetRange,
  getStoreToday,
  safeParseCalendarDate,
  formatShortDisplayDate,
  formatDateRangeLabel,
  type DatePresetKey,
} from '@/utils/datePresets'

interface Props {
  dateFrom?: string
  dateTo?: string
  preset?: DatePresetKey
  presets?: DatePresetKey[]
  timezone?: string
  timezoneLabel?: string
  id?: string
  class?: string
  disabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  dateFrom: '',
  dateTo: '',
  preset: 'today',
  presets: () => DEFAULT_ORDER_PRESETS,
  timezone: DEFAULT_STORE_TIMEZONE,
  timezoneLabel: 'Phnom Penh Time (UTC+7)',
  id: undefined,
  class: undefined,
  disabled: false,
})

const emits = defineEmits<{
  (e: 'update:dateFrom', val: string): void
  (e: 'update:dateTo', val: string): void
  (e: 'update:preset', val: DatePresetKey): void
  (e: 'apply', payload: { dateFrom: string; dateTo: string; preset: DatePresetKey }): void
}>()

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const isOpen = ref(false)
const draftPreset = ref<DatePresetKey>(props.preset)
const draftStart = shallowRef<CalendarDate | null>(safeParseCalendarDate(props.dateFrom))
const draftEnd = shallowRef<CalendarDate | null>(safeParseCalendarDate(props.dateTo))
const selectingPhase = ref<'start' | 'end'>('start')
const hoverDate = shallowRef<CalendarDate | null>(null)

// Left calendar month anchor (right calendar always shows leftMonth + 1 month)
const storeToday = computed(() => getStoreToday(props.timezone))
const viewYear = ref(storeToday.value.year)
const viewMonth = ref(storeToday.value.month) // 1-12

const yearOptions = computed(() => {
  const curr = storeToday.value.year
  const years: number[] = []
  for (let y = curr - 5; y <= curr + 2; y++) {
    years.push(y)
  }
  return years
})

const leftMonthAnchor = computed(() => new CalendarDate(viewYear.value, viewMonth.value, 1))
const rightMonthAnchor = computed(() => leftMonthAnchor.value.add({ months: 1 }))

const activePresetOptions = computed(() => {
  const allowed = new Set(props.presets)
  return DATE_PRESET_OPTIONS.filter((o) => allowed.has(o.key))
})
const popularPresets = computed(() => activePresetOptions.value.filter((o) => o.group === 'popular'))
const morePresets = computed(() => activePresetOptions.value.filter((o) => o.group === 'more'))

const triggerLabel = computed(() =>
  formatDateRangeLabel(props.dateFrom || '', props.dateTo || '', props.preset)
)

const draftStartDisplay = computed(() =>
  draftPreset.value === 'allTime'
    ? 'All dates'
    : draftStart.value
    ? formatShortDisplayDate(draftStart.value.toString(), true)
    : 'Start date'
)
const draftEndDisplay = computed(() =>
  draftPreset.value === 'allTime'
    ? 'All dates'
    : draftEnd.value
    ? formatShortDisplayDate(draftEnd.value.toString(), true)
    : draftStart.value
    ? formatShortDisplayDate(draftStart.value.toString(), true)
    : 'End date'
)

function syncViewToDate(target: CalendarDate | null, preferRight = false) {
  const refDate = target || storeToday.value
  const anchor = preferRight
    ? new CalendarDate(refDate.year, refDate.month, 1).subtract({ months: 1 })
    : new CalendarDate(refDate.year, refDate.month, 1)
  viewYear.value = anchor.year
  viewMonth.value = anchor.month
}

function hydrateDraftFromProps() {
  draftPreset.value = props.preset
  draftStart.value = safeParseCalendarDate(props.dateFrom)
  draftEnd.value = safeParseCalendarDate(props.dateTo)
  selectingPhase.value = 'start'
  hoverDate.value = null
  if (draftStart.value && draftEnd.value && draftStart.value.month !== draftEnd.value.month) {
    syncViewToDate(draftStart.value, false)
  } else {
    syncViewToDate(draftEnd.value || draftStart.value || storeToday.value, false)
  }
}

watch(isOpen, (open) => {
  if (open) {
    hydrateDraftFromProps()
  }
})

function selectPreset(key: DatePresetKey) {
  draftPreset.value = key
  selectingPhase.value = 'start'
  hoverDate.value = null

  if (key === 'allTime') {
    draftStart.value = null
    draftEnd.value = null
    return
  }
  if (key === 'custom') {
    if (!draftStart.value) {
      draftStart.value = storeToday.value
      draftEnd.value = storeToday.value
    }
    return
  }
  const { dateFrom, dateTo } = getPresetRange(key, props.timezone)
  draftStart.value = safeParseCalendarDate(dateFrom)
  draftEnd.value = safeParseCalendarDate(dateTo)
  if (key === 'lastMonth' && draftStart.value) {
    syncViewToDate(draftStart.value, false)
  } else if (draftStart.value && draftEnd.value && (draftStart.value.month !== draftEnd.value.month || draftStart.value.year !== draftEnd.value.year)) {
    syncViewToDate(draftStart.value, false)
  } else {
    syncViewToDate(draftEnd.value || draftStart.value, false)
  }
}

function prevMonth() {
  const prev = leftMonthAnchor.value.subtract({ months: 1 })
  viewYear.value = prev.year
  viewMonth.value = prev.month
}

function nextMonth() {
  const next = leftMonthAnchor.value.add({ months: 1 })
  viewYear.value = next.year
  viewMonth.value = next.month
}

function onLeftMonthChange(e: Event) {
  viewMonth.value = Number((e.target as HTMLSelectElement).value)
}

function onLeftYearChange(e: Event) {
  viewYear.value = Number((e.target as HTMLSelectElement).value)
}

function onRightMonthChange(e: Event) {
  const nextMonthNum = Number((e.target as HTMLSelectElement).value)
  const rightAnchor = new CalendarDate(rightMonthAnchor.value.year, nextMonthNum, 1)
  const newLeft = rightAnchor.subtract({ months: 1 })
  viewYear.value = newLeft.year
  viewMonth.value = newLeft.month
}

function onRightYearChange(e: Event) {
  const nextYearNum = Number((e.target as HTMLSelectElement).value)
  const rightAnchor = new CalendarDate(nextYearNum, rightMonthAnchor.value.month, 1)
  const newLeft = rightAnchor.subtract({ months: 1 })
  viewYear.value = newLeft.year
  viewMonth.value = newLeft.month
}

interface DayCell {
  date: CalendarDate
  inMonth: boolean
  key: string
}

function buildMonthGrid(anchor: CalendarDate): DayCell[][] {
  const first = new CalendarDate(anchor.year, anchor.month, 1)
  const daysInMonth = first.calendar.getDaysInMonth(first)
  // Compute JS Sunday=0 weekday
  const firstJsDay = new Date(first.year, first.month - 1, 1).getDay()
  const cells: DayCell[] = []

  // Leading days from previous month
  for (let i = firstJsDay - 1; i >= 0; i--) {
    const d = first.subtract({ days: i + 1 })
    cells.push({ date: d, inMonth: false, key: `prev-${d.toString()}` })
  }
  // Days in month
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new CalendarDate(first.year, first.month, day)
    cells.push({ date: d, inMonth: true, key: d.toString() })
  }
  // Trailing days to fill full weeks
  const remainder = cells.length % 7
  if (remainder !== 0) {
    const last = new CalendarDate(first.year, first.month, daysInMonth)
    for (let i = 1; i <= 7 - remainder; i++) {
      const d = last.add({ days: i })
      cells.push({ date: d, inMonth: false, key: `next-${d.toString()}` })
    }
  }

  const weeks: DayCell[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7))
  }
  return weeks
}

const leftWeeks = computed(() => buildMonthGrid(leftMonthAnchor.value))
const rightWeeks = computed(() => buildMonthGrid(rightMonthAnchor.value))

function onDayClick(day: CalendarDate) {
  draftPreset.value = 'custom'
  if (selectingPhase.value === 'start' || !draftStart.value) {
    draftStart.value = day
    draftEnd.value = day
    selectingPhase.value = 'end'
  } else {
    if (day.compare(draftStart.value) < 0) {
      draftEnd.value = draftStart.value
      draftStart.value = day
    } else {
      draftEnd.value = day
    }
    selectingPhase.value = 'start'
    hoverDate.value = null
  }
}

function getEffectiveRange(): { start: CalendarDate | null; end: CalendarDate | null } {
  if (draftPreset.value === 'allTime') return { start: null, end: null }
  const s = draftStart.value
  let e = draftEnd.value || draftStart.value
  if (selectingPhase.value === 'end' && s && hoverDate.value) {
    if (hoverDate.value.compare(s) < 0) {
      return { start: hoverDate.value, end: s }
    }
    e = hoverDate.value
  }
  return { start: s, end: e }
}

function dayState(cell: DayCell) {
  if (!cell.inMonth) return 'outside'
  const { start, end } = getEffectiveRange()
  if (!start || !end) return 'normal'
  const cmpStart = cell.date.compare(start)
  const cmpEnd = cell.date.compare(end)
  if (cmpStart === 0 && cmpEnd === 0) return 'single'
  if (cmpStart === 0) return 'start'
  if (cmpEnd === 0) return 'end'
  if (cmpStart > 0 && cmpEnd < 0) return 'between'
  return 'normal'
}

function isToday(day: CalendarDate) {
  return day.compare(storeToday.value) === 0
}

function handleCancel() {
  isOpen.value = false
}

function handleUpdate() {
  const finalPreset = draftPreset.value
  const finalFrom = finalPreset === 'allTime' ? '' : (draftStart.value?.toString() || '')
  const finalTo = finalPreset === 'allTime' ? '' : ((draftEnd.value || draftStart.value)?.toString() || '')

  emits('update:preset', finalPreset)
  emits('update:dateFrom', finalFrom)
  emits('update:dateTo', finalTo)
  emits('apply', { dateFrom: finalFrom, dateTo: finalTo, preset: finalPreset })
  isOpen.value = false
}
</script>

<template>
  <Popover v-model:open="isOpen">
    <PopoverTrigger as-child>
      <button
        :id="id"
        type="button"
        :disabled="disabled"
        :class="
          cn(
            'inline-flex items-center justify-between gap-2 rounded-md border border-input bg-card px-2.5 h-8 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted/50 focus:outline-none focus:ring-2 focus:ring-ring/25 focus:border-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap select-none',
            props.class
          )
        "
      >
        <span class="inline-flex items-center gap-1.5 truncate">
          <CalendarIcon :size="13" class="shrink-0 text-muted-foreground" />
          <span class="truncate">{{ triggerLabel }}</span>
        </span>
        <ChevronDown :size="13" class="shrink-0 text-muted-foreground" />
      </button>
    </PopoverTrigger>

    <PopoverContent
      class="w-auto p-0 border border-border shadow-xl rounded-xl overflow-hidden bg-card max-w-[calc(100vw-24px)]"
      align="start"
      :side-offset="6"
    >
      <div class="flex flex-col sm:flex-row">
        <!-- Left Preset Radio Sidebar -->
        <div class="sm:w-44 border-b sm:border-b-0 sm:border-r border-border bg-surface-subtle/60 p-2.5 flex flex-row sm:flex-col gap-0.5 overflow-x-auto sm:overflow-x-visible">
          <div class="hidden sm:block text-[11px] font-semibold text-foreground px-2 pb-1">
            Popular
          </div>

          <button
            v-for="opt in popularPresets"
            :key="opt.key"
            :id="`date-preset-${opt.key}`"
            type="button"
            class="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap text-left"
            :class="draftPreset === opt.key ? 'bg-primary/10 text-foreground font-semibold' : 'text-foreground/80 hover:bg-muted/70'"
            @click="selectPreset(opt.key)"
          >
            <span
              class="w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors"
              :class="draftPreset === opt.key ? 'border-primary' : 'border-border'"
            >
              <span
                v-if="draftPreset === opt.key"
                class="w-2 h-2 rounded-full bg-primary"
              />
            </span>
            <span>{{ opt.label }}</span>
          </button>

          <div class="hidden sm:block my-1.5 border-t border-border/80" />

          <button
            v-for="opt in morePresets"
            :key="opt.key"
            :id="`date-preset-${opt.key}`"
            type="button"
            class="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap text-left"
            :class="draftPreset === opt.key ? 'bg-primary/10 text-foreground font-semibold' : 'text-foreground/80 hover:bg-muted/70'"
            @click="selectPreset(opt.key)"
          >
            <span
              class="w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors"
              :class="draftPreset === opt.key ? 'border-primary' : 'border-border'"
            >
              <span
                v-if="draftPreset === opt.key"
                class="w-2 h-2 rounded-full bg-primary"
              />
            </span>
            <span>{{ opt.label }}</span>
          </button>
        </div>

        <!-- Right Dual-Month Calendar Pane -->
        <div class="flex flex-col">
          <div class="p-3.5 flex flex-col sm:flex-row gap-4">
            <!-- Left Month -->
            <div class="w-[238px]">
              <div class="flex items-center justify-between gap-1 mb-2.5">
                <button
                  type="button"
                  class="h-7 w-7 inline-flex items-center justify-center rounded-md border border-transparent hover:border-border hover:bg-muted text-foreground cursor-pointer"
                  aria-label="Previous month"
                  @click="prevMonth"
                >
                  <ChevronLeft :size="15" />
                </button>

                <div class="flex items-center gap-1">
                  <select
                    aria-label="Left calendar month"
                    :value="viewMonth"
                    class="h-7 px-1.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
                    @change="onLeftMonthChange"
                  >
                    <option v-for="(name, idx) in MONTHS" :key="name" :value="idx + 1">
                      {{ name }}
                    </option>
                  </select>
                  <select
                    aria-label="Left calendar year"
                    :value="viewYear"
                    class="h-7 px-1.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
                    @change="onLeftYearChange"
                  >
                    <option v-for="yr in yearOptions" :key="yr" :value="yr">
                      {{ yr }}
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  class="sm:hidden h-7 w-7 inline-flex items-center justify-center rounded-md border border-transparent hover:border-border hover:bg-muted text-foreground cursor-pointer"
                  aria-label="Next month"
                  @click="nextMonth"
                >
                  <ChevronRight :size="15" />
                </button>
                <span class="hidden sm:inline-block w-7" />
              </div>

              <div class="grid grid-cols-7 mb-1">
                <div
                  v-for="wd in WEEKDAYS"
                  :key="`l-${wd}`"
                  class="h-7 flex items-center justify-center text-[11px] font-medium text-muted-foreground"
                >
                  {{ wd }}
                </div>
              </div>

              <div class="grid gap-y-0.5">
                <div
                  v-for="(week, wi) in leftWeeks"
                  :key="`lw-${wi}`"
                  class="grid grid-cols-7"
                >
                  <button
                    v-for="cell in week"
                    :key="cell.key"
                    type="button"
                    :disabled="!cell.inMonth"
                    class="h-8 w-full text-xs font-medium transition-colors flex items-center justify-center cursor-pointer"
                    :class="[
                      !cell.inMonth && 'text-muted-foreground/30 cursor-default pointer-events-none',
                      cell.inMonth && dayState(cell) === 'normal' && 'rounded-md text-foreground hover:bg-muted',
                      cell.inMonth && dayState(cell) === 'between' && 'bg-primary/15 text-foreground rounded-none',
                      cell.inMonth && dayState(cell) === 'start' && 'bg-primary text-primary-foreground rounded-l-md font-bold',
                      cell.inMonth && dayState(cell) === 'end' && 'bg-primary text-primary-foreground rounded-r-md font-bold',
                      cell.inMonth && dayState(cell) === 'single' && 'bg-primary text-primary-foreground rounded-md font-bold',
                      cell.inMonth && isToday(cell.date) && dayState(cell) === 'normal' && 'ring-1 ring-inset ring-primary/50 font-bold text-primary',
                    ]"
                    @click="onDayClick(cell.date)"
                    @mouseenter="hoverDate = cell.date"
                    @mouseleave="hoverDate = null"
                  >
                    {{ cell.date.day }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Right Month (desktop / tablet) -->
            <div class="hidden sm:block w-[238px]">
              <div class="flex items-center justify-between gap-1 mb-2.5">
                <span class="w-7" />

                <div class="flex items-center gap-1">
                  <select
                    aria-label="Right calendar month"
                    :value="rightMonthAnchor.month"
                    class="h-7 px-1.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
                    @change="onRightMonthChange"
                  >
                    <option v-for="(name, idx) in MONTHS" :key="name" :value="idx + 1">
                      {{ name }}
                    </option>
                  </select>
                  <select
                    aria-label="Right calendar year"
                    :value="rightMonthAnchor.year"
                    class="h-7 px-1.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
                    @change="onRightYearChange"
                  >
                    <option v-for="yr in yearOptions" :key="yr" :value="yr">
                      {{ yr }}
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  class="h-7 w-7 inline-flex items-center justify-center rounded-md border border-transparent hover:border-border hover:bg-muted text-foreground cursor-pointer"
                  aria-label="Next month"
                  @click="nextMonth"
                >
                  <ChevronRight :size="15" />
                </button>
              </div>

              <div class="grid grid-cols-7 mb-1">
                <div
                  v-for="wd in WEEKDAYS"
                  :key="`r-${wd}`"
                  class="h-7 flex items-center justify-center text-[11px] font-medium text-muted-foreground"
                >
                  {{ wd }}
                </div>
              </div>

              <div class="grid gap-y-0.5">
                <div
                  v-for="(week, wi) in rightWeeks"
                  :key="`rw-${wi}`"
                  class="grid grid-cols-7"
                >
                  <button
                    v-for="cell in week"
                    :key="cell.key"
                    type="button"
                    :disabled="!cell.inMonth"
                    class="h-8 w-full text-xs font-medium transition-colors flex items-center justify-center cursor-pointer"
                    :class="[
                      !cell.inMonth && 'text-muted-foreground/30 cursor-default pointer-events-none',
                      cell.inMonth && dayState(cell) === 'normal' && 'rounded-md text-foreground hover:bg-muted',
                      cell.inMonth && dayState(cell) === 'between' && 'bg-primary/15 text-foreground rounded-none',
                      cell.inMonth && dayState(cell) === 'start' && 'bg-primary text-primary-foreground rounded-l-md font-bold',
                      cell.inMonth && dayState(cell) === 'end' && 'bg-primary text-primary-foreground rounded-r-md font-bold',
                      cell.inMonth && dayState(cell) === 'single' && 'bg-primary text-primary-foreground rounded-md font-bold',
                      cell.inMonth && isToday(cell.date) && dayState(cell) === 'normal' && 'ring-1 ring-inset ring-primary/50 font-bold text-primary',
                    ]"
                    @click="onDayClick(cell.date)"
                    @mouseenter="hoverDate = cell.date"
                    @mouseleave="hoverDate = null"
                  >
                    {{ cell.date.day }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Selected Range Readout -->
          <div class="px-3.5 pb-3 flex flex-wrap items-center gap-2">
            <span class="h-8 px-2.5 inline-flex items-center rounded-md border border-border bg-surface-subtle text-xs font-medium text-foreground">
              {{ getPresetLabel(draftPreset) }}
            </span>
            <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span class="h-8 px-2.5 inline-flex items-center rounded-md border border-input bg-card text-foreground font-medium tabular-nums min-w-[104px] justify-center">
                {{ draftStartDisplay }}
              </span>
              <span>–</span>
              <span class="h-8 px-2.5 inline-flex items-center rounded-md border border-input bg-card text-foreground font-medium tabular-nums min-w-[104px] justify-center">
                {{ draftEndDisplay }}
              </span>
            </div>
          </div>

          <!-- Footer Bar -->
          <div class="px-3.5 py-2.5 border-t border-border bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] text-muted-foreground">
              Dates are shown in {{ timezoneLabel }}
            </span>
            <div class="flex items-center gap-2 ml-auto">
              <Button
                id="btn-date-cancel"
                variant="secondary"
                size="sm"
                class="h-8 px-3 text-xs"
                @click="handleCancel"
              >
                Cancel
              </Button>
              <Button
                id="btn-date-update"
                variant="primary"
                size="sm"
                class="h-8 px-3.5 text-xs"
                @click="handleUpdate"
              >
                Update
              </Button>
            </div>
          </div>
        </div>
      </div>
    </PopoverContent>
  </Popover>
</template>
