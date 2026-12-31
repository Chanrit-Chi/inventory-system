import React, { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'

export interface RecentStockCheckItem {
  id: string
  name: string
  code: string
  totalStock: number
}

export interface QuickStockCheckCardProps {
  loading: boolean
  error: string | null
  recentItems: RecentStockCheckItem[]
  onSearch: (code: string) => void
  onOpenScanner: () => void
  onSelectRecent: (item: RecentStockCheckItem) => void
  onClearError: () => void
}

export const QuickStockCheckCard: React.FC<QuickStockCheckCardProps> = ({
  loading,
  error,
  recentItems,
  onSearch,
  onOpenScanner,
  onSelectRecent,
  onClearError,
}) => {
  const [query, setQuery] = useState('')

  const handleSubmit = () => {
    const trimmed = query.trim()
    if (!trimmed) return
    onSearch(trimmed)
  }

  return (
    <View style={s.card}>
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Quick Stock Check</Text>
          <Text style={s.subtitle}>Instant S → 5XL sizes &amp; copy for chat</Text>
        </View>
        <View style={s.badge}>
          <Ionicons name="eye-outline" size={11} color={tokens.colors.primaryContainer} />
          <Text style={s.badgeText}>READ-ONLY</Text>
        </View>
      </View>

      <View style={s.inputRow}>
        <View style={s.inputWrap}>
          <Ionicons name="search-outline" size={16} color={tokens.colors.secondary} />
          <TextInput
            value={query}
            onChangeText={(txt) => {
              setQuery(txt)
              if (error) onClearError()
            }}
            onSubmitEditing={handleSubmit}
            returnKeyType="search"
            placeholder="Code or name (D17, C203...)"
            placeholderTextColor={tokens.colors.secondaryFixedDim}
            style={s.input}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setQuery('')
                if (error) onClearError()
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={17} color={tokens.colors.secondaryFixedDim} />
            </TouchableOpacity>
          )}
        </View>

        {query.trim().length > 0 ? (
          <TouchableOpacity
            style={s.goBtn}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={s.goBtnText}>Find</Text>
            )}
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          testID="btn-quick-stock-scan"
          style={s.scanBtn}
          onPress={onOpenScanner}
          disabled={loading}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Scan barcode to check stock"
        >
          {loading && query.trim().length === 0 ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="barcode-outline" size={21} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>

      {Boolean(error) && (
        <View style={s.errorBox}>
          <Ionicons name="alert-circle-outline" size={14} color={tokens.colors.statusError} />
          <Text style={s.errorText} numberOfLines={2}>
            {error}
          </Text>
        </View>
      )}

      {recentItems.length > 0 && (
        <View style={s.recentWrap}>
          <Text style={s.recentLabel}>Recent:</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.recentScroll}
          >
            {recentItems.map((item) => {
              const out = item.totalStock <= 0
              return (
                <TouchableOpacity
                  key={item.id}
                  style={s.recentChip}
                  onPress={() => onSelectRecent(item)}
                  activeOpacity={0.8}
                >
                  <Text style={s.recentChipText} numberOfLines={1}>
                    {item.code || item.name}
                  </Text>
                  <Text style={[s.recentChipStock, out && s.recentChipOut]}>
                    {out ? '0' : item.totalStock}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  card: {
    backgroundColor: tokens.colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    marginBottom: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  subtitle: {
    fontSize: 11.5,
    color: tokens.colors.secondary,
    marginTop: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: tokens.colors.primaryContainer,
    letterSpacing: 0.4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    paddingHorizontal: 11,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 13.5,
    color: tokens.colors.onBackground,
    paddingVertical: 0,
  },
  goBtn: {
    height: 44,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: tokens.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  scanBtn: {
    width: 46,
    height: 44,
    borderRadius: 12,
    backgroundColor: tokens.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: tokens.colors.statusError,
    fontWeight: '600',
  },
  recentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: tokens.colors.secondary,
  },
  recentScroll: {
    gap: 6,
    paddingRight: 4,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: 135,
  },
  recentChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: tokens.colors.onBackground,
    flexShrink: 1,
  },
  recentChipStock: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  recentChipOut: {
    color: tokens.colors.statusError,
  },
})
