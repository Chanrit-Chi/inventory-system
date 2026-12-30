import { useState, useCallback } from 'react'
import { Alert } from 'react-native'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import * as ImagePicker from 'expo-image-picker'
import { compressProductImage } from '../../../utils/imageCompressor'
import { queryKeys } from '../../../api/queryKeys'
import { productSchema, ProductFormValues } from '../../../utils/validation'
import { createProduct, updateProduct, uploadMedia } from '../../../api/endpoints'
import type { Product, ProductVariant, ScannedAttributeValue, ApiResponse } from '../../../types'

export interface VariantDraft {
  id: string
  name: string
  sku: string
  barcode: string
  stock: number
  priceOverride: string
  costOverride: string
  attribute_values: ScannedAttributeValue[]
}

export interface SelectedProductAttribute {
  id: string
  name: string
  selectedValues: string[]
  allValues: string[]
}

export interface UseProductFormProps {
  products: Product[]
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>
  detailProduct: Product | null
  setDetailProduct: React.Dispatch<React.SetStateAction<Product | null>>
  loadProducts: () => void
  managedCategories: Array<{ id: string; name: string; code?: string }>
  managedAttributes?: Array<{ id: string; name: string; code?: string; values?: string[] }>
}

export type ProductFormInstance = ReturnType<typeof useProductForm>

