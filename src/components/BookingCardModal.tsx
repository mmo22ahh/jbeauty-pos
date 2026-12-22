import { useEffect, useState } from 'react';
import { MessageCircle, Download, Copy, Check, X } from 'lucide-react';
import { Appointment, ClinicSettings, Lang } from '../types';
import { renderBookingCardToPngBlob } from '../utils/bookingCardImage';
import { buildClientConfirmWhatsAppMsg, toIntlWhatsAppPhone } from '../utils/bookingMessages';

interface BookingCardModalProps {
  appointment: Appointment | null;
  lang: Lang;
  settings: ClinicSettings | null;
  onClose: () => void;
}

export function BookingCardModal({ appointment, lang, settings, onClose }: BookingCardModalProps) {
  const isRtl = lang === 'ar';
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState('');
  const [copiedMsg, setCopiedMsg] = useState(false);

  useEffect(() => {
    let active = true;
    let objUrl = '';
    setHint('');
    setCopiedMsg(false);
    setPreviewUrl('');
    setBlob(null);

    if (!appointment) return;

    renderBookingCardToPngBlob(appointment, lang, settings)
      .then((b) => {
        if (!active) return;
        setBlob(b);
        objUrl = URL.createObjectURL(b);
        setPreviewUrl(objUrl);
      })
      .catch(() => {
        if (active) setHint(isRtl ? 'تعذر تجهيز صورة الكارت' : 'Could not render card image');
      });

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [appointment?.id, appointment?.status, appointment?.appointment_date, appointment?.appointment_time, lang, settings]);

  if (!appointment) return null;

  const clinicName = settings?.clinic_name || 'jBeauty';
  const msgText = buildClientConfirmWhatsAppMsg(appointment, lang, settings);

  const handleDownload = async () => {
    setBusy(true);
    try {
      const targetBlob = blob || (await renderBookingCardToPngBlob(appointment, lang, settings));
      const url = URL.createObjectURL(targetBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${clinicName}-VIP-${appointment.booking_code}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(msgText);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2000);
  };

  const handleWhatsAppShare = async () => {
    setBusy(true);
    setHint('');
    try {
      const targetBlob = blob || (await renderBookingCardToPngBlob(appointment, lang, settings));
      const file = new File([targetBlob], `${clinicName}-VIP-${appointment.booking_code}.png`, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          text: msgText,
          title: `${clinicName} — ${appointment.booking_code}`,
        });
        return;
      }

      let copiedImage = false;
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': targetBlob })]);
          copiedImage = true;
        } catch {
          copiedImage = false;
        }
      }

      const intlPhone = toIntlWhatsAppPhone(appointment.client_phone);
      window.open(
        `https://wa.me/${intlPhone}?text=${encodeURIComponent(msgText)}`,
        '_blank',
        'noopener,noreferrer'
      );

      setHint(
        copiedImage
          ? isRtl
            ? 'تم فتح واتساب بالرسالة الراقية ونسخ صورة الكارت — اضغط Cmd+V (أو Ctrl+V) لإرفاق الكارت.'
            : 'WhatsApp opened with message & card image copied — press Cmd+V / Ctrl+V to attach.'
          : isRtl
          ? 'تم فتح واتساب بالرسالة — يمكنك حفظ الكارت وإرفاقه مباشرة.'
          : 'WhatsApp opened with text — save the card image to attach.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 460, padding: 18, display: 'grid', gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontWeight: 800, fontSize: '1.05rem', margin: 0 }}>
              {isRtl ? 'كارت تأكيد الحجز VIP' : 'VIP Appointment Invitation'}
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {appointment.client_name} • {appointment.booking_code}
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} title={isRtl ? 'إغلاق' : 'Close'}>
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            background: '#F4D5DF',
            borderRadius: 12,
            padding: 6,
            display: 'flex',
            justifyContent: 'center',
            maxHeight: '56vh',
            overflowY: 'auto',
          }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="VIP Appointment Card"
              style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8 }}
            />
          ) : (
            <div style={{ padding: 48, color: '#780828', fontWeight: 700, fontSize: '0.88rem' }}>
              {isRtl ? 'جاري تجهيز كارت الدعوة...' : 'Rendering VIP card...'}
            </div>
          )}
        </div>

        {hint && (
          <div
            style={{
              background: '#FAF3F6',
              border: '1px solid #F1D3DE',
              color: '#780828',
              borderRadius: 10,
              padding: '8px 12px',
              fontSize: '0.78rem',
              fontWeight: 700,
              textAlign: 'center',
            }}
          >
            {hint}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, minWidth: 165 }}
            disabled={busy || !previewUrl}
            onClick={handleWhatsAppShare}
          >
            <MessageCircle size={16} />
            {isRtl ? 'إرسال واتساب (رسالة + كارت)' : 'Send via WhatsApp'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy || !previewUrl} onClick={handleDownload}>
            <Download size={15} />
            {isRtl ? 'حفظ' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleCopyText}>
            {copiedMsg ? <Check size={15} /> : <Copy size={15} />}
            {copiedMsg ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ النص' : 'Copy Text'}
          </button>
        </div>
      </div>
    </div>
  );
}
