import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  dashboardApi,
  dashboardData,
  dashboardError,
  type DashboardData,
} from '../../../api/dashboard/dashboard-api-service';
import { routerPathNames } from '../../../routes/routerPathNames';
import { rupee } from '../invoice/invoiceShared';
import './Dashboard.css';

type Period = 'today' | '7d' | 'month' | 'year';

const iso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const rangeFor = (period: Period) => {
  const to = new Date();
  const from = new Date();
  if (period === 'today') {
    /* same day */
  } else if (period === '7d') {
    from.setDate(from.getDate() - 6);
  } else if (period === 'month') {
    from.setDate(1);
  } else {
    from.setMonth(0, 1);
  }
  return { from: iso(from), to: iso(to) };
};

const prettyDate = (v?: string) => {
  const s = String(v || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s || '—';
};

const moneyShort = (n: number) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (Math.abs(v) >= 1000) return `₹${(v / 1000).toFixed(1)}k`;
  return rupee(v);
};

const Delta: React.FC<{ value: number; invert?: boolean }> = ({ value, invert }) => {
  const n = Number(value) || 0;
  const up = n > 0.05;
  const down = n < -0.05;
  const cls = up ? (invert ? 'up bad' : 'up') : down ? (invert ? 'down good' : 'down') : 'flat';
  const sign = n > 0 ? '+' : '';
  return <em className={`dash-delta ${cls}`}>{sign}{n.toFixed(0)}%</em>;
};

