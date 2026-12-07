import HttpClientWrapper from '../http-client-wrapper';
import { pageQuery } from '../page-query';
import { normalizePage, PageResult } from '../../billing/components/ListPagination';

export class InvoiceApiService {
  private http = new HttpClientWrapper();

  types = () => this.http.get('/v1/invoice/types');
  saveType = (payload: { id?: number; name: string; chargeUnit: string; chargeRate: number }) =>
    this.http.post('/v1/invoice/types', payload);
  blockType = (id: number) => this.http.post(`/v1/invoice/types/${id}/block`, {});
  customers = (query = '', page = 0, size = 25) =>
    this.http.get(`/v1/invoice/customers?${pageQuery(page, size, { query })}`);
  saveCustomer = (payload: { id?: number; name: string; phone?: string; address?: string }) =>
    this.http.post('/v1/invoice/customers', payload);
  save = (payload: any) => this.http.post('/v1/invoice/save', payload);
  list = (query: string, from: string, to: string, page = 0, size = 25) =>
    this.http.get(`/v1/invoice/list?${pageQuery(page, size, { query, from, to })}`);
  get = (id: number) => this.http.get(`/v1/invoice/edit/${id}`);
  print = (id: number) => this.http.get(`/v1/invoice/print/${id}`);
  update = (id: number, payload: any) => this.http.post(`/v1/invoice/update/${id}`, payload);
  remove = (id: number) => this.http.post(`/v1/invoice/${id}/delete`, {});
}

export const invoiceApi = new InvoiceApiService();

export const invoiceData = <T>(res: any): T => {
  if (!res?.success) throw new Error(res?.data?.error || 'Request failed');
  return res.data as T;
};

export const invoicePage = <T>(res: any): PageResult<T> => normalizePage(invoiceData<T[] | PageResult<T>>(res));

export const invoiceError = (err: any, fallback: string) =>
  err?.response?.data?.data?.error || err?.message || fallback;
