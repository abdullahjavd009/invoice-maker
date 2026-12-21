import { calcTotals, money, fmtDate } from './state.js';
import { tr, isRtl } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = (s) => esc(s).replace(/\n/g, '<br>');

function party(label, p, extra = '', rtl = false) {
  const lines = [p.name && `<strong>${esc(p.name)}</strong>`, p.address && br(p.address), p.email && esc(p.email), p.phone && esc(p.phone), extra].filter(Boolean);
  // In right-to-left invoices every line gets its own direction so "12 Market St" and "+92 300 1234567" keep their order.
  if (rtl) {
    const l = [p.name && `<strong>${esc(p.name)}</strong>`, p.address && br(p.address), p.email && `<bdi dir="ltr">${esc(p.email)}</bdi>`, p.phone && `<bdi dir="ltr">${esc(p.phone)}</bdi>`, extra].filter(Boolean);
    return `<div class="party"><div class="lbl">${label}</div><div class="party-body">${l.map((x) => `<div dir="auto">${x}</div>`).join('') || '<span class="ph">—</span>'}</div></div>`;
  }
  return `<div class="party"><div class="lbl">${label}</div><div class="party-body">${lines.join('<br>') || '<span class="ph">—</span>'}</div></div>`;
}

function meta(inv) {
  const L = tr(inv.lang);
  return `<dl class="meta">
    <div><dt>${L.invNo}</dt><dd>${esc(inv.number)}</dd></div>
    <div><dt>${L.issued}</dt><dd>${esc(fmtDate(inv.issueDate, inv.lang))}</dd></div>
    <div><dt>${L.due}</dt><dd>${esc(fmtDate(inv.dueDate, inv.lang))}</dd></div>
  </dl>`;
}

function itemsTable(inv, t) {
  const L = tr(inv.lang), m = (v) => money(v, inv.currency, inv.lang);
  const rows = inv.items
    .map(
      (it, i) => `<tr>
      <td class="d">${br(it.desc) || `<span class="ph">${L.item}</span>`}</td>
      <td class="n">${esc(it.qty)}</td>
      <td class="n">${m(parseFloat(it.rate) || 0)}</td>
      <td class="n">${parseFloat(it.tax) ? esc(it.tax) + '%' : '–'}</td>
      <td class="n a">${m(t.lines[i])}</td></tr>`
    )
    .join('');
  return `<table class="items"><thead><tr><th class="d">${L.description}</th><th class="n">${L.qty}</th><th class="n">${L.rate}</th><th class="n">${L.tax}</th><th class="n a">${L.amount}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function totals(inv, t) {
  const row = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  const L = tr(inv.lang), m = (v) => money(v, inv.currency, inv.lang);
  const rows = [row(L.subtotal, m(t.subtotal))];
  if (t.discount > 0) rows.push(row(`${L.discount}${inv.discountType === 'percent' ? ` (<bdi dir="ltr">${esc(inv.discount)}%</bdi>)` : ''}`, '−' + m(t.discount)));
  if (t.tax > 0) rows.push(row(L.tax, m(t.tax)));
  if (t.shipping > 0) rows.push(row(L.shipping, m(t.shipping)));
  if (t.paid > 0) rows.push(row(L.total, m(t.total)), row(L.paid, '−' + m(t.paid)));
  const grand = `<div class="grand"><span>${t.paid > 0 ? L.balanceDue : L.totalDue}</span><span>${m(t.paid > 0 ? t.balance : t.total)}</span></div>`;
  return `<div class="totals">${rows.join('')}${grand}</div>`;
}

const qrCache = {};
function qrPayload(inv, t) {
  const v = (inv.qrValue || '').trim();
  if (!v || inv.qrType === 'none') return '';
  const amt = (t.paid > 0 ? t.balance : t.total).toFixed(2);
  const e = encodeURIComponent;
  if (inv.qrType === 'upi') return `upi://pay?pa=${e(v)}&pn=${e(inv.from.name || '')}&am=${amt}&cu=${inv.currency}&tn=${e('Invoice ' + inv.number)}`;
  if (inv.qrType === 'paypal') return (/^https?:\/\//.test(v) ? v : `https://paypal.me/${v.replace(/^@/, '')}`).replace(/\/$/, '') + `/${amt}${inv.currency}`;
  return v;
}
function qrBlock(inv, t) {
  const text = qrPayload(inv, t);
  if (!text || typeof window.qrcode !== 'function') return '<div></div>';
  try {
    if (!qrCache[text]) { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); qrCache[text] = q.createDataURL(5, 0); }
    const L = tr(inv.lang);
    const label = inv.qrType === 'upi' ? `${L.scan} (UPI)` : inv.qrType === 'paypal' ? `${L.scan} (PayPal)` : L.scan;
    return `<div class="qrbox"><img src="${qrCache[text]}" alt="Payment QR code"><small>${label}</small></div>`;
  } catch { return '<div></div>'; }
}

