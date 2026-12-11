import { useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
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
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.getDashboard().then(setData);
  }, []);

  if (!data) {
    return <div className="card">{isRtl ? 'جاري التحميل...' : 'Loading...'}</div>;
  }

  const {
    kpis,
    paymentBreakdown,
    topServices,
    lowStock,
    expiringSoon = [],
    dueFollowups = [],
    dailySeries = [],
    recentInvoices,
  } = data;

  const methodName = (m: string) => {
    if (m === 'cash') return t.cash;
    if (m === 'visa') return t.visa;
    if (m === 'instapay') return t.instapay;
    if (m === 'wallet') return t.wallet;
    return m;
  };

  const openReceipt = async (id: number) => {
    onViewInvoice(await api.getInvoice(id));
  };

  const maxChartVal = Math.max(
    1,
    ...dailySeries.map((d: any) => Math.max(Number(d.revenue || 0), Number(d.expenses || 0)))
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{isRtl ? 'ملخص العيادة والتحليلات المالية' : 'Clinic Analytics & Summary'}</h2>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">{t.totalCollected}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
            {formatMoney(kpis.totalCollected, lang)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{t.totalExpenses}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--rose)' }}>
            {formatMoney(kpis.totalExpenses, lang)}
          </div>
        </div>

        <div className="kpi-card" style={{ background: 'var(--peony-soft)', borderColor: 'var(--border-strong)' }}>
          <div className="kpi-label">{isRtl ? 'صافي الربح' : 'Net Profit'}</div>
          <div className="kpi-value tabular" style={{ color: 'var(--accent)' }}>
            {formatMoney(kpis.netProfit ?? kpis.totalCollected - kpis.totalExpenses, lang)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{t.pendingBalances}</div>
          <div className="kpi-value tabular" style={{ color: kpis.totalReceivables > 0 ? 'var(--rose)' : 'var(--text)' }}>
            {formatMoney(kpis.totalReceivables, lang)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{t.activePackages}</div>
          <div className="kpi-value tabular">{kpis.activePackages}</div>
        </div>
      </div>

      {/* 14-Day Revenue vs Expenses Chart */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
            {isRtl ? 'الإيرادات والمصروفات — آخر 14 يوم' : 'Revenue vs Expenses — Last 14 Days'}
          </h3>
          <div style={{ display: 'flex', gap: 14, fontSize: '0.76rem', fontWeight: 700 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#4A182B' }} />
              {isRtl ? 'التحصيل' : 'Revenue'}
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

      <div className="two-col" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 14 }}>{t.paymentBreakdown}</h3>
          {paymentBreakdown.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              {isRtl ? 'لا توجد تحصيلات مسجلة بعد.' : 'No collections yet.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {paymentBreakdown.map((p: any) => {
                const pct = kpis.totalCollected > 0 ? Math.round((p.total / kpis.totalCollected) * 100) : 0;
                return (
                  <div key={p.method}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 5 }}>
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

        <div className="card" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div>
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>{t.lowStockAlerts}</h3>
            {lowStock.length === 0 ? (
              <div style={{ color: 'var(--emerald)', fontSize: '0.84rem', fontWeight: 600 }}>{t.noLowStock}</div>
            ) : (
              <div style={{ display: 'grid', gap: 7 }}>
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
          </div>

          {expiringSoon.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: 8 }}>
                {isRtl ? 'أصناف قرب تنتهي صلاحيتها (خلال 60 يوم)' : 'Expiring Within 60 Days'}
              </h3>
              <div style={{ display: 'grid', gap: 6 }}>
                {expiringSoon.map((item: any) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--rose)' }}>
                    <strong>{isRtl ? item.name_ar : item.name_en}</strong>
                    <span className="tabular">{item.expiry_date}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {dueFollowups.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: 8 }}>
                {isRtl ? `متابعات عملاء مستحقة (${dueFollowups.length})` : `Due Follow-Ups (${dueFollowups.length})`}
              </h3>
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
            </div>
          )}
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>{t.recentInvoices}</h3>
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
                {recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                      {isRtl ? 'لا توجد فواتير بعد.' : 'No invoices yet.'}
                    </td>
                  </tr>
                ) : (
                  recentInvoices.map((inv: Invoice) => (
                    <tr key={inv.id} style={{ opacity: inv.is_refunded ? 0.55 : 1 }}>
                      <td className="tabular" style={{ fontWeight: 700 }}>{inv.invoice_no}</td>
                      <td>{inv.client_name || t.walkInClient}</td>
                      <td className="tabular">{formatMoney(inv.total, lang)}</td>
                      <td>
                        <span className={`badge badge-${inv.status} tabular`}>
                          {formatMoney(inv.paid_amount, lang)}
                        </span>
                      </td>
                      <td style={{ textAlign: 'end' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => openReceipt(inv.id)}>
                          <Receipt size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>{t.topServices}</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{t.qty}</th>
                  <th>{t.total}</th>
                </tr>
              </thead>
              <tbody>
                {topServices.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                      {isRtl ? 'لا توجد مبيعات بعد.' : 'No sales yet.'}
                    </td>
                  </tr>
                ) : (
                  topServices.map((s: any, idx: number) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 700 }}>{isRtl ? s.name_ar : s.name_en}</td>
                      <td className="tabular">{s.total_qty}</td>
                      <td className="tabular" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                        {formatMoney(s.total_sales, lang)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
