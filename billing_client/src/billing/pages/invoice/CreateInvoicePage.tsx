import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { billingApi } from '../../../api/billing/billing-api-service';
import { invoiceApi, invoiceData, invoiceError, invoicePage } from '../../../api/invoice/invoice-api-service';
import ListPagination, { DEFAULT_PAGE_SIZE, emptyPage, type PageResult } from '../../components/ListPagination';
import { routerPathNames } from '../../../routes/routerPathNames';
import { downloadInvoicePdf, shareInvoiceWhatsApp } from './invoicePdf';
import { chargeUnitOf, formatDuration, meterUnitsOf, n2, rupee, shortTime, unitSuffix, type InvoiceRow } from './invoiceShared';
import './Invoice.css';

type Customer = { id: number; name: string; phone: string; address?: string; dueBalance?: number };
type VehicleType = { id: number; name: string; chargeUnit: string; chargeRate: number };

const today = () => new Date().toISOString().slice(0, 10);
const nowTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const rateLabel = (t: VehicleType) =>
  `${rupee(Number(t.chargeRate) || 0)} / ${unitSuffix(t.chargeUnit)}`;

const durationMinutes = (start: string, end: string) => {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  return mins;
};

const vehicleChargeOf = (unit: string, rate: number, mins: number, meters = 0) => {
  if (chargeUnitOf(unit) === 'METER') {
    if (meters <= 0) return 0;
    return Math.round(meters * rate * 100) / 100;
  }
  if (mins <= 0) return 0;
  const value = chargeUnitOf(unit) === 'MIN' ? mins * rate : (mins / 60) * rate;
  return Math.round(value * 100) / 100;
};

const selectOnFocus = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
const keepSelectOnMouseUp = (e: React.MouseEvent<HTMLInputElement>) => e.preventDefault();

