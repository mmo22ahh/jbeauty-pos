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

  if (!invoice) return null;
  const t = translations[lang];
  const clinicName = settings?.clinic_name || t.brandName;
  const clinicAddr = lang === 'ar' ? settings?.address_ar : settings?.address_en;
  const footerText = (lang === 'ar' ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;

  const handleRefund = async () => {
    const reason = window.prompt(t.refundReasonPrompt, '');
    if (reason === null) return;
    const updated = await api.refundInvoice(invoice.id, reason);
    onUpdated?.(updated);
  };

  const statusLabel =
    invoice.status === 'paid'
      ? t.statusPaid
      : invoice.status === 'partial'
      ? t.statusPartial
      : t.statusUnpaid;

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

      // 1. Mobile / Tablet native share sheet (sends actual PNG directly to WhatsApp!)
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${clinicName} — ${invoice.invoice_no}`,
        });
        return;
      }

      // 2. Desktop: Copy PNG image to clipboard + open client's WhatsApp chat so Cmd+V / Ctrl+V pastes the image!
      let copiedImage = false;
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          copiedImage = true;
        } catch {
          copiedImage = false;
        }
      }

      if (!copiedImage) {
        downloadBlob(blob);
      }

      const phone = (invoice.client_phone || '').replace(/[^0-9]/g, '');
      const intlPhone = phone.startsWith('0') ? `2${phone}` : phone;
      window.open(`https://wa.me/${intlPhone}`, '_blank', 'noopener,noreferrer');

      setShareHint(
        copiedImage
          ? lang === 'ar'
            ? 'تم نسخ صورة الفاتورة! اضغط Cmd+V أو Ctrl+V جوه شات واتساب لإرسالها فوراً.'
            : 'Receipt image copied! Press Cmd+V / Ctrl+V inside WhatsApp chat to send it.'
          : lang === 'ar'
          ? 'تم تحميل صورة الفاتورة — اسحبها أو أرفقها جوه شات واتساب.'
          : 'Receipt image downloaded — attach it inside the WhatsApp chat.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>{t.receiptTitle}</h3>
          <button className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="receipt-box printable-receipt">
          <div style={{ textAlign: 'center', paddingBottom: 12, borderBottom: '1px dashed var(--border-strong)' }}>
            <div className="wordmark" style={{ fontWeight: 700, fontSize: '1.45rem', color: 'var(--text)' }}>
              {clinicName}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
              {clinicAddr || t.brandSub} {settings?.phone ? `• ${settings.phone}` : ''}
            </div>
            {invoice.is_refunded ? (
              <div style={{ marginTop: 6 }}>
                <span className="badge badge-unpaid">{t.refundedBadge}</span>
              </div>
            ) : null}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: '0.8rem', padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>{t.invoiceNo}: </span>
              <strong className="tabular">{invoice.invoice_no}</strong>
            </div>
            <div style={{ textAlign: 'end' }}>
              <span className={`badge badge-${invoice.status}`}>{statusLabel}</span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>{t.client}: </span>
              <strong>{invoice.client_name || t.walkInClient}</strong>
            </div>
            <div style={{ textAlign: 'end' }} className="tabular">
              {invoice.created_at}
            </div>
          </div>

          <table style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>{t.item}</th>
                <th style={{ textAlign: 'center' }}>{t.qty}</th>
                <th style={{ textAlign: 'end' }}>{t.price}</th>
              </tr>
            </thead>
            <tbody>
              {(invoice.items || []).map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{lang === 'ar' ? item.name_ar : item.name_en}</div>
                    {(item.staff_name_ar || item.staff_name_en) && (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {lang === 'ar' ? item.staff_name_ar : item.staff_name_en}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }} className="tabular">
                    {item.qty}
                  </td>
                  <td style={{ textAlign: 'end', fontWeight: 700 }} className="tabular">
                    {formatMoney(item.line_total, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--border)', display: 'grid', gap: 6, fontSize: '0.86rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>{t.subtotal}</span>
              <span className="tabular">{formatMoney(invoice.subtotal, lang)}</span>
            </div>
            {invoice.discount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--emerald)' }}>
                <span>{t.discount}</span>
                <span className="tabular">- {formatMoney(invoice.discount, lang)}</span>
              </div>
            )}
            {Number(invoice.tax_amount || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>{t.tax}</span>
                <span className="tabular">+ {formatMoney(Number(invoice.tax_amount), lang)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1rem', paddingTop: 4 }}>
              <span>{t.total}</span>
              <span className="tabular">{formatMoney(invoice.total, lang)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--emerald)', fontWeight: 700 }}>
              <span>{t.paid}</span>
              <span className="tabular">{formatMoney(invoice.paid_amount, lang)}</span>
            </div>
            {invoice.remaining_amount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)', fontWeight: 700 }}>
                <span>{t.remaining}</span>
                <span className="tabular">{formatMoney(invoice.remaining_amount, lang)}</span>
              </div>
            )}
          </div>

          {invoice.notes && (
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-muted)', background: 'var(--surface-soft)', padding: '6px 10px', borderRadius: 8 }}>
              {invoice.notes}
            </div>
          )}

          <div style={{ textAlign: 'center', marginTop: 14, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {footerText}
          </div>
        </div>

        {shareHint && (
          <div
            style={{
              marginTop: 12,
              padding: '9px 12px',
              borderRadius: 8,
              background: 'var(--emerald-soft)',
              color: 'var(--emerald)',
              fontSize: '0.82rem',
              fontWeight: 700,
            }}
          >
            {shareHint}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button className="btn btn-emerald" style={{ flex: 1 }} disabled={busy} onClick={handleWhatsApp}>
            <MessageCircle size={16} />
            {lang === 'ar' ? 'إرسال صورة واتساب' : 'Send Image to WhatsApp'}
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={handleDownloadImage}>
            <Download size={16} />
            PNG
          </button>
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} />
            {t.printReceipt}
          </button>
          {role === 'admin' && !invoice.is_refunded && (
            <button className="btn btn-danger" style={{ width: '100%' }} onClick={handleRefund}>
              <RotateCcw size={15} />
              {t.refundInvoice}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
