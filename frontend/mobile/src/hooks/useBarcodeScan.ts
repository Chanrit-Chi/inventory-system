import { useState, useCallback, useRef, useEffect } from 'react'
import { Alert, Vibration } from 'react-native'
import { scanBarcode } from '../api/endpoints'
import type { ScanResult, ScannedProduct, ScannedVariant, ScanSuggestionItem } from '../types'
import { playScanBeep, playScanErrorSound, preloadScannerSounds } from '../utils/scannerSound'
import { sortVariants } from '../utils/variantSort'

export interface ScanFeedback {
  message: string
  submessage?: string
  type: 'success' | 'warning' | 'error' | 'info'
  timestamp: number
}

export interface UseBarcodeScanOptions {
  mode?: 'cart' | 'picker' | 'stock-in' | 'stock-adj' | 'purchase-order' | 'custom'
  onBeforeProcess?: (code: string) => boolean | void
  onFoundVariant?: (variant: ScannedVariant, product?: ScannedProduct) => void
  onFoundProduct?: (product: ScannedProduct, variants: ScannedVariant[]) => void
  onNotFound?: (code: string) => void
  onError?: (error: unknown, code: string) => void
  onFeedback?: (feedback: ScanFeedback) => void
  autoAlertOnNotFound?: boolean
  autoAlertOnError?: boolean
  blockInactive?: boolean
  closeScannerOnFound?: boolean
  debounceMs?: number
  customToast?: (message: string) => void
}

