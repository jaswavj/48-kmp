export type InvoiceRow = {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  customerId?: number;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  vehicleTypeId?: number;
  vehicleTypeName: string;
  chargeUnit?: string;
  chargeRate?: number;
  startTime: string;
  endTime: string;
  totalMinutes: number;
  vehicleCharge: number;
  operatorCharge: number;
  totalCharge: number;
  cashPaid: number;
  bankPaid: number;
  paid: number;
  balance: number;
  paymentModeId?: number;
  paymentMode: string;
  paymentType?: number;
};

export const PAY_TYPES: Record<number, string> = {
  0: 'Cash', 1: 'UPI', 2: 'Debit', 3: 'Credit', 4: 'NEFT', 5: 'Wallet',
};

export const n2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '0.00');
export const rupee = (v: number) => `₹${n2(v)}`;
export const shortTime = (v?: string) => (v ? String(v).slice(0, 5) : '');

export const formatDuration = (mins: number) => {
  if (mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
};
