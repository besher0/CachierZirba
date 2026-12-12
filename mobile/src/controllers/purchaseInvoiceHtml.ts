export interface TodayPurchaseInvoiceRow {
  key: string;
  productName: string;
  purchaseKind: "SUPPLY" | "TAWASI";
  quantity: number;
  unitCost: number;
  totalCost: number;
  sellPrice: number;
  notes: string[];
  synced: boolean;
  pendingCount: number;
}

export interface TodayPurchasePaymentRow {
  key: string;
  amount: number;
  note?: string;
  synced: boolean;
}


function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}


export interface PurchaseInvoiceHtmlInput {
  generatedAt: string;
  activePurchaseInvoiceTitle: string;
  selectedStore?: { name: string } | null;
  activePurchaseInvoiceDate: string;
  activePurchaseInvoiceNote?: string | null;
  purchaseInvoiceRows: TodayPurchaseInvoiceRow[];
  purchaseInvoiceProductRows: TodayPurchaseInvoiceRow[];
  purchaseInvoiceTawasiRows: TodayPurchaseInvoiceRow[];
  purchaseInvoicePaymentRows: TodayPurchasePaymentRow[];
  purchaseInvoiceTotal: number;
  purchaseInvoicePaymentsTotal: number;
  purchaseInvoiceBalance: number;
  formatMoney: (value: number) => string;
  formatQuantity: (value: number) => string;
}
export function buildPurchaseInvoiceHtml(input: PurchaseInvoiceHtmlInput): string {
  const {
    generatedAt, activePurchaseInvoiceTitle, selectedStore, activePurchaseInvoiceDate,
    activePurchaseInvoiceNote, purchaseInvoiceRows, purchaseInvoiceProductRows,
    purchaseInvoiceTawasiRows, purchaseInvoicePaymentRows, purchaseInvoiceTotal,
    purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, formatMoney, formatQuantity,
  } = input;
  const buildSupplyRowHtml = (
    row: TodayPurchaseInvoiceRow,
    index: number,
  ) => `
        <tr>
          <td>${index + 1}</td>
          <td>${row.purchaseKind === "TAWASI" ? "تواصي" : "توريد"}</td>
          <td>${escapeHtml(row.productName)}</td>
          <td>${escapeHtml(formatQuantity(row.quantity))}</td>
          <td>${row.purchaseKind === "SUPPLY" ? escapeHtml(formatMoney(row.unitCost)) : "-"}</td>
          <td>${row.purchaseKind === "TAWASI" ? escapeHtml(formatMoney(row.totalCost)) : "-"}</td>
          <td>${row.purchaseKind === "TAWASI" ? escapeHtml(formatMoney(row.sellPrice)) : "-"}</td>
          <td>${escapeHtml(formatMoney(row.totalCost))}</td>
          <td>-</td>
          <td>${escapeHtml(row.notes.join(" | ") || "-")}</td>
          <td>${row.synced ? "متزامن" : `معلق (${row.pendingCount})`}</td>
        </tr>
      `;
  const productRowsHtml = purchaseInvoiceProductRows
    .map((row, index) => buildSupplyRowHtml(row, index))
    .join("");
  const tawasiRowsHtml = purchaseInvoiceTawasiRows
    .map((row, index) =>
      buildSupplyRowHtml(row, purchaseInvoiceProductRows.length + index),
    )
    .join("");
  const paymentRowsHtml = purchaseInvoicePaymentRows
    .map(
      (row, index) => `
        <tr>
          <td>${purchaseInvoiceRows.length + index + 1}</td>
          <td>دفعة</td>
          <td>دفعة فاتورة التوريدات</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
          <td>${escapeHtml(formatMoney(row.amount))}</td>
          <td>${escapeHtml(row.note ?? "-")}</td>
          <td>${row.synced ? "متزامن" : "معلق"}</td>
        </tr>
      `,
    )
    .join("");
  const html = `
    <!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8" />
        <style>
          body {
            direction: rtl;
            font-family: Arial, Tahoma, sans-serif;
            color: #3f1d32;
            margin: 18px;
          }
          @page { size: A4 landscape; margin: 12mm; }
          h1 {
            margin: 0 0 10px;
            font-size: 24px;
            color: #9d174d;
          }
          .meta {
            margin: 4px 0;
            font-size: 13px;
            color: #6f425f;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 18px;
            font-size: 10px;
          }
          th,
          td {
            border: 1px solid #efcadb;
            padding: 6px;
            text-align: right;
            vertical-align: top;
          }
          th {
            background: #f8e8ee;
            color: #831843;
          }
          .group-row td {
            background: #fdf4f7;
            color: #831843;
            font-size: 12px;
            font-weight: 700;
            padding: 8px;
          }
          .summary {
            display: flex;
            gap: 12px;
            margin-top: 16px;
          }
          .total {
            flex: 1;
            border: 1px solid #efcadb;
            background: #fdf4f7;
            padding: 10px;
            font-size: 13px;
            font-weight: 700;
            color: #9d174d;
          }
          tr {
            page-break-inside: avoid;
          }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(activePurchaseInvoiceTitle)}</h1>
        <div class="meta">المحل: ${escapeHtml(selectedStore?.name ?? "-")}</div>
        <div class="meta">التاريخ: ${escapeHtml(activePurchaseInvoiceDate)}</div>
        <div class="meta">وقت الإنشاء: ${escapeHtml(generatedAt)}</div>
        ${
          activePurchaseInvoiceNote
            ? `<div class="meta">ملاحظة الفاتورة: ${escapeHtml(activePurchaseInvoiceNote)}</div>`
            : ""
        }
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>النوع</th>
              <th>المنتج</th>
              <th>الكمية</th>
              <th>تكلفة الوحدة</th>
              <th>رأس المال</th>
              <th>سعر مبيع التواصي</th>
              <th>إجمالي التوريد</th>
              <th>الدفعة</th>
              <th>الملاحظة</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            <tr class="group-row"><td colspan="11">المنتجات</td></tr>
            ${productRowsHtml || '<tr><td colspan="11">لا توجد منتجات موردة.</td></tr>'}
            ${tawasiRowsHtml ? `<tr class="group-row"><td colspan="11">التواصي</td></tr>${tawasiRowsHtml}` : ""}
            ${paymentRowsHtml ? `<tr class="group-row"><td colspan="11">الدفعات</td></tr>${paymentRowsHtml}` : ""}
          </tbody>
        </table>
        <div class="summary">
          <div class="total">إجمالي التوريدات: ${escapeHtml(formatMoney(purchaseInvoiceTotal))}</div>
          <div class="total">إجمالي الدفعات: ${escapeHtml(formatMoney(purchaseInvoicePaymentsTotal))}</div>
          <div class="total">الرصيد المتبقي: ${escapeHtml(formatMoney(purchaseInvoiceBalance))}</div>
        </div>
      </body>
    </html>
  `;

  return html;
}
