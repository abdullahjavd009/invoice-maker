// Invoice document languages. Only the printed invoice and share messages are translated; the editor UI stays English.
export const LANGS = {
  en: {
    name: 'English', dir: 'ltr', locale: 'en',
    invoice: 'Invoice', invoiceCaps: 'INVOICE', invNo: 'Invoice no.', issued: 'Issued', due: 'Due',
    from: 'From', billTo: 'Bill to', description: 'Description', qty: 'Qty', rate: 'Rate', tax: 'Tax', amount: 'Amount',
    subtotal: 'Subtotal', discount: 'Discount', shipping: 'Shipping / fees', total: 'Total', paid: 'Paid',
    balanceDue: 'Balance due', totalDue: 'Total due', paymentDetails: 'Payment details', notes: 'Notes', terms: 'Terms',
    signature: 'Authorized signature', taxId: 'Tax ID', stamp: 'PAID', item: 'Item', scan: 'Scan to pay',
    defaultTerms: 'Payment is due within 14 days of the invoice date.',
    msgSubject: (n, f) => `Invoice ${n}${f ? ' from ' + f : ''}`, msgDue: 'Amount due', msgDate: 'Due date', msgView: 'View & download',
  },
  ur: {
    name: 'اردو (Urdu)', dir: 'rtl', locale: 'ur-PK',
    invoice: 'انوائس', invoiceCaps: 'انوائس', invNo: 'انوائس نمبر', issued: 'تاریخِ اجرا', due: 'آخری تاریخ',
    from: 'از', billTo: 'بل برائے', description: 'تفصیل', qty: 'مقدار', rate: 'نرخ', tax: 'ٹیکس', amount: 'رقم',
    subtotal: 'ذیلی مجموعہ', discount: 'رعایت', shipping: 'ترسیل / فیس', total: 'کل', paid: 'ادا شدہ',
    balanceDue: 'باقی واجب الادا', totalDue: 'کل واجب الادا', paymentDetails: 'ادائیگی کی تفصیلات', notes: 'نوٹس', terms: 'شرائط',
    signature: 'مجاز دستخط', taxId: 'ٹیکس نمبر', stamp: 'ادا شدہ', item: 'آئٹم', scan: 'ادائیگی کے لیے اسکین کریں',
    defaultTerms: 'ادائیگی انوائس کی تاریخ سے 14 دن کے اندر واجب الادا ہے۔',
    msgSubject: (n, f) => `${f ? f + ' کی جانب سے ' : ''}انوائس ${n}`, msgDue: 'واجب الادا رقم', msgDate: 'آخری تاریخ', msgView: 'دیکھیں اور ڈاؤن لوڈ کریں',
  },
  ar: {
    name: 'العربية (Arabic)', dir: 'rtl', locale: 'ar',
    invoice: 'فاتورة', invoiceCaps: 'فاتورة', invNo: 'رقم الفاتورة', issued: 'تاريخ الإصدار', due: 'تاريخ الاستحقاق',
    from: 'من', billTo: 'فاتورة إلى', description: 'الوصف', qty: 'الكمية', rate: 'السعر', tax: 'الضريبة', amount: 'المبلغ',
    subtotal: 'المجموع الفرعي', discount: 'الخصم', shipping: 'الشحن / الرسوم', total: 'الإجمالي', paid: 'المدفوع',
    balanceDue: 'الرصيد المستحق', totalDue: 'الإجمالي المستحق', paymentDetails: 'تفاصيل الدفع', notes: 'ملاحظات', terms: 'الشروط',
    signature: 'التوقيع المعتمد', taxId: 'الرقم الضريبي', stamp: 'مدفوعة', item: 'بند', scan: 'امسح للدفع',
    defaultTerms: 'الدفع مستحق خلال 14 يومًا من تاريخ الفاتورة.',
    msgSubject: (n, f) => `فاتورة ${n}${f ? ' من ' + f : ''}`, msgDue: 'المبلغ المستحق', msgDate: 'تاريخ الاستحقاق', msgView: 'عرض وتنزيل',
  },
};

export const tr = (lang) => LANGS[lang] || LANGS.en;
export const isRtl = (lang) => tr(lang).dir === 'rtl';
export const DEFAULT_TERMS = Object.values(LANGS).map((l) => l.defaultTerms);
// Font families, loaded from Google Fonts in index.html.
export const LANG_FONT = { ur: 'Noto Nastaliq Urdu', ar: 'Noto Naskh Arabic' };