const Mix: React.FC<{ rows: { name: string; count: number; amount: number }[]; kind?: 'exp' }> = ({ rows, kind }) => {
  const max = Math.max(...rows.map((r) => Number(r.amount) || 0), 1);
  if (!rows.length) return <p className="dash-empty">No data in this period.</p>;
  return (
    <div className="dash-bars">
      {rows.map((r) => (
        <div key={r.name} className="dash-bar-row">
          <div className="dash-bar-meta">
            <span>{r.name} <em>· {r.count}</em></span>
            <b>{rupee(Number(r.amount) || 0)}</b>
          </div>
          <div className="dash-bar-track">
            <div
              className={`dash-bar-fill ${kind === 'exp' ? 'exp' : ''}`}
              style={{ width: `${Math.max(6, ((Number(r.amount) || 0) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('month');
  const [busy, setBusy] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const range = useMemo(() => rangeFor(period), [period]);

  useEffect(() => {
    let live = true;
    setBusy(true);
    dashboardApi.summary(range.from, range.to)
      .then((res) => {
        if (!live) return;
        setData(dashboardData<DashboardData>(res));
      })
      .catch((err) => {
        if (!live) return;
        toast.error(dashboardError(err, 'Could not load dashboard'));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [range.from, range.to]);

  const inv = data?.invoice;
  const exp = data?.expense;
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="dash-page">
      <div className="dash-hero">
        <div>
          <p className="dash-kicker">Operations</p>
          <h2>Dashboard</h2>
          <p>{todayLabel}</p>
        </div>
        <div className="dash-periods">
          {([
            ['today', 'Today'],
            ['7d', '7 days'],
            ['month', 'Month'],
            ['year', 'Year'],
          ] as [Period, string][]).map(([id, label]) => (
            <button key={id} type="button" className={period === id ? 'on' : ''} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {busy && !data ? <p className="dash-busy">Loading dashboard…</p> : null}

      {data && inv && exp ? (
        <>
          <div className="dash-kpis">
            <button className="dash-kpi hire" type="button" onClick={() => navigate(routerPathNames.invoiceList)}>
              <div className="top">
                <i className="fas fa-file-invoice-dollar ico" />
                <Delta value={inv.delta} />
              </div>
              <p className="lbl">Invoice hire</p>
              <p className="val">{rupee(inv.total)}</p>
              <p className="sub">{inv.count} bills · {inv.hours} hrs</p>
            </button>
            <button className="dash-kpi exp" type="button" onClick={() => navigate(routerPathNames.expense.report)}>
              <div className="top">
                <i className="fas fa-receipt ico" />
                <Delta value={exp.delta} invert />
              </div>
              <p className="lbl">Expense</p>
              <p className="val">{rupee(exp.total)}</p>
              <p className="sub">{exp.count} entries</p>
            </button>
            <button className="dash-kpi profit" type="button" onClick={() => navigate(routerPathNames.invoiceList)}>
              <div className="top">
                <i className="fas fa-chart-line ico" />
                <Delta value={data.profitDelta} />
              </div>
              <p className="lbl">Net</p>
              <p className="val">{rupee(data.profit)}</p>
              <p className="sub">Hire − expense</p>
            </button>
            <button className="dash-kpi due" type="button" onClick={() => navigate(routerPathNames.credit.customerBalance)}>
              <div className="top">
                <i className="fas fa-wallet ico" />
              </div>
              <p className="lbl">Invoice due</p>
              <p className="val">{rupee(inv.due)}</p>
              <p className="sub">Collected {rupee(inv.paid)}</p>
            </button>
          </div>

          <div className="dash-mini">
            <div><span>Hire amount</span><strong>{rupee(inv.hire)}</strong></div>
            <div><span>Operator</span><strong>{rupee(inv.operator)}</strong></div>
            <div><span>Cash</span><strong>{rupee(inv.cash)}</strong></div>
            <div><span>Bank / UPI</span><strong>{rupee(inv.bank)}</strong></div>
          </div>

          <section className="dash-card">
            <div className="dash-card-h">
              <span><i className="fas fa-chart-area" /> Hire vs expense</span>
              <em style={{ fontStyle: 'normal', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                {prettyDate(data.from)} – {prettyDate(data.to)}
              </em>
            </div>
            {data.trend.every((d) => !d.invoice && !d.expense) ? (
              <p className="dash-empty">No invoice or expense in this period.</p>
            ) : (
              <div className="dash-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="invFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0F4C81" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#0F4C81" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="expFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#c2410c" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#c2410c" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700 }} interval="preserveStartEnd" />
                    <YAxis tickFormatter={moneyShort} tick={{ fontSize: 11 }} width={52} />
                    <Tooltip
                      formatter={(v: any, name: any) => [rupee(Number(v) || 0), name === 'invoice' ? 'Invoice' : name === 'expense' ? 'Expense' : 'Paid']}
                    />
                    <Area type="monotone" dataKey="invoice" stroke="#0F4C81" strokeWidth={2.4} fill="url(#invFill)" />
                    <Area type="monotone" dataKey="expense" stroke="#c2410c" strokeWidth={2.4} fill="url(#expFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="dash-legend">
              <span><i className="inv" /> Invoice hire</span>
              <span><i className="exp" /> Expense</span>
            </div>
          </section>

          <div className="dash-split">
            <section className="dash-card">
              <div className="dash-card-h"><span><i className="fas fa-truck-pickup" /> Vehicle mix</span></div>
              <Mix rows={data.vehicles || []} />
            </section>
            <section className="dash-card">
              <div className="dash-card-h"><span><i className="fas fa-tags" /> Expense mix</span></div>
              <Mix rows={data.expenseTypes || []} kind="exp" />
            </section>
          </div>

          <section className="dash-card">
            <div className="dash-card-h">
              <span><i className="fas fa-exclamation-circle" /> Outstanding dues</span>
              <button className="dash-link" type="button" onClick={() => navigate(routerPathNames.credit.customerBalance)}>View all</button>
            </div>
            {!data.dues.length ? (
              <p className="dash-empty">No customer dues.</p>
            ) : (
              <div className="dash-list">
                {data.dues.map((c) => (
                  <button
                    key={c.id}
                    className="dash-row"
                    type="button"
                    onClick={() => navigate(`${routerPathNames.credit.customerBalance}?id=${c.id}`)}
                  >
                    <div className="meta">
                      <strong>{c.name}</strong>
                      <span>{c.phone && c.phone !== '-' ? c.phone : 'No phone'}</span>
                    </div>
                    <b className="due">{rupee(c.due)}</b>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="dash-split">
            <section className="dash-card">
              <div className="dash-card-h">
                <span><i className="fas fa-file-invoice" /> Recent invoices</span>
                <button className="dash-link" type="button" onClick={() => navigate(routerPathNames.invoiceList)}>List</button>
              </div>
              {!data.recentInvoices.length ? (
                <p className="dash-empty">No invoices in this period.</p>
              ) : (
                <div className="dash-list">
                  {data.recentInvoices.map((r) => (
                    <button
                      key={r.id}
                      className="dash-row"
                      type="button"
                      onClick={() => navigate(`${routerPathNames.createInvoice}?edit=${r.id}`)}
                    >
                      <div className="meta">
                        <strong>{r.invoiceNo} · {r.customerName || 'Walk-in'}</strong>
                        <span>{prettyDate(r.invoiceDate)} · {r.vehicleTypeName || '—'}</span>
                      </div>
                      <b className={Number(r.balance) > 0.001 ? 'due' : undefined}>{rupee(r.totalCharge)}</b>
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section className="dash-card">
              <div className="dash-card-h">
                <span><i className="fas fa-money-bill-wave" /> Recent expenses</span>
                <button className="dash-link" type="button" onClick={() => navigate(routerPathNames.expense.report)}>Report</button>
              </div>
              {!data.recentExpenses.length ? (
                <p className="dash-empty">No expenses in this period.</p>
              ) : (
                <div className="dash-list">
                  {data.recentExpenses.map((r) => (
                    <div key={r.id} className="dash-row" style={{ cursor: 'default' }}>
                      <div className="meta">
                        <strong>{r.typeName || 'Expense'}</strong>
                        <span>{prettyDate(r.dateTime)} · {r.content || '—'}</span>
                      </div>
                      <b>{rupee(r.amount)}</b>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
};

export default DashboardPage;
