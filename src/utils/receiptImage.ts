import { ClinicSettings, Invoice, Lang } from '../types';
import { formatMoney, translations } from '../i18n';

export async function renderReceiptToPngBlob(
  invoice: Invoice,
  lang: Lang,
  settings: ClinicSettings | null
): Promise<Blob> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const t = translations[lang];
  const isRtl = lang === 'ar';
  const items = invoice.items || [];

  const scale = 2;
  const width = 440;
  const baseHeight = 410 + items.length * 46 + (invoice.notes ? 44 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = baseHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Canvas background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, baseHeight);

  // Top Peony Header Banner
  ctx.fillStyle = '#F4C9D6';
  ctx.fillRect(0, 0, width, 104);

  // Clinic Wordmark
  ctx.fillStyle = '#4A182B';
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 36px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(settings?.clinic_name || 'jBeauty', width / 2, 50);

  // Subtitle / Address / Phone
  const sub =
    (isRtl ? settings?.address_ar : settings?.address_en) ||
    (isRtl ? 'د. جومانه • عيادة التجميل اللا جراحي' : 'Dr. Jomana • Aesthetics Clinic');
  const contactLine = settings?.phone ? `${sub} • ${settings.phone}` : sub;
  ctx.font = '600 13px "Cairo", "Inter", sans-serif';
  ctx.fillStyle = '#4A182B';
  ctx.fillText(contactLine, width / 2, 78);

  // Subtle bottom border of header
  ctx.strokeStyle = '#E4B5C4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 104);
  ctx.lineTo(width, 104);
  ctx.stroke();

  const pad = 26;
  const startX = isRtl ? width - pad : pad;
  const endX = isRtl ? pad : width - pad;
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  let y = 132;

  // Invoice Meta
  ctx.font = '700 14px "Cairo", "Inter", sans-serif';
  ctx.fillStyle = '#2A121B';
  ctx.textAlign = alignStart;
  ctx.fillText(`${t.invoiceNo}: ${invoice.invoice_no}`, startX, y);

  ctx.textAlign = alignEnd;
  ctx.fillStyle = '#7B5B67';
  ctx.font = '600 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(invoice.created_at || '', endX, y);

  y += 24;
  ctx.textAlign = alignStart;
  ctx.fillStyle = '#2A121B';
  ctx.font = '600 13px "Cairo", "Inter", sans-serif';
  ctx.fillText(`${t.client}: ${invoice.client_name || t.walkInClient}`, startX, y);

  // Status Pill
  const statusText = invoice.is_refunded
    ? t.refundedBadge
    : invoice.status === 'paid'
    ? t.statusPaid
    : invoice.status === 'partial'
    ? t.statusPartial
    : t.statusUnpaid;
  ctx.textAlign = alignEnd;
  ctx.fillStyle = invoice.is_refunded
    ? '#BE123C'
    : invoice.status === 'paid'
    ? '#0F766E'
    : '#B45309';
  ctx.font = '700 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(statusText, endX, y);

  // Dashed divider
  y += 18;
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#DFC4CE';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  ctx.restore();

  // Items Header
  y += 22;
  ctx.fillStyle = '#7B5B67';
  ctx.font = '700 12px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(t.item, startX, y);
  ctx.textAlign = alignEnd;
  ctx.fillText(t.price, endX, y);

  y += 10;
  ctx.strokeStyle = '#F0E1E6';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();

  // Items List
  for (const item of items) {
    y += 26;
    const itemName = `${isRtl ? item.name_ar : item.name_en}${item.qty > 1 ? ` ×${item.qty}` : ''}`;
    ctx.fillStyle = '#2A121B';
    ctx.font = '700 13px "Cairo", "Inter", sans-serif';
    ctx.textAlign = alignStart;
    ctx.fillText(itemName.slice(0, 34), startX, y);

    ctx.textAlign = alignEnd;
    ctx.fillStyle = '#4A182B';
    ctx.font = '700 13px "Cairo", "Inter", sans-serif';
    ctx.fillText(formatMoney(item.line_total, lang), endX, y);

    y += 16;
    ctx.strokeStyle = '#F7EEF1';
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }

  // Totals Box
  y += 22;
  const drawTotalRow = (label: string, val: string, color = '#2A121B', bold = false, size = 13) => {
    ctx.font = `${bold ? '800' : '600'} ${size}px "Cairo", "Inter", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = alignStart;
    ctx.fillText(label, startX, y);
    ctx.textAlign = alignEnd;
    ctx.fillText(val, endX, y);
    y += 24;
  };

  drawTotalRow(t.subtotal, formatMoney(invoice.subtotal, lang), '#7B5B67', false, 13);
  if (invoice.discount > 0) {
    drawTotalRow(t.discount, `- ${formatMoney(invoice.discount, lang)}`, '#0F766E', false, 13);
  }
  if (Number(invoice.tax_amount || 0) > 0) {
    drawTotalRow(t.tax, `+ ${formatMoney(Number(invoice.tax_amount), lang)}`, '#7B5B67', false, 13);
  }

  // Highlighted Total Bar
  ctx.fillStyle = '#FCEEF2';
  ctx.fillRect(pad - 6, y - 16, width - (pad - 6) * 2, 34);
  y += 6;
  drawTotalRow(t.total, formatMoney(invoice.total, lang), '#4A182B', true, 16);
  y += 4;

  drawTotalRow(t.paid, formatMoney(invoice.paid_amount, lang), '#0F766E', true, 14);
  if (invoice.remaining_amount > 0) {
    drawTotalRow(t.remaining, formatMoney(invoice.remaining_amount, lang), '#BE123C', true, 14);
  }

  if (invoice.notes) {
    ctx.fillStyle = '#7B5B67';
    ctx.font = '600 12px "Cairo", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(invoice.notes.slice(0, 52), width / 2, y + 6);
    y += 28;
  }

  // Footer
  const footer =
    (isRtl ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;
  ctx.fillStyle = '#7B5B67';
  ctx.font = '600 12px "Cairo", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(footer, width / 2, baseHeight - 24);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render receipt PNG'));
    }, 'image/png');
  });
}
