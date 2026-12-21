import { TEMPLATES, CURRENCIES, currencyName, SWATCHES, blankInvoice, mergeInvoice, calcTotals, money, nextNumber, fmtDate } from './state.js';
import { renderInvoice } from './templates.js';
import * as api from './api.js';
import { GOOGLE_ENABLED } from './config.js';
import * as share from './share.js';
import { tr, DEFAULT_TERMS } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DRAFT_KEY = 'invoicekit-draft';

let inv = loadLocalDraft();
let currentId = null;
let status = 'draft';
let session = null;
let invoices = [];

function loadLocalDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) return mergeInvoice(JSON.parse(raw));
  } catch {}
  return blankInvoice();
}
const persistLocal = () => { if (!currentId) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(inv)); } catch {} } };

/* ---------- helpers ---------- */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setPath(o, p, v) {
  const ks = p.split('.');
  const last = ks.pop();
  ks.reduce((a, k) => a[k], o)[last] = v;
}

/* ---------- modal ---------- */
function openModal(html, onMount) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="overlay"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const close = () => (root.innerHTML = '');
  root.querySelector('.overlay').addEventListener('mousedown', (e) => { if (e.target.classList.contains('overlay')) close(); });
  onMount?.(root.querySelector('.modal'), close);
  root.querySelector('input,button')?.focus();
  return close;
}
function confirmModal(title, text, okLabel = 'Delete') {
  return new Promise((resolve) => {
    openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p><div class="row"><button class="btn" id="cNo">Cancel</button><button class="btn danger" id="cYes">${esc(okLabel)}</button></div>`, (m, close) => {
      m.querySelector('#cNo').onclick = () => { close(); resolve(false); };
      m.querySelector('#cYes').onclick = () => { close(); resolve(true); };
    });
  });
}

function authModal(afterSignIn) {
  let mode = 'in';
  const draw = (m, close) => {
    m.innerHTML = `<h2>${mode === 'in' ? 'Welcome back' : 'Create your account'}</h2>
      <p class="sub">${mode === 'in' ? 'Sign in to save and manage your invoices.' : 'Save invoices to your account and access them anywhere.'}</p>
      <div id="authMsg"></div>
      <form id="authForm">
        <label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email"></label>
        <label class="field"><span>Password</span><input name="password" type="password" required minlength="6" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}"></label>
        <button class="btn primary" style="width:100%;justify-content:center" type="submit">${mode === 'in' ? 'Sign in' : 'Sign up'}</button>
      </form>
      ${GOOGLE_ENABLED ? '<div class="or">or</div><button class="btn" id="gBtn" style="width:100%;justify-content:center">Continue with Google</button>' : ''}
      <p style="text-align:center;margin:16px 0 0;color:var(--muted)">${mode === 'in' ? "No account?" : 'Already registered?'} <button class="link" id="swap" type="button">${mode === 'in' ? 'Sign up' : 'Sign in'}</button></p>
      <div class="row" style="margin-top:8px"><button class="btn sm ghost" id="aClose" type="button">Close</button></div>`;
    const msg = (cls, text) => (m.querySelector('#authMsg').innerHTML = `<div class="msg ${cls}">${esc(text)}</div>`);
    m.querySelector('#swap').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; draw(m, close); };
    m.querySelector('#aClose').onclick = close;
    m.querySelector('#gBtn')?.addEventListener('click', async () => { const { error } = await api.signInGoogle(); if (error) msg('err', error.message); });
    m.querySelector('#authForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      const email = f.get('email').trim(), pw = f.get('password');
      const { data, error } = mode === 'in' ? await api.signIn(email, pw) : await api.signUp(email, pw);
      btn.disabled = false;
      if (error) return msg('err', error.message);
      if (mode === 'up' && !data.session) return msg('ok', 'Almost there — check your email to confirm your account, then sign in.');
      close();
      toast(mode === 'in' ? 'Signed in' : 'Account created');
      afterSignIn?.();
    };
  };
  openModal('', (m, close) => draw(m, close));
}

/* ---------- topbar / auth ---------- */
function renderUser() {
  const u = $('#userbox');
  if (session) {
    u.innerHTML = `<span title="${esc(session.user.email)}">${esc(session.user.email)}</span><button class="btn sm" id="outBtn">Sign out</button>`;
    $('#outBtn').onclick = async () => { await api.signOut(); toast('Signed out'); location.hash = '#/'; };
  } else {
    u.innerHTML = `<button class="btn sm primary" id="inBtn">Sign in</button>`;
    $('#inBtn').onclick = () => authModal();
  }
}

/* ---------- editor ---------- */
// Let each text field pick its own direction, so Urdu/Arabic typed into an English form reads correctly.
function autoDir() {
  document.querySelectorAll('.form-pane input:not([type=date]):not([type=number]):not([type=color]):not([type=hidden]):not([type=file]), .form-pane textarea').forEach((el) => { el.dir = 'auto'; });
}

function fillForm() {
  document.querySelectorAll('[data-path]').forEach((el) => { el.value = getPath(inv, el.dataset.path) ?? ''; });
  $('#status').value = status;
  $('#accent').value = inv.accent;
  syncCurrency();
  syncQr();
  renderLogoThumb();
  renderItemRows();
  renderTemplatePicker();
  autoDir();
  update();
}

const QR_HINTS = {
  none: ['QR content', 'Choose a type first'],
  upi: ['UPI ID', 'name@bank'],
  paypal: ['PayPal.me name or link', 'yourname'],
  custom: ['Link or text', 'https://… or bank details'],
};
function syncQr() {
  const [label, ph] = QR_HINTS[inv.qrType] || QR_HINTS.none;
  $('#qrLabel').textContent = label;
  $('#qrValue').placeholder = ph;
  $('#qrValue').disabled = inv.qrType === 'none';
}

/* ---------- saved clients (cloud when signed in, this browser otherwise) ---------- */
const LOCAL_CLIENTS = 'invoicekit-clients';
const localClients = () => { try { return JSON.parse(localStorage.getItem(LOCAL_CLIENTS)) || []; } catch { return []; } };
const saveLocalClients = (l) => localStorage.setItem(LOCAL_CLIENTS, JSON.stringify(l));
async function loadClients() { return session ? api.listClients() : localClients(); }
const sameClient = (a, b) => (a.email && b.email ? a.email.toLowerCase() === b.email.toLowerCase() : (a.name || '').toLowerCase() === (b.name || '').toLowerCase());

let cliSeq = 0;
async function drawClients() {
  const q = $('#cliSearch').value.trim().toLowerCase();
  const my = ++cliSeq;
  let list = [];
  try { list = await loadClients(); } catch (err) { if (my === cliSeq) $('#cliList').innerHTML = `<div class="none">${esc(err.message)}</div>`; return; }
  if (my !== cliSeq) return; // a newer draw superseded this one
  list = list.filter((c) => !q || (c.name + ' ' + c.email).toLowerCase().includes(q));
  $('#cliList').innerHTML = list.length
    ? list.map((c) => `<div class="cli-row"><button type="button" data-cli="${esc(c.id)}"><b>${esc(c.name || '—')}</b><span>${esc(c.email || c.phone || '')}</span></button><button type="button" class="x" data-cli-del="${esc(c.id)}" aria-label="Delete client">×</button></div>`).join('')
    : `<div class="none">${q ? 'No match' : 'No saved clients yet'}</div>`;
}

async function initClients() {
  $('#cliBtn').onclick = (e) => { e.stopPropagation(); const open = $('#cliMenu').hidden; $('#cliMenu').hidden = !open; if (open) { $('#cliSearch').value = ''; drawClients(); $('#cliSearch').focus(); } };
  $('#cliMenu').addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => ($('#cliMenu').hidden = true));
  $('#cliSearch').addEventListener('input', drawClients);
  $('#cliList').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-cli-del]'), pick = e.target.closest('[data-cli]');
    try {
      if (del) {
        if (session) await api.deleteClient(del.dataset.cliDel); else saveLocalClients(localClients().filter((c) => c.id !== del.dataset.cliDel));
        return drawClients();
      }
      if (pick) {
        const c = (await loadClients()).find((x) => String(x.id) === pick.dataset.cli);
        if (!c) return;
        inv.to = { name: c.name, email: c.email, phone: c.phone, address: c.address };
        $('#cliMenu').hidden = true;
        fillForm();
        toast('Client filled in');
      }
    } catch (err) { toast(err.message); }
  });
  $('#cliSave').onclick = async () => {
    if (!inv.to.name && !inv.to.email) return toast('Enter a client name or email first');
    try {
      const list = await loadClients();
      const hit = list.find((c) => sameClient(c, inv.to));
      if (session) await api.upsertClient(inv.to, hit?.id);
      else {
        const l = localClients();
        if (hit) Object.assign(l.find((c) => c.id === hit.id), inv.to); else l.push({ id: 'l' + Date.now(), ...inv.to });
        saveLocalClients(l);
      }
      toast(hit ? 'Client updated' : 'Client saved' + (session ? '' : ' on this device (sign in to sync)'));
      drawClients();
    } catch (err) { toast(err.message); }
  };
}

function syncCurrency() {
  $('#currency').value = inv.currency;
  $('#curLabel').textContent = `${inv.currency} · ${currencyName(inv.currency)}`;
}

function renderLogoThumb() {
  $('#logoThumb').innerHTML = inv.logo ? `<img src="${esc(inv.logo)}" alt="Logo">` : 'Logo';
}

function renderItemRows() {
  $('#itemRows').innerHTML = inv.items
    .map((it, i) => `<div class="item-row" data-i="${i}">
      <textarea data-f="desc" rows="1" placeholder="Description" aria-label="Description">${esc(it.desc)}</textarea>
      <input data-f="qty" type="number" min="0" step="any" value="${esc(it.qty)}" aria-label="Quantity">
      <input data-f="rate" type="number" min="0" step="any" value="${esc(it.rate)}" aria-label="Rate">
      <input data-f="tax" type="number" min="0" step="any" value="${esc(it.tax)}" aria-label="Tax percent">
      <button class="x" data-del="${i}" type="button" aria-label="Remove item" ${inv.items.length === 1 ? 'disabled' : ''}>×</button>
      <div class="amt" data-amt="${i}"></div></div>`)
    .join('');
}

function renderTemplatePicker() {
  $('#tpls').innerHTML = TEMPLATES.map((t) => `<button class="thumb ${inv.template === t.id ? 'on' : ''}" data-tpl="${t.id}" type="button" aria-label="${t.name} template"><div class="pv"></div>${t.name}</button>`).join('');
  drawThumbs();
  $('#swatches').innerHTML = SWATCHES.map((c) => `<button class="sw ${inv.accent.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-sw="${c}" type="button" aria-label="Accent ${c}"></button>`).join('');
  $('#accent').value = inv.accent;
}

let thumbTimer;
function drawThumbs() {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(() => {
    document.querySelectorAll('#tpls .thumb').forEach((b) => {
      const t = TEMPLATES.find((x) => x.id === b.dataset.tpl);
      const accent = inv.customAccent ? inv.accent : t.accent;
      b.querySelector('.pv').innerHTML = renderInvoice({ ...inv, template: t.id, accent, logo: '' }, '');
    });
  }, 250);
}

function update() {
  const t = calcTotals(inv);
  inv.items.forEach((_, i) => { const a = document.querySelector(`[data-amt="${i}"]`); if (a) a.textContent = money(t.lines[i], inv.currency); });
  $('#sumbox').innerHTML = `<div><span>Subtotal</span><span>${money(t.subtotal, inv.currency)}</span></div>
    ${t.discount ? `<div><span>Discount</span><span>−${money(t.discount, inv.currency)}</span></div>` : ''}
    <div><span>Tax</span><span>${money(t.tax, inv.currency)}</span></div>
    ${t.shipping ? `<div><span>Shipping / fees</span><span>${money(t.shipping, inv.currency)}</span></div>` : ''}
    <div class="tot"><span>Total</span><span>${money(t.total, inv.currency)}</span></div>
    ${t.paid ? `<div><span>Paid</span><span>−${money(t.paid, inv.currency)}</span></div><div class="tot"><span>Balance due</span><span>${money(t.balance, inv.currency)}</span></div>` : ''}`;
  $('#paperWrap').innerHTML = renderInvoice(inv, status);
  fitPreview();
  drawThumbs();
  persistLocal();
}

function fitPreview() {
  const holder = $('#holder'), wrap = $('#paperWrap');
  const avail = holder.parentElement.clientWidth - 40;
  if (avail <= 0) return;
  const s = Math.min(1, avail / 794);
  wrap.style.transform = `scale(${s})`;
  holder.style.width = 794 * s + 'px';
  holder.style.height = wrap.offsetHeight * s + 'px';
}

function initEditor() {
  const drawCur = () => {
    const q = $('#curSearch').value.trim().toLowerCase();
    const rows = CURRENCIES.filter((c) => !q || c.toLowerCase().includes(q) || currencyName(c).toLowerCase().includes(q));
    $('#curList').innerHTML = rows.length
      ? rows.map((c) => `<button type="button" role="option" data-cur="${c}" class="${c === inv.currency ? 'on' : ''}"><b>${c}</b><span>${esc(currencyName(c))}</span></button>`).join('')
      : '<div class="none">No currency found</div>';
  };
  $('#curBtn').onclick = (e) => {
    e.stopPropagation();
    const open = $('#curMenu').hidden;
    $('#curMenu').hidden = !open;
    if (open) { $('#curSearch').value = ''; drawCur(); $('#curSearch').focus(); }
  };
  $('#curMenu').addEventListener('click', (e) => e.stopPropagation());
  $('#curSearch').addEventListener('input', drawCur);
  $('#curSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('#curList [data-cur]')?.click(); }
    if (e.key === 'Escape') $('#curMenu').hidden = true;
  });
  $('#curList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cur]');
    if (!b) return;
    inv.currency = b.dataset.cur;
    $('#curMenu').hidden = true;
    syncCurrency();
    update();
  });
  document.addEventListener('click', () => ($('#curMenu').hidden = true));
  const form = $('.form-pane');
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.path) setPath(inv, el.dataset.path, el.type === 'number' ? el.value : el.value);
    else if (el.dataset.f) setPath(inv, `items.${el.closest('.item-row').dataset.i}.${el.dataset.f}`, el.value);
    else return;
    update();
  });
  form.addEventListener('focusin', (e) => { if (e.target.matches('input,textarea')) autoDir(); });
  form.addEventListener('change', (e) => {
    if (e.target.dataset.path === 'qrType') syncQr();
    if (e.target.dataset.path === 'lang') {
      // Swap the default payment-terms sentence into the new language, but never touch text the user edited.
      if (!inv.terms || DEFAULT_TERMS.includes(inv.terms)) { inv.terms = tr(inv.lang).defaultTerms; $('[data-path="terms"]').value = inv.terms; }
    }
    if (['currency', 'discountType', 'qrType', 'lang'].includes(e.target.dataset.path)) update();
  });
  $('#itemRows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    inv.items.splice(+b.dataset.del, 1);
    renderItemRows();
    update();
  });
  $('#addItem').onclick = () => { inv.items.push({ desc: '', qty: 1, rate: 0, tax: 0 }); renderItemRows(); update(); $('#itemRows').lastElementChild.querySelector('textarea').focus(); };

  $('#tpls').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]');
    if (!b) return;
    inv.template = b.dataset.tpl;
    const def = TEMPLATES.find((t) => t.id === inv.template);
    if (def && !inv.customAccent) inv.accent = def.accent;
    renderTemplatePicker();
    update();
  });
  $('#swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sw]');
    if (!b) return;
    inv.accent = b.dataset.sw; inv.customAccent = true;
    renderTemplatePicker(); update();
  });
  $('#accent').addEventListener('input', (e) => { inv.accent = e.target.value; inv.customAccent = true; renderTemplatePicker(); update(); });

  $('#logoFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { inv.logo = await resizeImage(f, 360); renderLogoThumb(); update(); } catch { toast('Could not read that image'); }
  });
  $('#logoClear').onclick = () => { inv.logo = ''; renderLogoThumb(); update(); };

  $('#status').onchange = async (e) => {
    status = e.target.value;
    update();
    if (currentId && session) {
      try { await api.setStatus(currentId, status); toast('Status updated'); } catch (err) { toast(err.message); }
    }
  };
  $('#newBtn').onclick = () => newInvoice();
  $('#saveBtn').onclick = saveInvoice;
  const menus = [['#dlBtn', '#dlMenu'], ['#shBtn', '#shMenu']];
  menus.forEach(([b, m]) => ($(b).onclick = (e) => { e.stopPropagation(); const open = $(m).hidden; menus.forEach(([, x]) => ($(x).hidden = true)); $(m).hidden = !open; }));
  document.addEventListener('click', () => menus.forEach(([, x]) => ($(x).hidden = true)));
  $('#dlMenu').addEventListener('click', (e) => { const b = e.target.closest('[data-dl]'); if (b) doDownload(b.dataset.dl); });
  $('#shMenu').addEventListener('click', (e) => { const b = e.target.closest('[data-share]'); if (b) doShare(b.dataset.share); });
  if (navigator.canShare && navigator.share) $('#nativeShare').hidden = false;
  if (localStorage.getItem('hero-off')) $('#hero').hidden = true;
  $('#heroX').onclick = () => { $('#hero').hidden = true; localStorage.setItem('hero-off', '1'); };
  $('#printBtn').onclick = printInvoice;

  document.querySelectorAll('.mobile-tabs [data-tab]').forEach((b) => (b.onclick = () => {
    $('#editor').dataset.tab = b.dataset.tab;
    document.querySelectorAll('.mobile-tabs button').forEach((x) => x.classList.toggle('on', x === b));
    requestAnimationFrame(fitPreview);
  }));
  new ResizeObserver(fitPreview).observe($('.preview-pane'));
  window.addEventListener('resize', fitPreview);
}

