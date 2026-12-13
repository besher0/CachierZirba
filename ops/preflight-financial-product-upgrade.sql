-- Read-only pre-deployment assessment, on a clone or an explicitly approved database.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '60s';
SELECT 'orders.subtotal' AS field, count("subtotal") AS populated,
       count(*) FILTER (WHERE "subtotal"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "subtotal"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("subtotal"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "subtotal"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("subtotal"::text::numeric,2) END) AS converted_sum
FROM "orders"
UNION ALL
SELECT 'orders.discount' AS field, count("discount") AS populated,
       count(*) FILTER (WHERE "discount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "discount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("discount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "discount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("discount"::text::numeric,2) END) AS converted_sum
FROM "orders"
UNION ALL
SELECT 'orders.tax' AS field, count("tax") AS populated,
       count(*) FILTER (WHERE "tax"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "tax"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("tax"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "tax"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("tax"::text::numeric,2) END) AS converted_sum
FROM "orders"
UNION ALL
SELECT 'orders.total' AS field, count("total") AS populated,
       count(*) FILTER (WHERE "total"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "total"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("total"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "total"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("total"::text::numeric,2) END) AS converted_sum
FROM "orders"
UNION ALL
SELECT 'daily_settlements.cashBoxAmount' AS field, count("cashBoxAmount") AS populated,
       count(*) FILTER (WHERE "cashBoxAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "cashBoxAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("cashBoxAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "cashBoxAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("cashBoxAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.sharesAmount' AS field, count("sharesAmount") AS populated,
       count(*) FILTER (WHERE "sharesAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "sharesAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("sharesAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "sharesAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("sharesAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.actualRemainingAmount' AS field, count("actualRemainingAmount") AS populated,
       count(*) FILTER (WHERE "actualRemainingAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "actualRemainingAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("actualRemainingAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "actualRemainingAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("actualRemainingAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.expectedRevenue' AS field, count("expectedRevenue") AS populated,
       count(*) FILTER (WHERE "expectedRevenue"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "expectedRevenue"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("expectedRevenue"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "expectedRevenue"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("expectedRevenue"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.carryInAmount' AS field, count("carryInAmount") AS populated,
       count(*) FILTER (WHERE "carryInAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "carryInAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("carryInAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "carryInAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("carryInAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.salesAmount' AS field, count("salesAmount") AS populated,
       count(*) FILTER (WHERE "salesAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "salesAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("salesAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "salesAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("salesAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.refundAmount' AS field, count("refundAmount") AS populated,
       count(*) FILTER (WHERE "refundAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "refundAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("refundAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "refundAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("refundAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.expensesAmount' AS field, count("expensesAmount") AS populated,
       count(*) FILTER (WHERE "expensesAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "expensesAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("expensesAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "expensesAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("expensesAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.purchasesAmount' AS field, count("purchasesAmount") AS populated,
       count(*) FILTER (WHERE "purchasesAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "purchasesAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("purchasesAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "purchasesAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("purchasesAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.tawasiAmount' AS field, count("tawasiAmount") AS populated,
       count(*) FILTER (WHERE "tawasiAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "tawasiAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("tawasiAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "tawasiAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("tawasiAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.employeeWithdrawalsAmount' AS field, count("employeeWithdrawalsAmount") AS populated,
       count(*) FILTER (WHERE "employeeWithdrawalsAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "employeeWithdrawalsAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("employeeWithdrawalsAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "employeeWithdrawalsAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("employeeWithdrawalsAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'daily_settlements.paymentsAmount' AS field, count("paymentsAmount") AS populated,
       count(*) FILTER (WHERE "paymentsAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "paymentsAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("paymentsAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "paymentsAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("paymentsAmount"::text::numeric,2) END) AS converted_sum
FROM "daily_settlements"
UNION ALL
SELECT 'cashbox_withdrawals.amount' AS field, count("amount") AS populated,
       count(*) FILTER (WHERE "amount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("amount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("amount"::text::numeric,2) END) AS converted_sum
FROM "cashbox_withdrawals"
UNION ALL
SELECT 'expenses.amount' AS field, count("amount") AS populated,
       count(*) FILTER (WHERE "amount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("amount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("amount"::text::numeric,2) END) AS converted_sum
FROM "expenses"
UNION ALL
SELECT 'employees.weeklySalary' AS field, count("weeklySalary") AS populated,
       count(*) FILTER (WHERE "weeklySalary"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "weeklySalary"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("weeklySalary"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "weeklySalary"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("weeklySalary"::text::numeric,2) END) AS converted_sum
FROM "employees"
UNION ALL
SELECT 'employee_withdrawals.amount' AS field, count("amount") AS populated,
       count(*) FILTER (WHERE "amount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("amount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "amount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("amount"::text::numeric,2) END) AS converted_sum
FROM "employee_withdrawals"
UNION ALL
SELECT 'products.price' AS field, count("price") AS populated,
       count(*) FILTER (WHERE "price"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "price"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("price"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "price"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("price"::text::numeric,2) END) AS converted_sum
FROM "products"
UNION ALL
SELECT 'products.costPrice' AS field, count("costPrice") AS populated,
       count(*) FILTER (WHERE "costPrice"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "costPrice"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("costPrice"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "costPrice"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("costPrice"::text::numeric,2) END) AS converted_sum
FROM "products"
UNION ALL
SELECT 'stores.cashCarryAmount' AS field, count("cashCarryAmount") AS populated,
       count(*) FILTER (WHERE "cashCarryAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "cashCarryAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("cashCarryAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "cashCarryAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("cashCarryAmount"::text::numeric,2) END) AS converted_sum
FROM "stores"
UNION ALL
SELECT 'purchases.unitCost' AS field, count("unitCost") AS populated,
       count(*) FILTER (WHERE "unitCost"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "unitCost"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("unitCost"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "unitCost"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("unitCost"::text::numeric,2) END) AS converted_sum
FROM "purchases"
UNION ALL
SELECT 'purchases.totalCost' AS field, count("totalCost") AS populated,
       count(*) FILTER (WHERE "totalCost"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "totalCost"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("totalCost"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "totalCost"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("totalCost"::text::numeric,2) END) AS converted_sum
FROM "purchases"
UNION ALL
SELECT 'purchases.sellPrice' AS field, count("sellPrice") AS populated,
       count(*) FILTER (WHERE "sellPrice"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "sellPrice"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("sellPrice"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "sellPrice"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("sellPrice"::text::numeric,2) END) AS converted_sum
FROM "purchases"
UNION ALL
SELECT 'purchases.paymentAmount' AS field, count("paymentAmount") AS populated,
       count(*) FILTER (WHERE "paymentAmount"::text IN ('NaN','Infinity','-Infinity')) AS non_finite,
       count(*) FILTER (WHERE CASE WHEN "paymentAmount"::text NOT IN ('NaN','Infinity','-Infinity')
                    THEN abs(round("paymentAmount"::text::numeric,2)) >= 10000000000000 ELSE false END) AS overflow,
       sum(CASE WHEN "paymentAmount"::text NOT IN ('NaN','Infinity','-Infinity') THEN round("paymentAmount"::text::numeric,2) END) AS converted_sum
FROM "purchases";
-- Count current name matches only; none of these prove historical identity.
WITH catalog AS (
  SELECT lower(trim("name")) AS name_key, count(*) AS matches
  FROM products GROUP BY lower(trim("name"))
)
SELECT CASE WHEN coalesce(c.matches,0)=0 THEN 'no_current_match'
            WHEN c.matches=1 THEN 'single_current_match_unverified'
            ELSE 'ambiguous_current_match' END AS matching_status,
       count(*) AS purchase_rows
FROM purchases p LEFT JOIN catalog c ON lower(trim(p."productName"))=c.name_key
WHERE p."purchaseKind" IN ('SUPPLY','STOCK_ONLY')
GROUP BY 1 ORDER BY 1;
ROLLBACK;