const CreateInvoicePage: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editParam = Number(params.get('edit') || 0);
  const [types, setTypes] = useState<VehicleType[]>([]);
  const [editId, setEditId] = useState(0);
  const [editNo, setEditNo] = useState('');
  const [typeSnap, setTypeSnap] = useState<VehicleType | null>(null);
  const [customerId, setCustomerId] = useState(0);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerDue, setCustomerDue] = useState(0);
  const [customerHits, setCustomerHits] = useState<Customer[]>([]);
  const [custField, setCustField] = useState<'name' | 'phone' | null>(null);
  const [custIndex, setCustIndex] = useState(0);
  const [custQuery, setCustQuery] = useState('');
  const [custPage, setCustPage] = useState(0);
  const [custList, setCustList] = useState<PageResult<Customer>>(emptyPage);
  const [custBusy, setCustBusy] = useState(false);
  const [custOpen, setCustOpen] = useState(false);
  const [custForm, setCustForm] = useState<{ id: number; name: string; phone: string; address: string } | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [vehicleTypeId, setVehicleTypeId] = useState(0);
  const [startTime, setStartTime] = useState(nowTime);
  const [endTime, setEndTime] = useState('');
  const [startMeter, setStartMeter] = useState('');
  const [endMeter, setEndMeter] = useState('');
  const [chargeRate, setChargeRate] = useState('');
  const [rateTouched, setRateTouched] = useState(false);
  const [operatorCharge, setOperatorCharge] = useState('0.00');
  const [payMode, setPayMode] = useState('1');
  const [payType, setPayType] = useState('0');
  const [cashPaid, setCashPaid] = useState('0.00');
  const [bankPaid, setBankPaid] = useState('0.00');
  const [busy, setBusy] = useState(false);
  const [lastPdf, setLastPdf] = useState<{ id: number; no: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editTypeId, setEditTypeId] = useState(0);
  const [typeName, setTypeName] = useState('');
  const [typeUnit, setTypeUnit] = useState('HOUR');
  const [typeRate, setTypeRate] = useState('');
  const [blockType, setBlockType] = useState(false);
  const autoPay = useRef(true);
  const custSeq = useRef(0);
  const editIdRef = useRef(0);
  const phoneRef = useRef<HTMLInputElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const custSheetRef = useRef<HTMLDivElement>(null);

  const selected = types.find((t) => t.id === vehicleTypeId) || (typeSnap && typeSnap.id === vehicleTypeId ? typeSnap : undefined);
  const unit = chargeUnitOf(selected?.chargeUnit);
  const isMeter = unit === 'METER';
  const mins = durationMinutes(startTime, endTime);
  const meters = meterUnitsOf(startMeter, endMeter);
  const overnight = Boolean(startTime && endTime && endTime < startTime);
  const liveRate = parseFloat(chargeRate) || 0;
  const vehicleCharge = selected ? vehicleChargeOf(unit, liveRate, mins, meters) : 0;
  const operator = Math.max(0, parseFloat(operatorCharge) || 0);
  const total = Math.round((vehicleCharge + operator) * 100) / 100;
  const cash = parseFloat(cashPaid) || 0;
  const bank = parseFloat(bankPaid) || 0;
  const paid = cash + bank;
  const due = Math.max(0, total - paid);
  const overPaid = paid - total > 0.001;
  const needsCustomer = due > 0.001 && (!customerName.trim() || customerName.trim() === '-');

  const loadTypes = async () => {
    const next = invoiceData<VehicleType[]>(await invoiceApi.types()) || [];
    setTypes(next);
    setVehicleTypeId((id) => {
      if (id && next.some((r) => r.id === id)) return id;
      if (id && editIdRef.current) return id;
      return next[0]?.id || 0;
    });
  };

  const loadCustomers = async (query = custQuery, page = custPage) => {
    try {
      const next = invoicePage<Customer>(await invoiceApi.customers(query, page, DEFAULT_PAGE_SIZE));
      setCustList(next);
    } catch (err) {
      toast.error(invoiceError(err, 'Could not load customers'));
    }
  };

  useEffect(() => {
    loadTypes().catch((err) => toast.error(invoiceError(err, 'Could not load vehicle types')));
  }, []);

  useEffect(() => {
    if (!custOpen) return;
    const t = window.setTimeout(() => {
      void loadCustomers(custQuery, custPage);
    }, custQuery ? 280 : 0);
    return () => window.clearTimeout(t);
  }, [custOpen, custQuery, custPage]);

  useEffect(() => {
    if (!autoPay.current) return;
    if (payMode === '1') {
      setCashPaid(n2(total));
      setBankPaid('0.00');
    } else if (payMode === '2') {
      setCashPaid('0.00');
      setBankPaid(n2(total));
    }
  }, [total, payMode]);

  useEffect(() => {
    if (!selected || rateTouched) return;
    setChargeRate(n2(Number(selected.chargeRate) || 0));
  }, [selected?.id, selected?.chargeRate, rateTouched]);

  useEffect(() => {
    hitRef.current?.scrollIntoView({ block: 'nearest' });
  }, [custIndex, customerHits, custField]);

  const applyMode = (mode: string) => {
    autoPay.current = true;
    setPayMode(mode);
    if (mode === '1') setPayType('0');
    else if (payType === '0') setPayType('1');
  };

  const searchCustomers = async (query: string | undefined, phone: string | undefined, field: 'name' | 'phone') => {
    const seq = ++custSeq.current;
    setCustField(field);
    setCustIndex(0);
    const tooShort = field === 'name' ? !query || query.trim().length < 1 : !phone || phone.trim().length < 2;
    if (tooShort) {
      setCustomerHits([]);
      setCustField(null);
      return;
    }
    try {
      const res: any = await billingApi.searchCustomers(query, phone);
      if (seq !== custSeq.current) return;
      const hits: Customer[] = res?.data || [];
      setCustomerHits(hits);
      setCustIndex(0);
      setCustField(hits.length ? field : null);
    } catch {
      if (seq !== custSeq.current) return;
      setCustomerHits([]);
      setCustField(null);
    }
  };

  const clearSuggest = () => {
    custSeq.current += 1;
    setCustomerHits([]);
    setCustField(null);
    setCustIndex(0);
  };

  const pickCustomer = (c: Customer, quiet = false) => {
    setCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone === '-' ? '' : c.phone);
    setCustomerAddress(!c.address || c.address === '-' ? '' : c.address);
    const dueBal = Number(c.dueBalance || 0);
    setCustomerDue(dueBal);
    if (!quiet && dueBal > 0.001) toast.info(`Old due ${rupee(dueBal)}`);
    clearSuggest();
  };

  const openCustomers = () => {
    setCustForm(null);
    setCustOpen(true);
  };

  const closeCustomers = () => {
    setCustOpen(false);
    setCustForm(null);
  };

  const scrollCustSheet = () => {
    requestAnimationFrame(() => custSheetRef.current?.scrollTo({ top: 0, behavior: 'smooth' }));
  };

  const editCustomer = (c: Customer) => {
    setCustForm({
      id: c.id,
      name: c.name,
      phone: c.phone === '-' ? '' : c.phone || '',
      address: !c.address || c.address === '-' ? '' : c.address,
    });
    scrollCustSheet();
  };

  const newCustomerForm = () => {
    setCustForm({ id: 0, name: '', phone: '', address: '' });
    scrollCustSheet();
  };

  const saveCustomerRecord = async () => {
    if (!custForm) return;
    if (!custForm.name.trim() || custForm.name.trim() === '-') {
      toast.warning('Enter customer name');
      return;
    }
    setCustBusy(true);
    try {
      const saved = invoiceData<Customer>(await invoiceApi.saveCustomer({
        id: custForm.id || undefined,
        name: custForm.name.trim(),
        phone: custForm.phone.trim(),
        address: custForm.address.trim(),
      }));
      toast.success(custForm.id ? 'Customer updated' : 'Customer saved');
      setCustForm(null);
      await loadCustomers(custQuery, custPage);
      if (saved?.id && customerId === saved.id) {
        setCustomerName(saved.name);
        setCustomerPhone(saved.phone === '-' ? '' : saved.phone || '');
        setCustomerAddress(!saved.address || saved.address === '-' ? '' : saved.address);
      }
    } catch (err) {
      toast.error(invoiceError(err, 'Could not save customer'));
    } finally {
      setCustBusy(false);
    }
  };

  const onCustomerKey = (field: 'name' | 'phone') => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const open = custField === field && customerHits.length > 0;
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCustIndex((i) => Math.min(customerHits.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCustIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      clearSuggest();
    } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      const pick = customerHits[Math.min(custIndex, customerHits.length - 1)] || customerHits[0];
      if (pick) pickCustomer(pick);
      if (e.key === 'Tab' && field === 'name') phoneRef.current?.focus();
    }
  };

  const suggest = (field: 'name' | 'phone') =>
    custField === field && customerHits.length > 0 ? (
      <div className="inv-suggest" role="listbox">
        {customerHits.map((c, i) => (
          <button
            key={c.id}
            type="button"
            role="option"
            aria-selected={i === custIndex}
            ref={i === custIndex ? hitRef : undefined}
            className={i === custIndex ? 'on' : ''}
            onMouseEnter={() => setCustIndex(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pickCustomer(c)}
          >
            <span>{c.name} {c.phone && c.phone !== '-' ? `· ${c.phone}` : ''}</span>
            {Number(c.dueBalance) > 0.001 && <em className="inv-due-tag">Due {rupee(Number(c.dueBalance))}</em>}
          </button>
        ))}
      </div>
    ) : null;

  const resetTypeForm = () => {
    setEditTypeId(0);
    setTypeName('');
    setTypeUnit('HOUR');
    setTypeRate('');
    setBlockType(false);
  };

  const openNewType = () => {
    resetTypeForm();
    setSheetOpen(true);
  };

  const openEditType = (t: VehicleType) => {
    setEditTypeId(t.id);
    setTypeName(t.name);
    setTypeUnit(chargeUnitOf(t.chargeUnit));
    setTypeRate(n2(Number(t.chargeRate) || 0));
    setBlockType(false);
    setSheetOpen(true);
  };

  const saveType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typeName.trim()) {
      toast.warning('Vehicle type name is required');
      return;
    }
    const rate = parseFloat(typeRate) || 0;
    if (!editTypeId || !blockType) {
      if (rate <= 0) {
        toast.warning('Enter charge per hour, minute, or meter');
        return;
      }
    }
    setBusy(true);
    try {
      if (editTypeId && blockType) {
        await invoiceApi.blockType(editTypeId);
        toast.info('Vehicle type blocked');
        if (vehicleTypeId === editTypeId) setVehicleTypeId(0);
      } else {
        await invoiceApi.saveType({
          id: editTypeId || undefined,
          name: typeName.trim(),
          chargeUnit: typeUnit,
          chargeRate: rate,
        });
        toast.success(editTypeId ? 'Vehicle type updated' : 'Vehicle type added');
        if (!editTypeId || vehicleTypeId === editTypeId) setRateTouched(false);
      }
      resetTypeForm();
      await loadTypes();
    } catch (err) {
      toast.error(invoiceError(err, 'Could not save vehicle type'));
    } finally {
      setBusy(false);
    }
  };

  const leaveEdit = () => {
    resetInvoice();
    if (editParam > 0) {
      navigate(routerPathNames.invoiceList, { replace: true });
      return;
    }
    navigate(routerPathNames.createInvoice, { replace: true });
  };

  const resetInvoice = () => {
    setEditId(0);
    setEditNo('');
    setTypeSnap(null);
    editIdRef.current = 0;
    setCustomerId(0);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerDue(0);
    setInvoiceDate(today());
    setStartTime(nowTime());
    setEndTime('');
    setStartMeter('');
    setEndMeter('');
    setChargeRate('');
    setRateTouched(false);
    setOperatorCharge('0.00');
    setPayMode('1');
    setPayType('0');
    autoPay.current = true;
    setCashPaid('0.00');
    setBankPaid('0.00');
    clearSuggest();
  };

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.querySelector('.module-content')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEdit = async (id: number) => {
    try {
      const inv = invoiceData<InvoiceRow>(await invoiceApi.get(id));
      setEditId(inv.id);
      setEditNo(inv.invoiceNo);
      editIdRef.current = inv.id;
      setCustomerId(Number(inv.customerId) || 0);
      setCustomerName(inv.customerName && inv.customerName !== '-' ? inv.customerName : '');
      setCustomerPhone(inv.customerPhone && inv.customerPhone !== '-' ? inv.customerPhone : '');
      setCustomerAddress(inv.customerAddress && inv.customerAddress !== '-' ? inv.customerAddress : '');
      setCustomerDue(0);
      setInvoiceDate(String(inv.invoiceDate || '').slice(0, 10));
      setVehicleTypeId(Number(inv.vehicleTypeId) || 0);
      setTypeSnap(inv.vehicleTypeId ? {
        id: Number(inv.vehicleTypeId),
        name: inv.vehicleTypeName || 'Type',
        chargeUnit: chargeUnitOf(inv.chargeUnit),
        chargeRate: Number(inv.chargeRate) || 0,
      } : null);
      setStartTime(shortTime(inv.startTime));
      setEndTime(shortTime(inv.endTime));
      setStartMeter(inv.startMeter != null ? String(inv.startMeter) : '');
      setEndMeter(inv.endMeter != null ? String(inv.endMeter) : '');
      setChargeRate(n2(Number(inv.chargeRate) || 0));
      setRateTouched(true);
      setOperatorCharge(n2(Number(inv.operatorCharge) || 0));
      const mode = String(inv.paymentModeId || 1);
      setPayMode(mode);
      setPayType(mode === '1' ? '0' : String(inv.paymentType || 1));
      autoPay.current = false;
      setCashPaid(n2(Number(inv.cashPaid) || 0));
      setBankPaid(n2(Number(inv.bankPaid) || 0));
      clearSuggest();
      scrollToForm();
    } catch (err) {
      toast.error(invoiceError(err, 'Could not load invoice'));
    }
  };

  useEffect(() => {
    if (editParam > 0) void startEdit(editParam);
  }, [editParam]);

  const payload = () => ({
    customerId: customerId || undefined,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    customerAddress: customerAddress.trim(),
    invoiceDate,
    vehicleTypeId,
    chargeRate: liveRate,
    startTime: isMeter ? '00:00' : startTime,
    endTime: isMeter ? '00:00' : endTime,
    startMeter: isMeter ? parseFloat(startMeter) || 0 : 0,
    endMeter: isMeter ? parseFloat(endMeter) || 0 : 0,
    operatorCharge: operator,
    payMode: Number(payMode),
    payType: payMode === '1' ? 0 : Number(payType),
    cashPaid: payMode === '2' ? 0 : cash,
    bankPaid: payMode === '1' ? 0 : bank,
  });

  const openPdf = async (id: number) => {
    if (!id) return;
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
    if (!id) return;
    setPdfBusy(id);
    try {
      await shareInvoiceWhatsApp(id);
    } catch (err) {
      toast.error(invoiceError(err, 'Could not share on WhatsApp'));
    } finally {
      setPdfBusy(0);
    }
  };

  const saveInvoice = async () => {
    if (!vehicleTypeId) {
      toast.warning('Please select a vehicle type');
      return;
    }
    if (!invoiceDate) {
      toast.warning('Please select a date');
      return;
    }
    if (isMeter) {
      if (meters <= 0) {
        toast.warning('End meter must be greater than starting meter');
        return;
      }
    } else if (!startTime || !endTime) {
      toast.warning('Enter starting and end time');
      return;
    } else if (mins <= 0) {
      toast.warning('End time must be after start time');
      return;
    }
    if (liveRate <= 0) {
      toast.warning('Enter cost of type');
      return;
    }
    if (overPaid) {
      toast.error('Paid amount cannot be more than total charge.');
      return;
    }
    if (needsCustomer) {
      toast.error('Enter customer name for due / balance payment.');
      return;
    }
    setBusy(true);
    try {
      const savedId = editId;
      const res = savedId
        ? invoiceData<{ invoiceNo: string; invoiceId: number }>(await invoiceApi.update(savedId, payload()))
        : invoiceData<{ invoiceNo: string; invoiceId: number }>(await invoiceApi.save(payload()));
      const pdfId = Number(res.invoiceId) || savedId;
      toast.success(`Invoice ${res.invoiceNo} ${savedId ? 'updated' : 'saved'}`);
      resetInvoice();
      setLastPdf(pdfId ? { id: pdfId, no: res.invoiceNo } : null);
      if (pdfId) {
        void downloadInvoicePdf(pdfId).catch((err) => toast.error(invoiceError(err, 'Could not download PDF')));
      }
      if (editParam > 0) {
        navigate(routerPathNames.createInvoice, { replace: true });
      }
    } catch (err) {
      toast.error(invoiceError(err, editId ? 'Could not update invoice' : 'Could not save invoice'));
    } finally {
      setBusy(false);
    }
  };

  const canSave = !busy && !overPaid && !needsCustomer && vehicleTypeId > 0 && liveRate > 0 && total > 0
    && (isMeter ? meters > 0 : mins > 0);

  const typeSummary = useMemo(() => {
    if (!selected) return 'Select a vehicle type';
    return `${selected.name} · ${rupee(liveRate)} / ${unitSuffix(unit)}`;
  }, [selected, liveRate, unit]);

  const selectedInList = types.some((t) => t.id === vehicleTypeId);

  return (
    <div className="inv-page">
      <div className="inv-head" ref={formRef}>
        <h2 className="inv-title">
          <i className="fas fa-file-invoice-dollar" /> {editId ? `Edit Invoice ${editNo}` : 'Create Invoice'}
        </h2>
      </div>

      {editId > 0 && (
        <div className="inv-edit-banner">
          <span>Editing {editNo}</span>
          <div className="inv-edit-banner-acts">
            <button
              className="inv-btn inv-btn-ghost"
              type="button"
              disabled={pdfBusy === editId}
              onClick={() => void openPdf(editId)}
            >
              <i className="fas fa-file-pdf" /> {pdfBusy === editId ? 'PDF…' : 'PDF'}
            </button>
            <button
              className="inv-btn inv-btn-wa"
              type="button"
              disabled={pdfBusy === editId}
              onClick={() => void openWhatsApp(editId)}
            >
              <i className="fab fa-whatsapp" /> WhatsApp
            </button>
            <button className="inv-btn inv-btn-outline" type="button" onClick={leaveEdit}>Cancel edit</button>
          </div>
        </div>
      )}
      {lastPdf && !editId && (
        <div className="inv-edit-banner inv-pdf-banner">
          <span>Invoice {lastPdf.no} saved</span>
          <div className="inv-edit-banner-acts">
            <button
              className="inv-btn inv-btn-outline"
              type="button"
              onClick={() => navigate(routerPathNames.invoiceList)}
            >
              <i className="fas fa-list" /> List
            </button>
            <button
              className="inv-btn inv-btn-primary"
              type="button"
              disabled={pdfBusy === lastPdf.id}
              onClick={() => void openPdf(lastPdf.id)}
            >
              <i className="fas fa-file-pdf" /> {pdfBusy === lastPdf.id ? 'Preparing…' : 'Download PDF'}
            </button>
            <button
              className="inv-btn inv-btn-wa"
              type="button"
              disabled={pdfBusy === lastPdf.id}
              onClick={() => void openWhatsApp(lastPdf.id)}
            >
              <i className="fab fa-whatsapp" /> WhatsApp
            </button>
          </div>
        </div>
      )}

      <section className="inv-card">
        <div className="inv-card-h">
          <span><i className="fas fa-user" /> Customer</span>
          <button className="inv-icon-btn" type="button" title="Customers" onClick={openCustomers}>
            <i className="fas fa-users" />
          </button>
        </div>
        <div className="inv-grid">
          <div className="inv-fg">
            <label className={needsCustomer ? 'req' : undefined}>
              Name {needsCustomer ? <span className="req">*</span> : null}
            </label>
            <input
              className={`inv-inp ${needsCustomer ? 'warn' : ''}`}
              value={customerName}
              autoComplete="off"
              placeholder="Choose or type new name"
              onChange={(e) => {
                setCustomerName(e.target.value);
                setCustomerId(0);
                setCustomerDue(0);
                searchCustomers(e.target.value, undefined, 'name');
              }}
              onKeyDown={onCustomerKey('name')}
              onBlur={() => setTimeout(clearSuggest, 180)}
            />
            {suggest('name')}
          </div>
          <div className="inv-fg">
            <label>Phone</label>
            <input
              ref={phoneRef}
              className="inv-inp"
              value={customerPhone}
              autoComplete="off"
              inputMode="tel"
              placeholder="Phone number"
              onChange={(e) => {
                setCustomerPhone(e.target.value);
                setCustomerId(0);
                setCustomerDue(0);
                searchCustomers(undefined, e.target.value, 'phone');
              }}
              onKeyDown={onCustomerKey('phone')}
              onBlur={() => setTimeout(clearSuggest, 180)}
            />
            {suggest('phone')}
          </div>
          <div className="inv-fg span-2">
            <label>Address</label>
            <textarea
              className="inv-inp inv-ta"
              value={customerAddress}
              autoComplete="off"
              rows={3}
              placeholder="Customer address"
              onChange={(e) => setCustomerAddress(e.target.value)}
            />
          </div>
        </div>
        {customerDue > 0.001 && (
          <p className="inv-hint">
            Old due {rupee(customerDue)}
            {due > 0.001 ? ` · After this invoice ${rupee(customerDue + due)}` : ''}
          </p>
        )}
      </section>

      <section className="inv-card">
        <div className="inv-card-h">
          <span><i className="fas fa-truck-pickup" /> Job</span>
          <button className="inv-btn inv-btn-ghost" type="button" onClick={openNewType}>
            <i className="fas fa-cog" /> Types
          </button>
        </div>
        <div className="inv-grid">
          <div className="inv-fg span-2">
            <label>Date <span className="req">*</span></label>
            <input className="inv-inp" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
          </div>
          <div className="inv-fg span-2">
            <label>Type <span className="req">*</span></label>
            <div className="inv-types">
              {!selectedInList && typeSnap && typeSnap.id === vehicleTypeId && (
                <button type="button" className="inv-type on">
                  <strong>{typeSnap.name}</strong>
                  <span>{rateLabel(typeSnap)}</span>
                </button>
              )}
              {types.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`inv-type ${vehicleTypeId === t.id ? 'on' : ''}`}
                  onClick={() => {
                    setRateTouched(false);
                    setVehicleTypeId(t.id);
                  }}
                  onDoubleClick={() => openEditType(t)}
                >
                  <strong>{t.name}</strong>
                  <span>{rateLabel(t)}</span>
                </button>
              ))}
              <button type="button" className="inv-type inv-type-add" onClick={openNewType}>
                + Add type
              </button>
            </div>
            {types.length === 0 && <p className="inv-hint">Add a vehicle type to set the hourly, per-minute, or per-meter charge.</p>}
          </div>
          {!isMeter && (
            <>
              <div className="inv-fg">
                <label>Starting time <span className="req">*</span></label>
                <input className="inv-inp" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </div>
              <div className="inv-fg">
                <label>End time <span className="req">*</span></label>
                <input className="inv-inp" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </div>
            </>
          )}
          {isMeter && (
            <>
              <div className="inv-fg">
                <label>Starting meter <span className="req">*</span></label>
                <input
                  className="inv-inp"
                  inputMode="decimal"
                  value={startMeter}
                  onFocus={selectOnFocus}
                  onMouseUp={keepSelectOnMouseUp}
                  onChange={(e) => setStartMeter(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="inv-fg">
                <label>End meter <span className="req">*</span></label>
                <input
                  className="inv-inp"
                  inputMode="decimal"
                  value={endMeter}
                  onFocus={selectOnFocus}
                  onMouseUp={keepSelectOnMouseUp}
                  onChange={(e) => setEndMeter(e.target.value)}
                  placeholder="0"
                />
              </div>
            </>
          )}
          <div className="inv-fg span-2">
            <label>Cost / {unitSuffix(unit)} <span className="req">*</span></label>
            <input
              className="inv-inp"
              inputMode="decimal"
              value={chargeRate}
              onFocus={selectOnFocus}
              onMouseUp={keepSelectOnMouseUp}
              onChange={(e) => {
                const next = e.target.value;
                setRateTouched(true);
                setChargeRate(next);
                const rate = parseFloat(next) || 0;
                setTypes((prev) => prev.map((t) => (t.id === vehicleTypeId ? { ...t, chargeRate: rate } : t)));
              }}
              placeholder="0.00"
            />
          </div>
        </div>
        {!isMeter && overnight && mins > 0 && <p className="inv-hint">Overnight job — billed into next day.</p>}
        {isMeter && meters > 0 && <p className="inv-hint ok">Meter used {meters} · {rupee(liveRate)} × {meters} = {rupee(vehicleCharge)}</p>}
        <div className="inv-sums" style={{ marginTop: 12 }}>
          {!isMeter && (
            <div className="inv-sum">
              <span>Total time</span>
              <strong>{formatDuration(mins)}</strong>
            </div>
          )}
          {isMeter && (
            <div className="inv-sum">
              <span>Total meter</span>
              <strong>{meters || '—'}</strong>
            </div>
          )}
          <div className="inv-sum">
            <span>Vehicle charge</span>
            <strong>{rupee(vehicleCharge)}</strong>
          </div>
        </div>
        <p className="inv-empty" style={{ textAlign: 'left', paddingTop: 8 }}>{typeSummary}</p>
        <div className="inv-fg" style={{ marginTop: 8 }}>
          <label>Operator charge</label>
          <input
            className="inv-inp"
            inputMode="decimal"
            value={operatorCharge}
            onFocus={selectOnFocus}
            onMouseUp={keepSelectOnMouseUp}
            onChange={(e) => setOperatorCharge(e.target.value)}
            placeholder="0.00"
          />
        </div>
        <div className="inv-sums" style={{ marginTop: 10 }}>
          <div className="inv-sum total">
            <span>Total charge</span>
            <strong>{rupee(total)}</strong>
          </div>
        </div>
      </section>

      <section className="inv-card">
        <div className="inv-card-h"><span><i className="fas fa-money-bill-wave" /> Payment</span></div>
        <div className="inv-grid">
          <div className="inv-fg">
            <label>Mode</label>
            <select className="inv-sel" value={payMode} onChange={(e) => applyMode(e.target.value)}>
              <option value="1">Cash</option>
              <option value="2">Bank</option>
              <option value="3">Mixed</option>
            </select>
          </div>
          <div className="inv-fg">
            <label>Bank type</label>
            <select className="inv-sel" value={payType} disabled={payMode === '1'} onChange={(e) => setPayType(e.target.value)}>
              <option value="0">—</option>
              <option value="1">UPI</option>
              <option value="2">Debit</option>
              <option value="3">Credit</option>
              <option value="4">NEFT</option>
              <option value="5">Wallet</option>
            </select>
          </div>
          <div className="inv-fg">
            <label>Cash</label>
            <input
              className="inv-inp"
              inputMode="decimal"
              value={cashPaid}
              disabled={payMode === '2'}
              onFocus={selectOnFocus}
              onMouseUp={keepSelectOnMouseUp}
              onChange={(e) => {
                autoPay.current = false;
                setCashPaid(e.target.value);
              }}
            />
          </div>
          <div className="inv-fg">
            <label>Bank</label>
            <input
              className="inv-inp"
              inputMode="decimal"
              value={bankPaid}
              disabled={payMode === '1'}
              onFocus={selectOnFocus}
              onMouseUp={keepSelectOnMouseUp}
              onChange={(e) => {
                autoPay.current = false;
                setBankPaid(e.target.value);
              }}
            />
          </div>
          <div className="inv-fg span-2">
            <div className={`inv-pay-due ${overPaid ? 'over' : due > 0.001 ? 'has-due' : ''}`}>
              <span>{overPaid ? 'Overpaid' : due > 0.001 ? 'Credit / due' : 'Due'}</span>
              <strong>{rupee(overPaid ? paid - total : due)}</strong>
            </div>
          </div>
        </div>
        {needsCustomer && !overPaid && <p className="inv-hint">Enter customer name to save this as credit.</p>}
        {due > 0.001 && !needsCustomer && !overPaid && (
          <p className="inv-hint">Due {rupee(due)} will go to {customerName.trim() || 'customer'} account.</p>
        )}
        <div className="inv-actions">
          <button className="inv-btn inv-btn-outline" type="button" onClick={editId ? leaveEdit : resetInvoice}>{editId ? 'Cancel' : 'Reset'}</button>
          <button className="inv-btn inv-btn-primary" type="button" disabled={!canSave} onClick={() => void saveInvoice()}>
            {busy ? (editId ? 'Updating…' : 'Saving…') : (editId ? 'Update invoice' : 'Save invoice')}
          </button>
        </div>
      </section>

      <div className="inv-bar">
        <div className="inv-bar-amt">
          <span>Total</span>
          <strong>{rupee(total)}</strong>
        </div>
        <button className="inv-btn inv-btn-primary" type="button" disabled={!canSave} onClick={() => void saveInvoice()}>
          {busy ? (editId ? 'Updating…' : 'Saving…') : (editId ? 'Update invoice' : 'Save invoice')}
        </button>
      </div>

      {custOpen && (
        <div className="inv-sheet-back" onClick={closeCustomers}>
          <div className="inv-sheet inv-cust-sheet" ref={custSheetRef} onClick={(e) => e.stopPropagation()}>
            <div className="inv-sheet-h">
              <span><i className="fas fa-users" /> Customers</span>
              <div className="inv-sheet-acts">
                <button className="inv-btn inv-btn-ghost" type="button" onClick={newCustomerForm}>
                  <i className="fas fa-plus" /> New
                </button>
                <button className="inv-btn inv-btn-outline" type="button" onClick={closeCustomers}>Close</button>
              </div>
            </div>
            {custForm && (
              <div className="inv-cust-form">
                <div className="inv-grid">
                  <div className="inv-fg">
                    <label>Name <span className="req">*</span></label>
                    <input
                      className="inv-inp"
                      value={custForm.name}
                      autoComplete="off"
                      placeholder="Customer name"
                      onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                    />
                  </div>
                  <div className="inv-fg">
                    <label>Phone</label>
                    <input
                      className="inv-inp"
                      value={custForm.phone}
                      autoComplete="off"
                      inputMode="tel"
                      placeholder="Phone number"
                      onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="inv-fg span-2">
                    <label>Address</label>
                    <textarea
                      className="inv-inp inv-ta"
                      value={custForm.address}
                      autoComplete="off"
                      rows={3}
                      placeholder="Customer address"
                      onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                    />
                  </div>
                </div>
                <div className="inv-actions">
                  <button className="inv-btn inv-btn-outline" type="button" onClick={() => setCustForm(null)}>Cancel</button>
                  <button
                    className="inv-btn inv-btn-primary"
                    type="button"
                    disabled={custBusy || !custForm.name.trim() || custForm.name.trim() === '-'}
                    onClick={() => void saveCustomerRecord()}
                  >
                    {custBusy ? 'Saving…' : custForm.id ? 'Update' : 'Save'}
                  </button>
                </div>
              </div>
            )}
            <input
              className="inv-inp"
              value={custQuery}
              autoComplete="off"
              placeholder="Search name, phone, address"
              onChange={(e) => {
                setCustQuery(e.target.value);
                setCustPage(0);
              }}
            />
            <div className="inv-cust-rows">
              {custList.items.length === 0 && <p className="inv-empty">No customers yet.</p>}
              {custList.items.map((c) => (
                <div key={c.id} className={`inv-cust-row ${customerId === c.id || custForm?.id === c.id ? 'on' : ''} ${Number(c.dueBalance) > 0.001 ? 'has-due' : ''}`}>
                  <button type="button" className="inv-cust-main" onClick={() => editCustomer(c)}>
                    <strong>{c.name}</strong>
                    <span>{c.phone && c.phone !== '-' ? c.phone : 'No phone'}</span>
                    {c.address && c.address !== '-' ? <em>{c.address}</em> : null}
                    {Number(c.dueBalance) > 0.001 && <b>Due {rupee(Number(c.dueBalance))}</b>}
                  </button>
                  <button className="inv-icon-btn" type="button" title="Edit" onClick={() => editCustomer(c)}>
                    <i className="fas fa-edit" />
                  </button>
                </div>
              ))}
            </div>
            <ListPagination
              page={custList.page}
              size={custList.size}
              total={custList.total}
              onChange={setCustPage}
            />
          </div>
        </div>
      )}

      {sheetOpen && (
        <div className="inv-sheet-back" onClick={() => setSheetOpen(false)}>
          <div className="inv-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="inv-sheet-h">
              <span>{editTypeId ? 'Edit vehicle type' : 'Add vehicle type'}</span>
              <button className="inv-btn inv-btn-outline" type="button" onClick={() => setSheetOpen(false)}>Close</button>
            </div>
            <form onSubmit={saveType}>
              <div className="inv-fg">
                <label>Name <span className="req">*</span></label>
                <input className="inv-inp" value={typeName} onChange={(e) => setTypeName(e.target.value)} placeholder="JCB, Tipper, Excavator…" />
              </div>
              <div className="inv-fg" style={{ marginTop: 10 }}>
                <label>Charge unit</label>
                <div className="inv-unit">
                  <button type="button" className={typeUnit === 'HOUR' ? 'on' : ''} onClick={() => setTypeUnit('HOUR')}>Per hour</button>
                  <button type="button" className={typeUnit === 'MIN' ? 'on' : ''} onClick={() => setTypeUnit('MIN')}>Per minute</button>
                  <button type="button" className={typeUnit === 'METER' ? 'on' : ''} onClick={() => setTypeUnit('METER')}>Per meter</button>
                </div>
              </div>
              <div className="inv-fg" style={{ marginTop: 10 }}>
                <label>Charge rate <span className="req">*</span></label>
                <input
                  className="inv-inp"
                  inputMode="decimal"
                  value={typeRate}
                  onFocus={selectOnFocus}
                  onMouseUp={keepSelectOnMouseUp}
                  onChange={(e) => setTypeRate(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              {editTypeId > 0 && (
                <label className="inv-check">
                  <input type="checkbox" checked={blockType} onChange={(e) => setBlockType(e.target.checked)} />
                  Block this type
                </label>
              )}
              <div className="inv-actions">
                {editTypeId > 0 && (
                  <button className="inv-btn inv-btn-outline" type="button" onClick={resetTypeForm}>New</button>
                )}
                <button className="inv-btn inv-btn-primary" type="submit" disabled={busy}>
                  {editTypeId ? (blockType ? 'Block type' : 'Update type') : 'Add type'}
                </button>
              </div>
            </form>
            <div className="inv-type-list">
              {types.length === 0 && <p className="inv-empty">No vehicle types yet.</p>}
              {types.map((t) => (
                <div key={t.id} className="inv-type-row">
                  <div className="meta">
                    <strong>{t.name}</strong>
                    <span>{rateLabel(t)}</span>
                  </div>
                  <button className="inv-icon-btn" type="button" title="Edit" onClick={() => openEditType(t)}>
                    <i className="fas fa-edit" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CreateInvoicePage;
