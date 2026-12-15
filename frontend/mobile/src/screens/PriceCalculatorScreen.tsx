import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { useIsFocused } from '@react-navigation/native'
import { tokens } from '../theme/tokens'
import { useToast } from '../context/ToastContext'
import { copyToClipboard } from '../utils/clipboard'
import {
  fetchPriceCalculations,
  createPriceCalculation,
  updatePriceCalculation,
  deletePriceCalculation,
} from '../api/endpoints'
import {
  DEFAULT_PRICE_CALC_RATES,
  PRICE_CALC_DEFAULTS_STORAGE_KEY,
  calculateSellingPrice,
  formatCalculationSummaryText,
  type PriceCalcRates,
} from '../utils/priceCalculator'
import type { PriceCalculation } from '../types'

const MARGIN_PRESETS = ['70', '80', '90', '100', '120']

export const PriceCalculatorScreen: React.FC = () => {
  const { showToast } = useToast()
  const isFocused = useIsFocused()

  const [activeSubTab, setActiveSubTab] = useState<'calculator' | 'saved'>('calculator')

  // Default rates persisted locally (checkbox TRUE by default)
  const [savedDefaults, setSavedDefaults] = useState<PriceCalcRates>(DEFAULT_PRICE_CALC_RATES)
  const [saveAsDefault, setSaveAsDefault] = useState<boolean>(true)

  // Form inputs
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingLabel, setEditingLabel] = useState<string>('')
  const [orderPriceCny, setOrderPriceCny] = useState<string>('')
  const [exchangeRate, setExchangeRate] = useState<string>(DEFAULT_PRICE_CALC_RATES.exchangeRate)
  const [styleCode, setStyleCode] = useState<string>('')
  const [productName, setProductName] = useState<string>('')
  const [marginPercent, setMarginPercent] = useState<string>(DEFAULT_PRICE_CALC_RATES.marginPercent)
  const [importDeliveryUsd, setImportDeliveryUsd] = useState<string>(
    DEFAULT_PRICE_CALC_RATES.importDeliveryUsd
  )
  const [localDeliveryUsd, setLocalDeliveryUsd] = useState<string>(
    DEFAULT_PRICE_CALC_RATES.localDeliveryUsd
  )
  const [marketingCostUsd, setMarketingCostUsd] = useState<string>(
    DEFAULT_PRICE_CALC_RATES.marketingCostUsd
  )
  const [staffingCostUsd, setStaffingCostUsd] = useState<string>(
    DEFAULT_PRICE_CALC_RATES.staffingCostUsd
  )
  const [finalPrice1, setFinalPrice1] = useState<string>('')
  const [notes, setNotes] = useState<string>('')
  const [saving, setSaving] = useState<boolean>(false)

  // Saved History state
  const [savedItems, setSavedItems] = useState<PriceCalculation[]>([])
  const [historyLoading, setHistoryLoading] = useState<boolean>(false)
  const [historyRefreshing, setHistoryRefreshing] = useState<boolean>(false)
  const [historySearch, setHistorySearch] = useState<string>('')

  // Load saved default rates from AsyncStorage on mount
  useEffect(() => {
    AsyncStorage.getItem(PRICE_CALC_DEFAULTS_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<PriceCalcRates>
        const merged: PriceCalcRates = {
          exchangeRate: parsed.exchangeRate || DEFAULT_PRICE_CALC_RATES.exchangeRate,
          importDeliveryUsd:
            parsed.importDeliveryUsd || DEFAULT_PRICE_CALC_RATES.importDeliveryUsd,
          marginPercent: parsed.marginPercent || DEFAULT_PRICE_CALC_RATES.marginPercent,
          marketingCostUsd: parsed.marketingCostUsd || DEFAULT_PRICE_CALC_RATES.marketingCostUsd,
          localDeliveryUsd: parsed.localDeliveryUsd || DEFAULT_PRICE_CALC_RATES.localDeliveryUsd,
          staffingCostUsd: parsed.staffingCostUsd || DEFAULT_PRICE_CALC_RATES.staffingCostUsd,
        }
        setSavedDefaults(merged)
        setExchangeRate(merged.exchangeRate)
        setImportDeliveryUsd(merged.importDeliveryUsd)
        setMarginPercent(merged.marginPercent)
        setMarketingCostUsd(merged.marketingCostUsd)
        setLocalDeliveryUsd(merged.localDeliveryUsd)
        setStaffingCostUsd(merged.staffingCostUsd)
      })
      .catch(() => null)
  }, [])

  const loadHistory = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setHistoryRefreshing(true)
      else setHistoryLoading(true)
      const res = await fetchPriceCalculations({ per_page: 100 })
      if (res?.data && Array.isArray(res.data)) {
        setSavedItems(res.data)
      }
    } catch {
      // Retain existing list gracefully if offline
    } finally {
      setHistoryLoading(false)
      setHistoryRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (isFocused) {
      loadHistory()
    }
  }, [isFocused, loadHistory])

  const currentInput = useMemo(
    () => ({
      styleCode,
      productName,
      orderPriceCny,
      exchangeRate,
      importDeliveryUsd,
      marginPercent,
      marketingCostUsd,
      localDeliveryUsd,
      staffingCostUsd,
      finalPrice1,
      notes,
    }),
    [
      styleCode,
      productName,
      orderPriceCny,
      exchangeRate,
      importDeliveryUsd,
      marginPercent,
      marketingCostUsd,
      localDeliveryUsd,
      staffingCostUsd,
      finalPrice1,
      notes,
    ]
  )

  const calc = useMemo(() => calculateSellingPrice(currentInput), [currentInput])

  const filteredSaved = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    if (!q) return savedItems
    return savedItems.filter((item) => {
      const code = (item.style_code || '').toLowerCase()
      const name = (item.product_name || '').toLowerCase()
      const noteText = (item.notes || '').toLowerCase()
      return code.includes(q) || name.includes(q) || noteText.includes(q)
    })
  }, [savedItems, historySearch])

  const persistCurrentRatesAsDefault = async () => {
    const nextDefaults: PriceCalcRates = {
      exchangeRate: exchangeRate.trim() || DEFAULT_PRICE_CALC_RATES.exchangeRate,
      importDeliveryUsd: importDeliveryUsd.trim() || DEFAULT_PRICE_CALC_RATES.importDeliveryUsd,
      marginPercent: marginPercent.trim() || DEFAULT_PRICE_CALC_RATES.marginPercent,
      marketingCostUsd: marketingCostUsd.trim() || DEFAULT_PRICE_CALC_RATES.marketingCostUsd,
      localDeliveryUsd: localDeliveryUsd.trim() || DEFAULT_PRICE_CALC_RATES.localDeliveryUsd,
      staffingCostUsd: staffingCostUsd.trim() || DEFAULT_PRICE_CALC_RATES.staffingCostUsd,
    }
    setSavedDefaults(nextDefaults)
    try {
      await AsyncStorage.setItem(PRICE_CALC_DEFAULTS_STORAGE_KEY, JSON.stringify(nextDefaults))
    } catch {
      // Non-blocking storage error
    }
  }

  const handleResetForm = (keepRates = true) => {
    setEditingId(null)
    setEditingLabel('')
    setOrderPriceCny('')
    setStyleCode('')
    setProductName('')
    setFinalPrice1('')
    setNotes('')
    if (keepRates) {
      setExchangeRate(savedDefaults.exchangeRate)
      setImportDeliveryUsd(savedDefaults.importDeliveryUsd)
      setMarginPercent(savedDefaults.marginPercent)
      setMarketingCostUsd(savedDefaults.marketingCostUsd)
      setLocalDeliveryUsd(savedDefaults.localDeliveryUsd)
      setStaffingCostUsd(savedDefaults.staffingCostUsd)
    }
  }

  const parseOptNumber = (val: string): number | null => {
    const trimmed = val.trim()
    if (!trimmed) return null
    const num = parseFloat(trimmed)
    return Number.isFinite(num) && num >= 0 ? num : null
  }

  const handleSaveCalculation = async () => {
    if (!calc.isValid) {
      showToast('Please enter a valid CNY Order Price and Exchange Rate.', 'warning')
      return
    }

    setSaving(true)
    try {
      if (saveAsDefault) {
        await persistCurrentRatesAsDefault()
      }

      const payload = {
        style_code: styleCode.trim() || null,
        product_name: productName.trim() || null,
        order_price_cny: calc.orderPriceCny,
        exchange_rate: calc.exchangeRate,
        import_delivery_usd: calc.importDeliveryUsd,
        margin_percent: calc.marginPercent,
        marketing_cost_usd: calc.marketingCostUsd,
        local_delivery_usd: calc.localDeliveryUsd,
        staffing_cost_usd: calc.staffingCostUsd,
        final_price_1: parseOptNumber(finalPrice1),
        final_price_2: null,
        final_price_3: null,
        notes: notes.trim() || null,
      }

      if (editingId) {
        const res = await updatePriceCalculation(editingId, payload)
        if (res?.data) {
          setSavedItems((prev) => prev.map((it) => (it.id === editingId ? res.data : it)))
        }
        showToast('Price calculation updated.', 'success')
        setEditingId(null)
        setEditingLabel('')
      } else {
        const res = await createPriceCalculation(payload)
        if (res?.data) {
          setSavedItems((prev) => [res.data, ...prev])
        }
        showToast('Calculation saved to history.', 'success')
        handleResetForm(true)
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not save calculation.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleCopyCurrent = async () => {
    if (!calc.isValid) {
      showToast('Enter CNY Order Price first to copy calculation.', 'warning')
      return
    }
    const text = formatCalculationSummaryText(currentInput, calc)
    await copyToClipboard(text, { label: 'Price calculation' })
  }

  const handleCopySavedItem = async (item: PriceCalculation) => {
    const input = {
      styleCode: item.style_code || '',
      productName: item.product_name || '',
      orderPriceCny: String(item.order_price_cny),
      exchangeRate: String(item.exchange_rate),
      importDeliveryUsd: String(item.import_delivery_usd),
      marginPercent: String(item.margin_percent),
      marketingCostUsd: String(item.marketing_cost_usd),
      localDeliveryUsd: String(item.local_delivery_usd),
      staffingCostUsd: String(item.staffing_cost_usd),
      finalPrice1: item.final_price_1 != null ? String(item.final_price_1) : '',
      notes: item.notes || '',
    }
    const res = calculateSellingPrice(input)
    await copyToClipboard(formatCalculationSummaryText(input, res), {
      label: item.style_code || 'Saved price',
    })
  }

  const handleLoadSavedForEdit = (item: PriceCalculation) => {
    setEditingId(item.id)
    setEditingLabel(item.style_code || item.product_name || 'Saved Calculation')
    setStyleCode(item.style_code || '')
    setProductName(item.product_name || '')
    setOrderPriceCny(String(item.order_price_cny))
    setExchangeRate(String(item.exchange_rate))
    setImportDeliveryUsd(String(item.import_delivery_usd))
    setMarginPercent(String(item.margin_percent))
    setMarketingCostUsd(String(item.marketing_cost_usd))
    setLocalDeliveryUsd(String(item.local_delivery_usd))
    setStaffingCostUsd(String(item.staffing_cost_usd))
    setFinalPrice1(item.final_price_1 != null ? String(item.final_price_1) : '')
    setNotes(item.notes || '')
    setActiveSubTab('calculator')
  }

  const handleDeleteSaved = (item: PriceCalculation) => {
    const label = item.style_code || item.product_name || 'this calculation'
    Alert.alert('Delete Calculation', `Remove "${label}" from saved history?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePriceCalculation(item.id)
            setSavedItems((prev) => prev.filter((it) => it.id !== item.id))
            if (editingId === item.id) {
              setEditingId(null)
              setEditingLabel('')
            }
            showToast('Calculation deleted.', 'info')
          } catch (err: any) {
            showToast(err?.message || 'Delete failed.', 'error')
          }
        },
      },
    ])
  }

  const profitBadgeColors = !calc.isValid
    ? { bg: 'rgba(148, 163, 184, 0.16)', text: '#CBD5E1' }
    : calc.netProfitUsd < 0
    ? { bg: 'rgba(239, 68, 68, 0.20)', text: '#FCA5A5' }
    : calc.netProfitMarginPct < 20
    ? { bg: 'rgba(245, 158, 11, 0.22)', text: '#FDE68A' }
    : { bg: 'rgba(34, 197, 94, 0.20)', text: '#86EFAC' }

  const formatShortDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    } catch {
      return ''
    }
  }

  return (
    <View style={styles.container}>
      {/* Top Full-Width Segmented Control */}
      <View style={styles.segmentedBarWrap}>
        <View style={styles.segmentedBar}>
          <TouchableOpacity
            testID="calc-subtab-calculator"
            style={[styles.segmentBtn, activeSubTab === 'calculator' && styles.segmentBtnActive]}
            onPress={() => setActiveSubTab('calculator')}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeSubTab === 'calculator' }}
          >
            <Ionicons
              name={activeSubTab === 'calculator' ? 'calculator' : 'calculator-outline'}
              size={15}
              color={activeSubTab === 'calculator' ? tokens.colors.onPrimary : tokens.colors.secondary}
            />
            <Text
              style={[
                styles.segmentBtnText,
                activeSubTab === 'calculator' && styles.segmentBtnTextActive,
              ]}
            >
              Calculator
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="calc-subtab-saved"
            style={[styles.segmentBtn, activeSubTab === 'saved' && styles.segmentBtnActive]}
            onPress={() => setActiveSubTab('saved')}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeSubTab === 'saved' }}
          >
            <Ionicons
              name={activeSubTab === 'saved' ? 'bookmark' : 'bookmark-outline'}
              size={15}
              color={activeSubTab === 'saved' ? tokens.colors.onPrimary : tokens.colors.secondary}
            />
            <Text
              style={[
                styles.segmentBtnText,
                activeSubTab === 'saved' && styles.segmentBtnTextActive,
              ]}
            >
              Saved ({savedItems.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeSubTab === 'calculator' ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Editing Banner */}
            {Boolean(editingId) && (
              <View style={styles.editingBanner}>
                <View style={styles.editingBannerLeft}>
                  <Ionicons name="create-outline" size={16} color="#924C00" />
                  <Text style={styles.editingBannerText} numberOfLines={1}>
                    Editing: {editingLabel}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleResetForm(true)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.editingCancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Dark Slate Hero Result Card */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroSubtitle}>CALCULATED SELL PRICE</Text>
                  <Text testID="calc-hero-sell-price" style={styles.heroAmount}>
                    ${calc.calculatedSellPrice.toFixed(2)}
                  </Text>
                </View>

                <View style={[styles.profitPill, { backgroundColor: profitBadgeColors.bg }]}>
                  <Text style={[styles.profitPillTop, { color: profitBadgeColors.text }]}>
                    {calc.isValid
                      ? `${calc.netProfitUsd >= 0 ? '+' : ''}$${calc.netProfitUsd.toFixed(2)}`
                      : '$0.00'}
                  </Text>
                  <Text style={[styles.profitPillSub, { color: profitBadgeColors.text }]}>
                    {calc.isValid ? `${calc.netProfitMarginPct}% net` : 'Enter CNY'}
                  </Text>
                </View>
              </View>

              {/* 4-Column Split Metrics (Order USD & Import Delivery cleanly separated) */}
              <View style={styles.heroSplitGrid}>
                <View style={styles.heroSplitCol}>
                  <Text style={styles.heroSplitLabel}>ORDER (USD)</Text>
                  <Text testID="calc-hero-order-usd" style={styles.heroSplitVal}>
                    ${calc.orderPriceUsd.toFixed(2)}
                  </Text>
                </View>
                <View style={styles.heroSplitDivider} />
                <View style={styles.heroSplitCol}>
                  <Text style={styles.heroSplitLabel}>IMPORT DELI</Text>
                  <Text style={styles.heroSplitVal}>${calc.importDeliveryUsd.toFixed(2)}</Text>
                </View>
                <View style={styles.heroSplitDivider} />
                <View style={styles.heroSplitCol}>
                  <Text style={styles.heroSplitLabel}>MARGIN PRI</Text>
                  <Text style={styles.heroSplitVal}>${calc.marginPriceUsd.toFixed(2)}</Text>
                </View>
                <View style={styles.heroSplitDivider} />
                <View style={styles.heroSplitCol}>
                  <Text style={styles.heroSplitLabel}>TOTAL COST</Text>
                  <Text style={styles.heroSplitVal}>${calc.totalCostUsd.toFixed(2)}</Text>
                </View>
              </View>

              <Text style={styles.heroFormulaText} numberOfLines={2}>
                Margin ${calc.marginPriceUsd.toFixed(2)} ({calc.marginPercent}%) + Mkt/FB $
                {calc.marketingCostUsd.toFixed(2)} + Local Deli ${calc.localDeliveryUsd.toFixed(2)}
                {calc.finalPrice1 !== null ? ` · Net vs Final $${calc.finalPrice1.toFixed(2)}` : ''}
              </Text>
            </View>

            {/* Card 1: Supplier Price (CNY) */}
            <View style={styles.card}>
              <Text style={styles.cardSectionTitle}>1. SUPPLIER PRICE (CNY)</Text>

              <View style={styles.row2Col}>
                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Order Price (CNY ¥) *</Text>
                  <View style={styles.inputBoxHighlight}>
                    <Text style={styles.inputPrefix}>¥</Text>
                    <TextInput
                      testID="input-calc-cny"
                      style={styles.textInputPrimary}
                      keyboardType="decimal-pad"
                      placeholder="33.12"
                      placeholderTextColor={tokens.colors.textMuted}
                      value={orderPriceCny}
                      onChangeText={setOrderPriceCny}
                      accessibilityLabel="Order Price in Chinese Yuan"
                    />
                  </View>
                </View>

                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Exchange Rate (¥/$1) *</Text>
                  <View style={styles.inputBox}>
                    <TextInput
                      testID="input-calc-rate"
                      style={styles.textInput}
                      keyboardType="decimal-pad"
                      placeholder="6.52"
                      placeholderTextColor={tokens.colors.textMuted}
                      value={exchangeRate}
                      onChangeText={setExchangeRate}
                      accessibilityLabel="CNY to USD Exchange Rate"
                    />
                  </View>
                </View>
              </View>

              {/* Split Readout Pills (USD Order vs Import Delivery kept separate) */}
              <View style={styles.conversionStrip}>
                <View style={styles.conversionPill}>
                  <Text style={styles.conversionPillLabel}>Order USD</Text>
                  <Text style={styles.conversionPillVal}>${calc.orderPriceUsd.toFixed(2)}</Text>
                </View>
                <View style={styles.conversionPill}>
                  <Text style={styles.conversionPillLabel}>Import Delivery</Text>
                  <Text style={styles.conversionPillVal}>${calc.importDeliveryUsd.toFixed(2)}</Text>
                </View>
              </View>

              <View style={[styles.row2Col, { marginTop: 10 }]}>
                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Style Code (Optional)</Text>
                  <View style={styles.inputBox}>
                    <TextInput
                      testID="input-calc-style-code"
                      style={styles.textInput}
                      placeholder="e.g. d26"
                      placeholderTextColor={tokens.colors.textMuted}
                      value={styleCode}
                      onChangeText={setStyleCode}
                      accessibilityLabel="Style Code"
                    />
                  </View>
                </View>

                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Product Name (Optional)</Text>
                  <View style={styles.inputBox}>
                    <TextInput
                      testID="input-calc-product-name"
                      style={styles.textInput}
                      placeholder="Name / Khmer..."
                      placeholderTextColor={tokens.colors.textMuted}
                      value={productName}
                      onChangeText={setProductName}
                      accessibilityLabel="Product Name"
                    />
                  </View>
                </View>
              </View>
            </View>

            {/* Card 2: Margin & Cost Rules */}
            <View style={styles.card}>
              <Text style={styles.cardSectionTitle}>2. MARGIN & COST RULES</Text>

              <Text style={styles.inputLabel}>Sale Margin (%)</Text>
              <View style={styles.marginRow}>
                <View style={[styles.inputBox, styles.marginInputWrap]}>
                  <TextInput
                    testID="input-calc-margin"
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    placeholder="90"
                    placeholderTextColor={tokens.colors.textMuted}
                    value={marginPercent}
                    onChangeText={setMarginPercent}
                    accessibilityLabel="Target Margin Percentage"
                  />
                  <Text style={styles.inputSuffix}>%</Text>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.presetChipsRow}
                >
                  {MARGIN_PRESETS.map((pct) => {
                    const active = marginPercent.trim() === pct
                    return (
                      <TouchableOpacity
                        key={pct}
                        style={[styles.presetChip, active && styles.presetChipActive]}
                        onPress={() => setMarginPercent(pct)}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                          {pct}%
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </ScrollView>
              </View>

              <View style={[styles.row2Col, { marginTop: 12 }]}>
                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Import Delivery ($)</Text>
                  <View style={styles.inputBox}>
                    <Text style={styles.inputPrefix}>$</Text>
                    <TextInput
                      testID="input-calc-import-deli"
                      style={styles.textInput}
                      keyboardType="decimal-pad"
                      value={importDeliveryUsd}
                      onChangeText={setImportDeliveryUsd}
                      accessibilityLabel="Import Delivery Cost in USD"
                    />
                  </View>
                </View>

                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Local Delivery ($)</Text>
                  <View style={styles.inputBox}>
                    <Text style={styles.inputPrefix}>$</Text>
                    <TextInput
                      testID="input-calc-local-deli"
                      style={styles.textInput}
                      keyboardType="decimal-pad"
                      value={localDeliveryUsd}
                      onChangeText={setLocalDeliveryUsd}
                      accessibilityLabel="Local Delivery Cost in USD"
                    />
                  </View>
                </View>
              </View>

              <View style={[styles.row2Col, { marginTop: 10 }]}>
                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Marketing / FB ($)</Text>
                  <View style={styles.inputBox}>
                    <Text style={styles.inputPrefix}>$</Text>
                    <TextInput
                      testID="input-calc-marketing"
                      style={styles.textInput}
                      keyboardType="decimal-pad"
                      value={marketingCostUsd}
                      onChangeText={setMarketingCostUsd}
                      accessibilityLabel="Marketing and Facebook Ads Cost in USD"
                    />
                  </View>
                </View>

                <View style={styles.colHalf}>
                  <Text style={styles.inputLabel}>Staffing Cost ($)</Text>
                  <View style={styles.inputBox}>
                    <Text style={styles.inputPrefix}>$</Text>
                    <TextInput
                      testID="input-calc-staffing"
                      style={styles.textInput}
                      keyboardType="decimal-pad"
                      value={staffingCostUsd}
                      onChangeText={setStaffingCostUsd}
                      accessibilityLabel="Staffing Cost in USD"
                    />
                  </View>
                </View>
              </View>

              {/* Save as Default Checkbox (true by default) */}
              <TouchableOpacity
                testID="chk-save-default-rates"
                style={styles.checkboxRow}
                onPress={() => setSaveAsDefault((prev) => !prev)}
                activeOpacity={0.75}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: saveAsDefault }}
                accessibilityLabel="Save these rates as default for next time"
              >
                <View style={[styles.checkboxBox, saveAsDefault && styles.checkboxBoxChecked]}>
                  {saveAsDefault && (
                    <Ionicons name="checkmark" size={14} color={tokens.colors.onPrimary} />
                  )}
                </View>
                <Text style={styles.checkboxLabel}>
                  Save these rates as default for next time
                </Text>
              </TouchableOpacity>
            </View>

            {/* Card 3: Final Selling Price & Notes (Optional) */}
            <View style={styles.card}>
              <Text style={styles.cardSectionTitle}>3. FINAL SELLING PRICE & NOTES (OPTIONAL)</Text>

              <Text style={styles.inputLabel}>Final Selling Price ($)</Text>
              <View style={styles.inputBox}>
                <Text style={styles.inputPrefix}>$</Text>
                <TextInput
                  testID="input-calc-final-1"
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  placeholder={calc.isValid ? calc.calculatedSellPrice.toFixed(2) : '11.00'}
                  placeholderTextColor={tokens.colors.textMuted}
                  value={finalPrice1}
                  onChangeText={setFinalPrice1}
                  accessibilityLabel="Final Selling Price in USD"
                />
              </View>

              <Text style={[styles.inputLabel, { marginTop: 10 }]}>Notes (Optional)</Text>
              <View style={styles.inputBox}>
                <TextInput
                  style={styles.textInput}
                  placeholder="Supplier link, weight, or sizing note..."
                  placeholderTextColor={tokens.colors.textMuted}
                  value={notes}
                  onChangeText={setNotes}
                  accessibilityLabel="Calculation Notes"
                />
              </View>
            </View>

            {/* Bottom CTA Row */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.secondaryActionBtn}
                onPress={handleCopyCurrent}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Copy calculation summary"
              >
                <Ionicons name="copy-outline" size={16} color={tokens.colors.onSurface} />
                <Text style={styles.secondaryActionText}>Copy</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.resetIconBtn}
                onPress={() => handleResetForm(true)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Clear item fields"
              >
                <Ionicons name="refresh-outline" size={18} color={tokens.colors.secondary} />
              </TouchableOpacity>

              <TouchableOpacity
                testID="btn-save-price-calc"
                style={[styles.primarySaveBtn, saving && { opacity: 0.7 }]}
                onPress={handleSaveCalculation}
                disabled={saving}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={editingId ? 'Update calculation' : 'Save calculation'}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={tokens.colors.onPrimary} />
                ) : (
                  <>
                    <Ionicons name="bookmark-outline" size={16} color={tokens.colors.onPrimary} />
                    <Text style={styles.primarySaveText}>
                      {editingId ? 'Update Calculation' : 'Save Calculation'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <View style={{ flex: 1 }}>
          {/* Search Bar */}
          <View style={styles.historySearchWrap}>
            <View style={styles.historySearchBar}>
              <Ionicons name="search" size={16} color={tokens.colors.secondary} />
              <TextInput
                testID="input-calc-history-search"
                style={styles.historySearchInput}
                placeholder="Search style code or product name..."
                placeholderTextColor={tokens.colors.textMuted}
                value={historySearch}
                onChangeText={setHistorySearch}
              />
              {historySearch.length > 0 && (
                <TouchableOpacity
                  onPress={() => setHistorySearch('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={16} color={tokens.colors.secondary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          <FlatList
            data={filteredSaved}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.historyListContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={historyRefreshing}
                onRefresh={() => loadHistory(true)}
                tintColor={tokens.colors.primaryContainer}
                colors={[tokens.colors.primaryContainer]}
              />
            }
            ListEmptyComponent={
              historyLoading ? (
                <View style={styles.emptyHistoryBox}>
                  <ActivityIndicator size="large" color={tokens.colors.primaryContainer} />
                  <Text style={styles.emptyHistorySub}>Loading saved calculations...</Text>
                </View>
              ) : (
                <View style={styles.emptyHistoryBox}>
                  <Ionicons name="calculator-outline" size={44} color={tokens.colors.secondaryFixedDim} />
                  <Text style={styles.emptyHistoryTitle}>No Saved Calculations</Text>
                  <Text style={styles.emptyHistorySub}>
                    {historySearch
                      ? `No results matching "${historySearch}".`
                      : 'Calculate a CNY price and tap Save Calculation to store it here.'}
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => {
              const isLoss = Number(item.net_profit_usd) < 0

              return (
                <View style={styles.savedCard}>
                  <View style={styles.savedCardTop}>
                    <View style={styles.savedBadgeRow}>
                      {Boolean(item.style_code) && (
                        <View style={styles.styleCodeBadge}>
                          <Text style={styles.styleCodeText}>{item.style_code}</Text>
                        </View>
                      )}
                      <Text style={styles.savedDateText}>{formatShortDate(item.created_at)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.savedCalPrice}>
                        Cal. ${Number(item.calculated_sell_price).toFixed(2)}
                      </Text>
                      <Text
                        style={[
                          styles.savedProfitText,
                          isLoss ? { color: tokens.colors.statusError } : { color: tokens.colors.statusSuccess },
                        ]}
                      >
                        {Number(item.net_profit_usd) >= 0 ? '+' : ''}$
                        {Number(item.net_profit_usd).toFixed(2)} ({Number(item.net_profit_margin_pct).toFixed(1)}%)
                      </Text>
                    </View>
                  </View>

                  {Boolean(item.product_name) && (
                    <Text style={styles.savedProdName} numberOfLines={1}>
                      {item.product_name}
                    </Text>
                  )}

                  <Text style={styles.savedFormulaSummary}>
                    ¥{Number(item.order_price_cny).toFixed(2)} ÷ {item.exchange_rate} = $
                    {Number(item.order_price_usd).toFixed(2)} · Import $
                    {Number(item.import_delivery_usd).toFixed(2)} · {item.margin_percent}% margin
                  </Text>

                  {item.final_price_1 != null && (
                    <View style={styles.tiersStrip}>
                      <Text style={styles.tiersText}>
                        Final Sell Price: ${Number(item.final_price_1).toFixed(2)}
                      </Text>
                    </View>
                  )}

                  <View style={styles.savedActionsRow}>
                    <TouchableOpacity
                      style={styles.savedActionPill}
                      onPress={() => handleLoadSavedForEdit(item)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="create-outline" size={14} color="#924C00" />
                      <Text style={styles.savedActionPillText}>Edit</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.savedActionPillNeutral}
                      onPress={() => handleCopySavedItem(item)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="copy-outline" size={14} color={tokens.colors.onSurface} />
                      <Text style={styles.savedActionPillNeutralText}>Copy</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.savedDeleteBtn}
                      onPress={() => handleDeleteSaved(item)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="Delete saved calculation"
                    >
                      <Ionicons name="trash-outline" size={15} color={tokens.colors.actionDestructive} />
                    </TouchableOpacity>
                  </View>
                </View>
              )
            }}
          />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  segmentedBarWrap: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: tokens.colors.background,
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    borderRadius: tokens.borderRadius.pill,
    gap: 6,
  },
  segmentBtnActive: {
    backgroundColor: tokens.colors.primaryContainer,
  },
  segmentBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  segmentBtnTextActive: {
    color: tokens.colors.onPrimary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: 8,
    paddingBottom: 36,
  },
  editingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFB781',
    borderRadius: tokens.borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  editingBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  editingBannerText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#924C00',
    flexShrink: 1,
  },
  editingCancelText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#BA1A1A',
  },
  heroCard: {
    backgroundColor: '#1E293B',
    borderRadius: tokens.borderRadius.card,
    padding: tokens.spacing.md,
    marginBottom: 12,
    ...tokens.shadows.cardElevated,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  heroSubtitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  heroAmount: {
    fontSize: 30,
    fontWeight: '900',
    color: '#F8FAFC',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  profitPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.md,
    alignItems: 'flex-end',
  },
  profitPillTop: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  profitPillSub: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  heroSplitGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: tokens.borderRadius.md,
    paddingVertical: 9,
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  heroSplitCol: {
    flex: 1,
    alignItems: 'center',
  },
  heroSplitDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroSplitLabel: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  heroSplitVal: {
    fontSize: 13,
    fontWeight: '800',
    color: '#F8FAFC',
    fontVariant: ['tabular-nums'],
  },
  heroFormulaText: {
    fontSize: 10.5,
    color: '#CBD5E1',
    fontWeight: '500',
  },
  card: {
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.lg,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    padding: 14,
    marginBottom: 12,
    ...tokens.shadows.card,
  },
  cardSectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: tokens.colors.secondary,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  row2Col: {
    flexDirection: 'row',
    gap: 10,
  },
  colHalf: {
    flex: 1,
  },
  row3Col: {
    flexDirection: 'row',
    gap: 8,
  },
  colThird: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: tokens.colors.textSecondary,
    marginBottom: 4,
  },
  inputBoxHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: tokens.colors.primaryContainer,
    borderRadius: tokens.borderRadius.input,
    paddingHorizontal: 10,
    gap: 4,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    backgroundColor: tokens.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    borderRadius: tokens.borderRadius.input,
    paddingHorizontal: 10,
    gap: 4,
  },
  inputPrefix: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  inputSuffix: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  textInputPrimary: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: tokens.colors.onBackground,
    paddingVertical: 0,
  },
  textInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: tokens.colors.onBackground,
    paddingVertical: 0,
  },
  conversionStrip: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  conversionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF3E0',
    borderRadius: tokens.borderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  conversionPillLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#924C00',
  },
  conversionPillVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#924C00',
  },
  marginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  marginInputWrap: {
    width: 82,
  },
  presetChipsRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  presetChip: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipActive: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.secondary,
  },
  presetChipTextActive: {
    color: tokens.colors.onPrimary,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
    minHeight: 36,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: tokens.colors.secondaryFixedDim,
    backgroundColor: tokens.colors.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: tokens.colors.primaryContainer,
    borderColor: tokens.colors.primaryContainer,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: tokens.colors.onSurface,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: tokens.colors.onSurface,
  },
  resetIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: tokens.colors.surfaceCard,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primarySaveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: tokens.borderRadius.pill,
    backgroundColor: tokens.colors.primaryContainer,
    ...tokens.shadows.card,
  },
  primarySaveText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: tokens.colors.onPrimary,
  },
  historySearchWrap: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: 4,
    paddingBottom: 8,
  },
  historySearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
  },
  historySearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: tokens.colors.onBackground,
    paddingVertical: 0,
  },
  historyListContent: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: 2,
    paddingBottom: 32,
  },
  emptyHistoryBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyHistoryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: tokens.colors.onSurface,
  },
  emptyHistorySub: {
    fontSize: 12.5,
    color: tokens.colors.textSecondary,
    textAlign: 'center',
  },
  savedCard: {
    backgroundColor: tokens.colors.surfaceCard,
    borderRadius: tokens.borderRadius.lg,
    borderWidth: 1,
    borderColor: tokens.colors.borderSubtle,
    padding: 14,
    marginBottom: 10,
    ...tokens.shadows.card,
  },
  savedCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  savedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  styleCodeBadge: {
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFDCC4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  styleCodeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#924C00',
  },
  savedDateText: {
    fontSize: 11,
    color: tokens.colors.textSecondary,
    fontWeight: '500',
  },
  savedCalPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: tokens.colors.onBackground,
  },
  savedProfitText: {
    fontSize: 11,
    fontWeight: '700',
  },
  savedProdName: {
    fontSize: 14,
    fontWeight: '700',
    color: tokens.colors.onSurface,
    marginBottom: 3,
  },
  savedFormulaSummary: {
    fontSize: 12,
    color: tokens.colors.textSecondary,
  },
  tiersStrip: {
    backgroundColor: tokens.colors.surfaceMuted,
    borderRadius: tokens.borderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 8,
  },
  tiersText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onSurface,
  },
  savedActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.borderSubtle,
  },
  savedActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
  },
  savedActionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#924C00',
  },
  savedActionPillNeutral: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: tokens.colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: tokens.borderRadius.pill,
  },
  savedActionPillNeutralText: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.colors.onSurface,
  },
  savedDeleteBtn: {
    marginLeft: 'auto',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: tokens.colors.actionDestructiveBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export default PriceCalculatorScreen
