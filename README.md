# InvoiceKit

A free, no-build invoice maker. Plain HTML, CSS and ES modules; `supabase-js` and `html2pdf.js` load from a CDN.

## Features
- Editor: business and client details, invoice number and dates, line items (qty, rate, tax %), discount (% or fixed), currency, notes, terms, logo upload, live totals and live preview
- 13 templates (Classic, Modern, Minimal, Bold, Corporate, Elegant, Gradient, Midnight, Mono, Ribbon, Receipt, Pastel, Stripe) with live thumbnails and an accent colour picker
- Extra fields: shipping/fees, amount paid (balance due), payment details, typed signature
- Download as PDF, PNG or JPG; share via WhatsApp, Gmail, email, Telegram, SMS, LinkedIn, X, or the native share sheet (PDF attached on phones). Share links carry the invoice in the URL fragment (nothing is uploaded) and open a read-only page with a PDF download
- Download as PDF (client-side) and print
- Supabase Auth: email + password (Google optional). Signed-in users can save, list, open, edit, duplicate and delete invoices, and mark them draft / sent / paid
- "My invoices" dashboard with totals by status
- Light and dark themes, responsive down to phone width

## Run locally
```bash
python3 -m http.server 8000   # or any static server
```
Open http://localhost:8000.

## Supabase setup
1. Create a Supabase project and run `supabase/migrations/001_create_invoices.sql` (table + Row Level Security: users can only read/write their own rows).
2. Put the project URL and the **publishable (anon) key** in `js/config.js`. Never put a service-role key in client code.
3. Authentication → URL Configuration: set **Site URL** to your deployed URL and add it (and `http://localhost:8000`) to **Redirect URLs**.
4. Optional Google sign-in: enable the Google provider, then set `GOOGLE_ENABLED = true` in `js/config.js`.

## Deploy
It is a static site; deploy the folder as is (Vercel, Netlify, GitHub Pages…).

## For contributors / AI assistants
See [CLAUDE.md](CLAUDE.md) for architecture, decisions, hosting and backend notes.
