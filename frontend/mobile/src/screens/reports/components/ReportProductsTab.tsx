import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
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
export type ProductPeriod = '7d' | '30d' | '90d' | 'year'
type TopSortKey = 'units_sold' | 'revenue' | 'gross_profit'
type PriorityFilter = 'all' | 'order_now' | 'order_soon' | 'dead_stock'

export interface ReportProductsTabProps {
  report: ProductAnalyticsReport | null
  loading: boolean
  error: string | null
  period: ProductPeriod
  setPeriod: (p: ProductPeriod) => void
  leadDays: number
  setLeadDays: (d: number) => void
  coverDays: number
  setCoverDays: (d: number) => void
  subTab: ProductsSubTab
  setSubTab: (t: ProductsSubTab) => void
  onRetry: () => void
  onRestockPrefill?: (items: StockInPrefillItem[]) => void
}

const PRIORITY_META: Record<
  ProductAnalyticsVariant['priority'],
  { label: string; dot: string; bg: string; text: string }
> = {
  order_now: { label: 'Order Now', dot: '#DC2626', bg: '#FEE2E2', text: '#991B1B' },
  order_soon: { label: 'Order Soon', dot: '#D97706', bg: '#FEF3C7', text: '#92400E' },
  healthy: { label: 'Healthy', dot: '#059669', bg: '#DCFCE7', text: '#065F46' },
  dead_stock: { label: 'Dead Stock', dot: '#64748B', bg: '#F1F5F9', text: '#475569' },
}

const fmtMoney = (n: number) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const fmtDateShort = (iso: string | null) => {
  if (!iso) return '—'
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1))
  return `${months[mIdx]} ${parseInt(parts[2], 10)}`
}

