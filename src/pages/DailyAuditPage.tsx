import { useEffect, useState } from 'react';
import { FileText, FileSpreadsheet, MessageCircle, Receipt, Calendar } from 'lucide-react';
import { ClinicSettings, Invoice, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';
import { exportDailyAuditExcel, exportDailyAuditPdf } from '../utils/auditExport';

interface DailyAuditPageProps {
  lang: Lang;
  settings: ClinicSettings | null;
  onViewInvoice: (invoice: Invoice) => void;
}

export function DailyAuditPage({ lang, settings, onViewInvoice }: DailyAuditPageProps) {
  const t = translations[lang];
  const today = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [report, setReport] = useState<any>(null);

  const load = async (f: string, to: string) => {
    setReport(await api.getDailyReport(f, to));
  };

  useEffect(() => {
    load(fromDate, toDate);
  }, [fromDate, toDate]);

  const setPreset = (daysBack: number | 'month') => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    if (daysBack === 'month') {
      const start = `${end.slice(0, 8)}01`;
      setFromDate(start);
      setToDate(end);
    } else {
      const start = new Date(Date.now() - daysBack * 86400000).toISOString().slice(0, 10);
      setFromDate(start);
      setToDate(end);
    }
  };

  const methodName = (m: string) => {
    if (m === 'cash') return t.cash;
    if (m === 'visa') return t.visa;
    if (m === 'instapay') return t.instapay;
    if (m === 'wallet') return t.wallet;
    return m;
  };

  const handleOpenReceipt = async (id: number) => {
    const full = await api.getInvoice(id);
    onViewInvoice(full);
  };

  const handleWhatsAppReport = () => {
    if (!report) return;
    const { summary, paymentsByMethod, servicesSold } = report;
    const clinicName = settings?.clinic_name || 'jBeauty';

    const methodsLines = paymentsByMethod.length
      ? paymentsByMethod
          .map((p: any) => `• ${methodName(p.method)}: ${formatMoney(p.total, lang)}`)
          .join('\n')
      : lang === 'ar'
      ? '• لا يوجد تحصيلات'
      : '• No collections';

    const itemsLines = servicesSold.length
      ? servicesSold
          .map((s: any) => `• ${lang === 'ar' ? s.name_ar : s.name_en} (${s.qty}) — ${formatMoney(s.total, lang)}`)
          .join('\n')
      : lang === 'ar'
      ? '• لا توجد مبيعات'
      : '• No sales';

    const text =
      lang === 'ar'
        ? `📊 الجرد اليومي — ${clinicName}\nالتاريخ: ${report.date}\n\n• عدد الفواتير: ${summary.invoicesCount}\n• إجمالي المبيعات: ${formatMoney(summary.totalBilled, lang)}\n• إجمالي التحصيل: ${formatMoney(summary.totalCollected, lang)}\n• المصروفات: ${formatMoney(summary.totalExpenses, lang)}\n• صافي اليوم: ${formatMoney(summary.netTotal, lang)}\n• صافي الكاش في الدرج: ${formatMoney(summary.netCash, lang)}\n• متبقي آجل: ${formatMoney(summary.totalReceivables, lang)}\n\nتفصيل الدفع:\n${methodsLines}\n\nالخدمات والمنتجات المباعة:\n${itemsLines}`
        : `📊 Daily Audit — ${clinicName}\nDate: ${report.date}\n\n• Invoices: ${summary.invoicesCount}\n• Total Billed: ${formatMoney(summary.totalBilled, lang)}\n• Total Collected: ${formatMoney(summary.totalCollected, lang)}\n• Expenses: ${formatMoney(summary.totalExpenses, lang)}\n• Net Day: ${formatMoney(summary.netTotal, lang)}\n• Net Cash: ${formatMoney(summary.netCash, lang)}\n• Receivables: ${formatMoney(summary.totalReceivables, lang)}\n\nPayments:\n${methodsLines}\n\nItems Sold:\n${itemsLines}`;

    const phone = (settings?.phone || '').replace(/[^0-9]/g, '');
    const intlPhone = phone.startsWith('0') ? `2${phone}` : phone;
    window.open(`https://wa.me/${intlPhone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  if (!report) return <div className="card">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;

  const { summary, paymentsByMethod, servicesSold, invoices, expenses, packageSessions } = report;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{lang === 'ar' ? 'الجرد اليومي للعيادة' : 'Daily Clinic Audit (Z-Report)'}</h2>
          <p>{lang === 'ar' ? 'ملخص كامل للمبيعات، التحصيل، المصروفات، وصافي الكاش لأي يوم' : 'Full breakdown of daily sales, payments, expenses, and net cash'}</p>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(0)}>
            {lang === 'ar' ? 'اليوم' : 'Today'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(6)}>
            {lang === 'ar' ? 'آخر 7 أيام' : '7 Days'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset('month')}>
            {lang === 'ar' ? 'هذا الشهر' : 'This Month'}
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#fff', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)', padding: '0 8px' }}>
            <Calendar size={14} color="var(--text-muted)" />
            <input
              type="date"
              className="tabular"
              style={{ border: 'none', outline: 'none', padding: '6px 2px', fontFamily: 'inherit', fontSize: '0.82rem', background: 'transparent' }}
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                if (e.target.value > toDate) setToDate(e.target.value);
              }}
            />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>←</span>
            <input
              type="date"
              className="tabular"
              style={{ border: 'none', outline: 'none', padding: '6px 2px', fontFamily: 'inherit', fontSize: '0.82rem', background: 'transparent' }}
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          <button className="btn btn-primary btn-sm" onClick={() => exportDailyAuditPdf(report, lang, settings)}>
            <FileText size={15} />
            PDF
          </button>

          <button className="btn btn-secondary btn-sm" onClick={() => exportDailyAuditExcel(report, lang, settings)}>
            <FileSpreadsheet size={15} />
            Excel
          </button>

          <button className="btn btn-emerald btn-sm" onClick={handleWhatsAppReport}>
            <MessageCircle size={15} />
            {lang === 'ar' ? 'واتساب' : 'WhatsApp'}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">{lang === 'ar' ? 'إجمالي التحصيل اليوم' : 'Total Collected'}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
              {formatMoney(summary.totalCollected, lang)}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {summary.invoicesCount} {lang === 'ar' ? 'فاتورة' : 'invoices'}
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">{lang === 'ar' ? 'مصروفات اليوم' : "Today's Expenses"}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--rose)' }}>
              {formatMoney(summary.totalExpenses, lang)}
            </div>
          </div>
        </div>

        <div className="kpi-card" style={{ background: 'var(--brand-soft)', borderColor: '#e4a8bc' }}>
          <div>
            <div className="kpi-label">{lang === 'ar' ? 'صافي اليوم (التحصيل - المصروفات)' : 'Net Day Total'}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--brand)' }}>
              {formatMoney(summary.netTotal, lang)}
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">{lang === 'ar' ? 'صافي الكاش في الدرج' : 'Net Cash Drawer'}</div>
            <div className="kpi-value tabular">{formatMoney(summary.netCash, lang)}</div>
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">{lang === 'ar' ? 'متبقي آجل اليوم' : 'Pending Balance'}</div>
            <div className="kpi-value tabular" style={{ color: summary.totalReceivables > 0 ? 'var(--amber)' : 'var(--text-muted)' }}>
              {formatMoney(summary.totalReceivables, lang)}
            </div>
          </div>
        </div>
      </div>

      <div className="two-col" style={{ marginBottom: 16 }}>
        {/* Payment Breakdown */}
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12 }}>
            {lang === 'ar' ? 'تفصيل التحصيل حسب طريقة الدفع' : 'Collections by Payment Method'}
          </h3>
          {paymentsByMethod.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              {lang === 'ar' ? 'لا توجد تحصيلات مسجلة في هذا اليوم.' : 'No payments recorded for this date.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.paymentMethod}</th>
                    <th>{lang === 'ar' ? 'العمليات' : 'Count'}</th>
                    <th style={{ textAlign: 'end' }}>{t.total}</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentsByMethod.map((p: any) => (
                    <tr key={p.method}>
                      <td style={{ fontWeight: 700 }}>{methodName(p.method)}</td>
                      <td className="tabular">{p.count}</td>
                      <td className="tabular" style={{ textAlign: 'end', fontWeight: 800, color: 'var(--emerald)' }}>
                        {formatMoney(p.total, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Services & Products Sold */}
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12 }}>
            {lang === 'ar' ? 'الخدمات والباقات والمنتجات المباعة' : 'Services, Packages & Products Sold'}
          </h3>
          {servicesSold.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              {lang === 'ar' ? 'لا توجد مبيعات في هذا اليوم.' : 'No items sold on this date.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.item}</th>
                    <th>{t.qty}</th>
                    <th style={{ textAlign: 'end' }}>{t.total}</th>
                  </tr>
                </thead>
                <tbody>
                  {servicesSold.map((s: any, i: number) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 700 }}>{lang === 'ar' ? s.name_ar : s.name_en}</td>
                      <td className="tabular">{s.qty}</td>
                      <td className="tabular" style={{ textAlign: 'end', fontWeight: 700 }}>
                        {formatMoney(s.total, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Invoices & Expenses */}
      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12 }}>
            {lang === 'ar' ? `فواتير اليوم (${invoices.length})` : `Daily Invoices (${invoices.length})`}
          </h3>
          {invoices.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              {lang === 'ar' ? 'لا توجد فواتير في هذا اليوم.' : 'No invoices on this date.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.invoiceNo}</th>
                    <th>{t.client}</th>
                    <th>{t.total}</th>
                    <th>{t.paid}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv: Invoice) => (
                    <tr key={inv.id} style={{ opacity: inv.is_refunded ? 0.55 : 1 }}>
                      <td className="tabular" style={{ fontWeight: 700 }}>
                        {inv.invoice_no}
                        {inv.is_refunded ? <span className="badge badge-unpaid" style={{ marginInlineStart: 6 }}>{t.refundedBadge}</span> : null}
                      </td>
                      <td>{inv.client_name || t.walkInClient}</td>
                      <td className="tabular">{formatMoney(inv.total, lang)}</td>
                      <td className="tabular" style={{ fontWeight: 700, color: 'var(--emerald)' }}>
                        {formatMoney(inv.paid_amount, lang)}
                      </td>
                      <td style={{ textAlign: 'end' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleOpenReceipt(inv.id)}>
                          <Receipt size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div>
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
              {lang === 'ar' ? `مصروفات اليوم (${expenses.length})` : `Daily Expenses (${expenses.length})`}
            </h3>
            {expenses.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                {lang === 'ar' ? 'لا توجد مصروفات في هذا اليوم.' : 'No expenses recorded.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <tbody>
                    {expenses.map((ex: any) => (
                      <tr key={ex.id}>
                        <td style={{ fontWeight: 600 }}>{ex.description}</td>
                        <td className="tabular" style={{ textAlign: 'end', fontWeight: 700, color: 'var(--rose)' }}>
                          - {formatMoney(ex.amount, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {packageSessions.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 8 }}>
                {lang === 'ar' ? `جلسات باقات منفذة اليوم (${packageSessions.length})` : `Package Sessions Done (${packageSessions.length})`}
              </h3>
              <div style={{ display: 'grid', gap: 6 }}>
                {packageSessions.map((ps: any) => (
                  <div key={ps.id} style={{ fontSize: '0.82rem', background: 'var(--surface-soft)', padding: '7px 10px', borderRadius: 7, display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{ps.client_name}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? ps.package_name_ar : ps.package_name_en} (#{ps.session_number})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
