import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { invoiceApi, invoiceError, invoicePage } from '../../../api/invoice/invoice-api-service';
import { RootState } from '../../../state/store';
import { routerPathNames } from '../../../routes/routerPathNames';
import ListPagination, { DEFAULT_PAGE_SIZE } from '../../components/ListPagination';
import { hasModuleAccess, MENU_MODULE } from '../../config/menu.config';
import { downloadInvoicePdf, shareInvoiceWhatsApp } from './invoicePdf';
import { displayDate } from '../../formatDate';
import { chargeUnitOf, formatDuration, meterUnitsOf, PAY_TYPES, rupee, shortTime, type InvoiceRow } from './invoiceShared';
import './Invoice.css';

const isoLocal = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const monthStart = () => {
  const d = new Date();
  d.setDate(1);
  return isoLocal(d);
};
const today = () => isoLocal(new Date());

const InvoiceListPage: React.FC = () => {
  const navigate = useNavigate();
  const moduleIds = useSelector((s: RootState) => s.loginData.moduleIds || []);
  const canCreate = hasModuleAccess(moduleIds, MENU_MODULE.createInvoice);
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [listTotal, setListTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);
  const [deleteRow, setDeleteRow] = useState<InvoiceRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(0);

  const loadList = async (p = page) => {
    const pg = invoicePage<InvoiceRow>(await invoiceApi.list(search.trim(), fromDate, toDate, p, DEFAULT_PAGE_SIZE));
    setRows(pg.items);
    setListTotal(pg.total);
    setPage(pg.page);
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      loadList(0).catch((err) => toast.error(invoiceError(err, 'Could not load invoices')));
    }, search ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [search, fromDate, toDate]);

  const openPdf = async (id: number) => {
    setPdfBusy(id);
    try {
      await downloadInvoicePdf(id);
    } catch (err) {
      toast.error(invoiceError(err, 'Could not download PDF'));
    } finally {
      setPdfBusy(0);
    }
  };

  const openWhatsApp = async (id: number) => {
    setPdfBusy(id);
    try {
      await shareInvoiceWhatsApp(id);
    } catch (err) {
      toast.error(invoiceError(err, 'Could not share on WhatsApp'));
    } finally {
      setPdfBusy(0);
    }
  };

  const confirmDelete = async () => {
    if (!deleteRow) return;
    setBusy(true);
    try {
      await invoiceApi.remove(deleteRow.id);
      toast.info(`Invoice ${deleteRow.invoiceNo} deleted`);
      setDeleteRow(null);
      await loadList(page);
    } catch (err) {
      toast.error(invoiceError(err, 'Could not delete invoice'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inv-page inv-page-list">
      <div className="inv-head">
        <h2 className="inv-title"><i className="fas fa-list" /> Invoice List</h2>
        {canCreate && (
          <button className="inv-btn inv-btn-primary" type="button" onClick={() => navigate(routerPathNames.createInvoice)}>
            <i className="fas fa-plus" /> New
          </button>
        )}
      </div>

      <section className="inv-card">
        <div className="inv-grid inv-list-filters">
          <div className="inv-fg span-2">
            <label>Search</label>
            <input
              className="inv-inp"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Invoice no, customer, phone, type"
            />
          </div>
          <div className="inv-fg">
            <label>From</label>
            <input className="inv-inp" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="inv-fg">
            <label>To</label>
            <input className="inv-inp" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
        <div className="inv-list">
          {rows.length === 0 && <p className="inv-empty">No invoices found.</p>}
          {rows.map((row) => {
            const billed = Number(row.totalCharge) || 0;
            const billedPaid = (Number(row.cashPaid) || 0) + (Number(row.bankPaid) || 0);
            const billDue = Math.max(0, Math.round((billed - billedPaid) * 100) / 100);
            const currentDue = Number(row.balance) || 0;
            const hasBillDue = currentDue > 0.001;
            return (
            <article key={row.id} className={`inv-list-card${hasBillDue ? ' has-due' : ''}`}>
              <div className="inv-list-top">
                <div>
                  <strong>
                    {row.invoiceNo}
                    {hasBillDue ? <span className="inv-due-pill">Due</span> : null}
                  </strong>
                  <em>{displayDate(row.invoiceDate)}</em>
                </div>
                <b>{rupee(Number(row.totalCharge) || 0)}</b>
              </div>
              <div className="inv-list-meta">
                <span>{row.customerName && row.customerName !== '-' ? row.customerName : 'Walk-in'}</span>
                {row.customerPhone && row.customerPhone !== '-' ? <span>{row.customerPhone}</span> : null}
              </div>
              <div className="inv-list-grid">
                <div><label>Type</label><span>{row.vehicleTypeName || '—'}</span></div>
                {chargeUnitOf(row.chargeUnit) === 'METER' ? (
                  <div>
                    <label>Meter</label>
                    <span>{Number(row.startMeter) || 0}–{Number(row.endMeter) || 0} · {meterUnitsOf(row.startMeter, row.endMeter)}</span>
                  </div>
                ) : (
                  <div><label>Time</label><span>{shortTime(row.startTime)}–{shortTime(row.endTime)} · {formatDuration(Number(row.totalMinutes) || 0)}</span></div>
                )}
                <div><label>Vehicle</label><span>{rupee(Number(row.vehicleCharge) || 0)}</span></div>
                <div><label>Operator</label><span>{rupee(Number(row.operatorCharge) || 0)}</span></div>
                <div>
                  <label>Paid</label>
                  <span>
                    {rupee(Number(row.paid) || 0)} · {row.paymentMode}
                    {row.paymentModeId !== 1 && row.paymentType ? ` / ${PAY_TYPES[Number(row.paymentType)] || ''}` : ''}
                  </span>
                </div>
                <div><label>Bill due</label><span className={billDue > 0.001 ? 'due' : ''}>{rupee(billDue)}</span></div>
                <div><label>Current due</label><span className={currentDue > 0.001 ? 'due' : ''}>{rupee(currentDue)}</span></div>
              </div>
              <div className="inv-list-acts">
                <button
                  className="inv-btn inv-btn-ghost"
                  type="button"
                  disabled={pdfBusy === row.id}
                  onClick={() => void openPdf(row.id)}
                >
                  <i className="fas fa-file-pdf" /> {pdfBusy === row.id ? 'PDF…' : 'PDF'}
                </button>
                <button
                  className="inv-btn inv-btn-wa"
                  type="button"
                  disabled={pdfBusy === row.id}
                  onClick={() => void openWhatsApp(row.id)}
                >
                  <i className="fab fa-whatsapp" /> WhatsApp
                </button>
                {canCreate && (
                  <button
                    className="inv-btn inv-btn-ghost"
                    type="button"
                    onClick={() => navigate(`${routerPathNames.createInvoice}?edit=${row.id}`)}
                  >
                    <i className="fas fa-edit" /> Edit
                  </button>
                )}
                <button className="inv-btn inv-btn-danger" type="button" onClick={() => setDeleteRow(row)}>
                  <i className="fas fa-trash" /> Delete
                </button>
              </div>
            </article>
            );
          })}
        </div>
        <ListPagination page={page} size={DEFAULT_PAGE_SIZE} total={listTotal} onChange={(p) => { void loadList(p); }} />
      </section>

      {deleteRow && (
        <div className="inv-sheet-back" onClick={() => !busy && setDeleteRow(null)}>
          <div className="inv-sheet inv-sheet-sm" onClick={(e) => e.stopPropagation()}>
            <div className="inv-sheet-h"><span>Delete invoice {deleteRow.invoiceNo}?</span></div>
            <p className="inv-hint">This cannot be undone. Credit on the customer account will be reversed.</p>
            <div className="inv-actions">
              <button className="inv-btn inv-btn-outline" type="button" disabled={busy} onClick={() => setDeleteRow(null)}>Cancel</button>
              <button className="inv-btn inv-btn-danger" type="button" disabled={busy} onClick={() => void confirmDelete()}>
                {busy ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InvoiceListPage;
