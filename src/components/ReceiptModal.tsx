import { useState } from 'react';
import { Printer, MessageCircle, Download, X, RotateCcw } from 'lucide-react';
import { ClinicSettings, Invoice, Lang, UserRole } from '../types';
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

export function ReceiptModal({ invoice, lang, settings, role, onUpdated, onClose }: ReceiptModalProps) {
  const [shareHint, setShareHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRefundBox, setShowRefundBox] = useState(false);
  const [refundReason, setRefundReason] = useState('');

  if (!invoice) return null;
  const t = translations[lang];
  const clinicName = settings?.clinic_name || 'jBeauty';
  const clinicAddr = lang === 'ar' ? settings?.address_ar : settings?.address_en;
  const footerText = (lang === 'ar' ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.refundInvoice(invoice.id, refundReason);
    setShowRefundBox(false);
    setRefundReason('');
    onUpdated?.(updated);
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 440, padding: 0, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        {/* Thin Peony top bar */}
        <div style={{ height: 5, background: '#F4C9D6' }} />

        <div style={{ padding: '16px 22px 22px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: '#7b5b67', cursor: 'pointer', padding: 4 }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Real Paper Receipt Layout */}
          <div className="printable-receipt" style={{ background: '#fff' }}>
            <div style={{ textAlign: 'center', paddingBottom: 14, borderBottom: '1px solid #e8dfe2' }}>
              <div className="wordmark" style={{ fontSize: '1.9rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 1 }}>
                {clinicName}
              </div>
              <div style={{ fontSize: '0.76rem', color: '#6b5c62', marginTop: 4 }}>
                {[lang === 'ar' ? 'د. جومانه' : 'Dr. Jomana', clinicAddr, settings?.phone].filter(Boolean).join(' • ')}
              </div>
              {invoice.is_refunded ? (
                <div style={{ marginTop: 6, color: '#9f1239', fontWeight: 700, fontSize: '0.78rem' }}>
                  {t.refundedBadge}
                </div>
              ) : null}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: '0.8rem', padding: '12px 0', borderBottom: '1px solid #e8dfe2' }}>
              <div>
                <span style={{ color: '#7b5b67' }}>{t.invoiceNo}: </span>
                <strong className="tabular">{invoice.invoice_no}</strong>
              </div>
              <div style={{ textAlign: 'end', color: '#7b5b67' }} className="tabular">
                {invoice.created_at}
              </div>
              <div>
                <span style={{ color: '#7b5b67' }}>{t.client}: </span>
                <strong>{invoice.client_name || t.walkInClient}</strong>
              </div>
              <div style={{ textAlign: 'end', color: '#7b5b67' }} className="tabular">
                {invoice.client_phone || ''}
              </div>
            </div>

            <div style={{ padding: '10px 0' }}>
              {(invoice.items || []).map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 0',
                    borderBottom: '1px solid #f4edf0',
                    fontSize: '0.86rem',
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 600 }}>{lang === 'ar' ? item.name_ar : item.name_en}</span>
                    {item.qty > 1 && <span className="tabular" style={{ color: '#7b5b67' }}> ×{item.qty}</span>}
                  </div>
                  <strong className="tabular">{formatMoney(item.line_total, lang)}</strong>
                </div>
              ))}
            </div>

            <div style={{ paddingTop: 10, borderTop: '1.5px solid #4A182B', display: 'grid', gap: 6, fontSize: '0.86rem' }}>
              {(invoice.discount > 0 || Number(invoice.tax_amount || 0) > 0) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b5c62' }}>
                  <span>{t.subtotal}</span>
                  <span className="tabular">{formatMoney(invoice.subtotal, lang)}</span>
                </div>
              )}
              {invoice.discount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b5c62' }}>
                  <span>{t.discount}</span>
                  <span className="tabular">- {formatMoney(invoice.discount, lang)}</span>
                </div>
              )}
              {Number(invoice.tax_amount || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b5c62' }}>
                  <span>{t.tax}</span>
                  <span className="tabular">+ {formatMoney(Number(invoice.tax_amount), lang)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.02rem', color: '#4A182B' }}>
                <span>{t.total}</span>
                <span className="tabular">{formatMoney(invoice.total, lang)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>{t.paid}</span>
                <span className="tabular">{formatMoney(invoice.paid_amount, lang)}</span>
              </div>
              {invoice.remaining_amount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9f1239', fontWeight: 700 }}>
                  <span>{t.remaining}</span>
                  <span className="tabular">{formatMoney(invoice.remaining_amount, lang)}</span>
                </div>
              )}
            </div>

            {invoice.notes && (
              <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#6b5c62', textAlign: 'center' }}>
                {invoice.notes}
              </div>
            )}

            <div style={{ textAlign: 'center', marginTop: 16, fontSize: '0.75rem', color: '#8c7a81' }}>
              {footerText}
            </div>
          </div>

          {shareHint && (
            <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 6, background: '#fdf6f8', border: '1px solid #ebd9e0', color: '#4A182B', fontSize: '0.78rem', fontWeight: 600 }}>
              {shareHint}
            </div>
          )}

          {/* Clean, natural action buttons */}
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

          {role === 'admin' && !invoice.is_refunded && !showRefundBox && (
            <button
              type="button"
              onClick={() => setShowRefundBox(true)}
              style={{
                marginTop: 10,
                width: '100%',
                background: 'none',
                border: 'none',
                color: '#9f1239',
                fontFamily: 'inherit',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: 4,
              }}
            >
              <RotateCcw size={13} />
              {t.refundInvoice}
            </button>
          )}

          {showRefundBox && (
            <form
              onSubmit={handleConfirmRefund}
              style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'grid', gap: 8 }}
            >
              <input
                className="input"
                placeholder={t.refundReasonPrompt}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                autoFocus
              />
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowRefundBox(false)}>
                  {t.cancel}
                </button>
                <button type="submit" className="btn btn-danger btn-sm">
                  {lang === 'ar' ? 'تأكيد المرتجع' : 'Confirm Refund'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
