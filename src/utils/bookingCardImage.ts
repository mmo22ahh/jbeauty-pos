import { Appointment, ClinicSettings, Lang } from '../types';
import { cleanLuxuryServiceTitle, formatLuxuryDate, formatTime12Clean } from './bookingMessages';

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function formatTime12ForCard(t24: string, lang: Lang): string {
  const s = formatTime12Clean(t24, lang);
  return lang === 'ar' ? `\u200F${s}` : s;
}

function formatPriceTag(amount: number, lang: Lang): string {
  const n = Number(amount || 0);
  if (n <= 0) return '';
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
  return lang === 'ar' ? `\u200F${formatted} جنيه` : `${formatted} EGP`;
}

export async function renderBookingCardToPngBlob(
  appt: Appointment,
  lang: Lang,
  settings: ClinicSettings | null
): Promise<Blob> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const isRtl = lang === 'ar';
  const clinicName = (settings?.clinic_name?.trim() || 'JBEAUTY').toUpperCase();
  const svcRaw = (isRtl ? appt.service_name_ar : appt.service_name_en) || appt.service_name_ar || appt.service_name_en;
  const svc = cleanLuxuryServiceTitle(svcRaw) || svcRaw;
  const niceDate = formatLuxuryDate(appt.appointment_date, lang);
  const niceTime = formatTime12ForCard(appt.appointment_time, lang);
  const priceTag = formatPriceTag(appt.price, lang);
  const addr = (isRtl ? settings?.address_ar : settings?.address_en)?.trim() || '';
  const phone = settings?.phone?.trim() || '';
  const clientName = (appt.client_name || '').trim() || (isRtl ? 'عميلتنا العزيزة' : 'Valued Guest');

  const scale = 2;
  const width = 540;
  const outerPad = 24;
  const innerInset = 14;
  const cardX = outerPad;
  const cardW = width - outerPad * 2;
  const contentW = cardW - 64;

  // Measure wrapped text cleanly
  const mCanvas = document.createElement('canvas');
  const mCtx = mCanvas.getContext('2d')!;
  mCtx.font = '600 18px "Cairo", "IBM Plex Sans Arabic", "Inter", sans-serif';
  const svcLines = wrapText(mCtx, svc, contentW - 140);
  mCtx.font = '500 12px "Cairo", "IBM Plex Sans Arabic", "Inter", sans-serif';
  const addrLines = addr ? wrapText(mCtx, addr, contentW - 24) : [];

  const headerH = 140;
  const greetingH = 88;
  const svcRowH = 44 + Math.max(0, svcLines.length - 1) * 24;
  const detailsH = svcRowH + 54 + 46;
  const noteH = 56;
  const footerH = 34 + addrLines.length * 18 + (phone ? 22 : 0);

  const cardH = headerH + greetingH + detailsH + noteH + footerH;
  const totalHeight = outerPad * 2 + cardH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  // Soft J BEAUTY Blush Pink backdrop (#F4D5DF)
  ctx.fillStyle = '#F4D5DF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Sharp Architectural Ivory Card (#FFFDFD) with subtle elevation
  ctx.save();
  ctx.shadowColor = 'rgba(120, 8, 40, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FFFDFD';
  ctx.fillRect(cardX, outerPad, cardW, cardH);
  ctx.restore();

  // Inner Luxury Fine Burgundy Hairline Frame
  ctx.strokeStyle = 'rgba(120, 8, 40, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    cardX + innerInset,
    outerPad + innerInset,
    cardW - innerInset * 2,
    cardH - innerInset * 2
  );

  const cx = width / 2;
  const burg = '#780828';
  const burgSoft = 'rgba(120, 8, 40, 0.65)';
  const ruleColor = 'rgba(120, 8, 40, 0.16)';

  // Brand Wordmark Block
  let y = outerPad + 60;
  ctx.textAlign = 'center';
  ctx.fillStyle = burg;
  ctx.font = '600 38px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(clinicName, cx, y);

  y += 22;
  ctx.font = 'italic 500 20px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('by Jumana', cx, y);

  y += 18;
  ctx.fillStyle = burgSoft;
  ctx.font = '600 9.5px "Inter", sans-serif';
  ctx.fillText('SKIN  &  AESTHETIC  STUDIO', cx, y);

  // Ornamental minimal divider
  y += 24;
  ctx.strokeStyle = ruleColor;
  ctx.beginPath();
  ctx.moveTo(cardX + 56, y);
  ctx.lineTo(cx - 18, y);
  ctx.moveTo(cx + 18, y);
  ctx.lineTo(cardX + cardW - 56, y);
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = burg;
  ctx.fillRect(-3, -3, 6, 6);
  ctx.restore();

  // Invitation Eyebrow & Guest Name
  y += 34;
  ctx.fillStyle = burgSoft;
  ctx.font = isRtl ? '600 12px "Cairo", sans-serif' : '600 10.5px "Inter", sans-serif';
  ctx.fillText(isRtl ? 'دعوة تأكيد موعد خاص' : 'PRIVATE APPOINTMENT CONFIRMATION', cx, y);

  y += 34;
  ctx.fillStyle = burg;
  ctx.font = isRtl ? '700 25px "Cairo", sans-serif' : '600 26px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(isRtl ? `أ/ ${clientName}` : clientName, cx, y);

  // Details Panel (Soft Blush Wash)
  y += 26;
  const panelX = cardX + 32;
  const panelW = cardW - 64;
  ctx.fillStyle = '#FDF4F7';
  ctx.fillRect(panelX, y, panelW, detailsH);
  ctx.strokeStyle = 'rgba(120, 8, 40, 0.14)';
  ctx.strokeRect(panelX, y, panelW, detailsH);

  const rowPadX = 20;
  const startX = isRtl ? panelX + panelW - rowPadX : panelX + rowPadX;
  const endX = isRtl ? panelX + rowPadX : panelX + panelW - rowPadX;
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  let ry = y + 32;

  // Row 1: Service + Price
  ctx.textAlign = alignStart;
  ctx.fillStyle = burgSoft;
  ctx.font = '600 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(isRtl ? 'الجلسة' : 'TREATMENT', startX, ry - 14);

  ctx.fillStyle = burg;
  ctx.font = '700 17px "Cairo", "Inter", sans-serif';
  for (let i = 0; i < svcLines.length; i++) {
    ctx.fillText(svcLines[i], startX, ry + 6 + i * 24);
  }
  if (priceTag) {
    ctx.textAlign = alignEnd;
    ctx.fillStyle = burg;
    ctx.font = '700 15px "Cairo", "Inter", sans-serif';
    ctx.fillText(priceTag, endX, ry + 6);
  }

  ry += svcRowH + 6;
  ctx.strokeStyle = ruleColor;
  ctx.beginPath();
  ctx.moveTo(panelX + 20, ry - 16);
  ctx.lineTo(panelX + panelW - 20, ry - 16);
  ctx.stroke();

  // Row 2: Date & Time
  ctx.textAlign = alignStart;
  ctx.fillStyle = burgSoft;
  ctx.font = '600 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(isRtl ? 'التاريخ' : 'DATE', startX, ry);

  ctx.textAlign = alignEnd;
  ctx.fillText(isRtl ? 'الساعة' : 'TIME', endX, ry);

  ry += 22;
  ctx.textAlign = alignStart;
  ctx.fillStyle = burg;
  ctx.font = '700 15px "Cairo", "Inter", sans-serif';
  ctx.fillText(niceDate, startX, ry);

  ctx.textAlign = alignEnd;
  ctx.fillStyle = burg;
  ctx.font = '700 15px "Cairo", "Inter", sans-serif';
  ctx.fillText(niceTime, endX, ry);

  ry += 28;
  ctx.strokeStyle = ruleColor;
  ctx.beginPath();
  ctx.moveTo(panelX + 20, ry - 14);
  ctx.lineTo(panelX + panelW - 20, ry - 14);
  ctx.stroke();

  // Row 3: Reference Code & Doctor
  ctx.textAlign = alignStart;
  ctx.fillStyle = burgSoft;
  ctx.font = '600 12px "Cairo", "Inter", sans-serif';
  ctx.fillText(isRtl ? 'مرجع الحجز' : 'BOOKING CODE', startX, ry + 2);

  ctx.textAlign = alignEnd;
  ctx.fillStyle = burg;
  ctx.font = '700 15px "Inter", "Cairo", sans-serif';
  ctx.fillText(appt.booking_code, endX, ry + 2);

  // Concierge Etiquette Note
  y += detailsH + 30;
  ctx.textAlign = 'center';
  ctx.fillStyle = burgSoft;
  ctx.font = '500 12.5px "Cairo", "Inter", sans-serif';
  ctx.fillText(
    isRtl
      ? 'ننتظركِ بكل ترحاب — يُرجى الحضور قبل الموعد بـ 10 دقائق'
      : 'We look forward to welcoming you — kindly arrive 10 minutes prior',
    cx,
    y
  );

  // Footer Hairline + Address + Phone
  y += 24;
  ctx.strokeStyle = ruleColor;
  ctx.beginPath();
  ctx.moveTo(cardX + 48, y);
  ctx.lineTo(cardX + cardW - 48, y);
  ctx.stroke();

  y += 24;
  ctx.fillStyle = burgSoft;
  ctx.font = '500 11.5px "Cairo", "Inter", sans-serif';
  for (const line of addrLines) {
    ctx.fillText(line, cx, y);
    y += 18;
  }
  if (phone) {
    ctx.fillStyle = burg;
    ctx.font = '600 12px "Inter", "Cairo", sans-serif';
    ctx.fillText(phone, cx, y + 2);
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render booking card image'));
    }, 'image/png');
  });
}
