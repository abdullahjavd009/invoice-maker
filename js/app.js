import { TEMPLATES, CURRENCIES, SWATCHES, blankInvoice, mergeInvoice, calcTotals, money, nextNumber, fmtDate } from './state.js';
import { renderInvoice } from './templates.js';
import * as api from './api.js';
import { GOOGLE_ENABLED } from './config.js';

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
function fillForm() {
  document.querySelectorAll('[data-path]').forEach((el) => { el.value = getPath(inv, el.dataset.path) ?? ''; });
  $('#status').value = status;
  $('#accent').value = inv.accent;
  renderLogoThumb();
  renderItemRows();
  renderTemplatePicker();
  update();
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
  $('#tpls').innerHTML = TEMPLATES.map((t) => `<button class="tpl-btn ${inv.template === t.id ? 'on' : ''}" data-tpl="${t.id}" type="button">${t.name}</button>`).join('');
  $('#swatches').innerHTML = SWATCHES.map((c) => `<button class="sw ${inv.accent.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-sw="${c}" type="button" aria-label="Accent ${c}"></button>`).join('');
  $('#accent').value = inv.accent;
}

function update() {
  const t = calcTotals(inv);
  inv.items.forEach((_, i) => { const a = document.querySelector(`[data-amt="${i}"]`); if (a) a.textContent = money(t.lines[i], inv.currency); });
  $('#sumbox').innerHTML = `<div><span>Subtotal</span><span>${money(t.subtotal, inv.currency)}</span></div>
    ${t.discount ? `<div><span>Discount</span><span>−${money(t.discount, inv.currency)}</span></div>` : ''}
    <div><span>Tax</span><span>${money(t.tax, inv.currency)}</span></div>
    <div class="tot"><span>Total</span><span>${money(t.total, inv.currency)}</span></div>`;
  $('#paperWrap').innerHTML = renderInvoice(inv, status);
  fitPreview();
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
  $('#currency').innerHTML = CURRENCIES.map((c) => `<option>${c}</option>`).join('');
  const form = $('.form-pane');
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.path) setPath(inv, el.dataset.path, el.type === 'number' ? el.value : el.value);
    else if (el.dataset.f) setPath(inv, `items.${el.closest('.item-row').dataset.i}.${el.dataset.f}`, el.value);
    else return;
    update();
  });
  form.addEventListener('change', (e) => {
    if (e.target.dataset.path === 'currency' || e.target.dataset.path === 'discountType') update();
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
  $('#pdfBtn').onclick = downloadPdf;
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
  const keep = { from: inv.from, logo: inv.logo, template: inv.template, accent: inv.accent, currency: inv.currency, terms: inv.terms, customAccent: inv.customAccent };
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
async function downloadPdf() {
  const btn = $('#pdfBtn');
  if (!window.html2pdf) return toast('PDF library failed to load. Check your connection.');
  btn.disabled = true; btn.textContent = 'Preparing…';
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:794px;z-index:-1;background:#fff';
  host.innerHTML = renderInvoice(inv, status);
  document.body.appendChild(host);
  try {
    const name = `${(inv.number || 'invoice').replace(/[^\w.-]+/g, '_')}.pdf`;
    await window.html2pdf().set({
      margin: 0, filename: name, image: { type: 'jpeg', quality: 0.97 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] },
    }).from(host.firstElementChild).save();
    toast('PDF downloaded');
  } catch (err) { toast('PDF failed: ' + err.message); }
  host.remove();
  btn.disabled = false; btn.textContent = 'Download PDF';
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
    $('#listIn').onclick = () => authModal(showList);
    return;
  }
  $('#listWrap').innerHTML = '<div class="empty">Loading…</div>';
  try { invoices = await api.listInvoices(); } catch (err) { $('#listWrap').innerHTML = `<div class="empty">${esc(err.message)}</div>`; return; }
  renderList();
}

function renderList() {
  const stats = ['draft', 'sent', 'paid'].map((s) => {
    const rows = invoices.filter((i) => i.status === s);
    const by = {};
    rows.forEach((r) => (by[r.currency] = (by[r.currency] || 0) + Number(r.total)));
    const sums = Object.entries(by).map(([c, v]) => money(v, c)).join(' · ') || money(0, 'USD');
    return `<div class="stat"><small>${s}</small><b>${sums}</b><span>${rows.length} invoice${rows.length === 1 ? '' : 's'}</span></div>`;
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

/* ---------- boot ---------- */
async function boot() {
  $('#themeBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
  };
  initEditor();
  initList();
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
