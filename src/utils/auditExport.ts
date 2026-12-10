import { ClinicSettings, Lang } from '../types';
import { formatMoney, translations } from '../i18n';

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function methodLabel(method: string, lang: Lang): string {
  const t = translations[lang];
  if (method === 'cash') return t.cash;
  if (method === 'visa') return t.visa;
  if (method === 'instapay') return t.instapay;
  if (method === 'wallet') return t.wallet;
  if (method === 'mixed') return lang === 'ar' ? 'دفع مقسّم' : 'Split';
  return method;
}

export function exportDailyAuditExcel(report: any, lang: Lang, settings: ClinicSettings | null) {
  const isRtl = lang === 'ar';
  const clinicName = settings?.clinic_name || 'jBeauty';
  const { summary, invoices = [], expenses = [], paymentsByMethod = [] } = report;

  const invoiceRowsHtml = invoices
    .map((inv: any) => {
      const itemsText = (inv.items || [])
        .map((it: any) => `${isRtl ? it.name_ar : it.name_en}${it.qty > 1 ? ` (×${it.qty})` : ''} [${it.line_total}]`)
        .join(' + ');
      return `
        <tr>
          <td>${escapeHtml(inv.invoice_no)}</td>
          <td>${escapeHtml((inv.created_at || '').slice(11, 16))}</td>
          <td>${escapeHtml(inv.client_name || (isRtl ? 'عميل سريع' : 'Walk-in'))}</td>
          <td>${escapeHtml(inv.client_phone || '-')}</td>
          <td>${escapeHtml(itemsText || '-')}</td>
          <td>${escapeHtml(methodLabel(inv.payment_method, lang))}</td>
          <td>${Number(inv.subtotal || 0)}</td>
          <td>${Number(inv.discount || 0)}</td>
          <td>${Number(inv.total || 0)}</td>
          <td>${Number(inv.paid_amount || 0)}</td>
          <td>${Number(inv.remaining_amount || 0)}</td>
          <td>${escapeHtml(inv.is_refunded ? (isRtl ? 'مرتجع' : 'Refunded') : inv.status)}</td>
        </tr>`;
    })
    .join('');

  const expenseRowsHtml = expenses
    .map(
      (ex: any) => `
      <tr>
        <td>${escapeHtml(ex.description)}</td>
        <td>${Number(ex.amount || 0)}</td>
        <td>${escapeHtml(ex.created_at || '')}</td>
      </tr>`
    )
    .join('');

  const methodRowsHtml = paymentsByMethod
    .map(
      (p: any) => `
      <tr>
        <td>${escapeHtml(methodLabel(p.method, lang))}</td>
        <td>${Number(p.count || 0)}</td>
        <td>${Number(p.total || 0)}</td>
      </tr>`
    )
    .join('');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:x="urn:schemas-microsoft-com:office:excel"
      xmlns="http://www.w3.org/TR/REC-html40"
      dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: Arial, Tahoma, sans-serif; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 18px; }
    th { background: #F4C9D6; color: #4A182B; font-weight: bold; border: 1px solid #d9a4b5; padding: 8px; }
    td { border: 1px solid #d1d5db; padding: 7px; }
    h2, h3 { color: #4A182B; }
  </style>
</head>
<body>
  <h2>${escapeHtml(clinicName)} — ${isRtl ? 'تقرير الجرد اليومي' : 'Daily Audit Report'} (${escapeHtml(report.date)})</h2>

  <h3>${isRtl ? '1. ملخص اليوم' : '1. Daily Summary'}</h3>
  <table>
    <tr>
      <th>${isRtl ? 'عدد الفواتير' : 'Invoices'}</th>
      <th>${isRtl ? 'إجمالي المبيعات' : 'Total Billed'}</th>
      <th>${isRtl ? 'إجمالي التحصيل' : 'Total Collected'}</th>
      <th>${isRtl ? 'المصروفات' : 'Expenses'}</th>
      <th>${isRtl ? 'صافي اليوم' : 'Net Day'}</th>
      <th>${isRtl ? 'صافي الكاش' : 'Net Cash'}</th>
      <th>${isRtl ? 'متبقي آجل' : 'Receivables'}</th>
    </tr>
    <tr>
      <td>${summary.invoicesCount}</td>
      <td>${summary.totalBilled}</td>
      <td>${summary.totalCollected}</td>
      <td>${summary.totalExpenses}</td>
      <td>${summary.netTotal}</td>
      <td>${summary.netCash}</td>
      <td>${summary.totalReceivables}</td>
    </tr>
  </table>

  <h3>${isRtl ? '2. تفصيل طرق الدفع' : '2. Payment Methods'}</h3>
  <table>
    <tr>
      <th>${isRtl ? 'طريقة الدفع' : 'Method'}</th>
      <th>${isRtl ? 'عدد العمليات' : 'Count'}</th>
      <th>${isRtl ? 'الإجمالي' : 'Total'}</th>
    </tr>
    ${methodRowsHtml || `<tr><td colspan="3">-</td></tr>`}
  </table>

  <h3>${isRtl ? '3. تفاصيل الفواتير والجلسات اليوم' : '3. Daily Invoices & Sessions'}</h3>
  <table>
    <tr>
      <th>${isRtl ? 'رقم الفاتورة' : 'Invoice #'}</th>
      <th>${isRtl ? 'الوقت' : 'Time'}</th>
      <th>${isRtl ? 'العميل' : 'Client'}</th>
      <th>${isRtl ? 'الموبايل' : 'Phone'}</th>
      <th>${isRtl ? 'الجلسات / الخدمات' : 'Sessions / Items'}</th>
      <th>${isRtl ? 'طريقة الدفع' : 'Method'}</th>
      <th>${isRtl ? 'قبل الخصم' : 'Subtotal'}</th>
      <th>${isRtl ? 'الخصم' : 'Discount'}</th>
      <th>${isRtl ? 'الإجمالي' : 'Total'}</th>
      <th>${isRtl ? 'المدفوع' : 'Paid'}</th>
      <th>${isRtl ? 'المتبقي' : 'Remaining'}</th>
      <th>${isRtl ? 'الحالة' : 'Status'}</th>
    </tr>
    ${invoiceRowsHtml || `<tr><td colspan="12">-</td></tr>`}
  </table>

  <h3>${isRtl ? '4. المصروفات اليومية' : '4. Daily Expenses'}</h3>
  <table>
    <tr>
      <th>${isRtl ? 'بيان المصروف' : 'Description'}</th>
      <th>${isRtl ? 'المبلغ' : 'Amount'}</th>
      <th>${isRtl ? 'التوقيت' : 'Time'}</th>
    </tr>
    ${expenseRowsHtml || `<tr><td colspan="3">-</td></tr>`}
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${clinicName}-Audit-${report.date}.xls`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDailyAuditPdf(report: any, lang: Lang, settings: ClinicSettings | null) {
  const isRtl = lang === 'ar';
  const clinicName = settings?.clinic_name || 'jBeauty';
  const { summary, invoices = [], expenses = [], paymentsByMethod = [] } = report;

  const invoicesHtml = invoices.length
    ? invoices
        .map((inv: any) => {
          const itemsList = (inv.items || [])
            .map(
              (it: any) => `
              <div class="item-line">
                <span>${escapeHtml(isRtl ? it.name_ar : it.name_en)}${it.qty > 1 ? ` ×${it.qty}` : ''}</span>
                <strong>${escapeHtml(formatMoney(it.line_total, lang))}</strong>
              </div>`
            )
            .join('');

          return `
            <div class="inv-card ${inv.is_refunded ? 'refunded' : ''}">
              <div class="inv-head">
                <div>
                  <strong>${escapeHtml(inv.invoice_no)}</strong>
                  <span class="muted"> • ${escapeHtml((inv.created_at || '').slice(11, 16))}</span>
                </div>
                <div>
                  <strong>${escapeHtml(inv.client_name || (isRtl ? 'عميل سريع' : 'Walk-in'))}</strong>
                  ${inv.client_phone ? `<span class="muted"> (${escapeHtml(inv.client_phone)})</span>` : ''}
                </div>
                <span class="pill">${escapeHtml(methodLabel(inv.payment_method, lang))}</span>
              </div>
              <div class="inv-items">${itemsList}</div>
              <div class="inv-foot">
                <span>${isRtl ? 'الإجمالي' : 'Total'}: <strong>${escapeHtml(formatMoney(inv.total, lang))}</strong></span>
                <span class="paid">${isRtl ? 'المدفوع' : 'Paid'}: <strong>${escapeHtml(formatMoney(inv.paid_amount, lang))}</strong></span>
                ${
                  Number(inv.remaining_amount) > 0
                    ? `<span class="due">${isRtl ? 'المتبقي' : 'Due'}: <strong>${escapeHtml(formatMoney(inv.remaining_amount, lang))}</strong></span>`
                    : ''
                }
                ${inv.is_refunded ? `<span class="due">${isRtl ? 'مرتجع' : 'Refunded'}</span>` : ''}
              </div>
            </div>`;
        })
        .join('')
    : `<p class="muted">${isRtl ? 'لا توجد فواتير مسجلة في هذا اليوم.' : 'No invoices recorded on this date.'}</p>`;

  const methodsHtml = paymentsByMethod
    .map(
      (p: any) =>
        `<tr><td>${escapeHtml(methodLabel(p.method, lang))}</td><td>${p.count}</td><td><strong>${escapeHtml(formatMoney(p.total, lang))}</strong></td></tr>`
    )
    .join('');

  const expensesHtml = expenses.length
    ? `<table>
        <thead><tr><th>${isRtl ? 'بيان المصروف' : 'Expense'}</th><th>${isRtl ? 'المبلغ' : 'Amount'}</th></tr></thead>
        <tbody>
          ${expenses.map((e: any) => `<tr><td>${escapeHtml(e.description)}</td><td class="due">- ${escapeHtml(formatMoney(e.amount, lang))}</td></tr>`).join('')}
        </tbody>
      </table>`
    : `<p class="muted">${isRtl ? 'لا توجد مصروفات مسجلة.' : 'No expenses recorded.'}</p>`;

  const win = window.open('', '_blank', 'width=900,height=780');
  if (!win) return;

  win.document.write(`<!doctype html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(clinicName)} - ${isRtl ? 'الجرد اليومي' : 'Daily Audit'} - ${escapeHtml(report.date)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Cormorant+Garamond:ital,wght@1,700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Cairo', Arial, sans-serif; color: #2a121b; padding: 24px; background: #fff; font-size: 13px; }
    .header { background: #F4C9D6; color: #4A182B; padding: 18px 22px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .header h1 { font-family: 'Cormorant Garamond', Georgia, serif; font-style: italic; font-size: 32px; line-height: 1; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #eedce2; border-radius: 8px; padding: 10px 12px; background: #fdf6f8; }
    .kpi-l { font-size: 11px; color: #7b5b67; font-weight: 700; }
    .kpi-v { font-size: 15px; font-weight: 800; color: #4A182B; margin-top: 2px; }
    h2 { font-size: 15px; font-weight: 800; color: #4A182B; margin: 16px 0 8px; border-bottom: 2px solid #F4C9D6; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #e5d5dc; padding: 7px 10px; text-align: start; }
    th { background: #fceef2; color: #4A182B; font-size: 12px; }
    .inv-card { border: 1px solid #e5d5dc; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
    .inv-card.refunded { opacity: 0.6; }
    .inv-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding-bottom: 6px; border-bottom: 1px dashed #e5d5dc; margin-bottom: 6px; flex-wrap: wrap; }
    .item-line { display: flex; justify-content: space-between; padding: 3px 0; font-size: 12.5px; }
    .inv-foot { display: flex; gap: 16px; padding-top: 6px; border-top: 1px solid #f4e6eb; margin-top: 6px; font-size: 12.5px; }
    .pill { background: #F4C9D6; color: #4A182B; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; }
    .paid { color: #0f766e; }
    .due { color: #be123c; }
    .muted { color: #7b5b67; font-size: 12px; }
    @media print {
      body { padding: 10px; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(clinicName)}</h1>
      <div style="font-size:12px;margin-top:4px;">${isRtl ? 'د. جومانه • تقرير الجرد اليومي الشامل' : 'Dr. Jomana • Daily Clinic Audit Report'}</div>
    </div>
    <div style="text-align:end;">
      <div style="font-size:14px;font-weight:800;">${escapeHtml(report.date)}</div>
      <div style="font-size:11px;">${summary.invoicesCount} ${isRtl ? 'فاتورة' : 'invoices'}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-l">${isRtl ? 'إجمالي المبيعات' : 'Total Billed'}</div><div class="kpi-v">${escapeHtml(formatMoney(summary.totalBilled, lang))}</div></div>
    <div class="kpi"><div class="kpi-l">${isRtl ? 'التحصيل الفعلي' : 'Collected'}</div><div class="kpi-v paid">${escapeHtml(formatMoney(summary.totalCollected, lang))}</div></div>
    <div class="kpi"><div class="kpi-l">${isRtl ? 'المصروفات' : 'Expenses'}</div><div class="kpi-v due">${escapeHtml(formatMoney(summary.totalExpenses, lang))}</div></div>
    <div class="kpi"><div class="kpi-l">${isRtl ? 'صافي اليوم' : 'Net Day'}</div><div class="kpi-v">${escapeHtml(formatMoney(summary.netTotal, lang))}</div></div>
    <div class="kpi"><div class="kpi-l">${isRtl ? 'صافي الكاش' : 'Net Cash'}</div><div class="kpi-v">${escapeHtml(formatMoney(summary.netCash, lang))}</div></div>
  </div>

  <h2>${isRtl ? 'تفصيل التحصيل حسب طريقة الدفع' : 'Collections by Payment Method'}</h2>
  ${
    paymentsByMethod.length
      ? `<table><thead><tr><th>${isRtl ? 'طريقة الدفع' : 'Method'}</th><th>${isRtl ? 'العمليات' : 'Count'}</th><th>${isRtl ? 'الإجمالي' : 'Total'}</th></tr></thead><tbody>${methodsHtml}</tbody></table>`
      : `<p class="muted">-</p>`
  }

  <h2>${isRtl ? 'تفاصيل الفواتير والجلسات اليوم' : 'Detailed Daily Invoices & Sessions'}</h2>
  ${invoicesHtml}

  <h2>${isRtl ? 'المصروفات اليومية' : 'Daily Expenses'}</h2>
  ${expensesHtml}

  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 400);
    };
  </script>
</body>
</html>`);
  win.document.close();
}
