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
  const width = 420;
  const baseHeight = 380 + items.length * 42 + (invoice.notes ? 36 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = baseHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Pure white paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, baseHeight);

  // Subtle 4px Peony top bar (clean editorial accent, not a giant colored box)
  ctx.fillStyle = '#F4C9D6';
  ctx.fillRect(0, 0, width, 5);

  const pad = 28;
  const startX = isRtl ? width - pad : pad;
  const endX = isRtl ? pad : width - pad;
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  // Clinic Name
  ctx.fillStyle = '#4A182B';
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(settings?.clinic_name || 'jBeauty', width / 2, 52);

  // Clinic Info
  const addr = isRtl ? settings?.address_ar : settings?.address_en;
  const infoLine = [isRtl ? 'د. جومانه' : 'Dr. Jomana', addr, settings?.phone].filter(Boolean).join(' • ');
  ctx.fillStyle = '#6b5c62';
  ctx.font = '500 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(infoLine, width / 2, 74);

  // Clean hairline rule
  ctx.strokeStyle = '#e8dfe2';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, 92);
  ctx.lineTo(width - pad, 92);
  ctx.stroke();

  let y = 116;

  // Invoice number & Date
  ctx.fillStyle = '#1f1619';
  ctx.font = '700 13px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(`${t.invoiceNo}: ${invoice.invoice_no}`, startX, y);

  ctx.textAlign = alignEnd;
  ctx.fillStyle = '#6b5c62';
  ctx.font = '500 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(invoice.created_at || '', endX, y);

  y += 22;
  ctx.textAlign = alignStart;
  ctx.fillStyle = '#1f1619';
  ctx.font = '600 13px "Cairo", "Inter", sans-serif';
  ctx.fillText(`${t.client}: ${invoice.client_name || t.walkInClient}`, startX, y);

  if (invoice.client_phone) {
    ctx.textAlign = alignEnd;
    ctx.fillStyle = '#6b5c62';
    ctx.font = '500 12px "Cairo", "Inter", sans-serif';
    ctx.fillText(invoice.client_phone, endX, y);
  }

  y += 18;
  ctx.strokeStyle = '#e8dfe2';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();

  // Items
  y += 20;
  ctx.fillStyle = '#7a6970';
  ctx.font = '700 11.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(t.item, startX, y);
  ctx.textAlign = alignEnd;
  ctx.fillText(t.price, endX, y);

  y += 10;
  ctx.strokeStyle = '#f1e9ec';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();

  for (const item of items) {
    y += 26;
    const itemName = `${isRtl ? item.name_ar : item.name_en}${item.qty > 1 ? ` ×${item.qty}` : ''}`;
    ctx.fillStyle = '#1f1619';
    ctx.font = '600 13px "Cairo", "Inter", sans-serif';
    ctx.textAlign = alignStart;
    ctx.fillText(itemName.slice(0, 34), startX, y);

    ctx.textAlign = alignEnd;
    ctx.font = '700 13px "Cairo", "Inter", sans-serif';
    ctx.fillText(formatMoney(item.line_total, lang), endX, y);

    y += 14;
    ctx.strokeStyle = '#f5eff1';
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }

  // Totals
  y += 22;
  const drawRow = (label: string, val: string, bold = false, size = 13, color = '#1f1619') => {
    ctx.font = `${bold ? '800' : '500'} ${size}px "Cairo", "Inter", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = alignStart;
    ctx.fillText(label, startX, y);
    ctx.textAlign = alignEnd;
    ctx.fillText(val, endX, y);
    y += 23;
  };

  if (invoice.discount > 0 || Number(invoice.tax_amount || 0) > 0) {
    drawRow(t.subtotal, formatMoney(invoice.subtotal, lang), false, 12.5, '#6b5c62');
  }
  if (invoice.discount > 0) {
    const discLabel = invoice.promo_name
      ? `${t.discount} (${invoice.promo_name}${Number(invoice.promo_percent || 0) > 0 ? ` ${invoice.promo_percent}%` : ''})`
      : t.discount;
    drawRow(discLabel, `- ${formatMoney(invoice.discount, lang)}`, Boolean(invoice.promo_name), 12.5, invoice.promo_name ? '#4A182B' : '#6b5c62');
  }
  if (Number(invoice.tax_amount || 0) > 0) {
    drawRow(t.tax, `+ ${formatMoney(Number(invoice.tax_amount), lang)}`, false, 12.5, '#6b5c62');
  }

  // Solid thin dark line before Total
  ctx.strokeStyle = '#4A182B';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pad, y - 12);
  ctx.lineTo(width - pad, y - 12);
  ctx.stroke();

  y += 8;
  drawRow(t.total, formatMoney(invoice.total, lang), true, 16, '#4A182B');
  drawRow(t.paid, formatMoney(invoice.paid_amount, lang), true, 13.5, '#1f1619');
  if (invoice.remaining_amount > 0) {
    drawRow(t.remaining, formatMoney(invoice.remaining_amount, lang), true, 13.5, '#9f1239');
  }

  if (invoice.notes) {
    ctx.fillStyle = '#6b5c62';
    ctx.font = '500 12px "Cairo", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(invoice.notes.slice(0, 52), width / 2, y + 6);
  }

  // Promo closing note + Clean Footer
  if (invoice.promo_name && invoice.discount > 0) {
    const promoNote =
      settings?.promo_footer_ar ||
      `تم تطبيق ${invoice.promo_name} — أهلاً بكِ في ${settings?.clinic_name || 'jBeauty'}`;
    ctx.fillStyle = '#4A182B';
    ctx.font = '700 11.5px "Cairo", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(promoNote.slice(0, 62), width / 2, baseHeight - 40);
  }
  const footer =
    (isRtl ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;
  ctx.fillStyle = '#8c7a81';
  ctx.font = '500 11.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(footer, width / 2, baseHeight - 18);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render receipt PNG'));
    }, 'image/png');
  });
}