export const ReportProductsTab: React.FC<ReportProductsTabProps> = ({
  report,
  loading,
  error,
  period,
  setPeriod,
  leadDays,
  setLeadDays,
  coverDays,
  setCoverDays,
  subTab,
  setSubTab,
  onRetry,
  onRestockPrefill,
}) => {
  const [topSort, setTopSort] = useState<TopSortKey>('units_sold')
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

  const toggleExpand = (productId: string) => {
    setExpandedIds((prev) => ({ ...prev, [productId]: !prev[productId] }))
  }

  const topRows = useMemo(() => {
    const rows = [...(report?.top_selling || [])]
    rows.sort((a, b) => (b[topSort] || 0) - (a[topSort] || 0))
    return rows
  }, [report?.top_selling, topSort])

  const trendingRows = useMemo(() => report?.trending || [], [report?.trending])

  const restockRows = useMemo(() => {
    const rows = report?.restock_planner || []
    if (priorityFilter === 'all') return rows
    if (priorityFilter === 'order_now') {
      return rows.filter((r) => r.order_now_sizes > 0 || r.worst_priority === 'order_now')
    }
    if (priorityFilter === 'order_soon') {
      return rows.filter(
        (r) =>
          r.order_soon_sizes > 0 ||
          r.order_now_sizes > 0 ||
          r.worst_priority === 'order_soon' ||
          r.worst_priority === 'order_now'
      )
    }
    return rows.filter((r) => r.variants.some((v) => v.priority === 'dead_stock'))
  }, [report?.restock_planner, priorityFilter])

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
    onRestockPrefill(items)
  }

  const handleStageVariant = (row: ProductAnalyticsRow, v: ProductAnalyticsVariant) => {
    if (!onRestockPrefill) return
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

  const summary = report?.summary

  return (
    <View style={s.container}>
      {/* Period Selector Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.periodRow}
      >
        {(
          [
            { key: '7d', label: '7 Days' },
            { key: '30d', label: '30 Days' },
            { key: '90d', label: '90 Days' },
            { key: 'year', label: 'Year' },
          ] as Array<{ key: ProductPeriod; label: string }>
        ).map((item) => {
          const active = period === item.key
          return (
            <TouchableOpacity
              key={item.key}
              style={[s.periodPill, active && s.periodPillActive]}
              onPress={() => setPeriod(item.key)}
              activeOpacity={0.75}
            >
              <Text style={[s.periodPillText, active && s.periodPillTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Error State */}
      {Boolean(error && !loading) && (
        <View style={s.errorBox}>
          <Ionicons name="alert-circle-outline" size={18} color="#DC2626" />
          <Text style={s.errorText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity style={s.retryBtn} onPress={onRetry}>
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
            setPriorityFilter('order_now')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#DC2626' }]} />
            <Text style={s.kpiLabel}>Order Now</Text>
          </View>
          <Text style={[s.kpiVal, (summary?.order_now_count ?? 0) > 0 && { color: '#DC2626' }]}>
            {summary?.order_now_count ?? 0}
            <Text style={s.kpiUnit}> SKUs</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.kpiCard}
          activeOpacity={0.75}
          onPress={() => {
            setSubTab('restock')
            setPriorityFilter('order_soon')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#D97706' }]} />
            <Text style={s.kpiLabel}>Order Soon</Text>
          </View>
          <Text style={[s.kpiVal, (summary?.order_soon_count ?? 0) > 0 && { color: '#D97706' }]}>
            {summary?.order_soon_count ?? 0}
            <Text style={s.kpiUnit}> SKUs</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.kpiCard}
          activeOpacity={0.75}
          onPress={() => {
            setSubTab('restock')
            setPriorityFilter('dead_stock')
          }}
        >
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#64748B' }]} />
            <Text style={s.kpiLabel}>Dead Stock</Text>
          </View>
          <Text style={s.kpiVal}>
            {summary?.dead_stock_count ?? 0}
            <Text style={s.kpiUnit}> SKUs</Text>
          </Text>
        </TouchableOpacity>

        <View style={s.kpiCard}>
          <View style={s.kpiLabelRow}>
            <View style={[s.dot, { backgroundColor: '#059669' }]} />
            <Text style={s.kpiLabel}>Avg Margin</Text>
          </View>
          <Text style={[s.kpiVal, { color: '#059669' }]}>
            {Number(summary?.avg_margin_pct ?? 0).toFixed(1)}%
          </Text>
        </View>
      </View>

      {/* Sub-Tab Switcher */}
      <View style={s.subTabBar}>
        {(
          [
            { key: 'top', label: 'Top Selling', icon: 'trophy-outline' },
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

      {/* SUB-TAB 1: TOP SELLING */}
      {subTab === 'top' && (
        <View style={s.sectionWrap}>
          <View style={s.sortRow}>
            <Text style={s.sortLabel}>Sort by:</Text>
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
              <View key={row.product_id} style={s.rowCard}>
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
                    <Text style={s.metaText}>{row.units_sold} sold</Text>
                    <Text style={s.metaDot}>·</Text>
                    <Text style={s.metaText}>Top: {row.top_size}</Text>
                    <Text style={s.metaDot}>·</Text>
                    <Text style={[s.metaText, { color: '#059669', fontWeight: '700' }]}>
                      {row.margin_pct.toFixed(0)}% margin
                    </Text>
                  </View>
                </View>

                <View style={s.rowRight}>
                  <Text style={s.moneyMain}>
                    {fmtMoney(topSort === 'gross_profit' ? row.gross_profit : row.revenue)}
                  </Text>
                  <Text style={s.moneySub}>
                    {topSort === 'gross_profit'
                      ? `Rev ${fmtMoney(row.revenue)}`
                      : `Profit ${fmtMoney(row.gross_profit)}`}
                  </Text>
                </View>
              </View>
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
                <View key={row.product_id} style={s.rowCard}>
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
                </View>
              )
            })
          )}
        </View>
      )}

      {/* SUB-TAB 3: RESTOCK PLANNER */}
      {subTab === 'restock' && (
        <View style={s.sectionWrap}>
          {/* Editable Lead / Cover Controls */}
          <View style={s.plannerControlsCard}>
            <View style={s.stepperGroup}>
              <Text style={s.stepperLabel}>Lead (days)</Text>
              <View style={s.stepperBox}>
                <TouchableOpacity
                  style={s.stepperBtn}
                  onPress={() => setLeadDays(Math.max(1, leadDays - 1))}
                >
                  <Ionicons name="remove" size={14} color={tokens.colors.onBackground} />
                </TouchableOpacity>
                <Text style={s.stepperVal}>{leadDays}d</Text>
                <TouchableOpacity
                  style={s.stepperBtn}
                  onPress={() => setLeadDays(Math.min(60, leadDays + 1))}
                >
                  <Ionicons name="add" size={14} color={tokens.colors.onBackground} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.stepperGroup}>
              <Text style={s.stepperLabel}>Cover (days)</Text>
              <View style={s.stepperBox}>
                <TouchableOpacity
                  style={s.stepperBtn}
                  onPress={() => setCoverDays(Math.max(7, coverDays - 7))}
                >
                  <Ionicons name="remove" size={14} color={tokens.colors.onBackground} />
                </TouchableOpacity>
                <Text style={s.stepperVal}>{coverDays}d</Text>
                <TouchableOpacity
                  style={s.stepperBtn}
                  onPress={() => setCoverDays(Math.min(180, coverDays + 7))}
                >
                  <Ionicons name="add" size={14} color={tokens.colors.onBackground} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {Boolean(summary && summary.suggested_total_units > 0) && (
            <View style={s.summaryBanner}>
              <Ionicons name="cube-outline" size={14} color={tokens.colors.primaryContainer} />
              <Text style={s.summaryBannerText}>
                Suggested total: <Text style={{ fontWeight: '800' }}>{summary?.suggested_total_units} units</Text> · Est. cost{' '}
                <Text style={{ fontWeight: '800' }}>{fmtMoney(summary?.suggested_restock_cost ?? 0)}</Text>
              </Text>
            </View>
          )}

          {/* Priority Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filterChipRow}
          >
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'order_now', label: `Order Now (${summary?.order_now_count ?? 0})` },
                { key: 'order_soon', label: `Urgent (${(summary?.order_now_count ?? 0) + (summary?.order_soon_count ?? 0)})` },
                { key: 'dead_stock', label: `Dead (${summary?.dead_stock_count ?? 0})` },
              ] as Array<{ key: PriorityFilter; label: string }>
            ).map((chip) => {
              const active = priorityFilter === chip.key
              return (
                <TouchableOpacity
                  key={chip.key}
                  style={[s.chipBtn, active && s.chipBtnActive]}
                  onPress={() => setPriorityFilter(chip.key)}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{chip.label}</Text>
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
              const pMeta = PRIORITY_META[row.worst_priority] || PRIORITY_META.healthy
              const expanded = Boolean(expandedIds[row.product_id])

              return (
                <View key={row.product_id} style={s.plannerCard}>
                  <TouchableOpacity
                    style={s.plannerCardHeader}
                    onPress={() => toggleExpand(row.product_id)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name={expanded ? 'chevron-down' : 'chevron-forward'}
                      size={16}
                      color={tokens.colors.secondary}
                    />

                    {row.image_url ? (
                      <Image source={{ uri: row.image_url }} style={s.thumbSm} contentFit="cover" />
                    ) : (
                      <View style={s.thumbSmFallback}>
                        <Ionicons name="cube-outline" size={14} color={tokens.colors.secondary} />
                      </View>
                    )}

                    <View style={s.rowMain}>
                      <Text style={s.rowTitle} numberOfLines={1}>
                        {row.name}
                      </Text>
                      <View style={s.metaRow}>
                        <View style={[s.statusPill, { backgroundColor: pMeta.bg }]}>
                          <View style={[s.dotSm, { backgroundColor: pMeta.dot }]} />
                          <Text style={[s.statusPillText, { color: pMeta.text }]}>{pMeta.label}</Text>
                        </View>
                        {row.min_days_left !== null && (
                          <Text style={s.metaText}>{row.min_days_left}d left</Text>
                        )}
                        {row.suggested_qty_total > 0 && (
                          <Text style={[s.metaText, { color: tokens.colors.primaryContainer, fontWeight: '700' }]}>
                            +{row.suggested_qty_total}
                          </Text>
                        )}
                      </View>
                    </View>

                    {Boolean(onRestockPrefill) && (
                      <TouchableOpacity
                        style={s.restockActionBtn}
                        onPress={(e) => {
                          e.stopPropagation?.()
                          handleStageProduct(row)
                        }}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="arrow-down-circle-outline" size={14} color="#FFFFFF" />
                        <Text style={s.restockActionText}>Restock</Text>
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>

                  {/* Expanded Per-Size Breakdown (Naturally sorted S -> 5XL by backend) */}
                  {expanded && (
                    <View style={s.variantsWrap}>
                      {row.variants.map((v) => {
                        const vMeta = PRIORITY_META[v.priority] || PRIORITY_META.healthy
                        return (
                          <View key={v.variant_id} style={s.variantRow}>
                            <View style={s.variantLeft}>
                              <View style={[s.dot, { backgroundColor: vMeta.dot }]} />
                              <View>
                                <Text style={s.variantLabel}>{v.label}</Text>
                                <Text style={s.variantSub}>
                                  {v.on_hand} left · {v.daily_velocity}/d · {fmtDateShort(v.restock_date)}
                                </Text>
                              </View>
                            </View>

                            <View style={s.variantRight}>
                              <View style={{ alignItems: 'flex-end' }}>
                                <Text style={s.variantDays}>
                                  {v.days_left !== null ? `${v.days_left}d` : '—'}
                                </Text>
                                <Text style={s.variantSuggest}>
                                  {v.suggested_qty > 0 ? `+${v.suggested_qty} qty` : vMeta.label}
                                </Text>
                              </View>
                              {Boolean(onRestockPrefill) && (
                                <TouchableOpacity
                                  style={s.variantRestockBtn}
                                  onPress={() => handleStageVariant(row, v)}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                >
                                  <Ionicons name="add" size={15} color={tokens.colors.primaryContainer} />
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        )
                      })}
                    </View>
                  )}
                </View>
              )
            })
          )}
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  container: { gap: 10 },
  periodRow: { flexDirection: 'row', gap: 6, paddingVertical: 4 },
  periodPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  periodPillActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  periodPillText: { fontSize: 12, fontWeight: '600', color: tokens.colors.secondary },
  periodPillTextActive: { color: tokens.colors.onPrimary, fontWeight: '700' },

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
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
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
  dotSm: { width: 6, height: 6, borderRadius: 3 },
  kpiLabel: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary },
  kpiVal: {
    fontSize: 20,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  kpiUnit: { fontSize: 12, fontWeight: '600', color: tokens.colors.secondary },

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
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sortLabel: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary, marginRight: 2 },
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
  chipText: { fontSize: 11.5, fontWeight: '600', color: tokens.colors.secondary },
  chipTextActive: { color: tokens.colors.primaryContainer, fontWeight: '700' },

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
  thumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: tokens.colors.surfaceAlt },
  thumbFallback: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbSm: { width: 34, height: 34, borderRadius: 8, backgroundColor: tokens.colors.surfaceAlt },
  thumbSmFallback: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13.5, fontWeight: '700', color: tokens.colors.onBackground },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 3 },
  metaText: { fontSize: 11.5, color: tokens.colors.secondary, fontVariant: ['tabular-nums'] },
  metaDot: { fontSize: 11, color: tokens.colors.outline },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  moneyMain: {
    fontSize: 13.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  moneySub: {
    fontSize: 11,
    color: tokens.colors.secondary,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: tokens.borderRadius.pill,
  },
  statusPillText: { fontSize: 10.5, fontWeight: '700' },

  plannerControlsCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    padding: 10,
  },
  stepperGroup: { flex: 1, gap: 4 },
  stepperLabel: { fontSize: 11, fontWeight: '700', color: tokens.colors.secondary },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    padding: 3,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperVal: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: tokens.colors.actionPrimaryBg,
    borderWidth: 1,
    borderColor: tokens.colors.primaryFixedDim,
  },
  summaryBannerText: { fontSize: 12, color: tokens.colors.onBackground, flex: 1 },

  plannerCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 14,
    overflow: 'hidden',
  },
  plannerCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
  },
  restockActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.primaryContainer,
  },
  restockActionText: { fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' },

  variantsWrap: {
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    backgroundColor: tokens.colors.surfaceBright,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
  },
  variantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.colors.borderSubtle,
  },
  variantLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  variantLabel: { fontSize: 12.5, fontWeight: '700', color: tokens.colors.onBackground },
  variantSub: { fontSize: 11, color: tokens.colors.secondary, fontVariant: ['tabular-nums'] },
  variantRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  variantDays: {
    fontSize: 12,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  variantSuggest: {
    fontSize: 10.5,
    fontWeight: '700',
    color: tokens.colors.primaryContainer,
    fontVariant: ['tabular-nums'],
  },
  variantRestockBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.colors.actionPrimaryBg,
    borderWidth: 1,
    borderColor: tokens.colors.primaryFixedDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export default ReportProductsTab
