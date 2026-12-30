import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Modal,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import type {
  ProductAnalyticsReport,
  ProductAnalyticsRow,
  ProductAnalyticsVariant,
  StockInPrefillItem,
} from '../../../types'

export type ProductsSubTab = 'top' | 'trending' | 'restock'
export type ProductPeriod = '7d' | '30d' | '90d' | 'year' | 'custom'
type TopSortKey = 'units_sold' | 'revenue' | 'gross_profit'
type PriorityFilter = 'all' | 'restock_now' | 'plan_ahead' | 'slow_overstock'

export interface ReportProductsTabProps {
  report: ProductAnalyticsReport | null
  loading: boolean
  error: string | null
  period: ProductPeriod
  setPeriod: (p: ProductPeriod) => void
  dateFrom: string
  setDateFrom: (d: string) => void
  dateTo: string
  setDateTo: (d: string) => void
  velocityDays: number
  setVelocityDays: (d: number) => void
  leadDays: number
  setLeadDays: (d: number) => void
  coverDays: number
  setCoverDays: (d: number) => void
  subTab: ProductsSubTab
  setSubTab: (t: ProductsSubTab) => void
  onApply: () => void
  onRestockPrefill?: (items: StockInPrefillItem[]) => void
}

const PRIORITY_META: Record<
  ProductAnalyticsVariant['priority'],
  { label: string; dot: string; bg: string; text: string }
> = {
  restock_now: { label: 'Restock Now', dot: '#DC2626', bg: '#FEE2E2', text: '#991B1B' },
  plan_ahead: { label: 'Plan Ahead', dot: '#D97706', bg: '#FEF3C7', text: '#92400E' },
  healthy: { label: 'Healthy', dot: '#059669', bg: '#DCFCE7', text: '#065F46' },
  slow_overstock: { label: 'Slow / Overstock', dot: '#64748B', bg: '#F1F5F9', text: '#475569' },
}

