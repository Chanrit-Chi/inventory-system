import React, { useState, useEffect } from 'react'
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Image } from 'expo-image'
import * as Clipboard from 'expo-clipboard'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import type { ScannedProduct, ScannedVariant, ScanSuggestionItem } from '../../../types'

export interface QuickStockCheckProductState {
  product: ScannedProduct
  variants: ScannedVariant[]
  highlightedVariantId?: string | null
}

export interface QuickStockCheckModalProps {
  visible: boolean
  loading: boolean
  productState: QuickStockCheckProductState | null
  suggestions: ScanSuggestionItem[]
  suggestionsQuery?: string
  onClose: () => void
  onSelectSuggestion: (item: ScanSuggestionItem) => void
  onScanNext: () => void
  onGoToSale: (selectedVariant: ScannedVariant | null, hasCustomOptions: boolean) => void
}

function getVariantLabel(v: ScannedVariant): string {
  const attrVals = (v.attribute_values || [])
    .map((av) => av.value_name || av.value)
    .filter(Boolean)
  if (attrVals.length > 0) return attrVals.join(' / ')
  return (v.name || v.sku || 'Default').trim()
}

function getNormalizedOptions(
  raw: ScannedProduct['custom_options']
): Array<{ name: string; values: string[] }> {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw.filter((o) => o && o.name && Array.isArray(o.values) && o.values.length > 0)
  }
  if (typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, vals]) => Array.isArray(vals) && vals.length > 0)
      .map(([name, values]) => ({ name, values }))
  }
  return []
}

function money(val: number | string | null | undefined): string {
  const n = Number(val ?? 0)
  return '$' + (isNaN(n) ? 0 : n).toFixed(2)
}

