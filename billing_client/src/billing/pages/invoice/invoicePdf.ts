import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { toast } from 'react-toastify';
import { invoiceApi, invoiceData } from '../../../api/invoice/invoice-api-service';
import jcb from '../../../assets/images/jcb.png';
import { chargeUnitOf, meterUnitsOf, shortTime, unitSuffix } from './invoiceShared';

export type InvoicePrint = {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  vehicleTypeName?: string;
  chargeUnit?: string;
  chargeRate?: number;
  startTime?: string;
  endTime?: string;
  startMeter?: number;
  endMeter?: number;
  totalMinutes?: number;
  vehicleCharge?: number;
  operatorCharge?: number;
  totalCharge?: number;
  paid?: number;
  balance?: number;
  paymentMode?: string;
  companyName?: string;
  companyAddress?: string;
  companyGstin?: string;
};

const hasVal = (v?: string) => !!v && v.trim() !== '' && v.trim() !== '-';
const safeFile = (v: string) => v.replace(/[^\w.-]+/g, '_');
const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n: number) => `Rs. ${(Number(n) || 0).toFixed(2)}`;

const fmtDate = (v?: string) => {
  const s = String(v || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s || '—';
};

const durationLabel = (mins: number) => {
  if (mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} hr`);
  if (m) parts.push(`${m} min`);
  return parts.join(' ') || '—';
};

const rateText = (data: InvoicePrint) => {
  const rate = Number(data.chargeRate) || 0;
  if (rate <= 0) return '';
  return `${money(rate)} / ${unitSuffix(data.chargeUnit)}`;
};

const phonesFrom = (address?: string) =>
  Array.from(new Set((address || '').match(/\b\d{10}\b/g) || []));

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
};

const field = (ta: string, en: string, value: string, kind = '') => `
  <div class="kmp-row${kind ? ` ${kind}` : ''}">
    <div class="kmp-lab">
      <b>${ta}</b>
      <span>${en}</span>
    </div>
    <div class="kmp-val">${esc(value)}</div>
  </div>
`;

const buildBillHtml = (data: InvoicePrint) => {
  const customer = hasVal(data.customerName) ? String(data.customerName).trim() : 'Walk-in';
  const phone = hasVal(data.customerPhone) ? String(data.customerPhone).trim() : '';
  const customerAddr = hasVal(data.customerAddress) ? String(data.customerAddress).trim() : '';
  const company = data.companyName || 'KMP Earth Movers';
  const addr = (data.companyAddress || '').replace(/\r/g, '').trim();
  const gstin = hasVal(data.companyGstin) ? String(data.companyGstin).trim() : '';
  const cells = phonesFrom(addr);
  const addrShow = addr.replace(/\b\d{10}\b/g, '').replace(/[|,;]+\s*$/g, '').replace(/\n{2,}/g, '\n').trim();
  const start = shortTime(data.startTime) || '—';
  const end = shortTime(data.endTime) || '—';
  const mins = Number(data.totalMinutes) || 0;
  const duration = durationLabel(mins);
  const isMeter = chargeUnitOf(data.chargeUnit) === 'METER';
  const startM = Number(data.startMeter) || 0;
  const endM = Number(data.endMeter) || 0;
  const meters = meterUnitsOf(startM, endM);
  const vehicle = data.vehicleTypeName || '—';
  const rate = rateText(data);
  const vehicleAmt = Number(data.vehicleCharge) || 0;
  const operatorAmt = Number(data.operatorCharge) || 0;
  const total = Number(data.totalCharge) || 0;
  const paid = Number(data.paid) || 0;
  const due = Number(data.balance) || 0;

  return `
    <div class="kmp-bill">
      <div class="kmp-frame">
        <div class="kmp-head">
          <div class="kmp-logo-wrap"><img class="kmp-logo" src="${jcb}" alt="" /></div>
          <div class="kmp-co">
            <div class="kmp-kicker">HIRE BILL · வாடகை பில்</div>
            <div class="kmp-name">${esc(company)}</div>
            ${addrShow ? `<div class="kmp-addr">${esc(addrShow).replace(/\n/g, '<br/>')}</div>` : ''}
            ${gstin ? `<div class="kmp-gst">GSTIN: ${esc(gstin)}</div>` : ''}
          </div>
          ${cells.length ? `<div class="kmp-cell"><div class="kmp-cell-h">Cell</div>${cells.map((p) => `<div>${esc(p)}</div>`).join('')}</div>` : ''}
        </div>

        <div class="kmp-body">
          <div class="kmp-meta">
            <div class="kmp-pill">
              <span>Bill No.</span>
              <b>${esc(data.invoiceNo || '—')}</b>
            </div>
            <div class="kmp-date">
              <span>தேதி / Date</span>
              <b>${esc(fmtDate(data.invoiceDate))}</b>
            </div>
          </div>

          <div class="kmp-party">
            <div class="kmp-party-top">
              <div class="kmp-ms"><span>M/s</span> <b>${esc(customer)}</b></div>
              <div class="kmp-ph"><span>Ph</span> <b>${esc(phone || '—')}</b></div>
            </div>
            <div class="kmp-cust-addr">
              <span>முகவரி / Address</span>
              <b>${customerAddr ? esc(customerAddr).replace(/\n/g, '<br/>') : '—'}</b>
            </div>
          </div>

          <div class="kmp-veh">
            <span>வாகன வகை / Vehicle</span>
            <b>${esc(vehicle)}${rate ? ` · ${esc(rate)}` : ''}</b>
          </div>

          <div class="kmp-fields">
            ${isMeter ? field('தொடக்க மீட்டர்', 'Starting Meter', String(startM)) : field('வேலை ஆரம்ப நேரம்', 'Start Time', start)}
            ${isMeter ? field('முடிவு மீட்டர்', 'End Meter', String(endM)) : field('வேலை முடிந்த நேரம்', 'End Time', end)}
            ${isMeter ? field('மொத்த மீட்டர்', 'Total Meter', String(meters)) : field('மொத்த நேரம்', 'Total Time', duration)}
            ${field('தொகை', 'Hire Amount', money(vehicleAmt))}
            ${field('ஆபரேட்டர் படி', 'Operator Charge', money(operatorAmt))}
            ${field('மொத்த தொகை', 'Total Amount', money(total), 'kmp-total')}
            ${field('பெற்ற தொகை', 'Paid', money(paid))}
            ${field('நிலுவை', 'Balance / Due', money(due), due > 0.001 ? 'kmp-due' : '')}
          </div>

          <div class="kmp-sign">
            <div>
              <em></em>
              <span>Party Signature</span>
            </div>
            <div>
              <em></em>
              <span>Proprietor / Operator</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
};

const BILL_CSS = `
  .kmp-host { position: fixed; left: -2000px; top: 0; width: 580px; background: #fff; pointer-events: none; }
  .kmp-bill {
    width: 580px;
    background: #14324d;
    padding: 8px;
    color: #1a2332;
    font-family: "Nirmala UI", "Noto Sans Tamil", "Latha", "Noto Sans", Arial, sans-serif;
    box-sizing: border-box;
  }
  .kmp-bill * { box-sizing: border-box; }
  .kmp-frame {
    background: #fffdf8;
    border: 2px solid #d4a017;
    overflow: hidden;
  }
  .kmp-head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 14px 12px;
    background: #14324d;
    color: #fffdf8;
  }
  .kmp-logo-wrap {
    width: 104px;
    height: 78px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    padding: 0;
  }
  .kmp-logo { width: 104px; height: 78px; object-fit: contain; }
  .kmp-co { flex: 1; min-width: 0; text-align: center; }
  .kmp-kicker {
    display: inline-block;
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 1.4px;
    color: #d4a017;
    margin-bottom: 4px;
  }
  .kmp-name {
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.4px;
    line-height: 1.15;
    text-transform: uppercase;
    color: #fff;
  }
  .kmp-addr { font-size: 11px; line-height: 1.4; margin-top: 5px; color: #d7e3ee; }
  .kmp-gst { font-size: 11px; font-weight: 800; margin-top: 3px; color: #f3d27a; }
  .kmp-cell {
    width: 98px;
    flex-shrink: 0;
    text-align: center;
    font-size: 11px;
    font-weight: 800;
    line-height: 1.4;
    background: rgba(255,255,255,0.1);
    border: 1px solid rgba(212,160,23,0.55);
    border-radius: 8px;
    padding: 8px 6px;
    color: #fffdf8;
  }
  .kmp-cell-h {
    font-size: 9px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #d4a017;
    margin-bottom: 3px;
  }
  .kmp-body { padding: 12px 12px 8px; }
  .kmp-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
  }
  .kmp-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    background: #14324d;
    color: #fff;
    border-radius: 999px;
    padding: 7px 14px;
  }
  .kmp-pill span, .kmp-date span {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.8;
  }
  .kmp-pill b { font-size: 16px; letter-spacing: 0.4px; color: #f3d27a; }
  .kmp-date { text-align: right; }
  .kmp-date span { display: block; color: #6b7280; }
  .kmp-date b { display: block; font-size: 16px; color: #14324d; margin-top: 2px; }
  .kmp-party {
    padding: 10px 12px;
    background: #f4efe4;
    border-left: 5px solid #e2571b;
    border-radius: 0 10px 10px 0;
    margin-bottom: 10px;
  }
  .kmp-party-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  .kmp-ms { flex: 1; font-size: 14px; min-width: 0; }
  .kmp-ms span, .kmp-ph span, .kmp-cust-addr span { font-weight: 800; margin-right: 8px; color: #e2571b; }
  .kmp-ms b { font-size: 17px; color: #14324d; }
  .kmp-cust-addr { margin-top: 8px; }
  .kmp-cust-addr span { display: block; font-size: 10px; letter-spacing: 0.04em; text-transform: uppercase; margin: 0 0 3px; }
  .kmp-cust-addr b { display: block; font-size: 13px; font-weight: 700; line-height: 1.4; white-space: pre-wrap; color: #14324d; }
  .kmp-ph { font-size: 13px; white-space: nowrap; padding-top: 2px; }
  .kmp-ph b { color: #14324d; }
  .kmp-veh {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 9px 12px;
    margin-bottom: 8px;
    background: #14324d;
    color: #fffdf8;
    border-radius: 10px;
    font-size: 13px;
  }
  .kmp-veh span { font-weight: 700; color: #f3d27a; }
  .kmp-veh b { font-size: 14px; }
  .kmp-fields {
    border: 1px solid #eadfcb;
    border-radius: 10px;
    overflow: hidden;
  }
  .kmp-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 40px;
    padding: 7px 12px;
    border-bottom: 1px solid #eadfcb;
    background: #fff;
  }
  .kmp-row:nth-child(even) { background: #faf6ee; }
  .kmp-lab b { display: block; font-size: 14px; color: #14324d; }
  .kmp-lab span { display: block; font-size: 10px; font-weight: 800; color: #8a8070; letter-spacing: 0.03em; }
  .kmp-val { font-size: 16px; font-weight: 800; text-align: right; min-width: 120px; color: #14324d; }
  .kmp-total { background: #14324d !important; color: #fff; }
  .kmp-total .kmp-lab b, .kmp-total .kmp-val { color: #fff; }
  .kmp-total .kmp-lab span { color: #f3d27a; }
  .kmp-total .kmp-val { font-size: 19px; color: #f3d27a; }
  .kmp-due { background: #fff1e8 !important; }
  .kmp-due .kmp-val { color: #c2410c; }
  .kmp-sign {
    display: flex;
    justify-content: space-between;
    gap: 28px;
    padding: 26px 8px 8px;
  }
  .kmp-sign > div { flex: 1; text-align: center; }
  .kmp-sign em {
    display: block;
    height: 34px;
    border-bottom: 1px dashed #9aa7b5;
    margin-bottom: 6px;
  }
  .kmp-sign span { font-size: 11px; font-weight: 800; color: #5b6775; letter-spacing: 0.03em; }
`;

const mountBill = (data: InvoicePrint) => {
  const host = document.createElement('div');
  host.className = 'kmp-host';
  const style = document.createElement('style');
  style.textContent = BILL_CSS;
  host.appendChild(style);
  const wrap = document.createElement('div');
  wrap.innerHTML = buildBillHtml(data);
  host.appendChild(wrap);
  document.body.appendChild(host);
  return host;
};

const buildInvoicePdf = async (id: number) => {
  const data = invoiceData<InvoicePrint>(await invoiceApi.print(id));
  const host = mountBill(data);
  const bill = host.querySelector('.kmp-bill') as HTMLElement;
  try {
    await Promise.all(
      Array.from(bill.querySelectorAll('img')).map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              }),
      ),
    );
    const canvas = await html2canvas(bill, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
    const pdf = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 6;
    const imgW = pageW - margin * 2;
    const imgH = (canvas.height * imgW) / canvas.width;
    const h = Math.min(imgH, pageH - margin * 2);
    const w = (canvas.width * h) / canvas.height;
    const x = (pageW - w) / 2;
    pdf.addImage(canvas.toDataURL('image/png', 1), 'PNG', x, margin, w, h);
    const filename = `Bill_${safeFile(data.invoiceNo || String(id))}.pdf`;
    return { data, filename, blob: pdf.output('blob') as Blob };
  } finally {
    host.remove();
  }
};