function footer(inv, t) {
  const L = tr(inv.lang);
  const parts = [];
  if (inv.paymentInfo) parts.push(`<div><div class="lbl">${L.paymentDetails}</div><p dir="auto">${br(inv.paymentInfo)}</p></div>`);
  if (inv.notes) parts.push(`<div><div class="lbl">${L.notes}</div><p dir="auto">${br(inv.notes)}</p></div>`);
  if (inv.terms) parts.push(`<div><div class="lbl">${L.terms}</div><p dir="auto">${br(inv.terms)}</p></div>`);
  const sig = inv.signature ? `<div class="sig"><span>${esc(inv.signature)}</span><small>${L.signature}</small></div>` : '';
  const qr = qrBlock(inv, t);
  const end = sig || qr !== '<div></div>' ? `<div class="endrow">${qr}${sig}</div>` : '';
  return (parts.length ? `<div class="foot">${parts.join('')}</div>` : '') + end;
}

const logo = (inv) => (inv.logo ? `<img class="logo" src="${esc(inv.logo)}" alt="">` : '');
const brand = (inv) => `<div class="brand">${logo(inv)}${inv.from.name ? `<span class="bname">${esc(inv.from.name)}</span>` : ''}</div>`;

function mix(hex, a, base) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#f3f4f6';
  const n = parseInt(m[1], 16);
  const f = (c) => Math.round(c * a + base * (1 - a));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function renderInvoice(inv, status) {
  const t = calcTotals(inv);
  const L = tr(inv.lang), en = !inv.lang || inv.lang === 'en';
  const H = (caps) => (en ? (caps ? 'INVOICE' : 'Invoice') : L.invoice);
  const rt = isRtl(inv.lang);
  const from = party(L.from, inv.from, inv.from.taxId ? `${L.taxId}: <bdi dir="ltr">${esc(inv.from.taxId)}</bdi>` : '', rt);
  const to = party(L.billTo, inv.to, '', rt);
  const stamp = status === 'paid' ? `<div class="stamp">${L.stamp}</div>` : '';
  const body = `${itemsTable(inv, t)}<div class="sumrow">${totals(inv, t)}</div>${footer(inv, t)}`;
  let inner;
  switch (inv.template) {
    case 'classic':
    case 'stripe':
      inner = `<header class="hd"><div>${brand(inv)}</div><div class="ttl"><h1>${H(1)}</h1>${meta(inv)}</div></header>
        <div class="parties">${from}${to}</div>${body}`;
      break;
    case 'modern':
    case 'gradient':
    case 'pastel':
    case 'ribbon':
      inner = `<header class="band"><div>${brand(inv)}</div><div class="ttl"><h1>${H()}</h1><div class="num">${esc(inv.number)}</div></div></header>
        <div class="pad"><div class="parties3">${from}${to}${meta(inv)}</div>${body}</div>`;
      break;
    case 'minimal':
    case 'mono':
    case 'receipt':
      inner = `<header class="hd">${brand(inv)}<h1>${H()}</h1></header>
        <div class="parties3">${meta(inv)}${from}${to}</div>${body}`;
      break;
    case 'bold':
    case 'dark':
      inner = `<header class="hd"><h1>${H(1)}</h1><div class="hr">${brand(inv)}<div class="num">#${esc(inv.number)}</div></div></header>
        <div class="parties3">${from}${to}${meta(inv)}</div>${body}`;
      break;
    case 'corporate':
      inner = `<aside class="side">${brand(inv)}${from}${meta(inv)}</aside>
        <main class="main"><h1>${H()}</h1>${to}${body}</main>`;
      break;
    case 'elegant':
      inner = `<header class="hd">${brand(inv)}<div class="rule"><i></i><h1>${H()}</h1><i></i></div></header>
        <div class="metarow">${meta(inv)}</div><div class="parties">${from}${to}</div>${body}`;
      break;
    default:
      inner = body;
  }
  const a = inv.accent;
  const vars = `--accent:${esc(a)};--tint10:${mix(a, 0.1, 255)};--tint8:${mix(a, 0.08, 255)};--tint20:${mix(a, 0.2, 255)};--deep:${mix(a, 0.6, 0)}`;
  const rtl = isRtl(inv.lang) ? ` dir="rtl" lang="${esc(inv.lang)}"` : '';
  return `<div class="paper tpl-${esc(inv.template)}"${rtl} style="${vars}">${stamp}${inner}</div>`;
}
