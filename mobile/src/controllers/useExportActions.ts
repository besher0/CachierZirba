import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { Store } from "../types";
import { exportCsv, toCsv } from "../utils/csv";
import { buildPurchaseInvoiceHtml, type TodayPurchaseInvoiceRow, type TodayPurchasePaymentRow } from "./purchaseInvoiceHtml";
import { EXPORT_FILE_PREFIX, ExpenseRow, PurchaseRow, formatDateOnly, formatMoney, formatQuantity, toShortDate } from "../support/appSupport";

interface UseExportActionsInput {
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  activePurchaseInvoiceDate: string;
  selectedStore: Store | undefined;
  toExpenseCategoryLabel: (category: string) => string;
  filteredExpenseRows: ExpenseRow[];
  filteredPurchaseRows: PurchaseRow[];
  purchaseInvoiceRows: TodayPurchaseInvoiceRow[];
  purchaseInvoicePaymentRows: TodayPurchasePaymentRow[];
  purchaseInvoiceProductRows: TodayPurchaseInvoiceRow[];
  purchaseInvoiceTawasiRows: TodayPurchaseInvoiceRow[];
  purchaseInvoiceTotal: number;
  purchaseInvoicePaymentsTotal: number;
  purchaseInvoiceBalance: number;
  activePurchaseInvoiceTitle: string;
  activePurchaseInvoiceNote: string;
}

export function useExportActions(input: UseExportActionsInput) {
  const {
    setStatusMessage, activePurchaseInvoiceDate, selectedStore, toExpenseCategoryLabel, 
    filteredExpenseRows, filteredPurchaseRows, purchaseInvoiceRows, purchaseInvoicePaymentRows, 
    purchaseInvoiceProductRows, purchaseInvoiceTawasiRows, purchaseInvoiceTotal, 
    purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, activePurchaseInvoiceTitle, 
    activePurchaseInvoiceNote, 
  } = input;

  const exportExpensesData = async () => {
    const csv = toCsv(
      ['التاريخ', 'الفئة', 'الوصف', 'المبلغ', 'الحالة'],
      filteredExpenseRows.map((item) => [
        item.expenseDate,
        toExpenseCategoryLabel(item.category),
        item.description,
        item.amount,
        item.synced ? 'متزامن' : 'معلق',
      ]),
    );
    await exportCsv(csv, `${EXPORT_FILE_PREFIX}-expenses-${formatDateOnly(new Date().toISOString())}.csv`);
    setStatusMessage('تم تصدير المصاريف.');
  };

  const exportPurchasesData = async () => {
    const csv = toCsv(
      ['التاريخ', 'النوع', 'المنتج', 'الكمية', 'تكلفة الوحدة', 'سعر المبيع', 'الإجمالي', 'قيمة الدفعة', 'الملاحظة', 'الحالة'],
      filteredPurchaseRows.map((item) => [
        item.purchaseDate,
        item.purchaseKind,
        item.productName,
        item.quantity,
        item.unitCost,
        item.sellPrice,
        item.totalCost,
        item.paymentAmount,
        item.note ?? '',
        item.synced ? 'متزامن' : 'معلق',
      ]),
    );
    await exportCsv(csv, `${EXPORT_FILE_PREFIX}-purchases-${formatDateOnly(new Date().toISOString())}.csv`);
    setStatusMessage('تم تصدير المشتريات.');
  };

  const exportPurchaseInvoicePdf = async () => {
    if (
      purchaseInvoiceRows.length === 0 &&
      purchaseInvoicePaymentRows.length === 0
    ) {
      setStatusMessage("لا توجد توريدات أو دفعات قابلة للفوترة لهذا التاريخ.");
      return;
    }

    const generatedAt = toShortDate(new Date().toISOString());
    const html = buildPurchaseInvoiceHtml({
      generatedAt, activePurchaseInvoiceTitle, selectedStore, activePurchaseInvoiceDate,
      activePurchaseInvoiceNote, purchaseInvoiceRows, purchaseInvoiceProductRows,
      purchaseInvoiceTawasiRows, purchaseInvoicePaymentRows, purchaseInvoiceTotal,
      purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, formatMoney, formatQuantity,
    });

    try {
      if (Platform.OS === "web") {
        const printWindow = window.open("", "_blank", "width=1280,height=900");
        if (!printWindow) {
          setStatusMessage("تعذر فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.");
          return;
        }

        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.focus();
        window.setTimeout(() => printWindow.print(), 300);
        setStatusMessage("تم فتح فاتورة الجدول للطباعة أو الحفظ PDF.");
        return;
      }

      const pdf = await Print.printToFileAsync({ html });
      if (!pdf?.uri) {
        setStatusMessage("تم فتح نافذة الطباعة لفاتورة التوريدات.");
        return;
      }

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        setStatusMessage("تم إنشاء ملف PDF، لكن المشاركة غير متاحة على هذا الجهاز.");
        return;
      }

      await Sharing.shareAsync(pdf.uri, {
        mimeType: "application/pdf",
        dialogTitle: activePurchaseInvoiceTitle,
        UTI: "com.adobe.pdf",
      });
      setStatusMessage("تم إنشاء ومشاركة فاتورة التوريدات PDF.");
    } catch (error: unknown) {
      setStatusMessage("تعذر إنشاء ملف PDF لفاتورة التوريدات.");
    }
  };

  return {
    exportExpensesData, exportPurchasesData, exportPurchaseInvoicePdf, 
  };
}
