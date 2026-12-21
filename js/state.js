export const TEMPLATES = [
  { id: 'classic', name: 'Classic', accent: '#1f3a5f' },
  { id: 'modern', name: 'Modern', accent: '#4f46e5' },
  { id: 'minimal', name: 'Minimal', accent: '#111827' },
  { id: 'bold', name: 'Bold', accent: '#e11d48' },
  { id: 'corporate', name: 'Corporate', accent: '#0f766e' },
  { id: 'elegant', name: 'Elegant', accent: '#a07c3b' },
  { id: 'gradient', name: 'Gradient', accent: '#7c3aed' },
  { id: 'dark', name: 'Midnight', accent: '#22d3ee' },
  { id: 'mono', name: 'Mono', accent: '#16a34a' },
  { id: 'ribbon', name: 'Ribbon', accent: '#f97316' },
  { id: 'receipt', name: 'Receipt', accent: '#111827' },
  { id: 'pastel', name: 'Pastel', accent: '#ec4899' },
  { id: 'stripe', name: 'Stripe', accent: '#2563eb' },
];

const FALLBACK = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'CNY', 'INR', 'PKR', 'AED', 'SAR', 'SGD', 'HKD', 'SEK', 'NOK', 'DKK', 'ZAR', 'BRL', 'MXN', 'TRY', 'PLN'];
const POPULAR = ['USD', 'EUR', 'GBP', 'INR', 'PKR', 'AED', 'SAR', 'CAD', 'AUD', 'JPY', 'CNY', 'CHF'];
let all = FALLBACK;
try { all = Intl.supportedValuesOf('currency'); } catch {}
// Popular currencies first, then everything else alphabetically.
export const CURRENCIES = [...POPULAR, ...all.filter((c) => !POPULAR.includes(c))];
const names = (() => { try { return new Intl.DisplayNames(['en'], { type: 'currency' }); } catch { return null; } })();
export const currencyName = (c) => { try { return names?.of(c) || c; } catch { return c; } };

export const SWATCHES = ['#1f3a5f', '#4f46e5', '#0ea5e9', '#0f766e', '#16a34a', '#d97706', '#e11d48', '#9333ea', '#111827'];

const iso = (d) => d.toISOString().slice(0, 10);

export function blankInvoice(number = 'INV-0001') {
  const today = new Date();
  const due = new Date(today.getTime() + 14 * 864e5);
  return {
    template: 'modern',
    accent: '#4f46e5',
    currency: 'USD',
    lang: 'en',
    number,
    issueDate: iso(today),
    dueDate: iso(due),
    from: { name: '', email: '', phone: '', address: '', taxId: '' },
    to: { name: '', email: '', phone: '', address: '' },
    items: [{ desc: '', qty: 1, rate: 0, tax: 0 }],
    discountType: 'percent',
    discount: 0,
    shipping: 0,
    paid: 0,
    paymentInfo: '',
    signature: '',
    qrType: 'none',
    qrValue: '',
    notes: '',
    terms: 'Payment is due within 14 days of the invoice date.',
    logo: '',
  };
}

export function mergeInvoice(data) {
  const b = blankInvoice();
  return {
    ...b,
    ...data,
    from: { ...b.from, ...(data?.from || {}) },
    to: { ...b.to, ...(data?.to || {}) },
    items: Array.isArray(data?.items) && data.items.length ? data.items : b.items,
  };
}

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

export function calcTotals(inv) {
  const lines = inv.items.map((it) => num(it.qty) * num(it.rate));
  const subtotal = lines.reduce((a, b) => a + b, 0);
  let discount = inv.discountType === 'percent' ? subtotal * (Math.min(num(inv.discount), 100) / 100) : num(inv.discount);
  discount = Math.min(Math.max(discount, 0), subtotal);
  const ratio = subtotal > 0 ? (subtotal - discount) / subtotal : 1;
  const tax = inv.items.reduce((sum, it, i) => sum + lines[i] * ratio * (num(it.tax) / 100), 0);
  const shipping = Math.max(num(inv.shipping), 0);
  const total = subtotal - discount + tax + shipping;
  const paid = Math.min(Math.max(num(inv.paid), 0), total);
  return { lines, subtotal, discount, tax, shipping, total, paid, balance: total - paid };
}

export function money(value, currency, lang) {
  try {
    return new Intl.NumberFormat(lang && lang !== 'en' ? ({ ur: 'ur-PK', ar: 'ar' }[lang] || 'en') + '-u-nu-latn' : undefined, { style: 'currency', currency: currency || 'USD' }).format(value || 0);
  } catch {
    return (value || 0).toFixed(2) + ' ' + currency;
  }
}

export function nextNumber(last) {
  const m = /^(.*?)(\d+)$/.exec(last || '');
  if (!m) return 'INV-0001';
  return m[1] + String(parseInt(m[2], 10) + 1).padStart(m[2].length, '0');
}

export function fmtDate(s, lang) {
  if (!s) return '';
  const d = new Date(s + 'T00:00:00');
  return isNaN(d) ? s : d.toLocaleDateString(lang && lang !== 'en' ? ({ ur: 'ur-PK', ar: 'ar' }[lang] || 'en') + '-u-nu-latn' : undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
