# App controller decomposition

The public useAppController interface remains unchanged. The main hook coordinates state, session lifecycle, and screen/shell context; domain hooks are invoked unconditionally in the same execution order as the original statements. Inputs use explicit TypeScript types and outputs are inferred. No database or production configuration changes.

Before: 9357 lines. After: 2575 lines. Extracted 25 hooks plus controllerShared.ts.

- useNavigationController: 169 original lines
- useProductCatalogView: 98 original lines
- useSelectedStoreData: 92 original lines
- useMergedHistory: 280 original lines
- usePurchaseReports: 373 original lines
- useSalesReportRows: 146 original lines
- useSettlementDetails: 243 original lines
- useInventoryReports: 111 original lines
- useSettlementReports: 409 original lines
- useDashboardView: 122 original lines
- useSyncRecordUpdates: 391 original lines
- useResourceFetchers: 812 original lines
- useRefreshCoordinator: 235 original lines
- useDateFilters: 231 original lines
- useSyncQueueController: 430 original lines
- usePosKeypad: 138 original lines
- useCartActions: 189 original lines
- useOrderActions: 133 original lines
- useSettlementActions: 233 original lines
- useExpenseActions: 341 original lines
- useProductActions: 255 original lines
- usePurchaseActions: 507 original lines
- useEmployeeActions: 360 original lines
- useInventoryActions: 298 original lines
- useExportActions: 91 original lines

The validation branch ran TypeScript, all existing mobile regression scripts and Expo web export against these exact extracted sources. The session lifecycle block was not extracted because two inferred types required explicit import work; it remains in the main hook rather than accepting an unverified transformation. Native runtime smoke testing still required. Keep domain boundaries explicit; avoid introducing a global mutable controller context or any-typed dependency bag.

## Second extraction

The session lifecycle, periodic sync lifecycle, order reconciliation and Tawasi keypad action have now been extracted after resolving type imports. The main hook is 1639 lines (down from 9,357 before the two extraction passes). Validation: TypeScript, mobile regression scripts and Expo web export all passed on the isolated validation branch. Native device testing remains necessary.

- useOrderReconciliation: 165 original lines
- useSessionLifecycle: 685 original lines
- useSyncLifecycle: 51 original lines
- useTawasiPadAction: 88 original lines

## Architecture budget

CI checks the root controller against a 1,250-line ceiling and domain hooks against a 1,000-line ceiling. These are reviewable budgets, not a reason to minify code or move unrelated responsibilities into one file. Prefer typed, cohesive domain hooks. Keep the public screen context compatible and preserve hook execution order.

## Third extraction

Root controller: 1,639 -> 1,178 lines. 14 additional typed hooks; 43 total extracted hooks across the three major extraction passes. Existing screen contracts remain unchanged.

- useControllerRuntimeState: 57 original lines
- useLocalSalesState: 44 original lines
- useRemoteReportingState: 42 original lines
- useExpenseFormState: 24 original lines
- usePurchaseCatalogState: 39 original lines
- useEmployeeInventoryState: 41 original lines
- useAdminNavigationState: 45 original lines
- useCartTotals: 20 original lines
- useReportScheduling: 42 original lines
- useSettlementCycleView: 83 original lines
- useAuthActions: 38 original lines
- useAdminCashboxActions: 72 original lines
- useSessionValidation: 43 original lines
- useSettlementInputActions: 15 original lines

The cycle-history filter remains in the root rather than accepting a failed type check. TypeScript, mobile regression scripts and Expo web export passed on the exact candidate sources. The root is a composition layer; native device acceptance testing remains separate.

## Public context contract

The CI regression check compares the screen, shell and root return keys to the pre-decomposition contract. This is a structural compatibility guard, not a substitute for runtime device testing. Intentional changes to the public context require reviewing and updating the fixture. The guard checks explicit keys and their order; values and behavior are covered separately by TypeScript and existing regression tests.

## Report filtering and typed screens

Cycle history and expense filters now live in `useCycleHistoryFilters` and pure `reportFilters` with boundary/legacy tests. The screen and shell contexts derive from the controller return type rather than a string-keyed unknown record. Seven screen components are type-checked again. Other legacy screens still require gradual removal of `@ts-nocheck` and `as any`. The login demo panel no longer displays example passwords in the client. Existing account credentials and production data are not changed; rotate any credentials that were previously exposed through a separately approved procedure.

## Typed legacy screens completed

All seven remaining legacy screens were restored to TypeScript checking, removing unchecked context casts and spurious destructured names. Purchase and settlement section lists use tagged row variants; the inactive destruction-form implementation was removed. Optional withdrawal timestamps and the draggable-grid style prop are handled explicitly. The exact seven modified screens passed the complete validation CI run 48975492930 before adoption on main. The public controller context contract remains unchanged. A new CI guard rejects TypeScript diagnostic suppression and explicit any in top-level TSX screens. Native device smoke testing is still required.
