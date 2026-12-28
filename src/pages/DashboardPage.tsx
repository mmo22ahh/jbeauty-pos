import { useEffect, useState } from 'react';
import { Calendar, Receipt } from 'lucide-react';
import { Invoice, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface DashboardPageProps {
  lang: Lang;
  onViewInvoice: (invoice: Invoice) => void;
}

export function DashboardPage({ lang, onViewInvoice }: DashboardPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const today = new Date().toISOString().slice(0, 10);

  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>('month');
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [dash, setDash] = useState<any>(null);
  const [acc, setAcc] = useState<any>(null);

  useEffect(() => {
    api.getDashboard().then(setDash);
  }, []);

  useEffect(() => {
    api.getAccountingSummary(fromDate, toDate, preset === 'all').then(setAcc);
  }, [fromDate, toDate, preset]);

  const selectPreset = (p: 'today' | 'week' | 'month' | 'all' | 'custom') => {
    setPreset(p);
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    if (p === 'today') {
      setFromDate(end);
      setToDate(end);
    } else if (p === 'week') {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      setFromDate(s.toISOString().slice(0, 10));
      setToDate(end);
    } else if (p === 'month') {
      setFromDate(`${end.slice(0, 7)}-01`);
      setToDate(end);
    }
  };

  const openReceipt = async (id: number) => {
    onViewInvoice(await api.getInvoice(id));
  };

  const methodName = (m: string) => {
    if (m === 'cash') return t.cash;
    if (m === 'visa') return t.visa;
    if (m === 'instapay') return t.instapay;
    if (m === 'wallet') return t.wallet;
    return m;
  };

  if (!dash || !acc) {
    return <div className="card">{isRtl ? 'جاري تحميل البيانات المحاسبية...' : 'Loading accounting summary...'}</div>;
  }

  const ov = acc.overview || {};
  const {
    serviceBreakdown = [],
    staffCommissions = [],
    expensesByCategory = [],
    paymentBreakdown = [],
    unpaidInvoices = [],
    catalogMargins = [],
  } = acc;

  const { lowStock = [], expiringSoon = [], dueFollowups = [], dailySeries = [] } = dash;
  const maxChartVal = Math.max(
    1,
    ...dailySeries.map((d: any) => Math.max(Number(d.revenue || 0), Number(d.expenses || 0)))
  );

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* Header + Period Selector */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>{isRtl ? 'المحاسبة والأرباح والخسائر (P&L)' : 'Accounting & Profit Center (P&L)'}</h2>
          <p>
            {isRtl
              ? 'صافي المكسب الحقيقي بعد خصم تكلفة الخامات، العمولات، ومصاريف التشغيل'
              : 'True net profit after deducting materials (COGS), staff commissions, and operating expenses'}
          </p>
        </div>
        <div className="pills">
          {(
            [
              ['today', isRtl ? 'اليوم' : 'Today'],
              ['week', isRtl ? 'آخر 7 أيام' : '7 Days'],
              ['month', isRtl ? 'هذا الشهر' : 'This Month'],
              ['all', isRtl ? 'كل الوقت' : 'All Time'],
              ['custom', isRtl ? 'فترة محددة' : 'Custom'],
            ] as const
          ).map(([k, lbl]) => (
            <button key={k} className={`pill ${preset === k ? 'active' : ''}`} onClick={() => selectPreset(k)}>
              {k === 'custom' && <Calendar size={13} style={{ marginInlineEnd: 4, verticalAlign: -2 }} />}
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="date" className="input tabular" style={{ width: 160 }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <input type="date" className="input tabular" style={{ width: 160 }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      )}

      {/* Top 5 Accounting KPIs */}
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <div className="kpi-card">
          <div className="kpi-label">{isRtl ? 'صافي المبيعات' : 'Net Sales'}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--accent)' }}>
            {formatMoney(ov.netSales || 0, lang)}
          </div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            {ov.invoicesCount || 0} {isRtl ? 'فاتورة' : 'invoices'}
            {(ov.totalDiscounts || 0) > 0 ? ` • ${isRtl ? 'خصم' : 'Disc'}: ${formatMoney(ov.totalDiscounts, lang)}` : ''}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{isRtl ? 'تكلفة الخامات (COGS)' : 'Materials Used (COGS)'}</div>
          <div className="kpi-value tabular" style={{ color: '#9f1239' }}>
            - {formatMoney(ov.materialCostCogs || 0, lang)}
          </div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            {isRtl ? `مجمل الربح: ${formatMoney(ov.grossProfit || 0, lang)}` : `Gross: ${formatMoney(ov.grossProfit || 0, lang)}`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{isRtl ? 'عمولات + مصاريف تشغيل' : 'Commissions & OpEx'}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--rose)' }}>
            - {formatMoney((ov.totalCommissions || 0) + (ov.operatingExpenses || 0), lang)}
          </div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            {isRtl
              ? `عمولات ${formatMoney(ov.totalCommissions || 0, lang)} + تشغيل ${formatMoney(ov.operatingExpenses || 0, lang)}`
              : `Comm ${formatMoney(ov.totalCommissions || 0, lang)} + OpEx ${formatMoney(ov.operatingExpenses || 0, lang)}`}
          </div>
        </div>

        <div
          className="kpi-card"
          style={{
            background:
              (ov.netProfit || 0) >= 0
                ? 'linear-gradient(155deg, #fff8fa 0%, #fce8f0 100%)'
                : 'var(--rose-soft)',
            borderColor: (ov.netProfit || 0) >= 0 ? '#edc4d3' : '#f3cbd3',
          }}
        >
          <div className="kpi-label">{isRtl ? 'صافي الربح الحقيقي' : 'True Net Profit'}</div>
          <div className="kpi-value tabular" style={{ color: (ov.netProfit || 0) >= 0 ? '#4A182B' : 'var(--rose)' }}>
            {formatMoney(ov.netProfit || 0, lang)}
          </div>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: (ov.netProfit || 0) >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
            {isRtl ? `هامش صافي الربح: ${ov.netMarginPct || 0}%` : `Net Margin: ${ov.netMarginPct || 0}%`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{isRtl ? 'قيمة المخزون الآن (بالتكلفة)' : 'Stock Value (At Cost)'}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
            {formatMoney(ov.inventoryValuation || 0, lang)}
          </div>
          <div style={{ fontSize: '0.73rem', color: (ov.allTimeReceivables || 0) > 0 ? 'var(--rose)' : 'var(--text-muted)' }}>
            {isRtl ? `آجل مستحق: ${formatMoney(ov.allTimeReceivables || 0, lang)}` : `Receivables: ${formatMoney(ov.allTimeReceivables || 0, lang)}`}
          </div>
        </div>
      </div>

      {/* Income Statement (P&L) + Cash & Assets Overview */}
      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12, color: 'var(--accent)' }}>
            {isRtl ? 'قائمة الأرباح والخسائر التفصيلية (P&L)' : 'Detailed Income Statement (P&L)'}
          </h3>
          <div style={{ display: 'grid', gap: 9, fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isRtl ? 'إجمالي المبيعات (قبل الخصم)' : 'Gross Sales'}</span>
              <strong className="tabular">{formatMoney(ov.grossSales || 0, lang)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
              <span>{isRtl ? '(-) الخصومات والعروض المطبّقة' : '(-) Discounts Applied'}</span>
              <span className="tabular">- {formatMoney(ov.totalDiscounts || 0, lang)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 7 }}>
              <strong>{isRtl ? '(=) صافي المبيعات' : '(=) Net Sales'}</strong>
              <strong className="tabular">{formatMoney(ov.netSales || 0, lang)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
              <span>{isRtl ? '(-) تكلفة الخامات والمستهلكات للجلسات' : '(-) Materials & Supplies Cost (COGS)'}</span>
              <span className="tabular">- {formatMoney(ov.materialCostCogs || 0, lang)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 7, background: '#faf6f8', padding: '7px 10px', borderRadius: 8 }}>
              <strong>{isRtl ? `(=) مجمل الربح (${ov.grossMarginPct || 0}%)` : `(=) Gross Profit (${ov.grossMarginPct || 0}%)`}</strong>
              <strong className="tabular" style={{ color: 'var(--accent)' }}>{formatMoney(ov.grossProfit || 0, lang)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
              <span>{isRtl ? '(-) عمولات الدكاترة والاستاف' : '(-) Staff Commissions'}</span>
              <span className="tabular">- {formatMoney(ov.totalCommissions || 0, lang)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
              <span>{isRtl ? '(-) مصاريف التشغيل (إيجار، رواتب، دعاية...)' : '(-) Operating Expenses'}</span>
              <span className="tabular">- {formatMoney(ov.operatingExpenses || 0, lang)}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderTop: '2px solid var(--burgundy)',
                marginTop: 4,
                padding: '10px 12px',
                borderRadius: 11,
                background: 'linear-gradient(135deg, #fdf3f7 0%, #fae7ee 100%)',
                fontSize: '0.98rem',
              }}
            >
              <strong style={{ color: 'var(--burgundy)' }}>{isRtl ? '(=) صافي الربح النهائي' : '(=) Net Profit'}</strong>
              <strong className="tabular" style={{ color: (ov.netProfit || 0) >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                {formatMoney(ov.netProfit || 0, lang)} ({ov.netMarginPct || 0}%)
              </strong>
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div>
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10, color: 'var(--accent)' }}>
              {isRtl ? 'السيولة النقدية والموقف المالي' : 'Cash Flow & Financial Position'}
            </h3>
            <div style={{ display: 'grid', gap: 8, fontSize: '0.86rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{isRtl ? 'التحصيل الفعلي في الفترة' : 'Collected in Period'}</span>
                <strong className="tabular" style={{ color: 'var(--emerald)' }}>{formatMoney(ov.totalCollected || 0, lang)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{isRtl ? 'مشتريات خامات ومخزون (منفصلة عن التشغيل)' : 'Inventory Purchases (Stock Asset)'}</span>
                <strong className="tabular">{formatMoney(ov.inventoryPurchases || 0, lang)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{isRtl ? 'صافي حركة الكاش والبنك (الداخل - الخارج)' : 'Net Cash Flow (In - Out)'}</span>
                <strong className="tabular" style={{ color: (ov.netCashFlow || 0) >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                  {formatMoney(ov.netCashFlow || 0, lang)}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{isRtl ? 'إجمالي المتبقي الآجل عند العميلات' : 'All-Time Client Receivables'}</span>
                <strong className="tabular" style={{ color: (ov.allTimeReceivables || 0) > 0 ? 'var(--rose)' : 'var(--text-muted)' }}>
                  {formatMoney(ov.allTimeReceivables || 0, lang)}
                </strong>
              </div>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <h4 style={{ fontSize: '0.88rem', fontWeight: 800, marginBottom: 8 }}>{t.paymentBreakdown}</h4>
            {paymentBreakdown.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                {isRtl ? 'لا توجد تحصيلات في هذه الفترة.' : 'No collections in this period.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {paymentBreakdown.map((p: any) => {
                  const pct = (ov.totalCollected || 0) > 0 ? Math.round((Number(p.total) / ov.totalCollected) * 100) : 0;
                  return (
                    <div key={p.method}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 3 }}>
                        <strong>{methodName(p.method)}</strong>
                        <span className="tabular" style={{ fontWeight: 700 }}>
                          {formatMoney(p.total, lang)} ({pct}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Service Profitability in Selected Period */}
      <div className="card">
        <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
          {isRtl ? 'أرباح كل خدمة ومكسبها في الفترة' : 'Profitability by Service / Product'}
        </h3>
        {serviceBreakdown.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '12px 0' }}>
            {isRtl ? 'لا توجد مبيعات مسجلة في هذه الفترة.' : 'No sales recorded in this period.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{t.qty}</th>
                  <th>{isRtl ? 'صافي المبيعات' : 'Sales'}</th>
                  <th>{isRtl ? 'تكلفة الخامات' : 'Materials'}</th>
                  <th>{isRtl ? 'العمولة' : 'Commission'}</th>
                  <th>{isRtl ? 'صافي المكسب' : 'Net Profit'}</th>
                  <th>{isRtl ? 'الهامش %' : 'Margin'}</th>
                </tr>
              </thead>
              <tbody>
                {serviceBreakdown.map((s: any, idx: number) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 700 }}>{isRtl ? s.name_ar : s.name_en}</td>
                    <td className="tabular">{s.qty}</td>
                    <td className="tabular">{formatMoney(s.sales_total, lang)}</td>
                    <td className="tabular" style={{ color: 'var(--rose)' }}>
                      {s.cost_total > 0 ? `- ${formatMoney(s.cost_total, lang)}` : '—'}
                    </td>
                    <td className="tabular" style={{ color: 'var(--text-muted)' }}>
                      {s.commission_total > 0 ? `- ${formatMoney(s.commission_total, lang)}` : '—'}
                    </td>
                    <td className="tabular" style={{ fontWeight: 800, color: s.net_profit >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                      {formatMoney(s.net_profit, lang)}
                    </td>
                    <td className="tabular" style={{ fontWeight: 700 }}>{s.margin_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Staff Commissions & Expenses by Category */}
      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
            {isRtl ? 'عمولات الدكتورة والطاقم في الفترة' : 'Staff Commissions in Period'}
          </h3>
          {staffCommissions.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              {isRtl ? 'لا توجد عمولات مسجلة في هذه الفترة.' : 'No commissions in this period.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{isRtl ? 'الاسم' : 'Staff'}</th>
                    <th>{isRtl ? 'الجلسات' : 'Sessions'}</th>
                    <th>{isRtl ? 'المبيعات' : 'Sales'}</th>
                    <th>{isRtl ? 'العمولة' : 'Commission'}</th>
                  </tr>
                </thead>
                <tbody>
                  {staffCommissions.map((st: any) => (
                    <tr key={st.staff_id}>
                      <td style={{ fontWeight: 700 }}>{isRtl ? st.name_ar : st.name_en}</td>
                      <td className="tabular">{st.sessions_count}</td>
                      <td className="tabular">{formatMoney(st.sales_total, lang)}</td>
                      <td className="tabular" style={{ fontWeight: 800, color: 'var(--accent)' }}>
                        {formatMoney(st.commission_total, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
            {isRtl ? 'المصروفات حسب التصنيف' : 'Expenses by Category'}
          </h3>
          {expensesByCategory.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              {isRtl ? 'لا توجد مصروفات في هذه الفترة.' : 'No expenses in this period.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{isRtl ? 'البند' : 'Category'}</th>
                    <th>{isRtl ? 'النوع' : 'Type'}</th>
                    <th>{isRtl ? 'المبلغ' : 'Amount'}</th>
                  </tr>
                </thead>
                <tbody>
                  {expensesByCategory.map((ex: any, idx: number) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 700 }}>{isRtl ? ex.category_ar : ex.category_en} ({ex.count})</td>
                      <td>
                        <span className="catalog-tag">
                          {ex.is_inventory_purchase
                            ? isRtl ? 'مخزون (أصل)' : 'Inventory'
                            : isRtl ? 'تشغيل' : 'OpEx'}
                        </span>
                      </td>
                      <td className="tabular" style={{ fontWeight: 800, color: 'var(--rose)' }}>
                        {formatMoney(ex.total, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Catalog Unit Margin Audit + Unpaid Receivables */}
      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 6 }}>
            {isRtl ? 'حاسبة مكسب كل خدمة في الكتالوج' : 'Catalog Unit Margin Audit'}
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10 }}>
            {isRtl
              ? 'لتعديل تكلفة خامات أي خدمة: الإدارة ← الخدمات والأسعار ← تعديل'
              : 'Edit material cost per service under Settings → Services & Prices'}
          </p>
          <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{t.price}</th>
                  <th>{isRtl ? 'الخامات' : 'Cost'}</th>
                  <th>{isRtl ? 'المكسب' : 'Profit'}</th>
                </tr>
              </thead>
              <tbody>
                {catalogMargins.map((c: any) => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 700 }}>{isRtl ? c.name_ar : c.name_en}</td>
                    <td className="tabular">{formatMoney(c.price, lang)}</td>
                    <td className="tabular" style={{ color: c.material_cost > 0 ? 'var(--text)' : 'var(--text-muted)' }}>
                      {c.material_cost > 0 ? formatMoney(c.material_cost, lang) : isRtl ? 'غير محددة' : 'Not set'}
                    </td>
                    <td className="tabular" style={{ fontWeight: 800, color: c.estimated_profit <= 0 ? 'var(--rose)' : 'var(--emerald)' }}>
                      {formatMoney(c.estimated_profit, lang)} ({c.margin_pct}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
            {isRtl ? 'فواتير عليها متبقي آجل عند العميلات' : 'Pending Client Balances'}
          </h3>
          {unpaidInvoices.length === 0 ? (
            <div style={{ color: 'var(--emerald)', fontSize: '0.85rem', fontWeight: 700 }}>
              {isRtl ? 'كل الفواتير محصّلة بالكامل — لا يوجد آجل.' : 'All invoices fully settled!'}
            </div>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>{t.invoiceNo}</th>
                    <th>{t.client}</th>
                    <th>{isRtl ? 'المتبقي' : 'Due'}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {unpaidInvoices.map((inv: any) => (
                    <tr key={inv.id}>
                      <td className="tabular" style={{ fontWeight: 700 }}>{inv.invoice_no}</td>
                      <td>{inv.client_name || t.walkInClient}</td>
                      <td className="tabular" style={{ fontWeight: 800, color: 'var(--rose)' }}>
                        {formatMoney(inv.remaining_amount, lang)}
                      </td>
                      <td style={{ textAlign: 'end' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => openReceipt(inv.id)}>
                          <Receipt size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 14-Day Revenue vs Expenses Chart */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
            {isRtl ? 'التحصيل والمصروفات — آخر 14 يوم' : 'Collections vs Expenses — Last 14 Days'}
          </h3>
          <div style={{ display: 'flex', gap: 14, fontSize: '0.76rem', fontWeight: 700 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#4A182B' }} />
              {isRtl ? 'التحصيل' : 'Collected'}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#F4C9D6' }} />
              {isRtl ? 'المصروفات' : 'Expenses'}
            </span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${dailySeries.length || 14}, 1fr)`, gap: 6, alignItems: 'end', height: 140, paddingTop: 10 }}>
          {dailySeries.map((pt: any) => {
            const revH = Math.round((Number(pt.revenue || 0) / maxChartVal) * 105);
            const expH = Math.round((Number(pt.expenses || 0) / maxChartVal) * 105);
            return (
              <div
                key={pt.date}
                title={`${pt.date} | ${isRtl ? 'تحصيل' : 'Rev'}: ${pt.revenue} | ${isRtl ? 'مصروف' : 'Exp'}: ${pt.expenses}`}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 108 }}>
                  <div
                    style={{
                      width: 10,
                      height: Math.max(pt.revenue > 0 ? 4 : 2, revH),
                      background: pt.revenue > 0 ? '#4A182B' : '#efe7ea',
                      borderRadius: '3px 3px 0 0',
                    }}
                  />
                  <div
                    style={{
                      width: 8,
                      height: Math.max(pt.expenses > 0 ? 4 : 0, expH),
                      background: '#F4C9D6',
                      borderRadius: '3px 3px 0 0',
                    }}
                  />
                </div>
                <span className="tabular" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  {pt.date.slice(8)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stock & Followup Alerts */}
      {(lowStock.length > 0 || expiringSoon.length > 0 || dueFollowups.length > 0) && (
        <div className="card" style={{ display: 'grid', gap: 12 }}>
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
            {isRtl ? 'تنبيهات المخزون والمتابعة' : 'Inventory & Follow-up Alerts'}
          </h3>
          {lowStock.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              {lowStock.map((item: any) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', background: 'var(--amber-soft)', borderRadius: 6, fontSize: '0.83rem' }}>
                  <strong>{isRtl ? item.name_ar : item.name_en}</strong>
                  <span className="badge badge-unpaid tabular">
                    {item.stock_qty} {isRtl ? item.unit_ar : item.unit_en}
                  </span>
                </div>
              ))}
            </div>
          )}
          {expiringSoon.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              {expiringSoon.map((item: any) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--rose)' }}>
                  <strong>{isRtl ? item.name_ar : item.name_en}</strong>
                  <span className="tabular">{item.expiry_date}</span>
                </div>
              ))}
            </div>
          )}
          {dueFollowups.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              {dueFollowups.slice(0, 4).map((f: any) => (
                <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                  <span>
                    <strong>{f.client_name}</strong> — {f.procedure_name}
                  </span>
                  <span className="tabular" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                    {f.followup_date}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
