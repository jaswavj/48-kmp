import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { creditApi, creditData, creditError } from '../../../api/credit/credit-api-service';
import { displayDate } from '../../formatDate';
import '../master/Master.css';
import './Credit.css';

export type PartyKind = 'customer' | 'supplier';

type Summary = {
  totals: { dueCount: number; totalDue: number; totalAdvance: number };
  dueList: { id: number; name: string; phone: string; balance: number }[];
};

type SearchHit = { id: number; name: string; phone: string };

type TimelineRow = {
  type: string;
  docNo: string;
  amount: number | null;
  paid: number | null;
  pending: number | null;
  billDue?: number | null;
  date: string;
  time: string;
  userName: string;
  refId: number;
  notes: string;
};

type Account = {
  id: number;
  name: string;
  phone: string;
  advance: number;
  balance: number;
  count: number;
  timeline: TimelineRow[];
};

const money = (n?: number | null) =>
  n == null || Number.isNaN(n) ? '—' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const selectOnFocus = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
const keepSelectOnMouseUp = (e: React.MouseEvent<HTMLInputElement>) => e.preventDefault();

export const CreditIndex: React.FC<{ kind: PartyKind }> = ({ kind }) => {
  const navigate = useNavigate();
  const isCustomer = kind === 'customer';
  const [summary, setSummary] = useState<Summary | null>(null);
  const [term, setTerm] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SearchHit | null>(null);
  const timer = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    try {
      const res = await creditApi.customerSummary();
      setSummary(creditData<Summary>(res));
    } catch (err) {
      toast.error(creditError(err, 'Could not load account totals'));
    }
  };

  useEffect(() => {
    load();
  }, [kind]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  const search = (value: string) => {
    setTerm(value);
    setSelected(null);
    if (timer.current) window.clearTimeout(timer.current);
    if (!value.trim()) {
      setHits([]);
      setOpen(false);
      return;
    }
    timer.current = window.setTimeout(async () => {
      try {
        const q = value.trim();
        const res = /^\d+$/.test(q)
          ? await creditApi.searchCustomers(undefined, q)
          : await creditApi.searchCustomers(q);
        setHits(creditData<SearchHit[]>(res) || []);
        setOpen(true);
      } catch (err) {
        toast.error(creditError(err, 'Search failed'));
      }
    }, 280);
  };

  const openAccount = (id: number) => {
    navigate(`/app/credit/customer-balance?id=${id}`);
  };

  const totals = summary?.totals;
  const party = isCustomer ? 'Customer' : 'Supplier';
  const dueList = summary?.dueList || [];

  return (
    <div className="crd-page">
      <div className="crd-head">
        <h2 className="crd-title">
          <i className={isCustomer ? 'fas fa-wallet' : 'fas fa-hand-holding-usd'} />
          {isCustomer ? 'Customer Balance' : 'Supplier Payment'}
        </h2>
      </div>

      <div className="crd-kpi">
        <button className="crd-kpi-card due" type="button" onClick={() => document.getElementById('crd-due-list')?.scrollIntoView({ behavior: 'smooth' })}>
          <span>Total Due</span>
          <strong>{money(totals?.totalDue || 0)}</strong>
          <em>{totals?.dueCount ?? 0} {party.toLowerCase()}{(totals?.dueCount || 0) === 1 ? '' : 's'}</em>
        </button>
      </div>

      <section className="crd-card">
        <div className="crd-card-h"><span><i className="fas fa-search" /> Search {party}</span></div>
        <div className="crd-search" ref={wrapRef}>
          <input
            className="crd-inp"
            placeholder="Name or phone"
            value={term}
            autoComplete="off"
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && selected) openAccount(selected.id);
            }}
          />
          {open && (
            <div className="crd-suggest">
              {hits.length === 0 ? (
                <p className="crd-empty">No {party.toLowerCase()}s found</p>
              ) : (
                hits.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSelected(h);
                      setTerm(h.name);
                      setOpen(false);
                    }}
                  >
                    <span>
                      <b>{h.name}</b>
                      {h.phone && h.phone !== '-' ? <em>{h.phone}</em> : null}
                    </span>
                    <i className="fas fa-chevron-right" />
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        {selected && (
          <div className="crd-picked">
            <div>
              <strong>{selected.name}</strong>
              {selected.phone && selected.phone !== '-' ? <span>{selected.phone}</span> : null}
            </div>
            <button className="crd-btn crd-btn-primary" type="button" onClick={() => openAccount(selected.id)}>
              View account
            </button>
          </div>
        )}
      </section>

      <section className="crd-card" id="crd-due-list">
        <div className="crd-card-h">
          <span><i className="fas fa-exclamation-circle" /> Due {isCustomer ? 'customers' : 'suppliers'}</span>
          <em>{dueList.length}</em>
        </div>
        {dueList.length === 0 ? (
          <p className="crd-empty">No outstanding dues.</p>
        ) : (
          <div className="crd-party-list">
            {dueList.map((row) => (
              <button key={row.id} className="crd-party" type="button" onClick={() => openAccount(row.id)}>
                <div>
                  <strong>{row.name}</strong>
                  {row.phone && row.phone !== '-' ? <span>{row.phone}</span> : null}
                </div>
                <b>{money(row.balance)}</b>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const txMeta = (row: TimelineRow, isCustomer: boolean) => {
  const type = (row.type || '').toUpperCase();
  const pending = row.pending || 0;
  const hasPend = (type === 'BILL' || type === 'INVOICE' || type === 'PURCHASE') && pending > 0.005;
  const badge =
    type === 'INVOICE' || type === 'BILL' ? (hasPend ? 'bill-due' : 'bill')
      : type === 'PURCHASE' ? (hasPend ? 'purchase-due' : 'purchase')
        : type === 'RETURN' ? 'return'
          : type === 'OLD_DUE' ? 'old'
            : type === 'ADVANCE' ? 'adv' : 'col';
  const label =
    type === 'INVOICE' ? 'INVOICE'
      : type === 'COLLECTION' && !isCustomer ? 'PAYMENT'
        : type.replace('_', ' ');
  return { type, pending, hasPend, badge, label };
};

export const CreditAccount: React.FC<{ kind: PartyKind; id: number }> = ({ kind, id }) => {
  const navigate = useNavigate();
  const isCustomer = kind === 'customer';
  const formRef = useRef<HTMLDivElement>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [entryType, setEntryType] = useState('COLLECTION');
  const [amount, setAmount] = useState('');
  const [payMode, setPayMode] = useState('1');
  const [payType, setPayType] = useState('1');
  const [cashPaid, setCashPaid] = useState('');
  const [bankPaid, setBankPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const load = async () => {
    try {
      const res = await creditApi.customerAccount(id);
      const data = creditData<Account>(res);
      setAccount(data);
      setEntryType('COLLECTION');
      resetAmounts('COLLECTION', data.balance || 0);
      setNotes('');
      setFormError('');
    } catch (err) {
      toast.error(creditError(err, 'Could not load account'));
    }
  };

  useEffect(() => {
    load();
  }, [kind, id]);

  const canCollect = (account?.balance || 0) > 0.005;

  const resetAmounts = (type: string, _balance: number) => {
    setAmount('');
    setCashPaid('');
    setBankPaid('');
    setPayMode('1');
    if (type === 'COLLECTION') {
      applyMode('1', 0);
    }
  };

  const applyMode = (mode: string, total: number) => {
    setPayMode(mode);
    if (mode === '1') {
      setCashPaid(total.toFixed(2));
      setBankPaid('');
    } else if (mode === '2') {
      setBankPaid(total.toFixed(2));
      setCashPaid('');
    } else {
      setCashPaid(total.toFixed(2));
      setBankPaid('0.00');
    }
  };

  const onTypeChange = (type: string) => {
    if (type === 'COLLECTION' && !canCollect) return;
    setEntryType(type);
    resetAmounts(type, account?.balance || 0);
    setFormError('');
  };

  const dueBills = useMemo(() => (
    (account?.timeline || [])
      .filter((row) => (row.type || '').toUpperCase() === 'INVOICE' && (row.pending || 0) > 0.005)
      .slice()
      .sort((a, b) => {
        const da = a.date || '';
        const db = b.date || '';
        if (da !== db) return da < db ? -1 : 1;
        return (a.refId || 0) - (b.refId || 0);
      })
  ), [account]);

  const billSplit = useMemo(() => {
    let left = Math.max(0, parseFloat(amount) || 0);
    let running = 0;
    const rows = dueBills.map((bill) => {
      const total = Number(bill.amount) || 0;
      const remaining = Number(bill.pending) || 0;
      const original = Number(bill.billDue) > 0.005 ? Number(bill.billDue) : remaining;
      const apply = Math.min(remaining, left);
      left = Math.max(0, left - apply);
      const currentBill = Math.max(0, remaining - apply);
      running += currentBill;
      return {
        bill,
        total,
        original,
        remaining,
        apply,
        currentBill,
        finalBalance: running,
        selected: apply > 0.005,
      };
    });
    const currentTotal = rows.length ? rows[rows.length - 1].finalBalance : 0;
    return { rows, finalBalance: currentTotal };
  }, [dueBills, amount]);

  const onAmount = (value: string) => {
    setAmount(value);
    applyMode(payMode, parseFloat(value) || 0);
  };

  const submit = async () => {
    setFormError('');
    const amt = parseFloat(amount) || 0;
    const cash = parseFloat(cashPaid) || 0;
    const bank = parseFloat(bankPaid) || 0;
    if (entryType === 'COLLECTION' && !canCollect) {
      setFormError('No account balance due to collect.');
      return;
    }
    if (amt <= 0) {
      setFormError('Please enter an amount greater than zero.');
      return;
    }
    if (entryType !== 'OLD_DUE') {
      if (payMode === '1' && cash <= 0) {
        setFormError('Please enter cash paid amount.');
        return;
      }
      if (payMode === '2' && bank <= 0) {
        setFormError('Please enter bank paid amount.');
        return;
      }
      if (payMode === '3') {
        if (cash <= 0 && bank <= 0) {
          setFormError('Please enter cash and/or bank amount.');
          return;
        }
        if (Math.abs(cash + bank - amt) > 0.01) {
          setFormError('Cash + Bank must equal the amount.');
          return;
        }
      }
    }
    setBusy(true);
    try {
      const payload = {
        entryType,
        amount: amt,
        cashPaid: entryType === 'OLD_DUE' || payMode === '2' ? 0 : cash,
        bankPaid: entryType === 'OLD_DUE' || payMode === '1' ? 0 : bank,
        payMode: entryType === 'OLD_DUE' ? 1 : Number(payMode),
        payType: Number(payType),
        notes,
      };
      const res = await creditApi.saveCustomerEntry(id, payload);
      const saved = creditData<{ entryType: string; newBalance?: number }>(res);
      if (saved.entryType === 'COLLECTION') {
        toast.success(`Final balance: ${money(saved.newBalance)}`);
      } else {
        toast.success(`Account balance: ${money(saved.newBalance)}`);
      }
      await load();
    } catch (err) {
      setFormError(creditError(err, 'Error saving entry.'));
    } finally {
      setBusy(false);
    }
  };

  if (!account) {
    return <div className="crd-page"><p className="crd-empty">Loading account…</p></div>;
  }

  const amountClass = entryType === 'OLD_DUE' ? 'old' : 'collect';
  const showPay = entryType !== 'OLD_DUE';
  const showCash = showPay && (payMode === '1' || payMode === '3');
  const showBank = showPay && (payMode === '2' || payMode === '3');
  const showPayType = showPay && (payMode === '2' || payMode === '3');
  const submitLabel = busy
    ? 'Saving…'
    : entryType === 'OLD_DUE'
      ? 'Save old due'
      : isCustomer ? 'Collect payment' : 'Pay due';

  return (
    <div className="crd-page crd-page-account">
      <div className="crd-head">
        <button
          className="crd-btn crd-btn-outline crd-back"
          type="button"
          onClick={() => navigate('/app/credit/customer-balance')}
        >
          <i className="fas fa-arrow-left" />
        </button>
        <div className="crd-who">
          <h2 className="crd-title">{account.name}</h2>
          <p>{isCustomer ? 'Customer' : 'Supplier'}{account.phone && account.phone !== '-' ? ` · ${account.phone}` : ''}</p>
        </div>
      </div>

      <div className="crd-kpi">
        <div className={`crd-kpi-card ${account.balance > 0 ? 'due' : ''}`}>
          <span>Due</span>
          <strong>{money(account.balance)}</strong>
        </div>
        <div className="crd-kpi-card">
          <span>{isCustomer ? 'Invoices' : 'Purchases'}</span>
          <strong>{account.count}</strong>
        </div>
      </div>

      <section className="crd-card" ref={formRef}>
        <div className="crd-card-h"><span><i className="fas fa-rupee-sign" /> Account entry</span></div>
        <div className="crd-fg">
          <label>Entry type</label>
          <div className="crd-chips">
            <button type="button" className={entryType === 'COLLECTION' ? 'on' : ''} disabled={!canCollect} onClick={() => onTypeChange('COLLECTION')}>
              {isCustomer ? 'Collect' : 'Pay due'}
            </button>
            <button type="button" className={entryType === 'OLD_DUE' ? 'on' : ''} onClick={() => onTypeChange('OLD_DUE')}>Old due</button>
          </div>
        </div>
        {!canCollect && (
          <p className="crd-hint">No due balance. You can add old due.</p>
        )}
        <div className="crd-fg">
          <label>{entryType === 'OLD_DUE' ? 'Old due amount' : 'Amount'}</label>
          <input
            className={`crd-inp crd-amt ${amountClass}`}
            inputMode="decimal"
            value={amount}
            onFocus={selectOnFocus}
            onMouseUp={keepSelectOnMouseUp}
            onChange={(e) => onAmount(e.target.value)}
          />
        </div>
        {showPay && (
          <div className="crd-fg">
            <label>Pay mode</label>
            <div className="crd-chips">
              <button type="button" className={payMode === '1' ? 'on' : ''} onClick={() => applyMode('1', parseFloat(amount) || 0)}>Cash</button>
              <button type="button" className={payMode === '2' ? 'on' : ''} onClick={() => applyMode('2', parseFloat(amount) || 0)}>Bank</button>
              <button type="button" className={payMode === '3' ? 'on' : ''} onClick={() => applyMode('3', parseFloat(amount) || 0)}>Mixed</button>
            </div>
          </div>
        )}
        {showPayType && (
          <div className="crd-fg">
            <label>Bank type</label>
            <select className="crd-inp" value={payType} onChange={(e) => setPayType(e.target.value)}>
              <option value="1">UPI</option>
              <option value="2">Debit Card</option>
              <option value="3">Credit Card</option>
              <option value="4">Net Banking</option>
              <option value="5">Wallet</option>
            </select>
          </div>
        )}
        <div className="crd-pay-grid">
          {showCash && (
            <div className="crd-fg">
              <label>Cash</label>
              <input
                className="crd-inp"
                inputMode="decimal"
                value={cashPaid}
                onFocus={selectOnFocus}
                onMouseUp={keepSelectOnMouseUp}
                onChange={(e) => {
                  const cash = parseFloat(e.target.value) || 0;
                  setCashPaid(e.target.value);
                  if (payMode === '3') setBankPaid(Math.max(0, (parseFloat(amount) || 0) - cash).toFixed(2));
                }}
              />
            </div>
          )}
          {showBank && (
            <div className="crd-fg">
              <label>Bank</label>
              <input
                className="crd-inp"
                inputMode="decimal"
                value={bankPaid}
                onFocus={selectOnFocus}
                onMouseUp={keepSelectOnMouseUp}
                onChange={(e) => {
                  const bank = parseFloat(e.target.value) || 0;
                  setBankPaid(e.target.value);
                  if (payMode === '3') setCashPaid(Math.max(0, (parseFloat(amount) || 0) - bank).toFixed(2));
                }}
              />
            </div>
          )}
        </div>
        <div className="crd-fg">
          <label>Notes</label>
          <input
            className="crd-inp"
            value={notes}
            placeholder={entryType === 'OLD_DUE' ? 'Opening balance' : 'Optional'}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {entryType === 'COLLECTION' && (
          <div className="crd-split">
            <div className="crd-split-h">Oldest due bill first</div>
            {billSplit.rows.length === 0 ? (
              <p className="crd-empty">No open bills.</p>
            ) : (
              billSplit.rows.map((row) => (
                <div key={row.bill.refId} className={`crd-split-row ${row.selected ? 'on' : ''}`}>
                  <div className="crd-split-top">
                    <b>{row.bill.docNo || 'Bill'}</b>
                    <span>{displayDate(row.bill.date)}</span>
                  </div>
                  {row.bill.notes ? <div className="crd-split-note">{row.bill.notes}</div> : null}
                  <div className="crd-split-grid">
                    <div><label>Bill total</label><span>{money(row.total)}</span></div>
                    <div><label>Bill balance</label><span>{money(row.original)}</span></div>
                    <div><label>Current balance</label><span className={row.currentBill > 0.005 ? 'due' : ''}>{money(row.currentBill)}</span></div>
                    <div><label>This payment</label><span>{money(row.apply)}</span></div>
                    <div><label>Final balance</label><span className={row.finalBalance > 0.005 ? 'due' : ''}>{money(row.finalBalance)}</span></div>
                  </div>
                </div>
              ))
            )}
            <div className={`crd-remain ${billSplit.finalBalance > 0.001 ? 'due' : ''}`}>
              <span>Final balance</span>
              <strong>{money(billSplit.finalBalance)}</strong>
            </div>
          </div>
        )}
        {formError && <p className="crd-hint err">{formError}</p>}
        <button className="crd-btn crd-btn-primary crd-submit" type="button" disabled={busy} onClick={submit}>
          {submitLabel}
        </button>
      </section>

      <section className="crd-card">
        <div className="crd-card-h"><span><i className="fas fa-list" /> Transactions</span></div>
        {account.timeline.length === 0 ? (
          <p className="crd-empty">No transactions found.</p>
        ) : (
          <div className="crd-tx-list">
            {account.timeline.filter((row) => (row.type || '').toUpperCase() !== 'ADVANCE').map((row, i) => {
              const { type, pending, hasPend, badge, label } = txMeta(row, isCustomer);
              return (
                <article key={`${type}-${i}-${row.date}-${row.time}`} className={`crd-tx ${hasPend || type === 'OLD_DUE' ? 'due' : ''}`}>
                  <div className="crd-tx-top">
                    <span className={`crd-badge ${badge}`}>{label}</span>
                    <b>{money(row.amount)}</b>
                  </div>
                  <div className="crd-tx-doc">
                    {[row.docNo, row.notes].filter((v) => v && v !== '—').join(' · ') || '—'}
                  </div>
                  <div className="crd-tx-grid">
                    <div><label>Paid</label><span>{money(row.paid)}</span></div>
                    <div>
                      <label>Pending</label>
                      <span className={hasPend || type === 'OLD_DUE' || pending > 0 ? 'due' : ''}>{money(row.pending)}</span>
                    </div>
                    <div><label>Date</label><span>{displayDate(row.date)}{row.time ? ` · ${row.time}` : ''}</span></div>
                    <div><label>{isCustomer ? 'Biller' : 'User'}</label><span>{row.userName || '—'}</span></div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="crd-bar">
        <div className="crd-bar-amt">
          <span>Due</span>
          <strong>{money(account.balance)}</strong>
        </div>
        <button className="crd-btn crd-btn-primary" type="button" disabled={busy} onClick={() => void submit()}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
};