function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = url;
  });
}

async function newInvoice() {
  let number = 'INV-0001';
  if (session) {
    try { const l = await api.listInvoices(); invoices = l; if (l.length) number = nextNumber(l.map((x) => x.number).sort().pop()); } catch {}
  }
  const keep = { from: inv.from, logo: inv.logo, template: inv.template, accent: inv.accent, currency: inv.currency, lang: inv.lang, terms: inv.terms, customAccent: inv.customAccent };
  inv = { ...blankInvoice(number), ...keep };
  currentId = null; status = 'draft';
  localStorage.removeItem(DRAFT_KEY);
  fillForm();
  if (location.hash !== '#/') location.hash = '#/';
  toast('New invoice');
}

async function saveInvoice() {
  if (!session) return authModal(saveInvoice);
  const btn = $('#saveBtn');
  btn.disabled = true;
  try {
    if (currentId) await api.updateInvoice(currentId, inv, status);
    else {
      currentId = await api.createInvoice(inv, status);
      localStorage.removeItem(DRAFT_KEY);
      history.replaceState(null, '', '#/edit/' + currentId);
    }
    toast('Invoice saved');
  } catch (err) { toast('Save failed: ' + err.message); }
  btn.disabled = false;
}

/* ---------- PDF + print ---------- */
const busy = async (label, fn) => {
  toast(label + '…');
  try { return await fn(); } catch (err) { toast('Failed: ' + err.message); }
};
const needLib = () => { if (!window.html2pdf) { toast('PDF library failed to load. Check your connection.'); return false; } return true; };

