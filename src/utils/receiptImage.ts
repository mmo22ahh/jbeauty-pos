import { ClinicSettings, Invoice, Lang } from '../types';
import { translations } from '../i18n';

function formatCleanMoney(amount: number, lang: Lang): string {
  const n = Number(amount || 0);
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
  return lang === 'ar' ? `${formatted} ج.م` : `EGP ${formatted}`;
}

function formatCleanDateTime(raw: string, lang: Lang): string {
  if (!raw) return '';
  const clean = raw.replace('T', ' ').slice(0, 16);
  const [datePart, timePart] = clean.split(' ');
  if (!timePart) return datePart;
  const [hStr, mStr] = timePart.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return clean;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = h >= 12 ? (lang === 'ar' ? 'م' : 'PM') : lang === 'ar' ? 'ص' : 'AM';
  return `${datePart}  •  ${h12}:${mStr || '00'} ${suffix}`;
}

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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const METHOD_LABELS: Record<Lang, Record<string, string>> = {
  ar: { cash: 'كاش', visa: 'فيزا', instapay: 'إنستا باي', wallet: 'فودافون كاش', mixed: 'دفع مقسّم' },
  en: { cash: 'Cash', visa: 'Visa', instapay: 'InstaPay', wallet: 'Vodafone Cash', mixed: 'Split' },
};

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
  const clinicName = settings?.clinic_name || 'jBeauty';
  const doctorLabel = isRtl ? 'د. جومانه' : 'Dr. Jomana';
  const addr = (isRtl ? settings?.address_ar : settings?.address_en) || '';
  const phone = settings?.phone || '';
  const mLabels = METHOD_LABELS[lang];

  // Aggregate payment methods cleanly
  const payMap = new Map<string, number>();
  for (const p of invoice.payments || []) {
    const amt = Number(p.amount || 0);
    if (amt <= 0) continue;
    payMap.set(p.method, (payMap.get(p.method) || 0) + amt);
  }
  const paymentEntries = Array.from(payMap.entries());
  const paymentLineText =
    paymentEntries.length > 0
      ? paymentEntries
          .map(([m, amt]) =>
            paymentEntries.length === 1 ? mLabels[m] || m : `${mLabels[m] || m} ${formatCleanMoney(amt, lang)}`
          )
          .join(' + ')
      : mLabels[invoice.payment_method] || invoice.payment_method;

  const scale = 2;
  const width = 460;
  const outerPad = 20;
  const cardX = outerPad;
  const cardW = width - outerPad * 2;
  const innerPad = 22;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;
  const startX = isRtl ? cardX + cardW - innerPad : cardX + innerPad;
  const endX = isRtl ? cardX + innerPad : cardX + cardW - innerPad;
  const alignStart: CanvasTextAlign = isRtl ? 'right' : 'left';
  const alignEnd: CanvasTextAlign = isRtl ? 'left' : 'right';

  // Measure wrapped address & footer accurately before creating final canvas
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = '500 11.5px "Cairo", "Inter", sans-serif';
  const addrLines = addr ? wrapText(mCtx, addr, contentW - 16) : [];
  const hasPromoBanner = Boolean(invoice.promo_name && Number(invoice.discount || 0) > 0);
  const promoBannerText = hasPromoBanner
    ? settings?.promo_footer_ar || `تم تطبيق ${invoice.promo_name} — أهلاً بكِ في ${clinicName}`
    : '';
  mCtx.font = '700 11.5px "Cairo", "Inter", sans-serif';
  const promoLines = promoBannerText ? wrapText(mCtx, promoBannerText, contentW - 24) : [];

  const footerText =
    (isRtl ? settings?.receipt_footer_ar : settings?.receipt_footer_en) || t.thankYou;
  mCtx.font = '500 11.5px "Cairo", "Inter", sans-serif';
  const footerLines = wrapText(mCtx, footerText, contentW - 12);

  // Measure item rows (with optional wrapping for long names)
  mCtx.font = '600 13px "Cairo", "Inter", sans-serif';
  const measuredItems = items.map((item) => {
    const label = `${isRtl ? item.name_ar : item.name_en}${item.qty > 1 ? ` ×${item.qty}` : ''}`;
    const lines = wrapText(mCtx, label, contentW - 105);
    return { item, lines: lines.length ? lines : [label] };
  });

  // Exact dynamic height — ZERO wasted white void
  const headerH = 92 + addrLines.length * 16 + (phone ? 16 : 0) + (invoice.is_refunded ? 24 : 0);
  const metaH = 74;
  const tableHeaderH = 32;
  const itemsH = measuredItems.reduce((sum, it) => sum + 22 + it.lines.length * 18, 0);
  const hasSubOrDisc = Number(invoice.discount || 0) > 0 || Number(invoice.tax_amount || 0) > 0;
  const totalsRows =
    (hasSubOrDisc ? 1 : 0) +
    (Number(invoice.discount || 0) > 0 ? 1 : 0) +
    (Number(invoice.tax_amount || 0) > 0 ? 1 : 0) +
    2 + // total + paid
    1 + // payment method
    (Number(invoice.remaining_amount || 0) > 0 ? 1 : 0);
  const totalsBoxH = 26 + totalsRows * 24 + 14;
  const notesH = invoice.notes ? 30 : 0;
  const promoBoxH = promoLines.length > 0 ? 22 + promoLines.length * 17 + 12 : 0;
  const footerH = 18 + footerLines.length * 16 + 18;

  const cardH = headerH + 14 + metaH + 16 + tableHeaderH + itemsH + 14 + totalsBoxH + notesH + promoBoxH + footerH;
  const totalHeight = outerPad * 2 + cardH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  // Soft warm outer frame
  ctx.fillStyle = '#F6F2F4';
  ctx.fillRect(0, 0, width, totalHeight);

  // Crisp White Rounded Invoice Card with subtle elevation
  ctx.save();
  ctx.shadowColor = 'rgba(74, 24, 43, 0.08)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip inside card for clean top header band
  ctx.save();
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 18);
  ctx.clip();

  // Soft Peony Header Tint + Top Accent Stripe
  ctx.fillStyle = '#FDF6F8';
  ctx.fillRect(cardX, outerPad, cardW, headerH);
  ctx.fillStyle = '#F4C9D6';
  ctx.fillRect(cardX, outerPad, cardW, 6);

  // Header bottom hairline
  ctx.strokeStyle = '#F1E2E8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX, outerPad + headerH);
  ctx.lineTo(cardX + cardW, outerPad + headerH);
  ctx.stroke();

  // Brand Wordmark
  let y = outerPad + 46;
  ctx.fillStyle = '#4A182B';
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(clinicName, width / 2, y);

  // Doctor subtitle
  y += 22;
  ctx.fillStyle = '#6D545E';
  ctx.font = '700 12.5px "Cairo", "Inter", sans-serif';
  ctx.fillText(doctorLabel, width / 2, y);

  // Wrapped Address (never crammed!)
  if (addrLines.length > 0) {
    ctx.fillStyle = '#7C6770';
    ctx.font = '500 11.5px "Cairo", "Inter", sans-serif';
    for (const line of addrLines) {
      y += 16;
      ctx.fillText(line, width / 2, y);
    }
  }

  // Phone cleanly on its own line
  if (phone) {
    y += 16;
    ctx.fillStyle = '#7C6770';
    ctx.font = '600 11.5px "Inter", "Cairo", sans-serif';
    ctx.fillText(phone, width / 2, y);
  }

  // Refunded badge if applicable
  if (invoice.is_refunded) {
    y += 22;
    drawRoundedRect(ctx, width / 2 - 48, y - 14, 96, 20, 10);
    ctx.fillStyle = '#FFF1F3';
    ctx.fill();
    ctx.fillStyle = '#BE123C';
    ctx.font = '700 11px "Cairo", "Inter", sans-serif';
    ctx.fillText(t.refundedBadge, width / 2, y);
  }

  // Metadata 2-column soft panel
  y = outerPad + headerH + 14;
  drawRoundedRect(ctx, contentX, y, contentW, metaH, 12);
  ctx.fillStyle = '#FAF7F8';
  ctx.fill();
  ctx.strokeStyle = '#EFE6E9';
  ctx.lineWidth = 1;
  ctx.stroke();

  const metaPadX = 14;
  const metaStart = isRtl ? contentX + contentW - metaPadX : contentX + metaPadX;
  const metaEnd = isRtl ? contentX + metaPadX : contentX + contentW - metaPadX;

  // Row 1 labels
  ctx.fillStyle = '#8B767F';
  ctx.font = '600 10.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(t.invoiceNo, metaStart, y + 18);
  ctx.textAlign = alignEnd;
  ctx.fillText(isRtl ? 'التاريخ' : 'Date', metaEnd, y + 18);

  // Row 1 values (kept clean so BiDi never scrambles!)
  ctx.fillStyle = '#4A182B';
  ctx.font = '800 12.5px "Inter", "Cairo", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(invoice.invoice_no, metaStart, y + 34);
  ctx.fillStyle = '#5D4B52';
  ctx.font = '600 11.5px "Inter", "Cairo", sans-serif';
  ctx.textAlign = alignEnd;
  ctx.fillText(formatCleanDateTime(invoice.created_at || '', lang), metaEnd, y + 34);

  // Row 2 client + phone
  ctx.fillStyle = '#8B767F';
  ctx.font = '600 10.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(`${t.client}: `, metaStart, y + 58);
  const labelW = ctx.measureText(`${t.client}: `).width;
  ctx.fillStyle = '#1E1418';
  ctx.font = '700 12.5px "Cairo", "Inter", sans-serif';
  ctx.fillText(
    (invoice.client_name || t.walkInClient).slice(0, 26),
    isRtl ? metaStart - labelW : metaStart + labelW,
    y + 58
  );

  if (invoice.client_phone) {
    ctx.fillStyle = '#5D4B52';
    ctx.font = '600 11.5px "Inter", "Cairo", sans-serif';
    ctx.textAlign = alignEnd;
    ctx.fillText(invoice.client_phone, metaEnd, y + 58);
  }

  // Services Table Header
  y += metaH + 16;
  drawRoundedRect(ctx, contentX, y, contentW, 28, 8);
  ctx.fillStyle = '#F7F1F3';
  ctx.fill();

  ctx.fillStyle = '#735D66';
  ctx.font = '700 11.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = alignStart;
  ctx.fillText(isRtl ? 'الخدمة / الجلسة' : 'Treatment / Item', isRtl ? contentX + contentW - 12 : contentX + 12, y + 18);
  ctx.textAlign = alignEnd;
  ctx.fillText(isRtl ? 'المبلغ' : 'Amount', isRtl ? contentX + 12 : contentX + contentW - 12, y + 18);

  y += tableHeaderH;

  // Services Rows
  for (let idx = 0; idx < measuredItems.length; idx++) {
    const { item, lines } = measuredItems[idx];
    const rowH = 22 + lines.length * 18;

    ctx.fillStyle = '#1E1418';
    ctx.font = '600 13px "Cairo", "Inter", sans-serif';
    ctx.textAlign = alignStart;
    lines.forEach((line, lIdx) => {
      ctx.fillText(line, isRtl ? contentX + contentW - 10 : contentX + 10, y + 18 + lIdx * 18);
    });

    ctx.fillStyle = '#4A182B';
    ctx.font = '800 13px "Cairo", "Inter", sans-serif';
    ctx.textAlign = alignEnd;
    ctx.fillText(formatCleanMoney(item.line_total, lang), isRtl ? contentX + 10 : contentX + contentW - 10, y + 18);

    y += rowH;
    if (idx < measuredItems.length - 1) {
      ctx.strokeStyle = '#F2EAED';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(contentX + 6, y - 4);
      ctx.lineTo(contentX + contentW - 6, y - 4);
      ctx.stroke();
    }
  }

  // Totals Rounded Summary Box
  y += 10;
  drawRoundedRect(ctx, contentX, y, contentW, totalsBoxH, 13);
  ctx.fillStyle = '#FDF6F8';
  ctx.fill();
  ctx.strokeStyle = '#F4D8E2';
  ctx.lineWidth = 1;
  ctx.stroke();

  let ty = y + 24;
  const tStart = isRtl ? contentX + contentW - 14 : contentX + 14;
  const tEnd = isRtl ? contentX + 14 : contentX + contentW - 14;

  const drawSummaryRow = (label: string, val: string, bold = false, size = 12.5, labelColor = '#5E4B53', valColor = '#1E1418') => {
    ctx.font = `${bold ? '800' : '600'} ${size}px "Cairo", "Inter", sans-serif`;
    ctx.fillStyle = labelColor;
    ctx.textAlign = alignStart;
    ctx.fillText(label, tStart, ty);
    ctx.fillStyle = valColor;
    ctx.textAlign = alignEnd;
    ctx.fillText(val, tEnd, ty);
    ty += 24;
  };

  if (hasSubOrDisc) {
    drawSummaryRow(t.subtotal, formatCleanMoney(invoice.subtotal, lang), false, 12, '#78626B', '#5E4B53');
  }
  if (Number(invoice.discount || 0) > 0) {
    const discLabel = invoice.promo_name
      ? `${t.discount} (${invoice.promo_name}${Number(invoice.promo_percent || 0) > 0 ? ` ${invoice.promo_percent}%` : ''})`
      : t.discount;
    drawSummaryRow(discLabel, `- ${formatCleanMoney(invoice.discount, lang)}`, true, 12, '#4A182B', '#BE123C');
  }
  if (Number(invoice.tax_amount || 0) > 0) {
    drawSummaryRow(t.tax, `+ ${formatCleanMoney(Number(invoice.tax_amount), lang)}`, false, 12, '#78626B', '#5E4B53');
  }

  // Thin divider inside summary before Total if there were subtotal/discount rows
  if (hasSubOrDisc) {
    ctx.strokeStyle = '#EBD2DC';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentX + 14, ty - 14);
    ctx.lineTo(contentX + contentW - 14, ty - 14);
    ctx.stroke();
    ty += 4;
  }

  drawSummaryRow(isRtl ? 'الإجمالي النهائي' : 'Total', formatCleanMoney(invoice.total, lang), true, 15.5, '#4A182B', '#4A182B');
  drawSummaryRow(t.paid, formatCleanMoney(invoice.paid_amount, lang), true, 13, '#166534', '#166534');
  drawSummaryRow(isRtl ? 'طريقة الدفع' : 'Payment Method', paymentLineText, false, 12, '#78626B', '#4A182B');

  if (Number(invoice.remaining_amount || 0) > 0) {
    drawSummaryRow(t.remaining, formatCleanMoney(invoice.remaining_amount, lang), true, 13, '#BE123C', '#BE123C');
  }

  y += totalsBoxH;

  if (invoice.notes) {
    y += 22;
    ctx.fillStyle = '#6E5A62';
    ctx.font = '500 11.5px "Cairo", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(invoice.notes.slice(0, 56), width / 2, y);
  }

  // Promo Closing Banner (e.g. Opening Week)
  if (promoLines.length > 0) {
    y += 14;
    const boxH = 16 + promoLines.length * 17;
    drawRoundedRect(ctx, contentX, y, contentW, boxH, 10);
    ctx.fillStyle = '#FDF2F6';
    ctx.fill();
    ctx.strokeStyle = '#F4C9D6';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#4A182B';
    ctx.font = '700 11.5px "Cairo", "Inter", sans-serif';
    ctx.textAlign = 'center';
    promoLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, y + 19 + i * 17);
    });
    y += boxH + 4;
  }

  // Clean Footer
  y += 20;
  ctx.fillStyle = '#8A767E';
  ctx.font = '600 11.5px "Cairo", "Inter", sans-serif';
  ctx.textAlign = 'center';
  footerLines.forEach((line, i) => {
    ctx.fillText(line, width / 2, y + i * 16);
  });

  ctx.restore();

  // Outer crisp border on card
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 18);
  ctx.strokeStyle = '#EADCE1';
  ctx.lineWidth = 1;
  ctx.stroke();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render receipt PNG'));
    }, 'image/png');
  });
}