export function useProductForm({
  products,
  setProducts,
  detailProduct,
  setDetailProduct,
  loadProducts,
  managedCategories,
  managedAttributes,
}: UseProductFormProps) {
  const queryClient = useQueryClient()
  const [productModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)

  const { control, handleSubmit, reset, watch, setValue, getValues } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      productType: 'VARIABLE',
      name: '',
      category: 'Apparel',
      purchase_price: '',
      selling_price: '',
      default_reorder_level: '10',
      is_active: true,
      image_url: '',
      prompt_variant_on_scan: false,
      simpleSku: '',
      simpleBarcode: '',
      simpleStock: '0',
      variantInitialStock: '0',
      saleColors: '',
      attributesList: [
        { id: 'attr-1', name: 'Color', valuesText: 'Black, White' },
        { id: 'attr-2', name: 'Size', valuesText: 'M, L, XL' },
      ],
      variantsList: [],
    },
  })

  // Product Photo Upload State
  const [selectedPhotoUri, setSelectedPhotoUri] = useState<string | null>(null)
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<{ uri: string; name: string; type: string } | null>(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null)
  const [isSavingProduct, setIsSavingProduct] = useState(false)

  // Interactive Product Attributes Selection State (Selected from DB)
  const [selectedProductAttributes, setSelectedProductAttributes] = useState<SelectedProductAttribute[]>([])
  // Dynamic Product Options (e.g. Color, Material, Fit, Sugar)
  const [productOptions, setProductOptions] = useState<Array<{ name: string; values: string[] }>>([])

  const handleToggleProductOptionValue = (attrName: string, val: string) => {
    setProductOptions((prev) => {
      const existing = prev.find((o) => o.name.toLowerCase() === attrName.toLowerCase())
      if (!existing) {
        return [...prev, { name: attrName, values: [val] }]
      }
      const isSelected = existing.values.includes(val)
      const nextValues = isSelected
        ? existing.values.filter((v) => v !== val)
        : [...existing.values, val]

      return prev.map((o) =>
        o.name.toLowerCase() === attrName.toLowerCase() ? { ...o, values: nextValues } : o
      )
    })
  }

  const handleAddProductOption = (attrName: string, initialValues: string[] = []) => {
    setProductOptions((prev) => {
      if (prev.some((o) => o.name.toLowerCase() === attrName.toLowerCase())) return prev
      return [...prev, { name: attrName, values: initialValues }]
    })
  }

  const handleRemoveProductOption = (attrName: string) => {
    setProductOptions((prev) => prev.filter((o) => o.name.toLowerCase() !== attrName.toLowerCase()))
  }

  const handleSelectAllOptionValues = (attrName: string, allValues: string[]) => {
    setProductOptions((prev) =>
      prev.map((o) =>
        o.name.toLowerCase() === attrName.toLowerCase() ? { ...o, values: [...allValues] } : o
      )
    )
  }

  const handleClearOptionValues = (attrName: string) => {
    setProductOptions((prev) =>
      prev.map((o) =>
        o.name.toLowerCase() === attrName.toLowerCase() ? { ...o, values: [] } : o
      )
    )
  }

  // Barcode Camera Scanner State for Product & Variants
  const [variantScannerOpen, setVariantScannerOpen] = useState(false)
  const [activeScanVariantIndex, setActiveScanVariantIndex] = useState<number | null>(null)
  const [simpleBarcodeScannerOpen, setSimpleBarcodeScannerOpen] = useState(false)

  const { fields: attributesFields, append: appendAttribute, remove: removeAttribute, update: updateAttribute } = useFieldArray({
    control,
    name: 'attributesList',
  })

  const { fields: variantsFields, replace: replaceVariants, remove: removeVariant, update: updateVariant } = useFieldArray({
    control,
    name: 'variantsList',
  })

  const productType = watch('productType')
  const formCategory = watch('category')
  const formIsActive = watch('is_active')
  const formName = watch('name')
  const formSellPrice = watch('selling_price')

  const uploadPhotoImmediately = async (file: { uri: string; name: string; type: string }) => {
    setUploadingPhoto(true)
    setUploadProgress(15)
    try {
      const uploadRes = await uploadMedia(file, 'products', (pct) => {
        setUploadProgress(Math.max(15, Math.min(95, pct)))
      })
      if (uploadRes && uploadRes.data?.url) {
        setUploadProgress(100)
        setUploadedImageUrl(uploadRes.data.url)
        setSelectedPhotoUri(uploadRes.data.url)
      }
    } catch (err: unknown) {
      console.warn('Immediate photo upload failed, keeping local preview:', err)
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handlePickProductPhotoFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        Alert.alert('Permission Required', 'Please allow access to your photo library.')
        return
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      })
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0]
        setSelectedPhotoUri(asset.uri)
        const compressed = await compressProductImage(asset.uri, 1800, 0.85)
        setSelectedPhotoFile(compressed)
        uploadPhotoImmediately(compressed)
      }
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to select image.')
    }
  }

  const handleTakeProductPhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) {
        Alert.alert('Permission Required', 'Please allow camera access to take product photos.')
        return
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      })
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0]
        setSelectedPhotoUri(asset.uri)
        const compressed = await compressProductImage(asset.uri, 1800, 0.85)
        setSelectedPhotoFile(compressed)
        uploadPhotoImmediately(compressed)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to capture photo.'
      Alert.alert('Error', msg)
    }
  }

  const handleRemoveProductPhoto = () => {
    setSelectedPhotoUri(null)
    setSelectedPhotoFile(null)
    setUploadedImageUrl(null)
    setUploadProgress(0)
    setUploadingPhoto(false)
  }

  const handleToggleAttributeValue = (attrId: string, value: string) => {
    setSelectedProductAttributes((prev) =>
      prev.map((attr) => {
        if (attr.id === attrId) {
          const isSelected = attr.selectedValues.includes(value)
          const nextSelected = isSelected
            ? attr.selectedValues.filter((v) => v !== value)
            : [...attr.selectedValues, value]
          // Preserve canonical database order defined in attr.allValues
          const orderedSelected = attr.allValues.filter((v) => nextSelected.includes(v))
          return { ...attr, selectedValues: orderedSelected }
        }
        return attr
      })
    )
  }

  const handleAddCustomValueToAttribute = (attrId: string, customVal: string) => {
    const trimmed = customVal.trim()
    if (!trimmed) return
    setSelectedProductAttributes((prev) =>
      prev.map((attr) => {
        if (attr.id === attrId) {
          const nextAll = attr.allValues.includes(trimmed)
            ? attr.allValues
            : [...attr.allValues, trimmed]
          const nextSelected = attr.selectedValues.includes(trimmed)
            ? attr.selectedValues
            : [...attr.selectedValues, trimmed]
          return { ...attr, allValues: nextAll, selectedValues: nextSelected }
        }
        return attr
      })
    )
  }

  const handleRemoveAttribute = (attrId: string) => {
    const target = selectedProductAttributes.find((a) => a.id === attrId)
    const attrName = target?.name || 'Attribute'
    const valuesCount = target?.selectedValues?.length || 0

    Alert.alert(
      `Remove "${attrName}" Attribute?`,
      `This will remove "${attrName}"${valuesCount > 0 ? ` and its ${valuesCount} selected value(s)` : ''} from this product.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setSelectedProductAttributes((prev) => prev.filter((a) => a.id !== attrId))
          },
        },
      ]
    )
  }

  const handleRemoveValueFromAttribute = (attrId: string, value: string) => {
    const target = selectedProductAttributes.find((a) => a.id === attrId)
    const attrName = target?.name || 'Attribute'

    Alert.alert(
      `Remove "${value}"?`,
      `Are you sure you want to remove "${value}" from the ${attrName} options?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setSelectedProductAttributes((prev) =>
              prev.map((attr) => {
                if (attr.id === attrId) {
                  return {
                    ...attr,
                    allValues: attr.allValues.filter((v) => v !== value),
                    selectedValues: attr.selectedValues.filter((v) => v !== value),
                  }
                }
                return attr
              })
            )
          },
        },
      ]
    )
  }

  // Helper to match combinations to existing variants regardless of attribute ordering
  const findMatchingVariant = (
    comb: ScannedAttributeValue[],
    formVariants: VariantDraft[],
    dbVariants: ProductVariant[]
  ): { variant: VariantDraft | ProductVariant; isFormVariant: boolean } | null => {
    const combTokens = comb
      .map((c) => c.value_name.trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join('|')
    const combName = comb.map((c) => c.value_name.trim().toLowerCase()).join(' / ')

    // 1. Search in current form variants first (preserves any user edits in modal)
    for (const fv of formVariants) {
      if (fv.name.trim().toLowerCase() === combName) {
        return { variant: fv, isFormVariant: true }
      }
      const fvTokensFromAttrs = (fv.attribute_values || [])
        .map((av: any) => (av.value_name || av.value || '').trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|')
      if (fvTokensFromAttrs && fvTokensFromAttrs === combTokens) {
        return { variant: fv, isFormVariant: true }
      }
      const fvTokensFromName = (fv.name || '')
        .split(/[\/\-,\s]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|')
      if (fvTokensFromName && fvTokensFromName === combTokens) {
        return { variant: fv, isFormVariant: true }
      }
    }

    // 2. Search in existing product variants from DB
    for (const dv of dbVariants) {
      if (dv.name.trim().toLowerCase() === combName) {
        return { variant: dv, isFormVariant: false }
      }
      const dvTokensFromAttrs = (dv.attribute_values || [])
        .map((av: any) => (av.value_name || av.value || '').trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|')
      if (dvTokensFromAttrs && dvTokensFromAttrs === combTokens) {
        return { variant: dv, isFormVariant: false }
      }
      const dvTokensFromName = (dv.name || '')
        .split(/[\/\-,\s]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join('|')
      if (dvTokensFromName && dvTokensFromName === combTokens) {
        return { variant: dv, isFormVariant: false }
      }
    }

    return null
  }

  // Generate Matrix combinations from database selected attributes
  const handleGenerateMatrix = () => {
    const activeAttrs = selectedProductAttributes.filter((a) => a.selectedValues.length > 0)
    if (activeAttrs.length === 0) {
      Alert.alert(
        'Select Attributes & Values',
        'Please select at least one attribute from the database and tap one or more values to generate variants.'
      )
      return
    }

    const executeMatrixGeneration = () => {
      const combinations: ScannedAttributeValue[][] = activeAttrs.reduce(
        (acc, attr) => {
          const next: ScannedAttributeValue[][] = []
          acc.forEach((existingComb) => {
            attr.selectedValues.forEach((val) => {
              next.push([
                ...existingComb,
                { id: `av-${attr.name}-${val}`, value_name: val, attribute: { name: attr.name } },
              ])
            })
          })
          return next
        },
        [[]] as ScannedAttributeValue[][]
      )

      // Clean string into safe alphanumeric segment
      const sanitizeSkuSegment = (str: string) =>
        str
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')

      // Smart SKU Prefix Generator:
      // 1. If name contains a model code (e.g. VT112, NK-50, A10), extract and use it directly.
      // 2. If short clean name (<= 10 chars), keep it intact.
      // 3. If long name (> 10 chars), generate clean acronym + category + deterministic hash (10-12 chars max).
      const generateSmartSkuPrefix = (name: string, categoryName?: string): string => {
        const trimmed = (name || '').trim().toUpperCase()
        if (!trimmed) return 'PROD'

        const words = trimmed.split(/[\s\-_\/]+/).filter(Boolean)

        // Pattern 1: Alphanumeric model code token (e.g. VT112, TS01, NK90)
        const modelToken = words.find((w) => /[A-Z]/.test(w) && /[0-9]/.test(w) && w.length >= 2 && w.length <= 10)
        if (modelToken) {
          return sanitizeSkuSegment(modelToken)
        }

        const simpleClean = sanitizeSkuSegment(trimmed)
        // Pattern 2: Short name (e.g. JEANS, POLO-SHIRT)
        if (simpleClean.length <= 10) {
          return simpleClean
        }

        // Pattern 3: Long name (e.g. "Vintage Heavyweight Oversized Cotton T-Shirt")
        const stopWords = new Set(['THE', 'A', 'AN', 'AND', 'OR', 'FOR', 'WITH', 'OF', 'IN', 'BY'])
        const contentWords = words.filter((w) => !stopWords.has(w))

        const acronym = (contentWords.length >= 2
          ? contentWords.map((w) => w[0]).join('')
          : words[0].substring(0, 4)
        ).substring(0, 4)

        // Deterministic 3-character hash from name string
        let hash = 0
        for (let i = 0; i < trimmed.length; i++) {
          hash = (hash * 31 + trimmed.charCodeAt(i)) & 0xffffffff
        }
        const hashStr = Math.abs(hash).toString(36).substring(0, 3).toUpperCase()

        const catCode = categoryName
          ? sanitizeSkuSegment(categoryName).substring(0, 3)
          : ''

        return catCode ? `${catCode}-${acronym}${hashStr}` : `${acronym}${hashStr}`
      }

      const baseSkuPrefix = generateSmartSkuPrefix(formName || '', formCategory)

      // Collect all known SKUs across products to prevent duplicate collisions
      const existingSkuSet = new Set<string>()
      for (const p of products) {
        if (p.sku) existingSkuSet.add(p.sku.toUpperCase())
        if (p.variants) {
          for (const v of p.variants) {
            if (v.sku) existingSkuSet.add(v.sku.toUpperCase())
          }
        }
      }

      // Helper to guarantee unique SKU without collisions
      const makeUniqueSku = (candidate: string) => {
        let unique = candidate
        let counter = 2
        while (existingSkuSet.has(unique.toUpperCase())) {
          unique = `${candidate}-${counter}`
          counter++
        }
        existingSkuSet.add(unique.toUpperCase())
        return unique
      }

      const currentFormVariants = (getValues('variantsList') || []) as VariantDraft[]
      const dbVariants = (editingProduct?.variants || []) as ProductVariant[]
      const customInitialStock = parseInt(getValues('variantInitialStock') || '0', 10)
      const initialStockVal = isNaN(customInitialStock) || customInitialStock < 0 ? 0 : customInitialStock

      const generated: VariantDraft[] = combinations.map((comb, idx) => {
        const name = comb.map((c) => c.value_name).join(' / ')
        const skuSuffix = comb.map((c) => sanitizeSkuSegment(c.value_name)).filter(Boolean).join('-')
        const rawSku = skuSuffix ? `${baseSkuPrefix}-${skuSuffix}` : `${baseSkuPrefix}-${idx + 1}`
        const sku = makeUniqueSku(rawSku)

        const matchResult = findMatchingVariant(comb, currentFormVariants, dbVariants)

        if (matchResult) {
          const { variant, isFormVariant } = matchResult
          const existingStock = isFormVariant
            ? Number((variant as VariantDraft).stock) || 0
            : Number((variant as ProductVariant).quantity_on_hand) || 0

          const existingPriceOverride = isFormVariant
            ? (variant as VariantDraft).priceOverride || ''
            : (variant as ProductVariant).selling_price_override !== null && (variant as ProductVariant).selling_price_override !== undefined
            ? String((variant as ProductVariant).selling_price_override)
            : ''

          const existingCostOverride = isFormVariant
            ? (variant as VariantDraft).costOverride || ''
            : (variant as ProductVariant).cost_price_override !== null && (variant as ProductVariant).cost_price_override !== undefined
            ? String((variant as ProductVariant).cost_price_override)
            : ''

          return {
            id: variant.id,
            name,
            sku: variant.sku || sku,
            barcode: variant.barcode || '',
            stock: existingStock,
            priceOverride: existingPriceOverride,
            costOverride: existingCostOverride,
            attribute_values: comb,
          }
        }

        // Truly new variant combination: use custom initial stock (defaults to 10 or user customized value)
        return {
          id: `var-new-${idx}-${Date.now()}`,
          name,
          sku,
          barcode: '',
          stock: initialStockVal,
          priceOverride: '',
          costOverride: '',
          attribute_values: comb,
        }
      })

      replaceVariants(generated)
      Alert.alert(
        'Matrix Synchronized',
        `Synchronized ${generated.length} variant combinations with initial stock of ${initialStockVal}. Existing quantities, barcodes, and variant IDs were preserved.`
      )
    }

    if (variantsFields.length > 0) {
      const customInitialStock = parseInt(getValues('variantInitialStock') || '0', 10)
      const initialStockVal = isNaN(customInitialStock) || customInitialStock < 0 ? 0 : customInitialStock
      Alert.alert(
        'Update Variant Matrix?',
        `You have ${variantsFields.length} existing variant(s). Updating will sync with selected attributes.\n\nAll existing quantities, barcodes, and variant IDs will be strictly preserved. Any newly added combinations will start with ${initialStockVal} stock.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Update Matrix', onPress: executeMatrixGeneration },
        ]
      )
    } else {
      executeMatrixGeneration()
    }
  }

  // Batch update stock quantity across all configured variants in the table
  const handleBatchApplyStockToAll = () => {
    if (variantsFields.length === 0) {
      Alert.alert('No Variants', 'Please generate or add variants first.')
      return
    }
    const customInitialStock = parseInt(getValues('variantInitialStock') || '0', 10)
    const stockVal = isNaN(customInitialStock) || customInitialStock < 0 ? 0 : customInitialStock

    Alert.alert(
      'Apply Stock to All Variants?',
      `Set the stock quantity for all ${variantsFields.length} variants to ${stockVal}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Apply to All',
          onPress: () => {
            variantsFields.forEach((_, idx) => {
              setValue(`variantsList.${idx}.stock`, stockVal)
            })
            Alert.alert(
              'Stock Updated',
              `Updated all ${variantsFields.length} variants to ${stockVal} stock.`
            )
          },
        },
      ]
    )
  }

  // Batch copy base cost & selling price to all configured variants
  const handleBatchApplyBasePricesToAll = () => {
    if (variantsFields.length === 0) {
      Alert.alert('No Variants', 'Please generate or add variants first.')
      return
    }
    const rawBuy = parseFloat(String(getValues('purchase_price') || ''))
    const rawSell = parseFloat(String(getValues('selling_price') || ''))
    if (isNaN(rawSell) || rawSell <= 0) {
      Alert.alert('Invalid Base Price', 'Please enter a Base Price greater than $0.00 first.')
      return
    }
    const hasValidCost = !isNaN(rawBuy) && rawBuy >= 0
    const sellStr = rawSell.toFixed(2)
    const costStr = hasValidCost ? rawBuy.toFixed(2) : ''

    const message = hasValidCost
      ? `Set selling price to $${sellStr} and cost to $${costStr} for all ${variantsFields.length} variants?`
      : `Set selling price to $${sellStr} for all ${variantsFields.length} variants?`

    Alert.alert(
      'Apply Base Price to All Variants?',
      message,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Apply to All',
          onPress: () => {
            variantsFields.forEach((_, idx) => {
              setValue(`variantsList.${idx}.priceOverride`, sellStr)
              if (hasValidCost) {
                setValue(`variantsList.${idx}.costOverride`, costStr)
              }
            })
            Alert.alert(
              'Prices Updated',
              hasValidCost
                ? `Applied cost ($${costStr}) & price ($${sellStr}) to all ${variantsFields.length} variants.`
                : `Applied price ($${sellStr}) to all ${variantsFields.length} variants.`
            )
          },
        },
      ]
    )
  }

  const handleConfirmRemoveVariant = (vIdx: number) => {
    if (vIdx < 0 || vIdx >= variantsFields.length) return
    const target = variantsFields[vIdx]
    const varName = target?.name || `Variant #${vIdx + 1}`

    Alert.alert(
      'Remove Variant?',
      `Are you sure you want to remove variant "${varName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeVariant(vIdx),
        },
      ]
    )
  }

  const handleStartScanVariantBarcode = (vIdx: number) => {
    setActiveScanVariantIndex(vIdx)
    setVariantScannerOpen(true)
  }

  const handleScanCodeForVariant = async (code: string) => {
    if (activeScanVariantIndex !== null && activeScanVariantIndex < variantsFields.length) {
      setValue(`variantsList.${activeScanVariantIndex}.barcode`, code)
      Alert.alert(
        'Barcode Scanned',
        `Assigned barcode "${code}" to variant "${variantsFields[activeScanVariantIndex].name}".`
      )
      setVariantScannerOpen(false)
      setActiveScanVariantIndex(null)
    }
  }

  const handleScanCodeForSimpleProduct = async (code: string) => {
    setValue('simpleBarcode', code)
    Alert.alert('Barcode Scanned', `Assigned barcode "${code}" to product.`)
    setSimpleBarcodeScannerOpen(false)
  }

  const onSubmit = async (data: ProductFormValues) => {
    const buyP = parseFloat(data.purchase_price || '0') || 0
    const sellP = parseFloat(data.selling_price || '0') || 0
    const reorder = parseInt(data.default_reorder_level || '10') || 10

    let finalImageUrl: string | null = null
    if (uploadedImageUrl?.startsWith('http')) {
      finalImageUrl = uploadedImageUrl
    } else if (selectedPhotoUri?.startsWith('http')) {
      finalImageUrl = selectedPhotoUri
    }

    // Fallback if user clicked submit while background upload was still pending
    if (!finalImageUrl && selectedPhotoFile && !uploadingPhoto) {
      try {
        setUploadingPhoto(true)
        const uploadRes = await uploadMedia(selectedPhotoFile, 'products')
        if (uploadRes && uploadRes.data?.url) {
          finalImageUrl = uploadRes.data.url
          setUploadedImageUrl(uploadRes.data.url)
        }
      } catch (err: unknown) {
        console.warn('Fallback image upload failed, proceeding without cloud image:', err)
      } finally {
        setUploadingPhoto(false)
      }
    }

    let finalVariants: ProductVariant[] = []

    if (data.productType === 'SIMPLE') {
      const stock = parseInt(data.simpleStock || '0') || 0
      finalVariants = [
        {
          id: editingProduct?.variants?.[0]?.id || `v-base-${Date.now()}`,
          product_id: editingProduct?.id || `prod-${Date.now()}`,
          name: 'Standard',
          sku: data.simpleSku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
          barcode: data.simpleBarcode || null,
          quantity_on_hand: stock,
          is_active: true,
          selling_price: sellP.toString(),
          attribute_values: [],
        },
      ]
    } else {
      if (!data.variantsList || data.variantsList.length === 0) {
        Alert.alert('No Variants', 'Please generate or add at least one variant combination for this variable product.')
        return
      }

      finalVariants = data.variantsList.map((vd) => ({
        id: vd.id || `var-${Math.random().toString(36).slice(2, 8)}`,
        product_id: editingProduct?.id || `prod-${Date.now()}`,
        name: vd.name || 'Standard',
        sku: vd.sku || '',
        barcode: vd.barcode || null,
        quantity_on_hand: vd.stock,
        is_active: true,
        selling_price_override: vd.priceOverride || null,
        selling_price: vd.priceOverride || sellP.toString(),
        cost_price_override: vd.costOverride || null,
        attribute_values: (vd.attribute_values || []).map((av: any) => ({
          id: String(av.id || `av-${av.value_name || av.value || ''}`),
          value_name: String(av.value_name || av.value || ''),
          attribute: av.attribute ? { id: String(av.attribute.id || ''), name: String(av.attribute.name || '') } : undefined,
        })),
      }))
    }

    const mainSku = data.productType === 'SIMPLE' ? (data.simpleSku || '') : finalVariants[0]?.sku || `SKU-VAR-${Date.now()}`
    const mainBarcode = data.simpleBarcode?.trim() ? data.simpleBarcode.trim() : (finalVariants[0]?.barcode || null)

    const matchedCategory = managedCategories.find(
      (c) => c.name.toLowerCase() === data.category?.toLowerCase() || c.id === data.category
    )

    const variantsPayload = data.productType === 'VARIABLE'
      ? finalVariants.map((v) => ({
          id: v.id && !v.id.startsWith('var-new') && !v.id.startsWith('prod-') && !v.id.startsWith('v-') ? v.id : undefined,
          name: v.name,
          sku: v.sku,
          barcode: v.barcode || null,
          quantity_on_hand: Number(v.quantity_on_hand) || 0,
          stock: Number(v.quantity_on_hand) || 0,
          initial_stock: Number(v.quantity_on_hand) || 0,
          selling_price: Number(v.selling_price) || sellP,
          cost_price: buyP,
          selling_price_override: v.selling_price_override ? Number(v.selling_price_override) : null,
          cost_price_override: v.cost_price_override ? Number(v.cost_price_override) : null,
          attribute_values: v.attribute_values,
        }))
      : undefined

    const simpleStock = data.productType === 'SIMPLE' ? (parseInt(data.simpleStock || '0') || 0) : undefined

    const customOptionsPayload = productOptions.filter((o) => o.values.length > 0)

    setIsSavingProduct(true)
    try {
      if (editingProduct) {
        const res = await updateProduct(editingProduct.id, {
          name: data.name,
          sku: mainSku,
          barcode: mainBarcode,
          prompt_variant_on_scan: Boolean(data.prompt_variant_on_scan || data.productType === 'VARIABLE'),
          custom_options: customOptionsPayload as any,
          purchase_price: buyP,
          selling_price: sellP,
          default_reorder_level: reorder,
          image_url: finalImageUrl,
          is_active: data.is_active,
          category_id: matchedCategory?.id,
          quantity_on_hand: simpleStock,
          stock: simpleStock,
          variants: variantsPayload,
        })
        const savedProd = res?.data as Product | undefined
        const updated: Product = savedProd && savedProd.id ? savedProd : {
          ...editingProduct,
          name: data.name,
          sku: mainSku,
          barcode: mainBarcode,
          custom_options: customOptionsPayload as any,
          purchase_price: buyP,
          selling_price: sellP,
          default_reorder_level: reorder,
          image_url: finalImageUrl,
          is_active: data.is_active,
          category: (matchedCategory || (data.category ? { id: 'cat-1', name: data.category, code: data.category.substring(0, 3).toUpperCase() } : undefined)) as any,
          variants: finalVariants,
        }

        setProducts((prev) => prev.map((p) => (p.id === editingProduct.id ? updated : p)))
        if (detailProduct?.id === editingProduct.id) {
          setDetailProduct(updated)
        }
        await queryClient.invalidateQueries({ queryKey: queryKeys.products.all })
        loadProducts()
        Alert.alert('Product Saved', `Product "${data.name}" updated successfully.`)
      } else {
        const res = await createProduct({
          name: data.name,
          sku: mainSku,
          barcode: mainBarcode,
          prompt_variant_on_scan: Boolean(data.prompt_variant_on_scan || data.productType === 'VARIABLE'),
          custom_options: customOptionsPayload as any,
          purchase_price: buyP,
          selling_price: sellP,
          default_reorder_level: reorder,
          image_url: finalImageUrl,
          is_active: data.is_active,
          category_id: matchedCategory?.id,
          quantity_on_hand: simpleStock,
          stock: simpleStock,
          variants: variantsPayload,
        })
        const createdProd = res?.data as Product | undefined
        if (createdProd && createdProd.id) {
          setProducts((prev) => [createdProd, ...prev.filter((p) => p.id !== createdProd.id)])
        }
        await queryClient.invalidateQueries({ queryKey: queryKeys.products.all })
        loadProducts()
        Alert.alert('Product Created', `New ${data.productType === 'VARIABLE' ? 'Variable' : 'Simple'} product "${data.name}" created.`)
      }

      setProductModalOpen(false)
    } catch (err: unknown) {
      console.warn('Product save error:', err)
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Could not save product changes.')
      loadProducts()
    } finally {
      setIsSavingProduct(false)
    }
  }

  const handleOpenCreateProduct = useCallback(() => {
    setEditingProduct(null)
    setSelectedPhotoUri(null)
    setSelectedPhotoFile(null)
    setUploadedImageUrl(null)
    setUploadProgress(0)
    setUploadingPhoto(false)
    setSelectedProductAttributes([])
    setProductOptions([])
    reset({
      productType: 'VARIABLE',
      name: '',
      category: managedCategories[0]?.name || 'Apparel',
      purchase_price: '',
      selling_price: '',
      default_reorder_level: '10',
      is_active: true,
      image_url: '',
      prompt_variant_on_scan: false,
      simpleSku: '',
      simpleBarcode: '',
      simpleStock: '0',
      variantInitialStock: '0',
      saleColors: '',
      attributesList: [],
      variantsList: [],
    })
    setProductModalOpen(true)
  }, [managedCategories, reset])

  const handleOpenEditProduct = useCallback((prod: Product) => {
    setEditingProduct(prod)
    setSelectedPhotoUri(prod.image_url || null)
    setSelectedPhotoFile(null)
    setUploadedImageUrl(prod.image_url || null)
    setUploadProgress(prod.image_url ? 100 : 0)
    setUploadingPhoto(false)

    const isVar =
      (prod.variants && prod.variants.length > 1) ||
      (prod.variants?.[0]?.attribute_values && prod.variants[0].attribute_values.length > 0)

    const existingAttrsMap: Record<string, { id: string; name: string; selected: Set<string>; all: Set<string> }> = {}

    if (isVar && prod.variants) {
      prod.variants.forEach((v) => {
        v.attribute_values?.forEach((av) => {
          let attrName = av.attribute?.name
          let attrId = av.attribute?.id

          // If attribute name is missing, attempt to find matching taxonomy in managedAttributes
          if (!attrName && managedAttributes) {
            const valCandidate = av.value_name || (av as { value?: string }).value || ''
            const match = managedAttributes.find((ma) =>
              ma.id === attrId || (ma.values && valCandidate && ma.values.includes(valCandidate))
            )
            if (match) {
              attrName = match.name
              attrId = match.id
            }
          }

          attrName = attrName || 'Option'
          const val = av.value_name || (av as { value?: string }).value || ''

          // Link to canonical attribute taxonomy from managedAttributes if available
          const canonAttr = managedAttributes?.find(
            (ma) => ma.name.toLowerCase() === attrName.toLowerCase() || (attrId && ma.id === attrId)
          )
          const canonicalId = canonAttr?.id || attrId || `attr-${attrName}`
          const canonicalName = canonAttr?.name || attrName

          if (!existingAttrsMap[canonicalName]) {
            const presetValues = canonAttr?.values || []
            existingAttrsMap[canonicalName] = {
              id: canonicalId,
              name: canonicalName,
              selected: new Set<string>(),
              all: new Set<string>(presetValues),
            }
          }
          if (val) {
            existingAttrsMap[canonicalName].selected.add(val)
            existingAttrsMap[canonicalName].all.add(val)
          }
        })
      })
    }

    const rehydratedAttrs: SelectedProductAttribute[] = Object.values(existingAttrsMap).map((item) => ({
      id: item.id,
      name: item.name,
      selectedValues: Array.from(item.selected),
      allValues: Array.from(item.all),
    }))

    setSelectedProductAttributes(rehydratedAttrs)

    const draftVariants: VariantDraft[] = (prod.variants || []).map((v) => ({
      id: v.id,
      name: v.name || 'Standard',
      sku: v.sku,
      barcode: v.barcode || '',
      stock: v.quantity_on_hand ?? 0,
      priceOverride: v.selling_price_override !== null && v.selling_price_override !== undefined ? String(v.selling_price_override) : '',
      costOverride: v.cost_price_override !== null && v.cost_price_override !== undefined ? String(v.cost_price_override) : '',
      attribute_values: v.attribute_values || [],
    }))

    const firstVar = prod.variants?.[0]
    const buyPriceStr = prod.purchase_price !== null && prod.purchase_price !== undefined ? String(prod.purchase_price) : ''
    const sellPriceStr = prod.selling_price !== null && prod.selling_price !== undefined ? String(prod.selling_price) : ''
    const reorderStr = prod.default_reorder_level !== null && prod.default_reorder_level !== undefined ? String(prod.default_reorder_level) : '10'

    const rawOptions = prod.custom_options
    const parsedOptions: Array<{ name: string; values: string[] }> = Array.isArray(rawOptions)
      ? rawOptions.map((o: any) => ({
          name: String(o.name || ''),
          values: Array.isArray(o.values) ? o.values : [],
        }))
      : typeof rawOptions === 'object' && rawOptions !== null
      ? Object.entries(rawOptions).map(([name, values]) => ({
          name,
          values: Array.isArray(values) ? values : [],
        }))
      : []

    reset({
      productType: isVar ? 'VARIABLE' : 'SIMPLE',
      name: prod.name,
      category: prod.category?.name || 'General',
      purchase_price: buyPriceStr,
      selling_price: sellPriceStr,
      default_reorder_level: reorderStr,
      is_active: prod.is_active !== false,
      image_url: prod.image_url || '',
      prompt_variant_on_scan: Boolean(prod.prompt_variant_on_scan),
      simpleSku: !isVar ? prod.sku || firstVar?.sku || '' : '',
      simpleBarcode: prod.barcode || (!isVar ? firstVar?.barcode || '' : ''),
      simpleStock: !isVar ? String(firstVar?.quantity_on_hand ?? 0) : '0',
      variantInitialStock: '0',
      saleColors: '',
      attributesList: [],
      variantsList: draftVariants,
    })

    setProductOptions(parsedOptions)
    setProductModalOpen(true)
  }, [reset, managedAttributes])

  return {
    productModalOpen,
    setProductModalOpen,
    editingProduct,
    control,
    handleSubmit,
    setValue,
    getValues,
    watch,
    reset,
    selectedPhotoUri,
    uploadingPhoto,
    uploadProgress,
    uploadedImageUrl,
    isSavingProduct,
    handlePickProductPhotoFromGallery,
    handleTakeProductPhoto,
    handleRemoveProductPhoto,
    productType,
    formCategory,
    formIsActive,
    selectedProductAttributes,
    setSelectedProductAttributes,
    productOptions,
    setProductOptions,
    handleAddProductOption,
    handleRemoveProductOption,
    handleToggleProductOptionValue,
    handleSelectAllOptionValues,
    handleClearOptionValues,
    selectedSaleColors: productOptions.find(o => o.name.toLowerCase() === 'color')?.values || [],
    setSelectedSaleColors: () => {},
    handleToggleSaleColor: (c: string) => handleToggleProductOptionValue('Color', c),
    handleToggleAttributeValue,
    handleAddCustomValueToAttribute,
    handleRemoveAttribute,
    handleRemoveValueFromAttribute,
    handleGenerateMatrix,
    handleBatchApplyStockToAll,
    handleBatchApplyBasePricesToAll,
    variantScannerOpen,
    setVariantScannerOpen,
    simpleBarcodeScannerOpen,
    setSimpleBarcodeScannerOpen,
    activeScanVariantIndex,
    setActiveScanVariantIndex,
    handleStartScanVariantBarcode,
    handleScanCodeForVariant,
    handleScanCodeForSimpleProduct,
    variantsFields,
    removeVariant,
    handleConfirmRemoveVariant,
    onSubmit,
    handleOpenCreateProduct,
    handleOpenEditProduct,
  }
}
