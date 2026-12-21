import { calcTotals, money, fmtDate } from './state.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = (s) => esc(s).replace(/\n/g, '<br>');

function party(label, p, extra = '') {
  const lines = [p.name && `<strong>${esc(p.name)}</strong>`, p.address && br(p.address), p.email && esc(p.email), p.phone && esc(p.phone), extra].filter(Boolean);
  return `<div class="party"><div class="lbl">${label}</div><div class="party-body">${lines.join('<br>') || '<span class="ph">—</span>'}</div></div>`;
}

function meta(inv, t) {
  return `<dl class="meta">
    <div><dt>Invoice no.</dt><dd>${esc(inv.number)}</dd></div>
    <div><dt>Issued</dt><dd>${esc(fmtDate(inv.issueDate))}</dd></div>
    <div><dt>Due</dt><dd>${esc(fmtDate(inv.dueDate))}</dd></div>
  </dl>`;
}

function itemsTable(inv, t) {
  const rows = inv.items
    .map(
      (it, i) => `<tr>
      <td class="d">${br(it.desc) || '<span class="ph">Item</span>'}</td>
      <td class="n">${esc(it.qty)}</td>
      <td class="n">${money(parseFloat(it.rate) || 0, inv.currency)}</td>
      <td class="n">${parseFloat(it.tax) ? esc(it.tax) + '%' : '–'}</td>
      <td class="n a">${money(t.lines[i], inv.currency)}</td></tr>`
    )
    .join('');
  return `<table class="items"><thead><tr><th class="d">Description</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Tax</th><th class="n a">Amount</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function totals(inv, t) {
  const disc = t.discount > 0 ? `<div><span>Discount${inv.discountType === 'percent' ? ` (${esc(inv.discount)}%)` : ''}</span><span>−${money(t.discount, inv.currency)}</span></div>` : '';
  const tax = t.tax > 0 ? `<div><span>Tax</span><span>${money(t.tax, inv.currency)}</span></div>` : '';
  return `<div class="totals"><div><span>Subtotal</span><span>${money(t.subtotal, inv.currency)}</span></div>${disc}${tax}
    <div class="grand"><span>Total due</span><span>${money(t.total, inv.currency)}</span></div></div>`;
}

function footer(inv) {
  const parts = [];
  if (inv.notes) parts.push(`<div><div class="lbl">Notes</div><p>${br(inv.notes)}</p></div>`);
  if (inv.terms) parts.push(`<div><div class="lbl">Terms</div><p>${br(inv.terms)}</p></div>`);
  return parts.length ? `<div class="foot">${parts.join('')}</div>` : '';
}

const logo = (inv) => (inv.logo ? `<img class="logo" src="${esc(inv.logo)}" alt="">` : '');
const brand = (inv) => `<div class="brand">${logo(inv)}${inv.from.name ? `<span class="bname">${esc(inv.from.name)}</span>` : ''}</div>`;

function tint(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#f3f4f6';
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c * a + 255 * (1 - a));
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export function renderInvoice(inv, status) {
  const t = calcTotals(inv);
  const from = party('From', inv.from, inv.from.taxId ? `Tax ID: ${esc(inv.from.taxId)}` : '');
  const to = party('Bill to', inv.to);
  const stamp = status === 'paid' ? '<div class="stamp">PAID</div>' : '';
  const body = `${itemsTable(inv, t)}<div class="sumrow">${totals(inv, t)}</div>${footer(inv)}`;
  let inner;
  switch (inv.template) {
    case 'classic':
      inner = `<header class="hd"><div>${brand(inv)}</div><div class="ttl"><h1>INVOICE</h1>${meta(inv, t)}</div></header>
        <div class="parties">${from}${to}</div>${body}`;
      break;
    case 'modern':
      inner = `<header class="band"><div>${brand(inv)}</div><div class="ttl"><h1>Invoice</h1><div class="num">${esc(inv.number)}</div></div></header>
        <div class="pad"><div class="parties3">${from}${to}${meta(inv, t)}</div>${body}</div>`;
      break;
    case 'minimal':
      inner = `<header class="hd">${brand(inv)}<h1>Invoice</h1></header>
        <div class="parties3">${meta(inv, t)}${from}${to}</div>${body}`;
      break;
    case 'bold':
      inner = `<header class="hd"><h1>INVOICE</h1><div class="hr">${brand(inv)}<div class="num">#${esc(inv.number)}</div></div></header>
        <div class="parties3">${from}${to}${meta(inv, t)}</div>${body}`;
      break;
    case 'corporate':
      inner = `<aside class="side">${brand(inv)}${from}${meta(inv, t)}</aside>
        <main class="main"><h1>Invoice</h1>${to}${body}</main>`;
      break;
    default:
      inner = body;
  }
  return `<div class="paper tpl-${esc(inv.template)}" style="--accent:${esc(inv.accent)};--tint10:${tint(inv.accent, 0.1)};--tint8:${tint(inv.accent, 0.08)}">${stamp}${inner}</div>`;
}
