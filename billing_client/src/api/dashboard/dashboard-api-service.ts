import HttpClientWrapper from '../http-client-wrapper';

export type DashNamed = { name: string; count: number; amount: number };
export type DashDay = { key: string; label: string; invoice: number; expense: number; paid: number };
export type DashDue = { id: number; name: string; phone: string; due: number };
export type DashInvoice = {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  customerName: string;
  vehicleTypeName: string;
  totalCharge: number;
  balance: number;
};
export type DashExpense = {
  id: number;
  dateTime: string;
  typeName: string;
  content: string;
  amount: number;
};
export type DashboardData = {
  from: string;
  to: string;
  grain: string;
  invoice: {
    count: number;
    hours: number;
    hire: number;
    operator: number;
    total: number;
    paid: number;
    due: number;
    cash: number;
    bank: number;
    delta: number;
  };
  expense: { count: number; total: number; delta: number };
  profit: number;
  profitDelta: number;
  trend: DashDay[];
  vehicles: DashNamed[];
  expenseTypes: DashNamed[];
  dues: DashDue[];
  recentInvoices: DashInvoice[];
  recentExpenses: DashExpense[];
};

class DashboardApiService {
  private http = new HttpClientWrapper();
  summary = (from: string, to: string) => this.http.get(`/v1/dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
}

export const dashboardApi = new DashboardApiService();

export const dashboardData = <T>(res: any): T => {
  if (!res?.success) throw new Error(res?.data?.error || 'Request failed');
  return res.data as T;
};

export const dashboardError = (err: any, fallback: string) =>
  err?.response?.data?.data?.error || err?.message || fallback;
