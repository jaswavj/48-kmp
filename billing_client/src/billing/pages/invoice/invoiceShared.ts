export type ChargeUnit = 'HOUR' | 'MIN' | 'METER';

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
  startMeter?: number;
  endMeter?: number;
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

export const chargeUnitOf = (unit?: string): ChargeUnit => {
  const u = String(unit || '').toUpperCase();
  if (u === 'MIN') return 'MIN';
  if (u === 'METER') return 'METER';
  return 'HOUR';
};

export const unitSuffix = (unit?: string) => {
  const u = chargeUnitOf(unit);
  if (u === 'MIN') return 'min';
  return 'hr';
};

/** Hour and meter types both take start/end meter readings. */
export const usesMeterReading = (unit?: string) => chargeUnitOf(unit) !== 'MIN';

export const meterUnitsOf = (start?: number | string, end?: number | string) => {
  const from = Number(start) || 0;
  const to = Number(end) || 0;
  const units = Math.round((to - from) * 100) / 100;
  return units > 0 ? units : 0;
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
