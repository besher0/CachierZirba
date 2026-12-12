export interface OrderItem {
  /** Stable catalog reference; absent on legacy/manual lines. */
  productClientId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}