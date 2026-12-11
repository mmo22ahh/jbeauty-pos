import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, History, Receipt } from 'lucide-react';
import { Invoice, Lang } from '../types';
import { formatMoney } from '../i18n';
import { api } from '../api';

interface LedgerPageProps {
  lang: Lang;
  onViewInvoice: (invoice: Invoice) => void;
}

const METHOD_NAMES: Record<Lang, Record<string, string>> = {
  ar: { cash: 'كاش (الدرج)', visa: 'فيزا', instapay: 'إنستا باي', wallet: 'فودافون كاش' },
  en: { cash: 'Cash Drawer', visa: 'Visa', instapay: 'InstaPay', wallet: 'Vodafone Cash' },
};

export function LedgerPage({ lang, onViewInvoice }: LedgerPageProps) {
  const isRtl = lang === 'ar';
  const today = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [dirFilter, setDirFilter] = useState<'all' | 'in' | 'out'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'visa' | 'instapay' | 'wallet'>('all');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = async (f = fromDate, t = toDate) => {
    setLoading(true);
    try {
      setData(await api.getLedger(f, t));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(fromDate, toDate);
  }, [fromDate, toDate]);

  const setPreset = (daysBack: number | 'month' | 'year') => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    if (daysBack === 'month') {
      setFromDate(`${end.slice(0, 7)}-01`);
      setToDate(end);
    } else if (daysBack === 'year') {
      setFromDate(`${end.slice(0, 4)}-01-01`);
      setToDate(end);
    } else {
      const start = new Date(now);
      start.setDate(start.getDate() - daysBack);
      setFromDate(start.toISOString().slice(0, 10));
      setToDate(end);
    }
  };

  const openInvoice = async (invoiceId: number) => {
    const full = await api.getInvoice(invoiceId);
    onViewInvoice(full);
  };

  const filteredEntries = (data?.entries || []).filter((e: any) => {
    if (dirFilter !== 'all' && e.direction !== dirFilter) return false;
    if (methodFilter !== 'all' && e.method !== methodFilter) return false;
    return true;
  });

  const mNames = METHOD_NAMES[lang];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>{isRtl ? 'كشف الحساب الشامل (الرايح والجاي)' : 'Complete Cash-Flow Ledger & Audit Trail'}</h2>
          <p>
            {isRtl
              ? 'حساب كل جنيه دخل وخرج في العيادة مقسّم على (كاش، فيزا، إنستا باي، فودافون كاش) مع سجل كامل لتعديلات الفواتير'
              : 'Every EGP in and out reconciled across Cash, Visa, InstaPay, and Vodafone Cash plus full invoice edit history'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setPreset(0)}>
            {isRtl ? 'اليوم' : 'Today'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setPreset(6)}>
            {isRtl ? 'آخر 7 أيام' : 'Last 7 Days'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setPreset('month')}>
            {isRtl ? 'هذا الشهر' : 'This Month'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setPreset('year')}>
            {isRtl ? 'السنة كلها' : 'Full Year'}
          </button>
          <input type="date" className="input tabular" style={{ width: 140 }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <input type="date" className="input tabular" style={{ width: 140 }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      {data && (
        <>
          {/* Grand Totals */}
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">{isRtl ? 'إجمالي الداخل (الجاي)' : 'Total Inflow'}</span>
              <span className="stat-value tabular" style={{ color: 'var(--emerald)' }}>
                + {formatMoney(data.totals?.totalIn || 0, lang)}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">{isRtl ? 'إجمالي الخارج (الرايح)' : 'Total Outflow'}</span>
              <span className="stat-value tabular" style={{ color: 'var(--rose)' }}>
                - {formatMoney(data.totals?.totalOut || 0, lang)}
              </span>
            </div>
            <div className="stat-card" style={{ borderColor: '#4A182B', background: 'var(--brand-soft)' }}>
              <span className="stat-label">{isRtl ? 'صافي الحساب (الداخل − الخارج)' : 'Net Cash Flow'}</span>
              <span className="stat-value tabular" style={{ color: '#4A182B' }}>
                {formatMoney(data.totals?.netFlow || 0, lang)}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">{isRtl ? 'إجمالي المتبقي عند العملاء' : 'Total Client Receivables'}</span>
              <span className="stat-value tabular" style={{ color: (data.totals?.totalReceivables || 0) > 0 ? 'var(--rose)' : undefined }}>
                {formatMoney(data.totals?.totalReceivables || 0, lang)}
              </span>
            </div>
          </div>

          {/* Per-Channel Reconciliation Table */}
          <div className="card">
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12 }}>
              {isRtl ? 'تصفية الحساب حسب وسيلة الدفع' : 'Reconciliation by Payment Channel'}
            </h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{isRtl ? 'الوسيلة' : 'Channel'}</th>
                    <th>{isRtl ? 'الداخل (+)' : 'Inflow (+)'}</th>
                    <th>{isRtl ? 'الخارج (مصروفات / مرتجع / سحب)' : 'Outflow (Expenses / Refunds / Withdrawals)'}</th>
                    <th>{isRtl ? 'الصافي الفعلي' : 'Exact Net'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.channels || []).map((ch: any) => (
                    <tr key={ch.method}>
                      <td style={{ fontWeight: 800 }}>{mNames[ch.method] || ch.method}</td>
                      <td className="tabular" style={{ color: 'var(--emerald)', fontWeight: 700 }}>
                        + {formatMoney(ch.in, lang)}
                      </td>
                      <td className="tabular" style={{ color: ch.out > 0 ? 'var(--rose)' : 'var(--text-muted)', fontWeight: 700 }}>
                        {ch.out > 0 ? `- ${formatMoney(ch.out, lang)}` : '0'}
                      </td>
                      <td className="tabular" style={{ fontWeight: 800, color: '#4A182B' }}>
                        {formatMoney(ch.net, lang)}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ background: '#FAF6F8', fontWeight: 800 }}>
                    <td>{isRtl ? 'الإجمالي الكلي' : 'Grand Total'}</td>
                    <td className="tabular" style={{ color: 'var(--emerald)' }}>+ {formatMoney(data.totals?.totalIn || 0, lang)}</td>
                    <td className="tabular" style={{ color: 'var(--rose)' }}>- {formatMoney(data.totals?.totalOut || 0, lang)}</td>
                    <td className="tabular" style={{ color: '#4A182B' }}>{formatMoney(data.totals?.netFlow || 0, lang)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Unified Cash Flow Timeline */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
                {isRtl ? `سجل الحركات التفصيلي (${filteredEntries.length})` : `Detailed Movements (${filteredEntries.length})`}
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="pills">
                  {(
                    [
                      ['all', isRtl ? 'الكل' : 'All'],
                      ['in', isRtl ? 'الداخل فقط' : 'Inflow'],
                      ['out', isRtl ? 'الخارج فقط' : 'Outflow'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button key={k} className={`pill ${dirFilter === k ? 'active' : ''}`} onClick={() => setDirFilter(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>
                <select className="select" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as any)}>
                  <option value="all">{isRtl ? 'كل طرق الدفع' : 'All Methods'}</option>
                  <option value="cash">{mNames.cash}</option>
                  <option value="visa">{mNames.visa}</option>
                  <option value="instapay">{mNames.instapay}</option>
                  <option value="wallet">{mNames.wallet}</option>
                </select>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{isRtl ? 'الحركة' : 'Type'}</th>
                    <th>{isRtl ? 'البيان' : 'Details'}</th>
                    <th>{isRtl ? 'الوسيلة' : 'Method'}</th>
                    <th>{isRtl ? 'التاريخ والوقت' : 'Date & Time'}</th>
                    <th>{isRtl ? 'المبلغ' : 'Amount'}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                        {isRtl ? 'لا توجد حركات مالية في هذه الفترة.' : 'No financial movements in this period.'}
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((row: any) => (
                      <tr key={row.id}>
                        <td>
                          <span className={`badge ${row.direction === 'in' ? 'badge-paid' : 'badge-unpaid'}`}>
                            {row.direction === 'in' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {row.direction === 'in' ? (isRtl ? 'داخل' : 'In') : isRtl ? 'خارج' : 'Out'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{isRtl ? row.title_ar : row.title_en}</div>
                          {row.note && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{row.note}</div>}
                        </td>
                        <td style={{ fontSize: '0.84rem', fontWeight: 600 }}>{mNames[row.method] || row.method}</td>
                        <td className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {row.created_at}
                        </td>
                        <td
                          className="tabular"
                          style={{ fontWeight: 800, color: row.direction === 'in' ? 'var(--emerald)' : 'var(--rose)' }}
                        >
                          {row.direction === 'in' ? '+' : '-'} {formatMoney(row.amount, lang)}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          {row.invoice_id && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openInvoice(row.invoice_id)}
                              title={isRtl ? 'عرض / تعديل الفاتورة' : 'View / Edit Invoice'}
                            >
                              <Receipt size={13} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audit Trail of Invoice Edits, Refunds & Adjustments */}
          <div className="card">
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
              <History size={16} color="#4A182B" />
              {isRtl ? 'سجل الرقابة وتعديلات الفواتير (Audit Log)' : 'Accounting Audit Log'}
            </h3>
            {(data.auditLogs || []).length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                {isRtl ? 'لا توجد تعديلات مسجلة في هذه الفترة.' : 'No edits logged in this period.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {(data.auditLogs || []).map((log: any) => (
                  <div
                    key={log.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                      padding: '9px 12px',
                      background: '#FAF6F8',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      fontSize: '0.84rem',
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{isRtl ? log.summary_ar : log.summary_en}</div>
                    <span className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {log.created_at}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {loading && <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>{isRtl ? 'جاري التحميل...' : 'Loading...'}</div>}
    </div>
  );
}
