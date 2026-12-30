import * as ImageManipulator from 'expo-image-manipulator'

export interface CompressedImageFile {
  uri: string
  name: string
  type: string
}

/**
 * Resizes and compresses any camera/gallery photo to WebP (max 1000px width, quality 0.78)
 * targeting ~50KB-120KB per product photo to keep Supabase storage and egress low.
 */
export async function compressProductImage(
  uri: string,
  maxWidth = 1000,
  quality = 0.78
): Promise<CompressedImageFile> {
  try {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: maxWidth } }],
      {
        compress: quality,
        format: ImageManipulator.SaveFormat.WEBP,
      }
    )

    const filename = `img_${Date.now()}.webp`

    return {
      uri: result.uri,
      name: filename,
      type: 'image/webp',
    }
  } catch (error) {
    console.warn('[imageCompressor] WebP manipulation failed, falling back to JPEG:', error)
    try {
      const fallback = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: maxWidth } }],
        {
          compress: quality,
          format: ImageManipulator.SaveFormat.JPEG,
        }
      )
      return {
        uri: fallback.uri,
        name: `img_${Date.now()}.jpg`,
        type: 'image/jpeg',
      }
    } catch {
      return {
        uri,
        name: `img_${Date.now()}.jpg`,
        type: 'image/jpeg',
      }
    }
  }
}