export function useBarcodeScan(options: UseBarcodeScanOptions = {}) {
  const {
    mode = 'cart',
    onBeforeProcess,
    onFoundVariant,
    onFoundProduct,
    onNotFound,
    onError,
    onFeedback,
    autoAlertOnNotFound = false,
    autoAlertOnError = false,
    blockInactive = false,
    closeScannerOnFound = false,
    debounceMs = 2500,
    customToast,
  } = options

  const [scannerOpen, setScannerOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerProduct, setPickerProduct] = useState<ScannedProduct | null>(null)
  const [pickerVariants, setPickerVariants] = useState<ScannedVariant[]>([])
  const [suggestions, setSuggestions] = useState<ScanSuggestionItem[]>([])
  const [suggestionsQuery, setSuggestionsQuery] = useState<string>('')
  const [lastFeedback, setLastFeedback] = useState<ScanFeedback | null>(null)
  const lastScannedCode = useRef<string>('')
  const lastScannedTime = useRef<number>(0)
  const openedPickerFromScannerRef = useRef<boolean>(false)

  useEffect(() => {
    preloadScannerSounds()
  }, [])

  const triggerFeedback = useCallback((feedback: ScanFeedback) => {
    setLastFeedback(feedback)
    if (onFeedback) {
      onFeedback(feedback)
    }
    if (customToast && feedback.type === 'success') {
      customToast(feedback.message)
    }
    try {
      if (feedback.type === 'success') {
        Vibration.vibrate(70)
        playScanBeep()
      } else if (feedback.type === 'error' || feedback.type === 'warning') {
        Vibration.vibrate([0, 50, 50, 50])
        playScanErrorSound()
      }
    } catch {
      // Safe fallback in simulators/unsupported environments
    }
  }, [onFeedback, customToast])

  const clearSuggestions = useCallback(() => {
    setSuggestions([])
    setSuggestionsQuery('')
  }, [])

  const openScanner = useCallback(() => {
    preloadScannerSounds()
    setScannerOpen(true)
  }, [])

  const closeScanner = useCallback(() => {
    setScannerOpen(false)
    clearSuggestions()
  }, [clearSuggestions])

  const closePicker = useCallback(() => {
    openedPickerFromScannerRef.current = false
    setPickerOpen(false)
    setPickerProduct(null)
    setPickerVariants([])
  }, [])

  const consumePickerFromScanner = useCallback(() => {
    const wasFromScanner = openedPickerFromScannerRef.current
    openedPickerFromScannerRef.current = false
    return wasFromScanner
  }, [])

  const clearFeedback = useCallback(() => {
    setLastFeedback(null)
  }, [])

  const processResolvedVariant = useCallback(
    (variant: ScannedVariant, product?: ScannedProduct, scannedLabel?: string): boolean => {
      const prodName = product?.name || variant.name || 'Product'
      const variantSku = variant.sku ? ` (${variant.sku})` : ''
      const availableStock = variant.quantity_on_hand !== undefined ? variant.quantity_on_hand : 0

      if (blockInactive && (variant.is_active === false || product?.is_active === false)) {
        triggerFeedback({
          message: `Product Deactivated: ${prodName}${variantSku}`,
          submessage: 'Item is inactive and cannot be selected',
          type: 'error',
          timestamp: Date.now(),
        })
        if (autoAlertOnError) {
          Alert.alert(
            'Product Deactivated',
            `"${variant.name || variant.sku}" is currently deactivated and cannot be selected.`
          )
        }
        return false
      }

      if (mode === 'cart' && availableStock <= 0) {
        triggerFeedback({
          message: `Out of Stock: ${prodName}${variantSku}`,
          submessage: '0 units available in inventory',
          type: 'error',
          timestamp: Date.now(),
        })
        if (onFoundVariant) {
          onFoundVariant(variant, product)
        }
        return true
      }

      if (closeScannerOnFound) {
        setScannerOpen(false)
      }

      let customResult: any
      if (onFoundVariant) {
        customResult = onFoundVariant(variant, product)
      }

      if (customResult && typeof customResult === 'object') {
        if (!customResult.success) {
          if (customResult.reason === 'out_of_stock') {
            triggerFeedback({
              message: `Out of Stock: ${prodName}${variantSku}`,
              submessage: '0 units available in inventory',
              type: 'error',
              timestamp: Date.now(),
            })
          } else if (customResult.reason === 'max_stock_reached') {
            triggerFeedback({
              message: `Max Stock Reached: ${prodName}`,
              submessage: `Cannot exceed ${customResult.availableStock} in stock`,
              type: 'warning',
              timestamp: Date.now(),
            })
          }
          return true
        } else if (customResult.currentQuantity !== undefined) {
          triggerFeedback({
            message: `Added: ${prodName}${variantSku}`,
            submessage: `Qty in cart: ${customResult.currentQuantity} • ${availableStock} in stock`,
            type: 'success',
            timestamp: Date.now(),
          })
          return true
        }
      }

      triggerFeedback({
        message: `Scanned: ${prodName}${variantSku}`,
        submessage: scannedLabel || variant.barcode || variant.sku,
        type: 'success',
        timestamp: Date.now(),
      })
      return true
    },
    [mode, blockInactive, autoAlertOnError, closeScannerOnFound, onFoundVariant, triggerFeedback]
  )

  const selectSuggestion = useCallback(
    async (item: ScanSuggestionItem): Promise<'resolved' | 'picker' | 'empty'> => {
      clearSuggestions()

      if (blockInactive && item.product?.is_active === false) {
        triggerFeedback({
          message: `Product Deactivated: ${item.product.name}`,
          submessage: 'Item is inactive and cannot be selected',
          type: 'error',
          timestamp: Date.now(),
        })
        if (autoAlertOnError) {
          Alert.alert(
            'Product Deactivated',
            `"${item.product.name}" is currently deactivated and cannot be selected.`
          )
        }
        return 'empty'
      }

      if (item.type === 'variant' && item.variant) {
        const resolved = processResolvedVariant(
          item.variant,
          item.product,
          item.variant.barcode || item.variant.sku
        )
        return resolved ? 'resolved' : 'empty'
      }

      const rawVariants = item.variants || []
      const filteredVariants = blockInactive
        ? rawVariants.filter((v) => v.is_active !== false)
        : rawVariants
      const sortedVariants = sortVariants(filteredVariants)

      if (sortedVariants.length === 0) {
        triggerFeedback({
          message: `No active variants available: ${item.product.name}`,
          submessage: 'No active variants available',
          type: 'error',
          timestamp: Date.now(),
        })
        return 'empty'
      }

      if (sortedVariants.length === 1) {
        const resolved = processResolvedVariant(
          sortedVariants[0],
          item.product,
          sortedVariants[0].barcode || sortedVariants[0].sku || item.product.barcode || undefined
        )
        return resolved ? 'resolved' : 'empty'
      }

      triggerFeedback({
        message: `Found: ${item.product.name}`,
        submessage: `${sortedVariants.length} variant(s) available`,
        type: 'info',
        timestamp: Date.now(),
      })

      setPickerProduct(item.product)
      setPickerVariants(sortedVariants)
      openedPickerFromScannerRef.current = true
      setScannerOpen(false)
      setPickerOpen(true)

      if (onFoundProduct) {
        onFoundProduct(item.product, sortedVariants)
      }
      return 'picker'
    },
    [
      clearSuggestions,
      blockInactive,
      autoAlertOnError,
      processResolvedVariant,
      triggerFeedback,
      onFoundProduct,
    ]
  )

  const handleScanCode = useCallback(
    async (code: string): Promise<ScanResult | null> => {
      const cleanCode = code?.trim()
      if (!cleanCode) return null

      const now = Date.now()
      if (loading) return null

      // If it's the identical code scanned within debounceMs window, ignore to avoid double fire
      if (cleanCode === lastScannedCode.current && now - lastScannedTime.current < debounceMs) {
        return null
      }

      lastScannedCode.current = cleanCode
      lastScannedTime.current = now

      // If onBeforeProcess returns true, skip network scan (e.g. already staged in list and incremented)
      if (onBeforeProcess && onBeforeProcess(cleanCode) === true) {
        return null
      }

      setLoading(true)

      try {
        const result = await scanBarcode(cleanCode)

        if (result?.type === 'variant' && result.variant) {
          clearSuggestions()
          processResolvedVariant(result.variant, result.product, cleanCode)
          return result
        } else if (result?.type === 'product' && result.product) {
          clearSuggestions()

          if (blockInactive && result.product.is_active === false) {
            triggerFeedback({
              message: `Product Deactivated: ${result.product.name}`,
              type: 'error',
              timestamp: Date.now(),
            })
            if (autoAlertOnError) {
              Alert.alert(
                'Product Deactivated',
                `"${result.product.name}" is currently deactivated and cannot be selected.`
              )
            }
            return result
          }

          const activeVariants = blockInactive
            ? (result.variants || []).filter((v) => v.is_active !== false)
            : result.variants || []

          if (activeVariants.length === 0) {
            triggerFeedback({
              message: `No active variants available: ${result.product.name}`,
              submessage: 'No active variants available',
              type: 'error',
              timestamp: Date.now(),
            })
            return result
          }

          const sortedVariants = sortVariants(activeVariants)

          triggerFeedback({
            message: `Found: ${result.product.name}`,
            submessage: `${sortedVariants.length} variant(s) available`,
            type: 'info',
            timestamp: Date.now(),
          })

          setPickerProduct(result.product)
          setPickerVariants(sortedVariants)
          openedPickerFromScannerRef.current = true
          setScannerOpen(false)
          setPickerOpen(true)

          if (onFoundProduct) {
            onFoundProduct(result.product, sortedVariants)
          }
          return result
        } else if (result?.type === 'suggestions') {
          const matchedSuggestions = result.suggestions || []
          const queryText = result.query || cleanCode
          setSuggestions(matchedSuggestions)
          setSuggestionsQuery(queryText)

          triggerFeedback({
            message: `${matchedSuggestions.length} matching product${matchedSuggestions.length === 1 ? '' : 's'} for "${queryText}"`,
            submessage: 'Tap a product below to select',
            type: 'info',
            timestamp: Date.now(),
          })
          return result
        } else {
          clearSuggestions()
          triggerFeedback({
            message: `Barcode Not Found: ${cleanCode}`,
            submessage: 'No matching product or variant in catalog',
            type: 'warning',
            timestamp: Date.now(),
          })

          if (onNotFound) {
            onNotFound(cleanCode)
          } else if (autoAlertOnNotFound) {
            Alert.alert('Scan Result', `No active product or variant found matching barcode "${cleanCode}".`)
          }
          return null
        }
      } catch (err: unknown) {
        clearSuggestions()
        triggerFeedback({
          message: `Scan Error for: ${cleanCode}`,
          submessage: err instanceof Error ? err.message : 'Lookup failed',
          type: 'error',
          timestamp: Date.now(),
        })

        if (onError) {
          onError(err, cleanCode)
        } else if (autoAlertOnError) {
          Alert.alert('Scan Error', `Could not lookup barcode "${cleanCode}". Try again.`)
        }
        return null
      } finally {
        setLoading(false)
      }
    },
    [
      loading,
      onBeforeProcess,
      processResolvedVariant,
      onFoundProduct,
      onNotFound,
      onError,
      autoAlertOnNotFound,
      autoAlertOnError,
      blockInactive,
      debounceMs,
      triggerFeedback,
      clearSuggestions,
    ]
  )

  return {
    scannerOpen,
    setScannerOpen,
    openScanner,
    closeScanner,
    loading,
    pickerOpen,
    setPickerOpen,
    pickerProduct,
    setPickerProduct,
    pickerVariants,
    setPickerVariants,
    closePicker,
    consumePickerFromScanner,
    suggestions,
    suggestionsQuery,
    selectSuggestion,
    clearSuggestions,
    handleScanCode,
    lastFeedback,
    clearFeedback,
    triggerFeedback,
  }
}

