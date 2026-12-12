import { useEffect, useMemo } from "react";
import { ApiProductSalesSummaryRow, DashboardStoreSummary } from "../types";
import { ProductSupplyRow, normalizeProductKey } from "../support/appSupport";
import { ADMIN_DASHBOARD_ALL_STORES } from "./controllerShared";

interface UseDashboardViewInput {
  dashboardTotals: { ordersCount: number; completedRevenue: number; refundAmount: number; sharesAmount: number; cashBoxAmount: number; cashBoxWithdrawalsAmount: number; actualCashBoxRemainingAmount: number; expectedCarryForwardAmount: number; actualRemainingAmount: number; settlementDifferenceAmount: number; netProfit: number; } | null;
  dashboardSummaries: DashboardStoreSummary[];
  adminProductSalesRows: ApiProductSalesSummaryRow[];
  adminDashboardStoreId: string;
  selectedAdminProductSalesProductId: string;
  setSelectedAdminProductSalesProductId: React.Dispatch<React.SetStateAction<string>>;
  isAdmin: boolean;
  productSupplyRows: ProductSupplyRow[];
}

export function useDashboardView(input: UseDashboardViewInput) {
  const {
    dashboardTotals, dashboardSummaries, adminProductSalesRows, adminDashboardStoreId, 
    selectedAdminProductSalesProductId, setSelectedAdminProductSalesProductId, isAdmin, 
    productSupplyRows, 
  } = input;

  const visibleDashboardSummaries = useMemo(
    () =>
      adminDashboardStoreId === ADMIN_DASHBOARD_ALL_STORES
        ? dashboardSummaries
        : dashboardSummaries.filter(
            (item) => item.storeId === adminDashboardStoreId,
          ),
    [adminDashboardStoreId, dashboardSummaries],
  );

  const reducedDashboardTotals = useMemo(
    () => ({
      ordersCount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.ordersCount,
        0,
      ),
      completedRevenue: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.completedRevenue,
        0,
      ),
      refundAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.refundAmount,
        0,
      ),
      sharesAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.sharesAmount,
        0,
      ),
      cashBoxAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.cashBoxAmount,
        0,
      ),
      cashBoxWithdrawalsAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + (item.cashBoxWithdrawalsAmount ?? 0),
        0,
      ),
      actualCashBoxRemainingAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + (item.actualCashBoxRemainingAmount ?? 0),
        0,
      ),
      expectedCarryForwardAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.expectedCarryForwardAmount,
        0,
      ),
      actualRemainingAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.actualRemainingAmount,
        0,
      ),
      settlementDifferenceAmount: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.settlementDifferenceAmount,
        0,
      ),
      netProfit: visibleDashboardSummaries.reduce(
        (sum, item) => sum + item.netProfit,
        0,
      ),
    }),
    [visibleDashboardSummaries],
  );

  const effectiveDashboardTotals = useMemo(
    () => {
      if (adminDashboardStoreId === ADMIN_DASHBOARD_ALL_STORES && dashboardTotals) {
        return dashboardTotals;
      }

      return {
        ...reducedDashboardTotals,
        cashBoxWithdrawalsAmount: dashboardTotals?.cashBoxWithdrawalsAmount ?? 0,
        actualCashBoxRemainingAmount:
          dashboardTotals?.actualCashBoxRemainingAmount ??
          reducedDashboardTotals.actualCashBoxRemainingAmount,
      };
    },
    [adminDashboardStoreId, dashboardTotals, reducedDashboardTotals],
  );

  const selectedAdminCashboxRemainingAmount = useMemo(() => {
    return (
      dashboardTotals?.actualCashBoxRemainingAmount ??
      effectiveDashboardTotals.actualCashBoxRemainingAmount ??
      0
    );
  }, [dashboardTotals, effectiveDashboardTotals]);

  const selectedAdminProductSalesProduct = useMemo(
    () =>
      productSupplyRows.find(
        (item) => item.productId === selectedAdminProductSalesProductId,
      ) ?? null,
    [productSupplyRows, selectedAdminProductSalesProductId],
  );

  const selectedAdminProductSalesRow = useMemo(() => {
    if (!selectedAdminProductSalesProduct) {
      return null;
    }

    const selectedKey = normalizeProductKey(selectedAdminProductSalesProduct.name);
    return (
      adminProductSalesRows.find(
        (item) => normalizeProductKey(item.productName) === selectedKey,
      ) ?? null
    );
  }, [adminProductSalesRows, selectedAdminProductSalesProduct]);

  useEffect(() => {
    if (!isAdmin || productSupplyRows.length === 0) {
      return;
    }

    if (
      selectedAdminProductSalesProductId &&
      productSupplyRows.some(
        (item) => item.productId === selectedAdminProductSalesProductId,
      )
    ) {
      return;
    }

    setSelectedAdminProductSalesProductId(productSupplyRows[0].productId);
  }, [isAdmin, productSupplyRows, selectedAdminProductSalesProductId]);

  return {
    visibleDashboardSummaries, effectiveDashboardTotals, selectedAdminCashboxRemainingAmount, 
    selectedAdminProductSalesProduct, selectedAdminProductSalesRow, 
  };
}
