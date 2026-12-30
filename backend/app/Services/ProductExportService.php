<?php

namespace App\Services;

use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Database\Eloquent\Collection;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProductExportService
{
    /**
     * Exact column order matching ImportService::getProductsTemplateData()
     * so exported files can be edited in Excel and re-imported directly.
     */
    private const HEADERS = [
        'NAME',
        'SKU',
        'BARCODE',
        'CATEGORY',
        'PURCHASE_PRICE',
        'SELLING_PRICE',
        'QUANTITY',
        'REORDER_LEVEL',
        'DESCRIPTION',
        'IS_ACTIVE',
        'VARIANT_NAME',
        'ATTRIBUTES',
        'PARENT_SKU',
        'IMAGE_URL',
    ];

    public function __construct(
        private readonly BarcodeScannerService $scanner
    ) {}

    /**
     * Build a streamed XLSX download response for the given products collection.
     *
     * @param  Collection<int, Product>  $products
     */
    public function streamXlsx(Collection $products, string $filename): StreamedResponse
    {
        $spreadsheet = $this->buildSpreadsheet($products);
        $writer      = new XlsxWriter($spreadsheet);

        return response()->stream(
            function () use ($writer, $spreadsheet) {
                $writer->save('php://output');
                $spreadsheet->disconnectWorksheets();
                unset($spreadsheet);
            },
            200,
            [
                'Content-Type'                  => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition'           => "attachment; filename=\"{$filename}\"",
                'Cache-Control'                 => 'max-age=0',
                'Access-Control-Expose-Headers' => 'Content-Disposition',
            ]
        );
    }

    /**
     * Build the PhpSpreadsheet instance (also callable directly from tests).
     *
     * @param  Collection<int, Product>  $products
     */
    public function buildSpreadsheet(Collection $products): Spreadsheet
    {
        $spreadsheet = new Spreadsheet();
        $sheet       = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Products');

        $colCount = count(self::HEADERS);
        $lastCol  = Coordinate::stringFromColumnIndex($colCount);

        // Header row
        foreach (self::HEADERS as $colIdx => $header) {
            $sheet->setCellValueExplicit([$colIdx + 1, 1], $header, DataType::TYPE_STRING);
        }

        $headerRange = "A1:{$lastCol}1";
        $sheet->getStyle($headerRange)->applyFromArray([
            'font' => [
                'bold'  => true,
                'color' => ['rgb' => 'FFFFFF'],
                'size'  => 10,
            ],
            'fill' => [
                'fillType'   => Fill::FILL_SOLID,
                'startColor' => ['rgb' => '0F172A'],
            ],
            'alignment' => [
                'horizontal' => Alignment::HORIZONTAL_CENTER,
                'vertical'   => Alignment::VERTICAL_CENTER,
            ],
            'borders' => [
                'bottom' => [
                    'borderStyle' => Border::BORDER_THIN,
                    'color'       => ['rgb' => '334155'],
                ],
            ],
        ]);
        $sheet->getRowDimension(1)->setRowHeight(24);

        // Data rows — one row per variant/SKU (or 1 fallback row if product has no variants)
        $rowNum = 2;
        foreach ($products as $product) {
            $variants = $product->relationLoaded('variants') ? $product->variants : collect();

            if ($variants->isEmpty()) {
                $this->writeRow($sheet, $rowNum, $this->mapProductFallbackRow($product));
                $rowNum++;
                continue;
            }

            $sortedVariants = $variants->count() > 1
                ? $this->scanner->sortVariants($variants)
                : $variants;

            $isMultiVariant = $sortedVariants->count() > 1;
            $parentSku      = $isMultiVariant
                ? (string) ($product->sku ?: $product->barcode ?: '')
                : '';

            foreach ($sortedVariants as $variant) {
                $this->writeRow($sheet, $rowNum, $this->mapVariantRow($product, $variant, $parentSku));
                $rowNum++;
            }
        }

        $lastRow = max($rowNum - 1, 1);

        // Freeze header row and enable Excel AutoFilter
        $sheet->freezePane('A2');
        $sheet->setAutoFilter("A1:{$lastCol}{$lastRow}");

        if ($lastRow >= 2) {
            // Keep SKU & Barcode formatted as text so Excel preserves leading zeros
            $sheet->getStyle("B2:C{$lastRow}")->getNumberFormat()->setFormatCode('@');
            $sheet->getStyle("E2:F{$lastRow}")->getNumberFormat()->setFormatCode('0.00');
            $sheet->getStyle("G2:H{$lastRow}")->getNumberFormat()->setFormatCode('0');
            $sheet->getStyle("J2:J{$lastRow}")->getNumberFormat()->setFormatCode('0');
        }

        // Auto-size columns with sensible min/max bounds
        for ($col = 1; $col <= $colCount; $col++) {
            $colLetter = Coordinate::stringFromColumnIndex($col);
            $dim       = $sheet->getColumnDimension($colLetter);
            $dim->setAutoSize(false);

            $maxLen = mb_strlen(self::HEADERS[$col - 1]);
            for ($r = 2; $r <= min($lastRow, 200); $r++) {
                $val = (string) ($sheet->getCell([$col, $r])->getValue() ?? '');
                $len = mb_strlen($val);
                if ($len > $maxLen) {
                    $maxLen = $len;
                }
            }
            $dim->setWidth(max(12, min($maxLen + 3, 45)));
        }

        return $spreadsheet;
    }

    private function writeRow($sheet, int $rowNum, array $row): void
    {
        // Numeric column indices (0-based): purchase_price(4), selling_price(5), quantity(6), reorder_level(7), is_active(9)
        $numericCols = [4, 5, 6, 7, 9];

        foreach ($row as $colIdx => $value) {
            if (in_array($colIdx, $numericCols, true)) {
                $sheet->setCellValue([$colIdx + 1, $rowNum], $value);
            } else {
                // Explicit string avoids formula execution (=, +, -, @) and keeps leading zeros on barcodes/SKUs
                $sheet->setCellValueExplicit([$colIdx + 1, $rowNum], (string) $value, DataType::TYPE_STRING);
            }
        }
    }

    private function mapVariantRow(Product $product, ProductVariant $variant, string $parentSku): array
    {
        $attributes = $this->formatAttributes($variant);

        return [
            (string) ($product->name ?? ''),
            (string) ($variant->sku ?: $product->sku ?: ''),
            (string) ($variant->barcode ?: $product->barcode ?: ''),
            (string) ($product->category?->name ?? ''),
            round((float) ($variant->cost_price_override ?? $variant->cost_price ?? $product->purchase_price ?? 0), 2),
            round((float) ($variant->selling_price_override ?? $variant->selling_price ?? $product->selling_price ?? 0), 2),
            (int) ($variant->quantity_on_hand ?? 0),
            (int) ($variant->reorder_level ?? $product->default_reorder_level ?? 0),
            (string) ($product->description ?? ''),
            ($product->is_active && $variant->is_active) ? 1 : 0,
            (string) ($variant->name ?: 'Standard'),
            $attributes,
            $parentSku,
            (string) ($product->image_url ?? ''),
        ];
    }

    private function mapProductFallbackRow(Product $product): array
    {
        return [
            (string) ($product->name ?? ''),
            (string) ($product->sku ?: ''),
            (string) ($product->barcode ?: ''),
            (string) ($product->category?->name ?? ''),
            round((float) ($product->purchase_price ?? 0), 2),
            round((float) ($product->selling_price ?? 0), 2),
            0,
            (int) ($product->default_reorder_level ?? 0),
            (string) ($product->description ?? ''),
            $product->is_active ? 1 : 0,
            'Standard',
            '',
            '',
            (string) ($product->image_url ?? ''),
        ];
    }

    private function formatAttributes(ProductVariant $variant): string
    {
        if (!$variant->relationLoaded('attributeValues') || $variant->attributeValues->isEmpty()) {
            return '';
        }

        $pairs = [];
        foreach ($variant->attributeValues as $av) {
            $val = trim((string) ($av->value_name ?? ''));
            if ($val === '') {
                continue;
            }
            $attrName = trim((string) ($av->attribute?->name ?? ''));
            $pairs[]  = $attrName !== '' ? "{$attrName}: {$val}" : $val;
        }

        return implode(', ', $pairs);
    }
}