const fmtMoney = (n: number) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const ReportProductsTab: React.FC<ReportProductsTabProps> = ({
  report,
  loading,
  error,
  period,
  setPeriod,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  velocityDays,
  setVelocityDays,
  leadDays,
  setLeadDays,
  coverDays,
  setCoverDays,
  subTab,
  setSubTab,
  onApply,
  onRestockPrefill,
}) => {
  const [topSort, setTopSort] = useState<TopSortKey>('units_sold')
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('restock_now')
  const [searchQuery, setSearchQuery] = useState('')
  const [detailProduct, setDetailProduct] = useState<ProductAnalyticsRow | null>(null)

  const maxSizeUnits = useMemo(() => {
    const list = report?.size_demand || []
    const m = Math.max(0, ...list.map((x) => x.units))
    return m > 0 ? m : 1
  }, [report?.size_demand])

  const topRows = useMemo(() => {
    const rows = [...(report?.top_selling || [])]
    rows.sort((a, b) => (b[topSort] || 0) - (a[topSort] || 0))
    return rows
  }, [report?.top_selling, topSort])

  const trendingRows = useMemo(() => report?.trending || [], [report?.trending])

  const restockRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return (report?.restock_planner || []).filter((r) => {
      if (priorityFilter !== 'all' && r.restock_priority !== priorityFilter) {
        return false
      }
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        (r.barcode || '').toLowerCase().includes(q) ||
        r.variants.some(
          (v) =>
            (v.sku || '').toLowerCase().includes(q) ||
            (v.barcode || '').toLowerCase().includes(q)
        )
      )
    })
  }, [report?.restock_planner, priorityFilter, searchQuery])

  const handleStageProduct = (row: ProductAnalyticsRow) => {
    if (!onRestockPrefill) return
    const suggested = row.variants.filter((v) => v.suggested_qty > 0)
    const targets = suggested.length > 0 ? suggested : row.variants.slice(0, 1)
    if (targets.length === 0) return

    const items: StockInPrefillItem[] = targets.map((v) => ({
      variant_id: v.variant_id,
      product_id: row.product_id,
      parent_product_name: row.name,
      name: row.variants.length > 1 ? `${row.name} (${v.label})` : row.name,
      sku: v.sku,
      barcode: v.barcode ?? null,
      category: row.category,
      quantity: Math.max(1, v.suggested_qty || 1),
      unit_cost: Number(v.unit_cost || 0),
      current_stock: v.on_hand,
    }))
    setDetailProduct(null)
    onRestockPrefill(items)
  }

  const handleStageVariant = (row: ProductAnalyticsRow, v: ProductAnalyticsVariant) => {
    if (!onRestockPrefill) return
    setDetailProduct(null)
    onRestockPrefill([
      {
        variant_id: v.variant_id,
        product_id: row.product_id,
        parent_product_name: row.name,
        name: `${row.name} (${v.label})`,
        sku: v.sku,
        barcode: v.barcode ?? null,
        category: row.category,
        quantity: Math.max(1, v.suggested_qty || 1),
        unit_cost: Number(v.unit_cost || 0),
        current_stock: v.on_hand,
      },
    ])
  }

  const handleSelectPreset = (key: ProductPeriod) => {
    setPeriod(key)
    const now = new Date()
    const fmt = (d: Date) => d.toISOString().slice(0, 10)
    if (key === '7d') {
      setDateFrom(fmt(new Date(now.getTime() - 6 * 86400000)))
      setDateTo(fmt(now))
    } else if (key === '30d') {
      setDateFrom(fmt(new Date(now.getTime() - 29 * 86400000)))
      setDateTo(fmt(now))
    } else if (key === '90d') {
      setDateFrom(fmt(new Date(now.getTime() - 89 * 86400000)))
      setDateTo(fmt(now))
    } else if (key === 'year') {
      setDateFrom(fmt(new Date(now.getFullYear(), 0, 1)))
      setDateTo(fmt(now))
    }
  }

  const summary = report?.summary

  return (
    <View style={s.container}>
      {/* Unified Filter Card */}
      <View style={s.filterCard}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.periodRow}>
          {(
            [
              { key: '7d', label: '7D' },
              { key: '30d', label: '30D' },
              { key: '90d', label: '90D' },
              { key: 'year', label: 'Year' },
              { key: 'custom', label: 'Custom' },
            ] as Array<{ key: ProductPeriod; label: string }>
          ).map((item) => {
            const active = period === item.key
            return (
              <TouchableOpacity
                key={item.key}
                style={[s.periodPill, active && s.periodPillActive]}
                onPress={() => handleSelectPreset(item.key)}
                activeOpacity={0.75}
              >
                <Text style={[s.periodPillText, active && s.periodPillTextActive]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {period === 'custom' && (
          <View style={s.dateInputRow}>
            <View style={s.dateInputWrap}>
              <Text style={s.inputMiniLabel}>From</Text>
              <TextInput
                style={s.dateInput}
                value={dateFrom}
                onChangeText={setDateFrom}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={tokens.colors.textMuted}
              />
            </View>
            <View style={s.dateInputWrap}>
              <Text style={s.inputMiniLabel}>To</Text>
              <TextInput
                style={s.dateInput}
                value={dateTo}
                onChangeText={setDateTo}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={tokens.colors.textMuted}
              />
            </View>
          </View>
        )}

        <View style={s.paramsRow}>
          <View style={s.paramBox}>
            <Text style={s.inputMiniLabel}>Velocity</Text>
            <View style={s.miniStepper}>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setVelocityDays(Math.max(1, velocityDays - 5))}
              >
                <Ionicons name="remove" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
              <Text style={s.miniStepVal}>{velocityDays}d</Text>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setVelocityDays(Math.min(180, velocityDays + 5))}
              >
                <Ionicons name="add" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.paramBox}>
            <Text style={s.inputMiniLabel}>Lead</Text>
            <View style={s.miniStepper}>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setLeadDays(Math.max(1, leadDays - 1))}
              >
                <Ionicons name="remove" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
              <Text style={s.miniStepVal}>{leadDays}d</Text>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setLeadDays(Math.min(90, leadDays + 1))}
              >
                <Ionicons name="add" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.paramBox}>
            <Text style={s.inputMiniLabel}>Cover</Text>
            <View style={s.miniStepper}>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setCoverDays(Math.max(7, coverDays - 5))}
              >
                <Ionicons name="remove" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
              <Text style={s.miniStepVal}>{coverDays}d</Text>
              <TouchableOpacity
                style={s.miniStepBtn}
                onPress={() => setCoverDays(Math.min(180, coverDays + 5))}
              >
                <Ionicons name="add" size={12} color={tokens.colors.onBackground} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <TouchableOpacity style={s.applyBtn} onPress={onApply} activeOpacity={0.85} disabled={loading}>
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={s.applyBtnText}>Apply Filters</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Error State */}
      {Boolean(error && !loading) && (
        <View style={s.errorBox}>
          <Ionicons name="alert-circle-outline" size={18} color="#DC2626" />
          <Text style={s.errorText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity style={s.retryBtn} onPress={onApply}>
            <Text style={s.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 2x2 Summary KPI Strip */}
      <View style={s.kpiGrid}>
        <TouchableOpacity
          style={s.kpiCard}
          activeOpacity={0.75}
          onPress={() => {
            setSubTab('restock')
            setPriorityFilter('restock_now')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#DC2626' }]} />
            <Text style={s.kpiLabel}>Restock Now</Text>
          </View>
          <Text style={[s.kpiVal, (summary?.restock_now_count ?? 0) > 0 && { color: '#DC2626' }]}>
            {summary?.restock_now_count ?? 0}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.kpiCard}
          activeOpacity={0.75}
          onPress={() => {
            setSubTab('restock')
            setPriorityFilter('plan_ahead')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#D97706' }]} />
            <Text style={s.kpiLabel}>Plan Ahead</Text>
          </View>
          <Text style={[s.kpiVal, (summary?.plan_ahead_count ?? 0) > 0 && { color: '#D97706' }]}>
            {summary?.plan_ahead_count ?? 0}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.kpiCard}
          activeOpacity={0.75}
          onPress={() => {
            setSubTab('restock')
            setPriorityFilter('slow_overstock')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#64748B' }]} />
            <Text style={s.kpiLabel}>Slow / Overstock</Text>
          </View>
          <Text style={s.kpiVal}>{summary?.slow_overstock_count ?? 0}</Text>
        </TouchableOpacity>

        <View style={s.kpiCard}>
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#059669' }]} />
            <Text style={s.kpiLabel}>Reorder Budget</Text>
          </View>
          <Text style={[s.kpiVal, { color: '#059669', fontSize: 17 }]}>
            {fmtMoney(summary?.reorder_budget ?? 0)}
          </Text>
        </View>
      </View>

      {/* Sub-Tab Switcher */}
      <View style={s.subTabBar}>
        {(
          [
            { key: 'top', label: 'Top 25', icon: 'trophy-outline' },
            { key: 'trending', label: 'Trending', icon: 'trending-up-outline' },
            { key: 'restock', label: 'Restock', icon: 'layers-outline' },
          ] as Array<{ key: ProductsSubTab; label: string; icon: any }>
        ).map((tab) => {
          const active = subTab === tab.key
          return (
            <TouchableOpacity
              key={tab.key}
              style={[s.subTabBtn, active && s.subTabBtnActive]}
              onPress={() => setSubTab(tab.key)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={tab.icon}
                size={14}
                color={active ? tokens.colors.onPrimary : tokens.colors.secondary}
              />
              <Text style={[s.subTabText, active && s.subTabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          )
        })}
      </View>

      {loading && !report ? (
        <View style={s.centerState}>
          <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
          <Text style={s.emptyText}>Loading product analytics...</Text>
        </View>
      ) : null}

      {/* SUB-TAB 1: TOP 25 + SIZE DEMAND BREAKDOWN */}
      {subTab === 'top' && (
        <View style={s.sectionWrap}>
          {/* Size Demand Breakdown Card */}
          {Boolean(report?.size_demand?.length) && (
            <View style={s.sizeCard}>
              <Text style={s.cardHeading}>Size Demand Breakdown</Text>
              <Text style={s.cardSub}>Helps balance size ratios when reordering</Text>
              <View style={{ gap: 8, marginTop: 10 }}>
                {(report?.size_demand || []).map((sz) => (
                  <View key={sz.label} style={s.sizeRow}>
                    <Text style={s.sizeLabel}>{sz.label}</Text>
                    <View style={s.sizeBarTrack}>
                      <View
                        style={[
                          s.sizeBarFill,
                          { width: `${Math.max(4, Math.round((sz.units / maxSizeUnits) * 100))}%` },
                        ]}
                      />
                    </View>
                    <Text style={s.sizeCount}>{sz.units}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={s.sortRow}>
            <Text style={s.sortLabel}>Sort:</Text>
            {(
              [
                { key: 'units_sold', label: 'Units' },
                { key: 'revenue', label: 'Revenue' },
                { key: 'gross_profit', label: 'Profit' },
              ] as Array<{ key: TopSortKey; label: string }>
            ).map((opt) => (
              <TouchableOpacity
                key={opt.key}
                style={[s.chipBtn, topSort === opt.key && s.chipBtnActive]}
                onPress={() => setTopSort(opt.key)}
              >
                <Text style={[s.chipText, topSort === opt.key && s.chipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {topRows.length === 0 ? (
            <View style={s.centerState}>
              <Ionicons name="bar-chart-outline" size={28} color={tokens.colors.outline} />
              <Text style={s.emptyText}>No product sales in this period.</Text>
            </View>
          ) : (
            topRows.map((row, idx) => (
              <TouchableOpacity
                key={row.product_id}
                style={s.rowCard}
                onPress={() => setDetailProduct(row)}
                activeOpacity={0.75}
              >
                <View style={s.rankCircle}>
                  <Text style={s.rankText}>#{idx + 1}</Text>
                </View>

                {row.image_url ? (
                  <Image source={{ uri: row.image_url }} style={s.thumb} contentFit="cover" />
                ) : (
                  <View style={s.thumbFallback}>
                    <Ionicons name="shirt-outline" size={16} color={tokens.colors.secondary} />
                  </View>
                )}

                <View style={s.rowMain}>
                  <Text style={s.rowTitle} numberOfLines={1}>
                    {row.name}
                  </Text>
                  <View style={s.metaRow}>
                    {Boolean(row.barcode) && (
                      <>
                        <Text style={s.metaCode}>{row.barcode}</Text>
                        <Text style={s.metaDot}>·</Text>
                      </>
                    )}
                    <Text style={s.metaText}>{row.units_sold} sold</Text>
                  </View>
                </View>

                <View style={s.rowRight}>
                  <Text style={s.moneyMain}>
                    {fmtMoney(topSort === 'gross_profit' ? row.gross_profit : row.revenue)}
                  </Text>
                  <Text style={[s.moneySub, { color: '#059669' }]}>
                    {topSort === 'gross_profit'
                      ? `Rev ${fmtMoney(row.revenue)}`
                      : `Profit ${fmtMoney(row.gross_profit)}`}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      )}

      {/* SUB-TAB 2: TRENDING */}
      {subTab === 'trending' && (
        <View style={s.sectionWrap}>
          {trendingRows.length === 0 ? (
            <View style={s.centerState}>
              <Ionicons name="trending-up-outline" size={28} color={tokens.colors.outline} />
              <Text style={s.emptyText}>No products meet the trend threshold (3+ units).</Text>
            </View>
          ) : (
            trendingRows.map((row) => {
              const badge =
                row.trend_status === 'rising'
                  ? { label: `↑ +${row.growth_pct.toFixed(0)}%`, bg: '#DCFCE7', text: '#065F46' }
                  : row.trend_status === 'new'
                  ? { label: 'New', bg: '#E0F2FE', text: '#0369A1' }
                  : row.trend_status === 'cooling'
                  ? { label: `↓ ${row.growth_pct.toFixed(0)}%`, bg: '#FEE2E2', text: '#991B1B' }
                  : { label: `${row.growth_pct >= 0 ? '+' : ''}${row.growth_pct.toFixed(0)}%`, bg: '#F1F5F9', text: '#475569' }

              return (
                <TouchableOpacity
                  key={row.product_id}
                  style={s.rowCard}
                  onPress={() => setDetailProduct(row)}
                  activeOpacity={0.75}
                >
                  {row.image_url ? (
                    <Image source={{ uri: row.image_url }} style={s.thumb} contentFit="cover" />
                  ) : (
                    <View style={s.thumbFallback}>
                      <Ionicons name="shirt-outline" size={16} color={tokens.colors.secondary} />
                    </View>
                  )}

                  <View style={s.rowMain}>
                    <Text style={s.rowTitle} numberOfLines={1}>
                      {row.name}
                    </Text>
                    <View style={s.metaRow}>
                      <Text style={s.metaText}>
                        {row.units_sold} vs {row.prev_units_sold} prev
                      </Text>
                      <Text style={s.metaDot}>·</Text>
                      <Text style={s.metaText}>Top: {row.top_size}</Text>
                    </View>
                  </View>

                  <View style={s.rowRight}>
                    <View style={[s.statusPill, { backgroundColor: badge.bg }]}>
                      <Text style={[s.statusPillText, { color: badge.text }]}>{badge.label}</Text>
                    </View>
                    <Text style={s.moneySub}>{fmtMoney(row.revenue)}</Text>
                  </View>
                </TouchableOpacity>
              )
            })
          )}
        </View>
      )}

      {/* SUB-TAB 3: RESTOCK PLANNER */}
      {subTab === 'restock' && (
        <View style={s.sectionWrap}>
          {/* Search Bar */}
          <View style={s.searchBox}>
            <Ionicons name="search-outline" size={16} color={tokens.colors.secondary} />
            <TextInput
              style={s.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Filter product or barcode..."
              placeholderTextColor={tokens.colors.textMuted}
            />
            {Boolean(searchQuery) && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color={tokens.colors.secondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Priority Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filterChipRow}
          >
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'restock_now', label: `Restock Now (${summary?.restock_now_count ?? 0})` },
                { key: 'plan_ahead', label: `Plan Ahead (${summary?.plan_ahead_count ?? 0})` },
                { key: 'slow_overstock', label: `Slow / Overstock (${summary?.slow_overstock_count ?? 0})` },
              ] as Array<{ key: PriorityFilter; label: string }>
            ).map((chip) => {
              const active = priorityFilter === chip.key
              return (
                <TouchableOpacity
                  key={chip.key}
                  style={[s.chipBtn, active && s.chipBtnActiveDark]}
                  onPress={() => setPriorityFilter(chip.key)}
                >
                  <Text style={[s.chipText, active && s.chipTextActiveDark]}>{chip.label}</Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>

          {restockRows.length === 0 ? (
            <View style={s.centerState}>
              <Ionicons name="checkmark-circle-outline" size={28} color="#059669" />
              <Text style={s.emptyText}>No items match this filter.</Text>
            </View>
          ) : (
            restockRows.map((row) => {
              const pMeta = PRIORITY_META[row.restock_priority] || PRIORITY_META.healthy
              return (
                <TouchableOpacity
                  key={row.product_id}
                  style={s.plannerCard}
                  onPress={() => setDetailProduct(row)}
                  activeOpacity={0.78}
                >
                  <View style={s.plannerCardTop}>
                    <View style={s.rowMain}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={s.rowTitle} numberOfLines={1}>
                          {row.name}
                        </Text>
                        <View style={[s.statusPill, { backgroundColor: pMeta.bg }]}>
                          <Text style={[s.statusPillText, { color: pMeta.text }]}>{pMeta.label}</Text>
                        </View>
                      </View>
                      <Text style={s.metaCode}>
                        {row.barcode || '—'} · Stock: {row.current_stock} · Sold ({summary?.velocity_days ?? velocityDays}d): {row.recent_sold}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={tokens.colors.secondary} />
                  </View>

                  <View style={s.plannerMetricsRow}>
                    <View style={s.metricCol}>
                      <Text style={s.metricLbl}>Units/Day</Text>
                      <Text style={s.metricVal}>{row.daily_velocity.toFixed(2)}</Text>
                    </View>
                    <View style={s.metricCol}>
                      <Text style={s.metricLbl}>Days Left</Text>
                      <Text style={s.metricVal}>{row.days_left !== null ? `${row.days_left}d` : '—'}</Text>
                    </View>
                    <View style={s.metricCol}>
                      <Text style={s.metricLbl}>Suggest</Text>
                      <Text style={[s.metricVal, { color: tokens.colors.primaryContainer }]}>
                        {row.suggested_qty_total > 0 ? `+${row.suggested_qty_total}` : '—'}
                      </Text>
                    </View>
                    <View style={s.metricCol}>
                      <Text style={s.metricLbl}>Est. Cost</Text>
                      <Text style={s.metricVal}>
                        {row.suggested_cost > 0 ? fmtMoney(row.suggested_cost) : '—'}
                      </Text>
                    </View>
                  </View>

                  {Boolean(row.zero_stock_sizes?.length) && (
                    <View style={s.zeroStockRow}>
                      <Text style={s.zeroStockLbl}>Zero-Stock Sizes:</Text>
                      <Text style={s.zeroStockVal}>{row.zero_stock_sizes.join(', ')}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              )
            })
          )}
        </View>
      )}

      {/* Product Detail & Per-Size Breakdown Modal */}
      <Modal
        visible={Boolean(detailProduct)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailProduct(null)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={s.modalTitle} numberOfLines={1}>{detailProduct?.name}</Text>
                <Text style={s.metaCode}>
                  {detailProduct?.barcode || 'No barcode'} · {detailProduct?.category} · Stock: {detailProduct?.current_stock}
                </Text>
              </View>
              <TouchableOpacity
                style={s.modalCloseBtn}
                onPress={() => setDetailProduct(null)}
              >
                <Ionicons name="close" size={20} color={tokens.colors.secondary} />
              </TouchableOpacity>
            </View>

            {detailProduct && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
                <View style={s.detailStatsRow}>
                  <View style={s.detailStatBox}>
                    <Text style={s.metricLbl}>Sold</Text>
                    <Text style={s.detailStatVal}>{detailProduct.units_sold}</Text>
                  </View>
                  <View style={s.detailStatBox}>
                    <Text style={s.metricLbl}>Revenue</Text>
                    <Text style={s.detailStatVal}>{fmtMoney(detailProduct.revenue)}</Text>
                  </View>
                  <View style={s.detailStatBox}>
                    <Text style={s.metricLbl}>Est. Profit</Text>
                    <Text style={[s.detailStatVal, { color: '#059669' }]}>{fmtMoney(detailProduct.gross_profit)}</Text>
                  </View>
                </View>

                <Text style={s.sizeSectionHeading}>Per-Size Breakdown (S → 5XL)</Text>
                {detailProduct.variants.map((v) => {
                  const vMeta = PRIORITY_META[v.priority] || PRIORITY_META.healthy
                  return (
                    <View key={v.variant_id} style={s.variantRow}>
                      <View style={s.variantLeft}>
                        <View style={[s.dot, { backgroundColor: vMeta.dot }]} />
                        <View>
                          <Text style={s.variantLabel}>
                            {v.label} <Text style={s.metaCode}>({v.sku})</Text>
                          </Text>
                          <Text style={s.variantSub}>
                            Stock {v.on_hand} · Sold {v.recent_sold} · {v.daily_velocity.toFixed(2)}/d
                          </Text>
                        </View>
                      </View>
                      <View style={s.variantRight}>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={s.variantDays}>
                            {v.days_left !== null ? `${v.days_left}d` : '—'}
                          </Text>
                          <Text style={s.variantSuggest}>
                            {v.suggested_qty > 0 ? `+${v.suggested_qty}` : vMeta.label}
                          </Text>
                        </View>
                        {Boolean(onRestockPrefill) && (
                          <TouchableOpacity
                            style={s.variantRestockBtn}
                            onPress={() => handleStageVariant(detailProduct, v)}
                          >
                            <Ionicons name="add" size={16} color={tokens.colors.primaryContainer} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  )
                })}
              </ScrollView>
            )}

            {Boolean(detailProduct && onRestockPrefill) && (
              <TouchableOpacity
                style={s.modalPrimaryBtn}
                onPress={() => detailProduct && handleStageProduct(detailProduct)}
              >
                <Ionicons name="arrow-down-circle-outline" size={16} color="#FFFFFF" />
                <Text style={s.modalPrimaryBtnText}>
                  Restock Suggested ({detailProduct?.suggested_qty_total || 1} units)
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </View>
  )
}

const s = StyleSheet.create({
  container: { gap: 10 },
  filterCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    padding: 10,
    gap: 8,
  },
  periodRow: { flexDirection: 'row', gap: 6 },
  periodPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  periodPillActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  periodPillText: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary },
  periodPillTextActive: { color: tokens.colors.onPrimary, fontWeight: '700' },
  dateInputRow: { flexDirection: 'row', gap: 8 },
  dateInputWrap: { flex: 1, gap: 3 },
  inputMiniLabel: { fontSize: 10.5, fontWeight: '700', color: tokens.colors.secondary },
  dateInput: {
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.background,
    paddingHorizontal: 10,
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  paramsRow: { flexDirection: 'row', gap: 6 },
  paramBox: { flex: 1, gap: 3 },
  miniStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    padding: 2,
  },
  miniStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepVal: {
    fontSize: 11.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  applyBtn: {
    height: 36,
    borderRadius: 10,
    backgroundColor: tokens.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: { fontSize: 12.5, fontWeight: '700', color: '#FFFFFF' },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: { flex: 1, fontSize: 12, color: '#991B1B', fontWeight: '600' },
  retryBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#FFFFFF' },
  retryBtnText: { fontSize: 11.5, fontWeight: '700', color: '#991B1B' },

  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    width: '48.5%',
    flexGrow: 1,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  kpiLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  kpiLabel: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary },
  kpiVal: {
    fontSize: 20,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },

  subTabBar: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: tokens.colors.surfaceAlt,
    padding: 4,
    borderRadius: 12,
  },
  subTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 9,
  },
  subTabBtnActive: { backgroundColor: tokens.colors.primaryContainer },
  subTabText: { fontSize: 12, fontWeight: '700', color: tokens.colors.secondary },
  subTabTextActive: { color: tokens.colors.onPrimary },

  sectionWrap: { gap: 8 },
  sizeCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    padding: 12,
  },
  cardHeading: { fontSize: 13.5, fontWeight: '800', color: tokens.colors.onBackground },
  cardSub: { fontSize: 11.5, color: tokens.colors.secondary, marginTop: 1 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sizeLabel: { width: 38, fontSize: 12, fontWeight: '700', color: tokens.colors.onBackground },
  sizeBarTrack: {
    flex: 1,
    height: 10,
    borderRadius: 5,
    backgroundColor: tokens.colors.surfaceAlt,
    overflow: 'hidden',
  },
  sizeBarFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: tokens.colors.primaryContainer,
  },
  sizeCount: {
    width: 40,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },

  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sortLabel: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary, marginRight: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 13, color: tokens.colors.onBackground },
  filterChipRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  chipBtnActive: {
    backgroundColor: tokens.colors.actionPrimaryBg,
    borderColor: tokens.colors.primaryContainer,
  },
  chipBtnActiveDark: {
    backgroundColor: tokens.colors.onBackground,
    borderColor: tokens.colors.onBackground,
  },
  chipText: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary },
  chipTextActive: { color: tokens.colors.primaryContainer, fontWeight: '700' },
  chipTextActiveDark: { color: '#FFFFFF', fontWeight: '700' },

  centerState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 28, gap: 6 },
  emptyText: { fontSize: 12.5, color: tokens.colors.secondary, textAlign: 'center' },

  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    padding: 10,
  },
  rankCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: tokens.colors.actionPrimaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontSize: 11, fontWeight: '800', color: tokens.colors.primaryContainer },
  thumb: { width: 38, height: 38, borderRadius: 10, backgroundColor: tokens.colors.surfaceAlt },
  thumbFallback: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13.5, fontWeight: '700', color: tokens.colors.onBackground },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 2 },
  metaText: { fontSize: 11.5, color: tokens.colors.secondary, fontVariant: ['tabular-nums'] },
  metaCode: { fontSize: 11, color: tokens.colors.secondary, fontVariant: ['tabular-nums'] },
  metaDot: { fontSize: 11, color: tokens.colors.outline },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  moneyMain: { fontSize: 13.5, fontWeight: '800', color: tokens.colors.onBackground, fontVariant: ['tabular-nums'] },
  moneySub: { fontSize: 11, color: tokens.colors.secondary, fontWeight: '600', fontVariant: ['tabular-nums'] },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: tokens.borderRadius.pill,
  },
  statusPillText: { fontSize: 10.5, fontWeight: '700' },

  plannerCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    padding: 11,
    gap: 8,
  },
  plannerCardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plannerMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colors.borderSubtle,
  },
  metricCol: { alignItems: 'flex-start', gap: 1 },
  metricLbl: { fontSize: 10.5, color: tokens.colors.secondary, fontWeight: '600' },
  metricVal: { fontSize: 12.5, fontWeight: '800', color: tokens.colors.onBackground, fontVariant: ['tabular-nums'] },
  zeroStockRow: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  zeroStockLbl: { fontSize: 11, fontWeight: '700', color: '#DC2626' },
  zeroStockVal: { fontSize: 11, fontWeight: '600', color: tokens.colors.onBackground },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: tokens.colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: '85%',
    gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: tokens.colors.onBackground },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailStatsRow: { flexDirection: 'row', gap: 8 },
  detailStatBox: {
    flex: 1,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 10,
    padding: 10,
  },
  detailStatVal: { fontSize: 14.5, fontWeight: '800', color: tokens.colors.onBackground, marginTop: 2, fontVariant: ['tabular-nums'] },
  sizeSectionHeading: { fontSize: 12, fontWeight: '700', color: tokens.colors.secondary, marginTop: 4 },
  variantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  variantLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  variantLabel: { fontSize: 12.5, fontWeight: '700', color: tokens.colors.onBackground },
  variantSub: { fontSize: 11, color: tokens.colors.secondary, fontVariant: ['tabular-nums'] },
  variantRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  variantDays: { fontSize: 12, fontWeight: '800', color: tokens.colors.onBackground, fontVariant: ['tabular-nums'] },
  variantSuggest: { fontSize: 10.5, fontWeight: '700', color: tokens.colors.primaryContainer, fontVariant: ['tabular-nums'] },
  variantRestockBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: tokens.colors.actionPrimaryBg,
    borderWidth: 1,
    borderColor: tokens.colors.primaryFixedDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: tokens.colors.primaryContainer,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalPrimaryBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
})

export default ReportProductsTab
