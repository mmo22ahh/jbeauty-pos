import { useEffect, useState } from 'react';
import { Printer, MessageCircle, Download, X, RotateCcw, Pencil, Plus, Trash2 } from 'lucide-react';
import { ClinicSettings, Invoice, Lang, PaymentMethod, UserRole } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';
import { renderReceiptToPngBlob } from '../utils/receiptImage';

interface ReceiptModalProps {
  invoice: Invoice | null;
  lang: Lang;
  settings: ClinicSettings | null;
  role: UserRole;
  onUpdated?: (invoice: Invoice) => void;
  onClose: () => void;
}

interface EditItemRow {
  catalog_id: number | null;
  item_type: string;
  name_ar: string;
  name_en: string;
  staff_id: number | null;
  qty: number;
  unit_price: number;
}

interface EditPayRow {
  method: PaymentMethod;
  amount: string;
}

const METHOD_LABELS: Record<Lang, Record<string, string>> = {
  ar: { cash: 'كاش', visa: 'فيزا', instapay: 'إنستا باي', wallet: 'فودافون كاش', mixed: 'دفع مقسّم' },
  en: { cash: 'Cash', visa: 'Visa', instapay: 'InstaPay', wallet: 'Vodafone Cash', mixed: 'Split' },
};

export function ReceiptModal({ invoice, lang, settings, role, onUpdated, onClose }: ReceiptModalProps) {
  const [shareHint, setShareHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRefundBox, setShowRefundBox] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<'original' | PaymentMethod>('original');

  // Edit Invoice & Payment state
  const [editMode, setEditMode] = useState(false);
  const [editItems, setEditItems] = useState<EditItemRow[]>([]);
  const [editDiscount, setEditDiscount] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [editPayments, setEditPayments] = useState<EditPayRow[]>([]);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    setEditMode(false);
    setShowRefundBox(false);
    setShareHint('');
    setEditError('');
  }, [invoice?.id]);

  if (!invoice) return null;
  const t = translations[lang];
  const mLabels = METHOD_LABELS[lang];
  const clinicName = settings?.clinic_name || 'jBeauty';
  const clinicAddr = lang === 'ar' ? settings?.address_ar : settings?.address_en;
  const footerText = (lang === 'ar' ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;

  const openEditMode = () => {
    setEditItems(
      (invoice.items || []).map((it) => ({
        catalog_id: it.catalog_id ?? null,
        item_type: it.item_type,
        name_ar: it.name_ar,
        name_en: it.name_en,
        staff_id: it.staff_id ?? null,
        qty: Number(it.qty || 1),
        unit_price: Number(it.unit_price || 0),
      }))
    );
    setEditDiscount(String(invoice.discount || 0));
    setEditNotes(invoice.notes || '');
    const positivePays = (invoice.payments || []).filter((p) => Number(p.amount) > 0);
    if (positivePays.length > 0) {
      setEditPayments(
        positivePays.map((p) => ({
          method: (['cash', 'visa', 'instapay', 'wallet'].includes(p.method) ? p.method : 'cash') as PaymentMethod,
          amount: String(p.amount),
        }))
      );
    } else {
      setEditPayments([{ method: 'cash', amount: String(invoice.paid_amount || 0) }]);
    }
    setEditError('');
    setShowRefundBox(false);
    setEditMode(true);
  };

  // Live recalculated totals during Edit Mode
  const editSubtotal = editItems.reduce((s, it) => s + Math.max(0, Number(it.unit_price) || 0) * Math.max(1, Number(it.qty) || 1), 0);
  const editDiscNum = Math.max(0, Number(editDiscount) || 0);
  const taxRate = Number(settings?.tax_rate || 0);
  const editTaxable = Math.max(0, editSubtotal - editDiscNum);
  const editTax = Math.round((editTaxable * taxRate) / 100);
  const editTotal = editTaxable + editTax;
  const editPaidSum = editPayments.reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0);
  const editRemaining = Math.max(0, editTotal - Math.min(editPaidSum, editTotal));

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editItems.length === 0) {
      setEditError(lang === 'ar' ? 'يجب أن تحتوي الفاتورة على بند واحد على الأقل' : 'Invoice must have at least one item');
      return;
    }
    setBusy(true);
    setEditError('');
    try {
      const updated = await api.updateInvoice(invoice.id, {
        items: editItems,
        discount: editDiscNum,
        notes: editNotes,
        payments: editPayments
          .filter((p) => Number(p.amount) > 0)
          .map((p) => ({ method: p.method, amount: Number(p.amount) })),
      });
      setEditMode(false);
      onUpdated?.(updated);
    } catch (err: any) {
      setEditError(err?.message || (lang === 'ar' ? 'تعذر حفظ التعديل' : 'Could not save edit'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.refundInvoice(invoice.id, refundReason, refundMethod);
      setShowRefundBox(false);
      setRefundReason('');
      setRefundMethod('original');
      onUpdated?.(updated);
    } finally {
      setBusy(false);
    }
  };

  const downloadBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clinicName}-${invoice.invoice_no}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadImage = async () => {
    setBusy(true);
    try {
      const blob = await renderReceiptToPngBlob(invoice, lang, settings);
      downloadBlob(blob);
    } finally {
      setBusy(false);
    }
  };

  const handleWhatsApp = async () => {
    setBusy(true);
    setShareHint('');
    try {
      const blob = await renderReceiptToPngBlob(invoice, lang, settings);
      const file = new File([blob], `${clinicName}-${invoice.invoice_no}.png`, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${clinicName} — ${invoice.invoice_no}`,
        });
        return;
      }

      let copiedImage = false;
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          copiedImage = true;
        } catch {
          copiedImage = false;
        }
      }

      const phone = (invoice.client_phone || '').replace(/[^0-9]/g, '');
      const intlPhone = phone.startsWith('0') ? `2${phone}` : phone;
      window.open(`https://wa.me/${intlPhone}`, '_blank', 'noopener,noreferrer');

      setShareHint(
        copiedImage
          ? lang === 'ar'
            ? 'صورة الفاتورة اتنسخت — اضغط Cmd+V (أو Ctrl+V) جوه شات واتساب لإرسالها.'
            : 'Receipt image copied — press Cmd+V / Ctrl+V inside WhatsApp chat.'
          : lang === 'ar'
          ? 'اضغط "حفظ صورة" أو افتح من الموبايل للإرسال المباشر.'
          : 'Click Save Image or open on mobile for direct sharing.'
      );
    } finally {
      setBusy(false);
    }
  };

  // Group positive payments per method for crisp receipt display
  const paymentSummaryLines = (() => {
    const map = new Map<string, number>();
    for (const p of invoice.payments || []) {
      const amt = Number(p.amount || 0);
      if (amt <= 0) continue;
      map.set(p.method, (map.get(p.method) || 0) + amt);
    }
    return Array.from(map.entries());
  })();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: editMode ? 540 : 440, padding: 0, overflow: 'hidden', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ height: 5, background: '#F4C9D6', flexShrink: 0 }} />

        <div style={{ padding: '16px 22px 22px', overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div style={{ fontWeight: 800, color: '#4A182B', fontSize: '0.92rem' }}>
              {editMode
                ? lang === 'ar'
                  ? `تعديل الفاتورة ${invoice.invoice_no}`
                  : `Edit Invoice ${invoice.invoice_no}`
                : ''}
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: '#7b5b67', cursor: 'pointer', padding: 4 }}
            >
              <X size={18} />
            </button>
          </div>

          {editMode ? (
            <form onSubmit={handleSaveEdit} style={{ display: 'grid', gap: 14 }}>
              {editError && (
                <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fff5f7', border: '1px solid #f3c3cf', color: '#9f1239', fontSize: '0.82rem', fontWeight: 700 }}>
                  {editError}
                </div>
              )}

              {/* Items Editor */}
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#4A182B', marginBottom: 6 }}>
                  {lang === 'ar' ? 'البنود والأسعار:' : 'Items & Prices:'}
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {editItems.map((it, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 64px 92px auto',
                        gap: 6,
                        alignItems: 'center',
                        background: '#FAF6F8',
                        padding: '7px 8px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ fontSize: '0.83rem', fontWeight: 700 }}>
                        {lang === 'ar' ? it.name_ar : it.name_en}
                      </div>
                      <input
                        type="number"
                        min={1}
                        className="input tabular"
                        style={{ padding: '4px 6px', textAlign: 'center', fontSize: '0.82rem' }}
                        value={it.qty}
                        onChange={(e) =>
                          setEditItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, qty: Math.max(1, Number(e.target.value) || 1) } : row))
                          )
                        }
                        title={t.qty}
                      />
                      <input
                        type="number"
                        min={0}
                        className="input tabular"
                        style={{ padding: '4px 6px', textAlign: 'end', fontSize: '0.82rem', fontWeight: 700 }}
                        value={it.unit_price}
                        onChange={(e) =>
                          setEditItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, unit_price: Math.max(0, Number(e.target.value) || 0) } : row))
                          )
                        }
                        title={t.price}
                      />
                      {editItems.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ padding: '4px 6px' }}
                          onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Discount & Notes */}
              <div className="form-row">
                <div>
                  <label className="form-label">{lang === 'ar' ? 'الخصم (ج.م)' : 'Discount (EGP)'}</label>
                  <input
                    type="number"
                    min={0}
                    className="input tabular"
                    value={editDiscount}
                    onChange={(e) => setEditDiscount(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">{lang === 'ar' ? 'ملاحظات' : 'Notes'}</label>
                  <input
                    className="input"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder={lang === 'ar' ? 'اختياري...' : 'Optional...'}
                  />
                </div>
              </div>

              {/* Payment Method & Split Editor */}
              <div style={{ background: '#FDF7F9', border: '1px solid #F4C9D6', borderRadius: 10, padding: 12, display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#4A182B' }}>
                    {lang === 'ar' ? 'طريقة الدفع / تقسيم الدفع:' : 'Payment Method / Split:'}
                  </span>
                  <span className="tabular" style={{ fontSize: '0.86rem', fontWeight: 800, color: '#4A182B' }}>
                    {lang === 'ar' ? `الإجمالي: ${formatMoney(editTotal, lang)}` : `Total: ${formatMoney(editTotal, lang)}`}
                  </span>
                </div>

                {/* 1-click full payment method switchers */}
                <div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: 5 }}>
                    {lang === 'ar' ? 'تحويل المبلغ بالكامل إلى:' : 'Switch full amount to:'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                    {(['cash', 'visa', 'instapay', 'wallet'] as PaymentMethod[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{
                          fontSize: '0.75rem',
                          padding: '6px 4px',
                          background: editPayments.length === 1 && editPayments[0].method === m ? '#4A182B' : '#fff',
                          color: editPayments.length === 1 && editPayments[0].method === m ? '#fff' : '#4A182B',
                        }}
                        onClick={() => setEditPayments([{ method: m, amount: String(editTotal) }])}
                      >
                        {mLabels[m]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 1-click split presets */}
                <div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: 5 }}>
                    {lang === 'ar' ? 'تقسيم سريع (نص ونص):' : 'Quick 50/50 split:'}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {(
                      [
                        ['cash', 'visa', lang === 'ar' ? 'نص كاش + نص فيزا' : 'Cash + Visa'],
                        ['cash', 'instapay', lang === 'ar' ? 'نص كاش + نص إنستا باي' : 'Cash + InstaPay'],
                        ['cash', 'wallet', lang === 'ar' ? 'نص كاش + نص فودافون كاش' : 'Cash + VF Cash'],
                      ] as const
                    ).map(([m1, m2, lbl]) => (
                      <button
                        key={lbl}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.73rem', padding: '4px 8px' }}
                        onClick={() => {
                          const half = Math.floor(editTotal / 2);
                          setEditPayments([
                            { method: m1, amount: String(half) },
                            { method: m2, amount: String(Math.max(0, editTotal - half)) },
                          ]);
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom payment lines */}
                <div style={{ display: 'grid', gap: 6 }}>
                  {editPayments.map((p, idx) => (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6, alignItems: 'center' }}>
                      <select
                        className="select"
                        value={p.method}
                        onChange={(e) =>
                          setEditPayments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, method: e.target.value as PaymentMethod } : row))
                          )
                        }
                      >
                        <option value="cash">{mLabels.cash}</option>
                        <option value="visa">{mLabels.visa}</option>
                        <option value="instapay">{mLabels.instapay}</option>
                        <option value="wallet">{mLabels.wallet}</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        className="input tabular"
                        style={{ fontWeight: 700, textAlign: 'end' }}
                        value={p.amount}
                        onChange={(e) =>
                          setEditPayments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row))
                          )
                        }
                      />
                      {editPayments.length > 1 ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setEditPayments((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      ) : (
                        <span style={{ width: 26 }} />
                      )}
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setEditPayments((prev) => [
                          ...prev,
                          { method: 'visa', amount: String(editRemaining > 0 ? editRemaining : 0) },
                        ])
                      }
                    >
                      <Plus size={13} />
                      {lang === 'ar' ? 'إضافة وسيلة دفع أخرى' : 'Add payment line'}
                    </button>
                    {editRemaining > 0 && editPayments.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          setEditPayments((prev) =>
                            prev.map((row, i) =>
                              i === prev.length - 1
                                ? { ...row, amount: String((Number(row.amount) || 0) + editRemaining) }
                                : row
                            )
                          )
                        }
                      >
                        {lang === 'ar' ? `أكمل الباقي (${editRemaining})` : `Fill remainder (${editRemaining})`}
                      </button>
                    )}
                  </div>
                </div>

                {/* Reconciliation Summary */}
                <div style={{ borderTop: '1px solid #F4C9D6', paddingTop: 8, display: 'grid', gap: 4, fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'إجمالي المدفوع:' : 'Total Paid:'}</span>
                    <strong className="tabular" style={{ color: 'var(--emerald)' }}>
                      {formatMoney(Math.min(editPaidSum, editTotal), lang)}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'المتبقي على العميل:' : 'Remaining Balance:'}</span>
                    <strong className="tabular" style={{ color: editRemaining > 0 ? 'var(--rose)' : 'var(--text-muted)' }}>
                      {formatMoney(editRemaining, lang)}
                    </strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
                  {busy
                    ? lang === 'ar'
                      ? 'جاري الحفظ...'
                      : 'Saving...'
                    : lang === 'ar'
                      ? 'حفظ التعديل وتحديث الخزنة'
                      : 'Save Changes & Update Treasury'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditMode(false)}>
                  {t.cancel}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Harmonious Boutique Clinic Receipt Layout */}
              <div className="printable-receipt" style={{ background: '#fff', border: '1px solid #EADCE1', borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ textAlign: 'center', padding: '18px 16px 14px', background: '#FDF6F8', borderBottom: '1px solid #F1E2E8' }}>
                  <div className="wordmark" style={{ fontSize: '2rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 1 }}>
                    {clinicName}
                  </div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#6D545E', marginTop: 6 }}>
                    {lang === 'ar' ? 'د. جومانه' : 'Dr. Jomana'}
                  </div>
                  {clinicAddr && (
                    <div style={{ fontSize: '0.74rem', color: '#7C6770', marginTop: 3, lineHeight: 1.5 }}>
                      {clinicAddr}
                    </div>
                  )}
                  {settings?.phone && (
                    <div className="tabular" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#7C6770', marginTop: 2 }}>
                      {settings.phone}
                    </div>
                  )}
                  {invoice.is_refunded ? (
                    <div style={{ marginTop: 8, display: 'inline-block', padding: '3px 10px', borderRadius: 99, background: '#FFF1F3', color: '#BE123C', fontWeight: 700, fontSize: '0.75rem' }}>
                      {t.refundedBadge}
                    </div>
                  ) : null}
                </div>

                <div style={{ padding: '14px 16px 16px', display: 'grid', gap: 12 }}>
                  {/* 2-Column Structured Metadata Box */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '8px 12px',
                      padding: '10px 12px',
                      borderRadius: 11,
                      background: '#FAF7F8',
                      border: '1px solid #EFE6E9',
                      fontSize: '0.78rem',
                    }}
                  >
                    <div>
                      <div style={{ color: '#8B767F', fontSize: '0.7rem', fontWeight: 600 }}>{t.invoiceNo}</div>
                      <strong className="tabular" dir="ltr" style={{ color: '#4A182B', fontSize: '0.84rem', display: 'inline-block' }}>
                        {invoice.invoice_no}
                      </strong>
                    </div>
                    <div style={{ textAlign: 'end' }}>
                      <div style={{ color: '#8B767F', fontSize: '0.7rem', fontWeight: 600 }}>{lang === 'ar' ? 'التاريخ' : 'Date'}</div>
                      <div className="tabular" style={{ color: '#5D4B52', fontWeight: 600, fontSize: '0.76rem', direction: 'ltr', textAlign: 'left' }}>
                        {String(invoice.created_at || '').replace('T', ' ').slice(0, 16)}
                      </div>
                    </div>
                    <div style={{ gridColumn: invoice.client_phone ? undefined : '1 / -1' }}>
                      <span style={{ color: '#8B767F' }}>{t.client}: </span>
                      <strong style={{ color: '#1E1418' }}>{invoice.client_name || t.walkInClient}</strong>
                    </div>
                    {invoice.client_phone && (
                      <div style={{ textAlign: 'left', direction: 'ltr', color: '#5D4B52', fontWeight: 600 }} className="tabular">
                        {invoice.client_phone}
                      </div>
                    )}
                  </div>

                  {/* Clean Services Table */}
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#F7F1F3',
                        color: '#735D66',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                      }}
                    >
                      <span>{lang === 'ar' ? 'الخدمة / الجلسة' : 'Treatment / Item'}</span>
                      <span>{lang === 'ar' ? 'المبلغ' : 'Amount'}</span>
                    </div>
                    {(invoice.items || []).map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '9px 10px',
                          borderBottom: '1px solid #F2EAED',
                          fontSize: '0.85rem',
                          gap: 10,
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 600, color: '#1E1418' }}>{lang === 'ar' ? item.name_ar : item.name_en}</span>
                          {item.qty > 1 && <span className="tabular" style={{ color: '#7b5b67' }}> ×{item.qty}</span>}
                        </div>
                        <strong className="tabular" style={{ color: '#4A182B', whiteSpace: 'nowrap' }}>
                          {formatMoney(item.line_total, lang)}
                        </strong>
                      </div>
                    ))}
                  </div>

                  {/* Rounded Totals Summary Card */}
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: '#FDF6F8',
                      border: '1px solid #F4D8E2',
                      display: 'grid',
                      gap: 7,
                      fontSize: '0.84rem',
                    }}
                  >
                    {(invoice.discount > 0 || Number(invoice.tax_amount || 0) > 0) && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#78626B' }}>
                        <span>{t.subtotal}</span>
                        <span className="tabular">{formatMoney(invoice.subtotal, lang)}</span>
                      </div>
                    )}
                    {invoice.discount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4A182B', fontWeight: 700 }}>
                        <span>
                          {invoice.promo_name
                            ? `${t.discount} (${invoice.promo_name}${Number(invoice.promo_percent || 0) > 0 ? ` ${invoice.promo_percent}%` : ''})`
                            : t.discount}
                        </span>
                        <span className="tabular" style={{ color: '#BE123C' }}>- {formatMoney(invoice.discount, lang)}</span>
                      </div>
                    )}
                    {Number(invoice.tax_amount || 0) > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#78626B' }}>
                        <span>{t.tax}</span>
                        <span className="tabular">+ {formatMoney(Number(invoice.tax_amount), lang)}</span>
                      </div>
                    )}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 800,
                        fontSize: '1.02rem',
                        color: '#4A182B',
                        paddingTop: invoice.discount > 0 || Number(invoice.tax_amount || 0) > 0 ? 6 : 0,
                        borderTop: invoice.discount > 0 || Number(invoice.tax_amount || 0) > 0 ? '1px solid #EBD2DC' : 'none',
                      }}
                    >
                      <span>{lang === 'ar' ? 'الإجمالي النهائي' : t.total}</span>
                      <span className="tabular">{formatMoney(invoice.total, lang)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#166534' }}>
                      <span>{t.paid}</span>
                      <span className="tabular">{formatMoney(invoice.paid_amount, lang)}</span>
                    </div>

                    {paymentSummaryLines.length > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#78626B', gap: 8 }}>
                        <span>{lang === 'ar' ? 'طريقة الدفع' : 'Payment'}</span>
                        <span className="tabular" style={{ textAlign: 'end', fontWeight: 700, color: '#4A182B' }}>
                          {paymentSummaryLines.map(([m, amt]) => (paymentSummaryLines.length === 1 ? mLabels[m] || m : `${mLabels[m] || m}: ${formatMoney(amt, lang)}`)).join(' + ')}
                        </span>
                      </div>
                    )}

                    {invoice.remaining_amount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#BE123C', fontWeight: 700 }}>
                        <span>{t.remaining}</span>
                        <span className="tabular">{formatMoney(invoice.remaining_amount, lang)}</span>
                      </div>
                    )}
                  </div>

                  {invoice.notes && (
                    <div style={{ fontSize: '0.78rem', color: '#6b5c62', textAlign: 'center' }}>
                      {invoice.notes}
                    </div>
                  )}

                  {invoice.promo_name && invoice.discount > 0 && (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 9,
                        background: '#FDF2F6',
                        border: '1px solid #F4C9D6',
                        color: '#4A182B',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        textAlign: 'center',
                      }}
                    >
                      {settings?.promo_footer_ar || `تم تطبيق ${invoice.promo_name} — أهلاً بكِ في ${clinicName}`}
                    </div>
                  )}

                  <div style={{ textAlign: 'center', fontSize: '0.75rem', color: '#8A767E', fontWeight: 600 }}>
                    {footerText}
                  </div>
                </div>
              </div>

              {shareHint && (
                <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 6, background: '#fdf6f8', border: '1px solid #ebd9e0', color: '#4A182B', fontSize: '0.78rem', fontWeight: 600 }}>
                  {shareHint}
                </div>
              )}

              {/* Primary receipt actions */}
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={handleWhatsApp}>
                  <MessageCircle size={15} />
                  {lang === 'ar' ? 'واتساب' : 'WhatsApp'}
                </button>
                <button className="btn btn-secondary" onClick={() => window.print()}>
                  <Printer size={15} />
                  {lang === 'ar' ? 'طباعة' : 'Print'}
                </button>
                <button className="btn btn-secondary" disabled={busy} onClick={handleDownloadImage} title="PNG">
                  <Download size={15} />
                </button>
              </div>

              {/* Edit Invoice / Switch Payment Method button (available for any non-refunded real invoice) */}
              {!invoice.is_refunded && invoice.id > 0 && !showRefundBox && (
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={openEditMode}>
                    <Pencil size={14} />
                    {lang === 'ar' ? 'تعديل الفاتورة / طريقة الدفع' : 'Edit Invoice / Payment'}
                  </button>
                  {role === 'admin' && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ paddingInline: 12 }}
                      onClick={() => setShowRefundBox(true)}
                      title={t.refundInvoice}
                    >
                      <RotateCcw size={14} />
                      {lang === 'ar' ? 'مرتجع' : 'Refund'}
                    </button>
                  )}
                </div>
              )}

              {showRefundBox && (
                <form
                  onSubmit={handleConfirmRefund}
                  style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#fff5f7', border: '1px solid #f3c3cf', display: 'grid', gap: 8 }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#9f1239' }}>{t.refundInvoice}</div>
                  <select
                    className="select"
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as any)}
                  >
                    <option value="original">
                      {lang === 'ar' ? 'رد بنفس طرق الدفع الأصلية (موصى به)' : 'Reverse original payment methods (Recommended)'}
                    </option>
                    <option value="cash">{lang === 'ar' ? 'رد المبلغ بالكامل كاش من الدرج' : 'Refund full amount in Cash'}</option>
                    <option value="visa">{lang === 'ar' ? 'رد عبر فيزا' : 'Refund via Visa'}</option>
                    <option value="instapay">{lang === 'ar' ? 'رد عبر إنستا باي' : 'Refund via InstaPay'}</option>
                    <option value="wallet">{lang === 'ar' ? 'رد عبر فودافون كاش' : 'Refund via Vodafone Cash'}</option>
                  </select>
                  <input
                    className="input"
                    placeholder={lang === 'ar' ? 'سبب الاسترجاع...' : 'Refund reason...'}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    required
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="btn btn-danger btn-sm" style={{ flex: 1 }} disabled={busy}>
                      {lang === 'ar' ? 'تأكيد المرتجع' : 'Confirm Refund'}
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowRefundBox(false)}>
                      {t.cancel}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
