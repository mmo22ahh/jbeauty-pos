import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Calendar, History, Receipt } from 'lucide-react';
import { Invoice, Lang } from '../types';
import { formatMoney } from '../i18n';
import { api } from '../api';

interface LedgerPageProps {
  lang: Lang;
  onViewInvoice: (invoice: Invoice) => void;
}

const METHOD_NAMES: Record<Lang, Record<string, string>> = {
  ar: { cash: 'كاش', visa: 'فيزا', instapay: 'إنستا باي', wallet: 'فودافون كاش' },
  en: { cash: 'Cash', visa: 'Visa', instapay: 'InstaPay', wallet: 'Vodafone Cash' },
};

export function LedgerPage({ lang, onViewInvoice }: LedgerPageProps) {
  const isRtl = lang === 'ar';
  const today = new Date().toISOString().slice(0, 10);
  const [preset, setPresetState] = useState<'today' | 'week' | 'month' | 'custom'>('today');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [dirFilter, setDirFilter] = useState<'all' | 'in' | 'out'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'visa' | 'instapay' | 'wallet'>('all');
  const [showAudit, setShowAudit] = useState(false);
  const [data, setData] = useState<any>(null);

  const load = async (f = fromDate, t = toDate) => {
    setData(await api.getLedger(f, t));
  };

  useEffect(() => {
    load(fromDate, toDate);
  }, [fromDate, toDate]);

  const selectPreset = (p: 'today' | 'week' | 'month' | 'custom') => {
    setPresetState(p);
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
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <h2>{isRtl ? 'كشف الحساب' : 'Cash Flow'}</h2>
        <div className="pills">
          {(
            [
              ['today', isRtl ? 'اليوم' : 'Today'],
              ['week', isRtl ? 'الأسبوع' : 'Week'],
              ['month', isRtl ? 'الشهر' : 'Month'],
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

      {data && (
        <>
          {/* 3 Calm Clean Numbers */}
          <div className="stats-grid" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">{isRtl ? 'الداخل' : 'Inflow'}</span>
              <span className="stat-value tabular" style={{ color: (data.totals?.totalIn || 0) > 0 ? 'var(--emerald)' : 'var(--text)' }}>
                {formatMoney(data.totals?.totalIn || 0, lang)}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">{isRtl ? 'الخارج' : 'Outflow'}</span>
              <span className="stat-value tabular" style={{ color: (data.totals?.totalOut || 0) > 0 ? 'var(--rose)' : 'var(--text)' }}>
                {formatMoney(data.totals?.totalOut || 0, lang)}
              </span>
            </div>
            <div className="stat-card" style={{ background: 'var(--peony-soft)', borderColor: 'var(--peony)' }}>
              <span className="stat-label">{isRtl ? 'الصافي' : 'Net'}</span>
              <span className="stat-value tabular" style={{ color: '#4A182B' }}>
                {formatMoney(data.totals?.netFlow || 0, lang)}
              </span>
            </div>
          </div>

          {/* Clean Per-Channel Table */}
          <div className="card">
            <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 14 }}>
              {isRtl ? 'تفصيل حسب وسيلة الدفع' : 'By Payment Method'}
            </h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{isRtl ? 'الوسيلة' : 'Method'}</th>
                    <th>{isRtl ? 'الداخل' : 'In'}</th>
                    <th>{isRtl ? 'الخارج' : 'Out'}</th>
                    <th>{isRtl ? 'الصافي' : 'Net'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.channels || []).map((ch: any) => (
                    <tr key={ch.method}>
                      <td style={{ fontWeight: 700 }}>{mNames[ch.method] || ch.method}</td>
                      <td className="tabular" style={{ color: ch.in > 0 ? 'var(--emerald)' : 'var(--text-muted)', fontWeight: 700 }}>
                        {formatMoney(ch.in, lang)}
                      </td>
                      <td className="tabular" style={{ color: ch.out > 0 ? 'var(--rose)' : 'var(--text-muted)', fontWeight: 700 }}>
                        {formatMoney(ch.out, lang)}
                      </td>
                      <td className="tabular" style={{ fontWeight: 800, color: '#4A182B' }}>
                        {formatMoney(ch.net, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Movements List */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
                {isRtl ? 'سجل الحركات' : 'Transactions'}
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="pills">
                  {(
                    [
                      ['all', isRtl ? 'الكل' : 'All'],
                      ['in', isRtl ? 'داخل' : 'In'],
                      ['out', isRtl ? 'خارج' : 'Out'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button key={k} className={`pill ${dirFilter === k ? 'active' : ''}`} onClick={() => setDirFilter(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>
                <select className="select" style={{ width: 'auto', minWidth: 130 }} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as any)}>
                  <option value="all">{isRtl ? 'كل الوسائل' : 'All Methods'}</option>
                  <option value="cash">{mNames.cash}</option>
                  <option value="visa">{mNames.visa}</option>
                  <option value="instapay">{mNames.instapay}</option>
                  <option value="wallet">{mNames.wallet}</option>
                </select>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '26px 12px', fontSize: '0.88rem' }}>
                {isRtl ? 'لا توجد حركات في هذه الفترة.' : 'No movements in this period.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{isRtl ? 'البيان' : 'Details'}</th>
                      <th>{isRtl ? 'الوسيلة' : 'Method'}</th>
                      <th>{isRtl ? 'المبلغ' : 'Amount'}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.map((row: any) => (
                      <tr key={row.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                            {row.direction === 'in' ? (
                              <ArrowDownLeft size={15} color="var(--emerald)" />
                            ) : (
                              <ArrowUpRight size={15} color="var(--rose)" />
                            )}
                            <span>{isRtl ? row.title_ar : row.title_en}</span>
                          </div>
                          <div className="tabular" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {row.created_at}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                          {mNames[row.method] || row.method}
                        </td>
                        <td className="tabular" style={{ fontWeight: 800, color: row.direction === 'in' ? 'var(--emerald)' : 'var(--rose)' }}>
                          {row.direction === 'in' ? '+' : '-'} {formatMoney(row.amount, lang)}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          {row.invoice_id && (
                            <button className="btn btn-secondary btn-sm" onClick={() => openInvoice(row.invoice_id)}>
                              <Receipt size={13} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Quiet Collapsible Audit Log */}
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAudit((v) => !v)}
            >
              <History size={14} />
              {isRtl
                ? `سجل التعديلات (${(data.auditLogs || []).length})`
                : `Edit History (${(data.auditLogs || []).length})`}
            </button>
            {showAudit && (
              <div className="card" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                {(data.auditLogs || []).length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    {isRtl ? 'لا توجد تعديلات في هذه الفترة.' : 'No edits recorded.'}
                  </div>
                ) : (
                  (data.auditLogs || []).map((log: any) => (
                    <div key={log.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: '0.84rem' }}>
                      <span>{isRtl ? log.summary_ar : log.summary_en}</span>
                      <span className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>{log.created_at}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
