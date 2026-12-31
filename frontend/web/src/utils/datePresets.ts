import { CalendarDate, parseDate, today } from '@internationalized/date'

export type DatePresetKey =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'last90'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'allTime'
  | 'custom'

export interface DatePresetOption {
  key: DatePresetKey
  label: string
  group: 'popular' | 'more'
}

export const DATE_PRESET_OPTIONS: DatePresetOption[] = [
  { key: 'today', label: 'Today', group: 'popular' },
  { key: 'yesterday', label: 'Yesterday', group: 'popular' },
  { key: 'last7', label: 'Last 7 days', group: 'popular' },
  { key: 'last30', label: 'Last 30 days', group: 'popular' },
  { key: 'last90', label: 'Last 90 days', group: 'more' },
  { key: 'thisMonth', label: 'This month', group: 'more' },
  { key: 'lastMonth', label: 'Last month', group: 'more' },
  { key: 'thisYear', label: 'This year', group: 'more' },
  { key: 'allTime', label: 'All time', group: 'more' },
  { key: 'custom', label: 'Custom', group: 'more' },
]

export const DEFAULT_ORDER_PRESETS: DatePresetKey[] = [
  'today',
  'yesterday',
  'last7',
  'last30',
  'thisMonth',
  'lastMonth',
  'allTime',
  'custom',
]

export const DEFAULT_REPORT_PRESETS: DatePresetKey[] = [
  'today',
  'yesterday',
  'last7',
  'last30',
  'last90',
  'thisMonth',
  'lastMonth',
  'thisYear',
  'custom',
]

export const DEFAULT_STORE_TIMEZONE = 'Asia/Phnom_Penh'

export function getPresetLabel(key: DatePresetKey): string {
  return DATE_PRESET_OPTIONS.find((o) => o.key === key)?.label || 'Custom'
}

export function getStoreToday(timezone = DEFAULT_STORE_TIMEZONE): CalendarDate {
  try {
    return today(timezone)
  } catch {
    const now = new Date()
    return new CalendarDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
  }
}

export function getPresetRange(
  preset: Exclude<DatePresetKey, 'custom'>,
  timezone = DEFAULT_STORE_TIMEZONE
): { dateFrom: string; dateTo: string } {
  if (preset === 'allTime') {
    return { dateFrom: '', dateTo: '' }
  }

  const now = getStoreToday(timezone)
  let start: CalendarDate = now
  let end: CalendarDate = now

  if (preset === 'yesterday') {
    const y = now.subtract({ days: 1 })
    start = y
    end = y
  } else if (preset === 'last7') {
    start = now.subtract({ days: 6 })
    end = now
  } else if (preset === 'last30') {
    start = now.subtract({ days: 29 })
    end = now
  } else if (preset === 'last90') {
    start = now.subtract({ days: 89 })
    end = now
  } else if (preset === 'thisMonth') {
    start = new CalendarDate(now.year, now.month, 1)
    end = now
  } else if (preset === 'lastMonth') {
    const prevMonth = now.subtract({ months: 1 })
    start = new CalendarDate(prevMonth.year, prevMonth.month, 1)
    end = new CalendarDate(now.year, now.month, 1).subtract({ days: 1 })
  } else if (preset === 'thisYear') {
    start = new CalendarDate(now.year, 1, 1)
    end = now
  }

  return {
    dateFrom: start.toString(),
    dateTo: end.toString(),
  }
}

export function safeParseCalendarDate(val?: string | null): CalendarDate | null {
  if (!val) return null
  const match = String(val).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  try {
    return parseDate(`${match[1]}-${match[2]}-${match[3]}`)
  } catch {
    return null
  }
}

export function formatShortDisplayDate(val?: string | null, includeYear = true): string {
  const cd = safeParseCalendarDate(val)
  if (!cd) return ''
  const d = new Date(cd.year, cd.month - 1, cd.day)
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  })
}

export function formatDateRangeLabel(
  dateFrom: string,
  dateTo: string,
  preset?: DatePresetKey
): string {
  if (preset === 'allTime' || (!dateFrom && !dateTo)) {
    return 'All time'
  }
  const fromCd = safeParseCalendarDate(dateFrom)
  const toCd = safeParseCalendarDate(dateTo)
  if (!fromCd && !toCd) return 'All time'

  const start = fromCd || toCd!
  const end = toCd || fromCd!
  const sameDay = start.compare(end) === 0
  const rangeText = sameDay
    ? formatShortDisplayDate(start.toString(), true)
    : start.year === end.year
    ? `${formatShortDisplayDate(start.toString(), false)} – ${formatShortDisplayDate(end.toString(), true)}`
    : `${formatShortDisplayDate(start.toString(), true)} – ${formatShortDisplayDate(end.toString(), true)}`

  if (preset && preset !== 'custom') {
    return `${getPresetLabel(preset)}: ${rangeText}`
  }
  return rangeText
}
