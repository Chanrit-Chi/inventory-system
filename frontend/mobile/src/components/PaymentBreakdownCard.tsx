import React, { useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../theme/tokens'
import type { PaymentBreakdownItem } from '../types'

export interface PaymentBreakdownCardProps {
  title?: string
  subtitle?: string
  methods: PaymentBreakdownItem[]
  totalAmount?: number
  loading?: boolean
  collapsible?: boolean
  defaultExpanded?: boolean
}

function getMethodVisuals(method: string): {
  icon: keyof typeof Ionicons.glyphMap
  color: string
  bg: string
} {
  const m = method.toLowerCase()
  if (m.includes('aba') || m.includes('khqr')) {
    return { icon: 'qr-code-outline', color: '#005F83', bg: '#E0F2FE' }
  }
  if (m.includes('cash')) {
    return { icon: 'cash-outline', color: '#15803D', bg: '#DCFCE7' }
  }
  if (m.includes('acleda')) {
    return { icon: 'business-outline', color: '#0D3880', bg: '#E6EDF8' }
  }
  if (m.includes('wing')) {
    return { icon: 'phone-portrait-outline', color: '#4D7C0F', bg: '#ECFCCB' }
  }
  if (m.includes('card')) {
    return { icon: 'card-outline', color: '#6D28D9', bg: '#EDE9FE' }
  }
  return { icon: 'wallet-outline', color: tokens.colors.primary, bg: tokens.colors.surfaceAlt }
}

export const PaymentBreakdownCard: React.FC<PaymentBreakdownCardProps> = ({
  title = 'Cash, ABA & Bank Totals',
  subtitle = 'Whole Store',
  methods,
  totalAmount,
  loading = false,
  collapsible = false,
  defaultExpanded = true,
}) => {
  const [expanded, setExpanded] = useState(collapsible ? defaultExpanded : true)
  const computedTotal =
    totalAmount !== undefined
      ? totalAmount
      : methods.reduce((sum, m) => sum + (Number(m.total) || 0), 0)

  const cashSum = methods
    .filter((m) => m.method.toLowerCase().includes('cash'))
    .reduce((sum, m) => sum + (Number(m.total) || 0), 0)
  const abaSum = methods
    .filter((m) => m.method.toLowerCase().includes('aba') || m.method.toLowerCase().includes('khqr'))
    .reduce((sum, m) => sum + (Number(m.total) || 0), 0)
  const otherSum = Math.max(0, Math.round((computedTotal - cashSum - abaSum) * 100) / 100)

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.headerRow}
        activeOpacity={collapsible ? 0.75 : 1}
        disabled={!collapsible}
        onPress={() => collapsible && setExpanded((prev) => !prev)}
      >
        <View style={styles.titleWrap}>
          <View style={styles.iconBox}>
            <Ionicons name="wallet-outline" size={15} color={tokens.colors.primaryContainer} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {loading ? (
            <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
          ) : (
            <Text style={styles.totalBadge}>${computedTotal.toFixed(2)}</Text>
          )}
          {collapsible && (
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={tokens.colors.secondary}
            />
          )}
        </View>
      </TouchableOpacity>

      {/* Always-visible compact Cash / ABA / Other Banks strip */}
      {!expanded && (
        <View style={styles.quickStrip}>
          <View style={[styles.quickChip, { backgroundColor: '#DCFCE7' }]}>
            <Text style={[styles.quickChipLabel, { color: '#166534' }]}>Cash</Text>
            <Text style={[styles.quickChipValue, { color: '#14532D' }]}>${cashSum.toFixed(2)}</Text>
          </View>
          <View style={[styles.quickChip, { backgroundColor: '#E0F2FE' }]}>
            <Text style={[styles.quickChipLabel, { color: '#075985' }]}>ABA</Text>
            <Text style={[styles.quickChipValue, { color: '#0C4A6E' }]}>${abaSum.toFixed(2)}</Text>
          </View>
          <View style={[styles.quickChip, { backgroundColor: tokens.colors.surfaceAlt }]}>
            <Text style={[styles.quickChipLabel, { color: tokens.colors.secondary }]}>Other Banks</Text>
            <Text style={[styles.quickChipValue, { color: tokens.colors.onBackground }]}>${otherSum.toFixed(2)}</Text>
          </View>
        </View>
      )}

      {expanded && (
        <View style={styles.body}>
          {loading && methods.length === 0 ? (
            <Text style={styles.emptyText}>Loading payment totals...</Text>
          ) : methods.length === 0 ? (
            <Text style={styles.emptyText}>No payments recorded for this period.</Text>
          ) : (
            methods.map((item) => {
              const vis = getMethodVisuals(item.method)
              const pct = Math.min(100, Math.max(0, Number(item.percentage || 0)))
              return (
                <View key={item.method} style={styles.methodRow}>
                  <View style={styles.methodTop}>
                    <View style={styles.methodLeft}>
                      <View style={[styles.methodIcon, { backgroundColor: vis.bg }]}>
                        <Ionicons name={vis.icon} size={13} color={vis.color} />
                      </View>
                      <View>
                        <Text style={styles.methodName}>{item.method}</Text>
                        <Text style={styles.methodCount}>
                          {item.count} {item.count === 1 ? 'payment' : 'payments'} • {pct.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.methodAmount}>${Number(item.total || 0).toFixed(2)}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: vis.color }]} />
                  </View>
                </View>
              )
            })
          )}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.colors.surfaceContainerLowest,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    padding: 12,
    marginBottom: 12,
    ...tokens.shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  subtitle: {
    fontSize: 11,
    color: tokens.colors.secondary,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  totalBadge: {
    fontSize: 14,
    fontWeight: '800',
    color: tokens.colors.primaryContainer,
    fontVariant: ['tabular-nums'],
  },
  quickStrip: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  quickChip: {
    flex: 1,
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  quickChipLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  quickChipValue: {
    fontSize: 12.5,
    fontWeight: '800',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  body: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    gap: 9,
  },
  emptyText: {
    fontSize: 12,
    color: tokens.colors.secondary,
    textAlign: 'center',
    paddingVertical: 6,
  },
  methodRow: {
    gap: 4,
  },
  methodTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  methodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  methodIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  methodCount: {
    fontSize: 10.5,
    color: tokens.colors.secondary,
  },
  methodAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: tokens.colors.surfaceAlt,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },
})