export const downloadInvoicePdf = async (id: number) => {
  const { blob, filename } = await buildInvoicePdf(id);
  downloadBlob(blob, filename);
};

const waText = (data: InvoicePrint) => {
  const shop = data.companyName || 'KMP Earth Movers';
  const customer = hasVal(data.customerName) ? String(data.customerName).trim() : 'Customer';
  const isMeter = chargeUnitOf(data.chargeUnit) === 'METER';
  const job = isMeter
    ? `Meter: ${Number(data.startMeter) || 0} - ${Number(data.endMeter) || 0} (${meterUnitsOf(data.startMeter, data.endMeter)})`
    : `Time: ${shortTime(data.startTime) || '—'} - ${shortTime(data.endTime) || '—'} (${durationLabel(Number(data.totalMinutes) || 0)})`;
  const rate = rateText(data);
  const due = Number(data.balance) || 0;
  return [
    `*${shop}*`,
    `Dear ${customer},`,
    `*Hire Bill #${data.invoiceNo || ''}*`,
    `Date: ${fmtDate(data.invoiceDate)}`,
    `Vehicle: ${data.vehicleTypeName || '—'}${rate ? ` · ${rate}` : ''}`,
    job,
    `Hire amount: ${money(Number(data.vehicleCharge) || 0)}`,
    `Operator: ${money(Number(data.operatorCharge) || 0)}`,
    `*Total: ${money(Number(data.totalCharge) || 0)}*`,
    `Paid: ${money(Number(data.paid) || 0)}`,
    due > 0.001 ? `*Due: ${money(due)}*` : '',
    'PDF downloaded. Please attach the bill PDF in WhatsApp.',
    'Thank you.',
  ].filter(Boolean).join('\n');
};

export const shareInvoiceWhatsApp = async (id: number) => {
  const { data, blob, filename } = await buildInvoicePdf(id);
  downloadBlob(blob, filename);
  const text = waText(data);
  const file = new File([blob], filename, { type: 'application/pdf' });
  const canFileShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] });
  if (canFileShare) {
    try {
      await navigator.share({ files: [file], title: `Bill ${data.invoiceNo || id}`, text });
      return;
    } catch (err: any) {
      if (String(err?.name || '') === 'AbortError') return;
    }
  }
  const digits = (data.customerPhone || '').replace(/\D/g, '');
  if (digits.length < 10) {
    toast.success('PDF downloaded. Add customer phone to share on WhatsApp.');
    return;
  }
  const waPhone = digits.length === 10 ? `91${digits}` : digits;
  window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`, '_blank');
  toast.success('PDF downloaded. Attach it in WhatsApp.');
};
