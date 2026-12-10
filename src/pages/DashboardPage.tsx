import { useEffect, useState } from 'react';
import {
  TrendingUp,
  AlertCircle,
  Layers,
  Stethoscope,
  Receipt,
  PackageOpen,
  Wallet,
} from 'lucide-react';
import { Invoice, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface DashboardPageProps {
  lang: Lang;
  onViewInvoice: (invoice: Invoice) => void;
}

export function DashboardPage({ lang, onViewInvoice }: DashboardPageProps) {
  const t = translations[lang];
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.getDashboard().then(setData);
  }, []);

  if (!data) {
    return <div className="card">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;
  }

  const { kpis, paymentBreakdown, topServices, lowStock, recentInvoices } = data;

  const methodName = (m: string) => {
    if (m === 'cash') return t.cash;
    if (m === 'visa') return t.visa;
    if (m === 'instapay') return t.instapay;
    if (m === 'wallet') return t.wallet;
    return m;
  };

  const openReceipt = async (id: number) => {
    const full = await api.getInvoice(id);
    onViewInvoice(full);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{lang === 'ar' ? 'ملخص العيادة' : t.nav.dashboard}</h2>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: 'var(--emerald-soft)', color: 'var(--emerald)' }}>
            <TrendingUp size={22} />
          </div>
          <div>
            <div className="kpi-label">{t.totalCollected}</div>
            <div className="kpi-value tabular">{formatMoney(kpis.totalCollected, lang)}</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: 'var(--rose-soft)', color: 'var(--rose)' }}>
            <AlertCircle size={22} />
          </div>
          <div>
            <div className="kpi-label">{t.pendingBalances}</div>
            <div className="kpi-value tabular">{formatMoney(kpis.totalReceivables, lang)}</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#f0ecf9', color: '#6941c6' }}>
            <Layers size={22} />
          </div>
          <div>
            <div className="kpi-label">{t.activePackages}</div>
            <div className="kpi-value tabular">{kpis.activePackages}</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Stethoscope size={22} />
          </div>
          <div>
            <div className="kpi-label">{t.totalCommissions}</div>
            <div className="kpi-value tabular">{formatMoney(kpis.totalCommissions, lang)}</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
            <Wallet size={22} />
          </div>
          <div>
            <div className="kpi-label">{t.totalExpenses}</div>
            <div className="kpi-value tabular">{formatMoney(kpis.totalExpenses, lang)}</div>
          </div>
        </div>
      </div>

      <div className="two-col" style={{ marginBottom: 18 }}>
        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 14 }}>{t.paymentBreakdown}</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {paymentBreakdown.map((p: any) => {
              const pct = kpis.totalCollected > 0 ? Math.round((p.total / kpis.totalCollected) * 100) : 0;
              return (
                <div key={p.method}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 5 }}>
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
        </div>

        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <PackageOpen size={18} color="var(--amber)" />
            {t.lowStockAlerts}
          </h3>
          {lowStock.length === 0 ? (
            <div style={{ color: 'var(--emerald)', fontSize: '0.88rem', fontWeight: 600 }}>{t.noLowStock}</div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {lowStock.map((item: any) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '9px 12px',
                    background: 'var(--amber-soft)',
                    borderRadius: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                      {lang === 'ar' ? item.name_ar : item.name_en}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{item.sku}</div>
                  </div>
                  <span className="badge badge-unpaid tabular">
                    {item.stock_qty} {lang === 'ar' ? item.unit_ar : item.unit_en}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12 }}>{t.recentInvoices}</h3>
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
                {recentInvoices.map((inv: Invoice) => (
                  <tr key={inv.id}>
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
                        <Receipt size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12 }}>{t.topServices}</h3>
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
                {topServices.map((s: any, idx: number) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 700 }}>{lang === 'ar' ? s.name_ar : s.name_en}</td>
                    <td className="tabular">{s.total_qty}</td>
                    <td className="tabular" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                      {formatMoney(s.total_sales, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