export const QuickStockCheckModal: React.FC<QuickStockCheckModalProps> = ({
  visible,
  loading,
  productState,
  suggestions,
  suggestionsQuery,
  onClose,
  onSelectSuggestion,
  onScanNext,
  onGoToSale,
}) => {
  const [copied, setCopied] = useState(false)
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null)

  useEffect(() => {
    setCopied(false)
    if (!productState) {
      setSelectedVariantId(null)
      return
    }
    const vars = productState.variants || []
    const hi = productState.highlightedVariantId
      ? vars.find((v) => v.id === productState.highlightedVariantId && v.quantity_on_hand > 0)
      : null
    if (hi) {
      setSelectedVariantId(hi.id)
    } else if (vars.length === 1 && vars[0].quantity_on_hand > 0) {
      setSelectedVariantId(vars[0].id)
    } else {
      setSelectedVariantId(null)
    }
  }, [productState?.product?.id, productState?.highlightedVariantId, visible])

  const buildAvailabilityText = (ps: QuickStockCheckProductState): string => {
    const inStock: string[] = []
    const outStock: string[] = []
    for (const v of ps.variants) {
      const label = getVariantLabel(v)
      if (v.quantity_on_hand > 0) {
        inStock.push(`${label} (${v.quantity_on_hand})`)
      } else {
        outStock.push(label)
      }
    }
    const price = money(ps.product.selling_price)
    let text = `${ps.product.name} — ${price}`
    if (inStock.length > 0) {
      text += `\nIn stock: ${inStock.join(', ')}`
    } else {
      text += '\nCurrently out of stock'
    }
    if (outStock.length > 0 && inStock.length > 0) {
      text += `\nOut: ${outStock.join(', ')}`
    }
    return text
  }

  const handleCopy = async () => {
    if (!productState) return
    await Clipboard.setStringAsync(buildAvailabilityText(productState))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const totalStock = productState
    ? productState.variants.reduce((sum, v) => sum + Math.max(0, v.quantity_on_hand), 0)
    : 0
  const customOptions = productState ? getNormalizedOptions(productState.product.custom_options) : []
  const hasCustomOptions = customOptions.length > 0
  const selectedVariant =
    productState && selectedVariantId
      ? productState.variants.find((v) => v.id === selectedVariantId && v.quantity_on_hand > 0) || null
      : null
  const saleButtonLabel = selectedVariant
    ? hasCustomOptions
      ? `Sell ${getVariantLabel(selectedVariant)} (Pick Color)`
      : `Add ${getVariantLabel(selectedVariant)} to Sale`
    : 'Open Sale'
  const reorderFallback = Number(productState?.product.reorder_level ?? 3) || 3

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={s.backdrop}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={s.sheet}>
          <View style={s.handle} />

          <View style={s.topBar}>
            <Text style={s.topTitle}>
              {productState
                ? 'Stock Availability'
                : suggestions.length > 0
                  ? `${suggestions.length} Matching Products`
                  : 'Stock Check'}
            </Text>
            <TouchableOpacity style={s.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={18} color={tokens.colors.secondary} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={s.loadingBox}>
              <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
              <Text style={s.loadingText}>Checking sizes &amp; stock...</Text>
            </View>
          ) : productState ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={s.body}
            >
              {/* Product Hero (No cost price) */}
              <View style={s.heroRow}>
                {productState.product.image_url ? (
                  <Image
                    source={{ uri: productState.product.image_url }}
                    style={s.heroImg}
                    contentFit="cover"
                    transition={150}
                  />
                ) : (
                  <View style={[s.heroImg, s.imgFallback]}>
                    <Ionicons name="shirt-outline" size={28} color={tokens.colors.primaryContainer} />
                  </View>
                )}

                <View style={s.heroInfo}>
                  <Text style={s.productName} numberOfLines={2}>
                    {productState.product.name}
                  </Text>
                  <Text style={s.productCode} numberOfLines={1}>
                    {productState.product.barcode || productState.product.sku || 'No barcode'}
                  </Text>
                  <View style={s.priceRow}>
                    <Text style={s.priceText}>{money(productState.product.selling_price)}</Text>
                    <View
                      style={[
                        s.stockPill,
                        totalStock > 0 ? s.stockPillIn : s.stockPillOut,
                      ]}
                    >
                      <Text
                        style={[
                          s.stockPillText,
                          totalStock > 0 ? s.stockTextIn : s.stockTextOut,
                        ]}
                      >
                        {totalStock > 0 ? `${totalStock} in stock` : 'Out of stock'}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Size Matrix (S -> 5XL) — tap an in-stock size to add straight to Sale */}
              <View style={s.section}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={s.sectionLabel}>Sizes &amp; Stock</Text>
                  <Text style={{ fontSize: 10.5, color: tokens.colors.secondary }}>
                    Tap in-stock size to sell
                  </Text>
                </View>
                <View style={s.sizeGrid}>
                  {productState.variants.map((v) => {
                    const out = v.quantity_on_hand <= 0
                    const low = !out && v.quantity_on_hand <= reorderFallback
                    const isSelected = !out && v.id === selectedVariantId
                    const highlighted = !selectedVariantId && v.id === productState.highlightedVariantId
                    return (
                      <TouchableOpacity
                        key={v.id}
                        disabled={out}
                        activeOpacity={0.75}
                        onPress={() =>
                          setSelectedVariantId((prev) => (prev === v.id ? null : v.id))
                        }
                        style={[
                          s.sizeTile,
                          out ? s.tileOut : low ? s.tileLow : s.tileIn,
                          (isSelected || highlighted) && s.tileHighlighted,
                        ]}
                      >
                        <Text style={s.sizeLabel} numberOfLines={1}>
                          {getVariantLabel(v)}
                        </Text>
                        <Text
                          style={[
                            s.sizeQty,
                            out ? s.qtyOut : low ? s.qtyLow : s.qtyIn,
                          ]}
                        >
                          {out ? 'Out' : low ? `${v.quantity_on_hand} Low` : `${v.quantity_on_hand} left`}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              </View>

              {/* Non-stock Options (e.g. Colors) */}
              {customOptions.length > 0 && (
                <View style={s.section}>
                  {customOptions.map((opt) => (
                    <View key={opt.name} style={{ gap: 6 }}>
                      <Text style={s.sectionLabel}>{opt.name}</Text>
                      <View style={s.optionRow}>
                        {opt.values.map((val) => (
                          <View key={val} style={s.optionChip}>
                            <Text style={s.optionChipText}>{val}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* Actions */}
              <View style={s.actionsCol}>
                <TouchableOpacity
                  style={[s.primaryBtn, copied && s.copiedBtn]}
                  onPress={handleCopy}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={copied ? 'checkmark-circle' : 'copy-outline'}
                    size={17}
                    color="#FFFFFF"
                  />
                  <Text style={s.primaryBtnText}>
                    {copied ? 'Copied for Chat!' : 'Copy Availability'}
                  </Text>
                </TouchableOpacity>

                <View style={s.secondaryRow}>
                  <TouchableOpacity
                    style={s.secondaryBtn}
                    onPress={onScanNext}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="barcode-outline" size={17} color={tokens.colors.primary} />
                    <Text style={s.secondaryBtnText}>Scan Next</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.outlineBtn, selectedVariant && s.sellActiveBtn]}
                    onPress={() => onGoToSale(selectedVariant, hasCustomOptions)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name="cart-outline"
                      size={17}
                      color={selectedVariant ? '#15803D' : tokens.colors.onBackground}
                    />
                    <Text
                      style={[
                        s.outlineBtnText,
                        selectedVariant && { color: '#15803D' },
                      ]}
                      numberOfLines={1}
                    >
                      {saleButtonLabel}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          ) : suggestions.length > 0 ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={s.body}
            >
              {suggestionsQuery ? (
                <Text style={s.sugQuery}>
                  Matches for &ldquo;{suggestionsQuery}&rdquo; — tap a product to see all sizes
                </Text>
              ) : null}
              {suggestions.map((item, idx) => {
                const vars = item.variants?.length
                  ? item.variants
                  : item.variant
                    ? [item.variant]
                    : []
                const total = vars.reduce((sum, v) => sum + Math.max(0, v.quantity_on_hand), 0)
                return (
                  <TouchableOpacity
                    key={`${item.product.id}-${item.variant?.id ?? idx}`}
                    style={s.sugCard}
                    onPress={() => onSelectSuggestion(item)}
                    activeOpacity={0.8}
                  >
                    {item.product.image_url ? (
                      <Image
                        source={{ uri: item.product.image_url }}
                        style={s.sugImg}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[s.sugImg, s.imgFallback]}>
                        <Ionicons name="shirt-outline" size={18} color={tokens.colors.primaryContainer} />
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.sugName} numberOfLines={1}>
                        {item.product.name}
                      </Text>
                      <Text style={s.sugMeta} numberOfLines={1}>
                        {item.product.barcode || item.product.sku || 'No code'} • {money(item.product.selling_price)}
                      </Text>
                    </View>
                    <Text style={[s.sugStock, total <= 0 && s.qtyOut]}>
                      {total <= 0 ? 'Out' : `${total}`}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: tokens.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingBottom: 26,
    paddingTop: 10,
    maxHeight: '84%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: tokens.colors.borderSubtle,
    marginBottom: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: tokens.colors.secondary,
  },
  body: {
    gap: 14,
    paddingBottom: 8,
  },
  heroRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  heroImg: {
    width: 78,
    height: 78,
    borderRadius: 14,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  imgFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E0F2FE',
  },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  productName: {
    fontSize: 16,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  productCode: {
    fontSize: 12,
    color: tokens.colors.secondary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  priceText: {
    fontSize: 16,
    fontWeight: '900',
    color: tokens.colors.primaryContainer,
  },
  stockPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stockPillIn: {
    backgroundColor: '#DCFCE7',
  },
  stockPillOut: {
    backgroundColor: '#FEE2E2',
  },
  stockPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  stockTextIn: {
    color: '#15803D',
  },
  stockTextOut: {
    color: '#DC2626',
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: tokens.colors.secondary,
    letterSpacing: 0.4,
  },
  sizeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sizeTile: {
    width: '31%',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
  tileIn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  tileLow: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  tileOut: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  tileHighlighted: {
    borderWidth: 2,
    borderColor: tokens.colors.primaryContainer,
  },
  sizeLabel: {
    fontSize: 13.5,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  sizeQty: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },
  qtyIn: {
    color: '#15803D',
  },
  qtyLow: {
    color: '#B45309',
  },
  qtyOut: {
    color: '#DC2626',
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  optionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.onBackground,
  },
  actionsCol: {
    gap: 8,
    marginTop: 4,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: tokens.colors.primaryContainer,
    paddingVertical: 13,
    borderRadius: 12,
  },
  copiedBtn: {
    backgroundColor: '#15803D',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E0F2FE',
    paddingVertical: 11,
    borderRadius: 12,
  },
  secondaryBtnText: {
    color: tokens.colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: tokens.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    paddingVertical: 11,
    borderRadius: 12,
  },
  outlineBtnText: {
    color: tokens.colors.onBackground,
    fontSize: 13,
    fontWeight: '700',
  },
  sellActiveBtn: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  sugQuery: {
    fontSize: 12,
    color: tokens.colors.secondary,
  },
  sugCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: tokens.colors.surfaceAlt,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  sugImg: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: tokens.colors.surface,
  },
  sugName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: tokens.colors.onBackground,
  },
  sugMeta: {
    fontSize: 11.5,
    color: tokens.colors.secondary,
    marginTop: 2,
  },
  sugStock: {
    fontSize: 14,
    fontWeight: '800',
    color: '#15803D',
  },
})
