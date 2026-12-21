import { renderInvoice } from './templates.js';
import { calcTotals, money, fmtDate } from './state.js';

const safeName = (inv, ext) => `${(inv.number || 'invoice').replace(/[^\w.-]+/g, '_')}.${ext}`;

function offscreen(inv, status) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:794px;z-index:-1;background:#fff';
  host.innerHTML = renderInvoice(inv, status);
  document.body.appendChild(host);
  return host;
}

export async function makePdf(inv, status) {
  const host = offscreen(inv, status);
  try {
    return await window.html2pdf().set({
      margin: 0, image: { type: 'jpeg', quality: 0.97 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] },
    }).from(host.firstElementChild).outputPdf('blob');
  } finally { host.remove(); }
}

export async function makeImage(inv, status, type = 'image/png') {
  const host = offscreen(inv, status);
  try {
    const canvas = await window.html2pdf().set({ html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794 } })
      .from(host.firstElementChild).toCanvas().get('canvas');
    return await new Promise((res) => canvas.toBlob(res, type, 0.95));
  } finally { host.remove(); }
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const fileName = safeName;

/* ---- shareable link: the invoice is compressed into the URL fragment, nothing is uploaded ---- */
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeInvoice(inv, status) {
  const pack = async (obj) => b64u(await pipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('deflate-raw')));
  let enc = await pack({ inv, status });
  if (enc.length > 7000) enc = await pack({ inv: { ...inv, logo: '' }, status });
  return enc;
}

export async function decodeInvoice(enc) {
  const bytes = await pipe(unb64u(enc), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function shareLink(inv, status) {
  return `${location.origin}${location.pathname}#/v/${await encodeInvoice(inv, status)}`;
}

export function summaryText(inv, link) {
  const t = calcTotals(inv);
  const due = t.paid > 0 ? t.balance : t.total;
  const lines = [
    `Invoice ${inv.number}${inv.from.name ? ' from ' + inv.from.name : ''}`,
    `Amount due: ${money(due, inv.currency)}`,
    inv.dueDate ? `Due date: ${fmtDate(inv.dueDate)}` : '',
    link ? `View & download: ${link}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

export function targets(inv, link) {
  const text = summaryText(inv, link);
  const subject = `Invoice ${inv.number}${inv.from.name ? ' from ' + inv.from.name : ''}`;
  const e = encodeURIComponent;
  const phone = (inv.to.phone || '').replace(/\D/g, '');
  return {
    whatsapp: `https://wa.me/${phone}?text=${e(text)}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${e(inv.to.email || '')}&su=${e(subject)}&body=${e(text)}`,
    mailto: `mailto:${e(inv.to.email || '')}?subject=${e(subject)}&body=${e(text)}`,
    telegram: `https://t.me/share/url?url=${e(link)}&text=${e(subject)}`,
    sms: `sms:${phone}?&body=${e(text)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${e(link)}`,
    x: `https://twitter.com/intent/tweet?text=${e(subject)}&url=${e(link)}`,
  };
}