async function doDownload(kind, i = inv, st = status) {
  if (!needLib()) return;
  await busy('Preparing ' + kind.toUpperCase(), async () => {
    if (kind === 'pdf') share.saveBlob(await share.makePdf(i, st), share.fileName(i, 'pdf'));
    else if (kind === 'png') share.saveBlob(await share.makeImage(i, st, 'image/png'), share.fileName(i, 'png'));
    else share.saveBlob(await share.makeImage(i, st, 'image/jpeg'), share.fileName(i, 'jpg'));
    toast('Downloaded ' + kind.toUpperCase());
  });
}

async function doShare(kind) {
  const link = async () => share.shareLink(inv, status);
  if (kind === 'native') {
    if (!needLib()) return;
    return busy('Preparing PDF', async () => {
      const file = new File([await share.makePdf(inv, status)], share.fileName(inv, 'pdf'), { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Invoice ' + inv.number, text: share.summaryText(inv, '') });
      else { share.saveBlob(file, file.name); toast('Sharing files is not supported here, PDF downloaded instead'); }
    });
  }
  if (kind === 'copylink') { const l = await link(); await navigator.clipboard.writeText(l); return toast('Invoice link copied'); }
  if (kind === 'copytext') { await navigator.clipboard.writeText(share.summaryText(inv, await link())); return toast('Message copied'); }
  const url = share.targets(inv, await link())[kind];
  if (url.startsWith('http')) window.open(url, '_blank', 'noopener');
  else location.href = url;
  toast('Opened ' + kind + ' with a link to your invoice');
}

function printInvoice() {
  $('#printRoot').innerHTML = renderInvoice(inv, status);
  window.print();
}

/* ---------- list / dashboard ---------- */
async function showList() {
  if (!session) {
    $('#listWrap').innerHTML = `<div class="empty">Sign in to see your saved invoices.<br><br><button class="btn primary" id="listIn">Sign in</button></div>`;
    $('#stats').innerHTML = '';
    $('#recWrap').innerHTML = '';
    $('#listIn').onclick = () => authModal(showList);
    return;
  }
  $('#listWrap').innerHTML = '<div class="empty">Loading…</div>';
  try { invoices = await api.listInvoices(); } catch (err) { $('#listWrap').innerHTML = `<div class="empty">${esc(err.message)}</div>`; return; }
  renderList();
  showRecurring();
}

function renderList() {
  const stats = ['draft', 'sent', 'paid'].map((s) => {
    const rows = invoices.filter((i) => i.status === s);
    const by = {};
    rows.forEach((r) => (by[r.currency] = (by[r.currency] || 0) + Number(r.total)));
    const sums = Object.entries(by).map(([c, v]) => money(v, c)).join(' · ') || money(0, 'USD');
    const pct = invoices.length ? Math.round((rows.length / invoices.length) * 100) : 0;
    return `<div class="stat ${s}"><small>${s}</small><b>${sums}</b><span>${rows.length} invoice${rows.length === 1 ? '' : 's'} · ${pct}%</span><div class="bar"><i style="width:${pct}%"></i></div></div>`;
  });
  $('#stats').innerHTML = `<div class="stat"><small>All invoices</small><b>${invoices.length}</b><span>saved to your account</span></div>${stats.join('')}`;
  const q = $('#q').value.trim().toLowerCase(), sf = $('#statusFilter').value;
  const rows = invoices.filter((i) => (!sf || i.status === sf) && (!q || (i.number + ' ' + i.client_name).toLowerCase().includes(q)));
  if (!rows.length) {
    $('#listWrap').innerHTML = `<div class="empty">${invoices.length ? 'No invoices match your filters.' : 'No invoices yet. Create your first one!'}</div>`;
    return;
  }
  $('#listWrap').innerHTML = `<table class="list"><thead><tr><th>Number</th><th>Client</th><th>Due</th><th class="r">Total</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr data-id="${r.id}">
    <td><a href="#/edit/${r.id}"><b>${esc(r.number) || '—'}</b></a></td><td>${esc(r.client_name) || '—'}</td><td>${esc(fmtDate(r.data?.dueDate))}</td>
    <td class="r">${money(Number(r.total), r.currency)}</td>
    <td><select data-st aria-label="Status">${['draft', 'sent', 'paid'].map((s) => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></td>
    <td><div class="acts"><button class="btn sm" data-act="open">Open</button><button class="btn sm" data-act="dup">Duplicate</button><button class="btn sm danger" data-act="del">Delete</button></div></td></tr>`).join('')}</tbody></table>`;
}

const FREQ = { weekly: 'Every week', monthly: 'Every month', quarterly: 'Every 3 months', yearly: 'Every year' };
function addPeriod(dateStr, freq) {
  const d = new Date(dateStr + 'T00:00:00Z');
  if (isNaN(d)) return new Date().toISOString().slice(0, 10);
  if (freq === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else d.setUTCMonth(d.getUTCMonth() + (freq === 'monthly' ? 1 : freq === 'quarterly' ? 3 : 12));
  return d.toISOString().slice(0, 10);
}

function repeatModal() {
  if (!session) return authModal(repeatModal);
  const base = inv.issueDate || new Date().toISOString().slice(0, 10);
  openModal(`<h2>Repeat this invoice</h2>
    <p class="sub">A new draft copy is created automatically on each date. Open it, review and send it. Numbers become ${esc(inv.number || 'INV')}-R1, -R2…</p>
    <div id="repMsg"></div>
    <label class="field"><span>How often</span><select id="repFreq">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${k === 'monthly' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="grid2">
      <label class="field"><span>First new invoice on</span><input id="repStart" type="date" value="${addPeriod(base, 'monthly')}"></label>
      <label class="field"><span>Stop after (optional)</span><input id="repEnd" type="date"></label>
    </div>
    <div class="row"><button class="btn" id="repNo" type="button">Cancel</button><button class="btn primary" id="repYes" type="button">Start schedule</button></div>`, (m, close) => {
    m.querySelector('#repFreq').onchange = (e) => { m.querySelector('#repStart').value = addPeriod(base, e.target.value); };
    m.querySelector('#repNo').onclick = close;
    m.querySelector('#repYes').onclick = async () => {
      const start = m.querySelector('#repStart').value, end = m.querySelector('#repEnd').value;
      const bad = (t) => (m.querySelector('#repMsg').innerHTML = `<div class="msg err">${esc(t)}</div>`);
      if (!start) return bad('Pick the first date.');
      if (end && end < start) return bad('The stop date must be after the first date.');
      try {
        await api.createRecurring(JSON.parse(JSON.stringify(inv)), { frequency: m.querySelector('#repFreq').value, next_run: start, end_date: end });
        close();
        toast('Schedule started. See it under My invoices.');
      } catch (err) { bad(err.message); }
    };
  });
}

let recurring = [];
async function showRecurring() {
  try { recurring = await api.listRecurring(); } catch (err) { $('#recWrap').innerHTML = `<div class="empty">${esc(err.message)}</div>`; return; }
  $('#recWrap').innerHTML = recurring.length
    ? `<table class="list"><thead><tr><th>Client</th><th>Repeats</th><th>Next invoice</th><th class="r">Amount</th><th>Created</th><th></th></tr></thead><tbody>${recurring.map((r) => `<tr data-rid="${r.id}">
      <td><b>${esc(r.client_name) || '—'}</b><div class="muted">${esc(r.data?.number || '')}</div></td>
      <td>${FREQ[r.frequency]}${r.end_date ? `<div class="muted">until ${esc(fmtDate(r.end_date))}</div>` : ''}</td>
      <td>${r.active ? esc(fmtDate(r.next_run)) : '<span class="muted">Paused / finished</span>'}</td>
      <td class="r">${money(Number(r.total), r.currency)}</td><td>${r.runs}</td>
      <td><div class="acts"><button class="btn sm" data-ract="toggle">${r.active ? 'Pause' : 'Resume'}</button><button class="btn sm danger" data-ract="del">Delete</button></div></td></tr>`).join('')}</tbody></table>`
    : '<div class="empty">No recurring schedules. Open an invoice and press <b>Repeat</b> to create one.</div>';
}

function initRecurring() {
  $('#repBtn').onclick = repeatModal;
  $('#recWrap').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ract]');
    if (!b) return;
    const id = b.closest('tr').dataset.rid, r = recurring.find((x) => x.id === id);
    try {
      if (b.dataset.ract === 'toggle') {
        if (!r.active && r.end_date && r.next_run > r.end_date) return toast('This schedule has passed its stop date. Create a new one.');
        await api.setRecurringActive(id, !r.active);
      }
      if (b.dataset.ract === 'del') {
        if (!(await confirmModal('Delete schedule?', 'No more invoices will be created. Invoices already created stay.'))) return;
        await api.deleteRecurring(id);
      }
      await showRecurring();
    } catch (err) { toast(err.message); }
  });
}

function initList() {
  $('#q').addEventListener('input', renderList);
  $('#statusFilter').addEventListener('change', renderList);
  $('#newFromList').onclick = () => newInvoice();
  $('#listWrap').addEventListener('change', async (e) => {
    if (!e.target.matches('[data-st]')) return;
    const id = e.target.closest('tr').dataset.id;
    try { await api.setStatus(id, e.target.value); toast('Status updated'); await showList(); } catch (err) { toast(err.message); }
  });
  $('#listWrap').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('tr').dataset.id;
    const row = invoices.find((x) => x.id === id);
    try {
      if (b.dataset.act === 'open') location.hash = '#/edit/' + id;
      if (b.dataset.act === 'dup') {
        const d = mergeInvoice(row.data);
        d.number = nextNumber(invoices.map((x) => x.number).sort().pop());
        await api.createInvoice(d, 'draft');
        toast('Invoice duplicated');
        await showList();
      }
      if (b.dataset.act === 'del' && (await confirmModal('Delete invoice?', `${row.number || 'This invoice'} will be permanently deleted.`))) {
        await api.deleteInvoice(id);
        toast('Invoice deleted');
        await showList();
      }
    } catch (err) { toast(err.message); }
  });
}

/* ---------- routing ---------- */
async function route() {
  const h = location.hash || '#/';
  const isList = h.startsWith('#/invoices');
  const vm = /^#\/v\/(.+)$/.exec(h);
  $('#viewShare').hidden = !vm;
  if (vm) { $('#viewEditor').hidden = true; $('#viewList').hidden = true; return showViewer(vm[1]); }
  $('#viewEditor').hidden = isList;
  $('#viewList').hidden = !isList;
  $('#navEditor').classList.toggle('on', !isList);
  $('#navList').classList.toggle('on', isList);
  if (isList) return showList();
  const m = /^#\/edit\/([\w-]+)/.exec(h);
  if (m) {
    if (!session) { authModal(route); return; }
    if (m[1] !== currentId) {
      try {
        const row = await api.getInvoice(m[1]);
        inv = mergeInvoice(row.data); currentId = row.id; status = row.status;
        fillForm();
      } catch (err) { toast('Could not open invoice: ' + err.message); location.hash = '#/invoices'; }
    }
  } else if (currentId) {
    // Navigated back to the plain editor: keep the open invoice as is.
  }
  requestAnimationFrame(fitPreview);
}

/* ---------- shared invoice viewer ---------- */
let viewed = null;
async function showViewer(enc) {
  try {
    const { inv: vi, status: vs } = await share.decodeInvoice(enc);
    viewed = { inv: mergeInvoice(vi), status: vs || 'draft' };
  } catch { $('#vTitle').textContent = 'This invoice link is not valid'; $('#vWrap').innerHTML = ''; return; }
  const t = calcTotals(viewed.inv);
  $('#vTitle').textContent = `Invoice ${viewed.inv.number}${viewed.inv.from.name ? ' from ' + viewed.inv.from.name : ''}`;
  $('#vSub').textContent = `${money(t.paid > 0 ? t.balance : t.total, viewed.inv.currency)} due ${fmtDate(viewed.inv.dueDate)}`;
  $('#vWrap').innerHTML = renderInvoice(viewed.inv, viewed.status);
  const s = Math.min(1, ($('#vHolder').parentElement.clientWidth - 40) / 794);
  $('#vWrap').style.transform = `scale(${s})`;
  $('#vHolder').style.width = 794 * s + 'px';
  $('#vHolder').style.height = $('#vWrap').offsetHeight * s + 'px';
}

/* ---------- boot ---------- */
async function boot() {
  $('#themeBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
  };
  $('#vPdf').onclick = () => viewed && doDownload('pdf', viewed.inv, viewed.status);
  $('#vPrint').onclick = () => { if (viewed) { $('#printRoot').innerHTML = renderInvoice(viewed.inv, viewed.status); window.print(); } };
  initEditor();
  initClients();
  initList();
  initRecurring();
  fillForm();
  session = await api.getSession();
  renderUser();
  api.onAuth((s) => {
    const changed = (s?.user?.id || null) !== (session?.user?.id || null);
    session = s;
    renderUser();
    if (changed) { if (!s) { currentId = null; } if (location.hash.startsWith('#/invoices')) showList(); }
  });
  window.addEventListener('hashchange', route);
  route();
}
boot();
