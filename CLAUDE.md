# InvoiceKit: project context for Claude / contributors

Static invoice maker. Plain HTML, CSS and ES modules. No build step, no npm. `supabase-js` and `html2pdf.js` load from jsDelivr.

## Layout
- `index.html`: app shell with three views: editor (`#viewEditor`), saved invoices (`#viewList`) and read-only shared invoice (`#viewShare`).
- `js/app.js`: UI wiring, hash routing (`#/`, `#/invoices`, `#/edit/<id>`, `#/v/<payload>`), auth modal, menus, list/dashboard.
- `js/state.js`: invoice model (`blankInvoice`, `mergeInvoice`), `calcTotals`, `TEMPLATES`, `money`.
- `js/templates.js`: `renderInvoice(inv, status)` returns the paper HTML. Several template ids share one markup branch and differ only in CSS.
- `css/invoice.css`: paper styles, one `.tpl-<id>` block per template. The paper is a fixed 794px wide (A4 at 96dpi); the app scales it with a transform.
- `css/styles.css`: app UI, light and dark themes via `data-theme`.
- `js/i18n.js`: invoice languages (en, ur, ar): label strings, direction, default terms. Add a language by adding an entry there plus a `<option>` in index.html and a font in `LANG_FONT`.
- `js/share.js`: PDF/PNG/JPG export, share-link encode/decode, WhatsApp/Gmail/etc. URLs.
- `js/api.js`: Supabase client, auth and `invoices` CRUD.
- `js/config.js`: Supabase URL, publishable key, `GOOGLE_ENABLED`.
- `supabase/migrations/001_create_invoices.sql`, `002_create_clients.sql`: tables plus RLS.

## Rules that matter
- Client code uses only the project URL and the publishable (anon) key. Never add a service-role key. RLS (`auth.uid() = user_id`) is what protects data.
- html2canvas (inside html2pdf) cannot parse `color-mix()`. Do not use it in `invoice.css`. Tints come from JS-computed CSS vars (`--tint8/10/20`, `--deep`).
- Keep `.paper` `min-height` at 1120px, not 1123px. A4 at 794px wide is 1122.5px tall, and 1123 produced a blank second PDF page.
- Share links put the invoice (deflate-raw + base64url) in the URL fragment. Nothing is uploaded. The logo is dropped if the payload exceeds about 7000 characters.
- Adding a template: add it to `TEMPLATES` (state.js), add a `case` in `renderInvoice`, add a `.tpl-<id>` block in invoice.css, then check its PDF is a single page.

## Backend
- Supabase project `invoice-maker`, ref `ctszdvxzknnuaelrpaet`, region us-east-1. Table `public.invoices` (id, user_id, number, client_name, currency, status draft|sent|paid, total, data jsonb, timestamps).
- Email confirmation is ON, so new users must confirm by email before signing in.
- Google sign-in is not configured. To enable it, set up the provider in Supabase, then set `GOOGLE_ENABLED = true`.
- Auth → URL Configuration must have the Site URL and Redirect URLs set to the deployed URL (and `http://localhost:8000` for local use).

## Hosting
- Live: https://invoice-maker-thisisnewaccc-4071.vercel.app (Vercel team `thisisnewaccc-4071`, project `invoice-maker`).
- The Vercel project has no GitHub connection. It only contains `vercel.json`, which rewrites every path to GitHub Pages (https://abdullahjavd009.github.io/invoice-maker/). Pushing to `main` updates the site; no Vercel redeploy is needed.
- Pages needs `.nojekyll` (present).

## History / decisions
1. Built with 5 templates, Supabase auth + saved invoices, PDF export.
2. Added 8 more templates (13 total), a richer UI, extra fields (shipping, paid/balance, payment info, signature), PNG/JPG export and sharing (link, WhatsApp, Gmail, email, Telegram, SMS, LinkedIn, X, native share sheet with PDF).
3. Hosting moved to the GitHub Pages proxy because inline Vercel deploys meant re-sending every file.

## Features added after v1
- Payment QR code on the invoice (UPI, PayPal.me, or any text/link). Built with `qrcode-generator` from jsDelivr (global `qrcode`); payload is built in `js/templates.js` (`qrPayload`), amount = balance due.
- Saved clients: `clients` table (RLS) when signed in, `localStorage` (`invoicekit-clients`) when signed out.
- Gotcha: `.preview-pane > * { flex: none }` is required, otherwise the gallery shrinks in the wide layout.
- Gotcha: Supabase's built-in mailer is rate-limited, so sign-up can fail with "email rate limit exceeded". Use custom SMTP or turn off email confirmation for production.

- Recurring invoices: `recurring_invoices` table (RLS) stores a full invoice snapshot plus frequency/next_run/end_date. `pg_cron` job `generate-recurring-invoices` runs daily at 00:15 UTC and calls `public.generate_recurring_invoices()` (security definer, EXECUTE revoked from anon/authenticated). It inserts a draft into `invoices` numbered `<number>-R<n>`, keeps the due-date gap, advances `next_run`, and catches up at most 12 missed periods. It does not email anyone; users open the draft and send it.
- Gotcha: `summary(inv)` in api.js includes `number`, which `recurring_invoices` lacks, so `createRecurring` strips it.

- Urdu/Arabic: `inv.lang` selects labels and sets `dir="rtl"`/`lang` on `.paper`; RTL overrides are at the bottom of `css/invoice.css`. Only the printed invoice and share messages are translated; the editor UI is still English. Fonts (Noto Naskh Arabic, Noto Nastaliq Urdu) come from Google Fonts and `share.js` awaits them (`ensureFonts`) before rendering PDFs/images.
- RTL gotchas: letter-spacing/text-transform break Arabic joining (disabled under `[dir=rtl]`); mixed Latin/Arabic lines need per-line `dir="auto"` and `<bdi dir="ltr">` for phones, emails and percents (see `party()`); Nastaliq needs `line-height` ~1.5 or invoices grow past one page.
- Page fit: all templates except Receipt stay on one A4 page with every optional block filled (QR, signature, payment info, notes, terms). Re-check after adding blocks.

## Not yet verified / ideas
- Print dialog, logo upload and the light theme were not exercised in automated checks.
- Currency picker: searchable, built from Intl.supportedValuesOf("currency") (about 159 codes).
- Ideas: client address book, multi-page invoices for many line items, i18n.

## Run locally
`python3 -m http.server 8000` then open http://localhost:8000
