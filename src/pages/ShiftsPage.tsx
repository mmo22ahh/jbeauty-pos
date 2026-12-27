import { useEffect, useState } from 'react';
import { Clock, PlusCircle, Lock, Unlock, Trash2, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface ShiftsPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
}

const EXPENSE_CATEGORIES = [
  { ar: 'مصروفات تشغيلية', en: 'Operating Expenses', isInv: 0 },
  { ar: 'شراء خامات ومخزون', en: 'Inventory & Supplies Purchase', isInv: 1 },
  { ar: 'إيجار ومرافق', en: 'Rent & Utilities', isInv: 0 },
  { ar: 'رواتب وحوافز', en: 'Salaries & Payroll', isInv: 0 },
  { ar: 'دعاية وإعلانات', en: 'Marketing & Ads', isInv: 0 },
  { ar: 'صيانة وتجهيزات', en: 'Maintenance & Equipment', isInv: 0 },
];

export function ShiftsPage({ lang, onRefreshBootstrap }: ShiftsPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const [data, setData] = useState<any>(null);

  // Treasury action form (Expense / Deposit / Withdrawal)
  const [actionType, setActionType] = useState<'expense' | 'out' | 'in'>('expense');
  const [expenseCatIdx, setExpenseCatIdx] = useState(0);
  const [entryMethod, setEntryMethod] = useState<'cash' | 'visa' | 'instapay' | 'wallet'>('cash');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');

  // Close shift form
  const [closingCash, setClosingCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  // Open shift form
  const [cashierName, setCashierName] = useState(isRtl ? 'الكاشير' : 'Cashier');
  const [openingCash, setOpeningCash] = useState('0');

  const load = async () => {
    const res = await api.getShifts();
    setData(res);
    if (res.activeSummary) {
      setClosingCash(String(res.activeSummary.expectedCash));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRecordEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim() || !Number(amount)) return;
    if (actionType === 'expense') {
      const cat = EXPENSE_CATEGORIES[expenseCatIdx] || EXPENSE_CATEGORIES[0];
      await api.createExpense({
        category_ar: cat.ar,
        category_en: cat.en,
        is_inventory_purchase: cat.isInv,
        description: desc,
        amount: Number(amount),
        payment_method: entryMethod,
      });
    } else {
      await api.createTreasuryMovement({ type: actionType, reason: desc, amount: Number(amount), payment_method: entryMethod });
    }
    setDesc('');
    setAmount('');
    setEntryMethod('cash');
    await load();
  };

  const handleDeleteExpense = async (id: number) => {
    if (!window.confirm(isRtl ? 'حذف هذا المصروف؟' : 'Delete this expense?')) return;
    await api.deleteExpense(id);
    await load();
  };

  const handleDeleteMovement = async (id: number) => {
    if (!window.confirm(isRtl ? 'حذف هذه الحركة من الخزنة؟' : 'Delete this treasury movement?')) return;
    await api.deleteTreasuryMovement(id);
    await load();
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.activeSummary) return;
    if (!window.confirm(isRtl ? 'هل تريد تقفيل الوردية الحالية الآن؟' : 'Close current shift now?')) return;
    await api.closeShift(data.activeSummary.shift.id, {
      closing_cash: Number(closingCash),
      notes: closeNotes,
    });
    setCloseNotes('');
    await load();
    await onRefreshBootstrap();
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.openShift({
      opened_by: cashierName,
      opening_cash: Number(openingCash),
    });
    await load();
    await onRefreshBootstrap();
  };

  if (!data) return <div className="card">{isRtl ? 'جاري التحميل...' : 'Loading...'}</div>;

  const { activeSummary, shifts } = data;
  const liveVariance =
    activeSummary && closingCash !== '' ? Number(closingCash) - Number(activeSummary.expectedCash) : 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{isRtl ? 'الخزنة وتقفيل الوردية' : 'Treasury & Shift Closing'}</h2>
        </div>
      </div>

      {activeSummary ? (
        <>
          {/* Cash Drawer Equation Strip */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">{t.openingCash}</div>
              <div className="kpi-value tabular">{formatMoney(activeSummary.shift.opening_cash, lang)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t.cashSales}</div>
              <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
                + {formatMoney(activeSummary.cashIn, lang)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{isRtl ? 'إيداعات الدرج (كاش)' : 'Cash Deposits'}</div>
              <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
                + {formatMoney(activeSummary.cashDeposits ?? activeSummary.totalDeposits ?? 0, lang)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{isRtl ? 'مصروفات وسحب الدرج (كاش)' : 'Cash Outflows'}</div>
              <div className="kpi-value tabular" style={{ color: 'var(--rose)' }}>
                - {formatMoney((activeSummary.cashExpenses ?? activeSummary.totalExpenses ?? 0) + (activeSummary.cashWithdrawals ?? activeSummary.totalWithdrawals ?? 0), lang)}
              </div>
            </div>
            <div className="kpi-card" style={{ borderColor: '#4A182B', background: 'var(--brand-soft)' }}>
              <div className="kpi-label">{isRtl ? 'المتوقع في درج الكاش الآن' : 'Expected Cash in Drawer'}</div>
              <div className="kpi-value tabular" style={{ color: '#4A182B' }}>
                {formatMoney(activeSummary.expectedCash, lang)}
              </div>
            </div>
          </div>

          {/* Non-cash collections summary bar */}
          <div
            className="card"
            style={{
              marginBottom: 16,
              padding: '11px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 14,
              fontSize: '0.86rem',
            }}
          >
            <strong style={{ color: 'var(--text-muted)' }}>
              {isRtl ? 'التحصيلات الغير نقدية في الوردية:' : 'Non-Cash Shift Collections:'}
            </strong>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <span>
                {t.visa}: <strong className="tabular">{formatMoney(activeSummary.channelBalances?.visa ?? activeSummary.visaIn ?? 0, lang)}</strong>
              </span>
              <span>
                {t.instapay}: <strong className="tabular">{formatMoney(activeSummary.channelBalances?.instapay ?? activeSummary.instapayIn ?? 0, lang)}</strong>
              </span>
              <span>
                {t.wallet}: <strong className="tabular">{formatMoney(activeSummary.channelBalances?.wallet ?? activeSummary.walletIn ?? 0, lang)}</strong>
              </span>
              {Number(activeSummary.nonCashExpenses || 0) > 0 && (
                <span style={{ color: 'var(--rose)' }}>
                  {isRtl ? 'مصروفات غير نقدية:' : 'Non-cash expenses:'}{' '}
                  <strong className="tabular">- {formatMoney(activeSummary.nonCashExpenses, lang)}</strong>
                </span>
              )}
              <span style={{ color: '#4A182B' }}>
                {isRtl ? 'إجمالي كل التحصيلات:' : 'Total Collected:'}{' '}
                <strong className="tabular">{formatMoney(activeSummary.totalCollected || 0, lang)}</strong>
              </span>
            </div>
          </div>

          <div className="two-col" style={{ marginBottom: 16 }}>
            {/* Treasury Movements & Expenses */}
            <div className="card">
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12 }}>
                {isRtl ? 'تسجيل حركة خزنة (مصروف / سحب توريد / إيداع)' : 'Record Treasury Entry'}
              </h3>

              <div className="pills" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className={`pill ${actionType === 'expense' ? 'active' : ''}`}
                  onClick={() => setActionType('expense')}
                >
                  {isRtl ? 'مصروف يومي' : 'Daily Expense'}
                </button>
                <button
                  type="button"
                  className={`pill ${actionType === 'out' ? 'active' : ''}`}
                  onClick={() => setActionType('out')}
                >
                  {isRtl ? 'سحب / توريد للدكتورة' : 'Cash Withdrawal'}
                </button>
                <button
                  type="button"
                  className={`pill ${actionType === 'in' ? 'active' : ''}`}
                  onClick={() => setActionType('in')}
                >
                  {isRtl ? 'إيداع / تغذية درج' : 'Cash Deposit'}
                </button>
              </div>

              <form style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }} onSubmit={handleRecordEntry}>
                {actionType === 'expense' && (
                  <select
                    className="select"
                    style={{ minWidth: 155 }}
                    value={expenseCatIdx}
                    onChange={(e) => setExpenseCatIdx(Number(e.target.value))}
                  >
                    {EXPENSE_CATEGORIES.map((cat, idx) => (
                      <option key={cat.ar} value={idx}>
                        {isRtl ? cat.ar : cat.en}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className="input"
                  style={{ flex: 2, minWidth: 160 }}
                  placeholder={
                    actionType === 'expense'
                      ? isRtl
                        ? 'بيان المصروف (مثلاً: كحول، ضيافة...)'
                        : 'Expense description'
                      : actionType === 'out'
                      ? isRtl
                        ? 'سبب السحب (مثلاً: توريد لـ د. جومانه...)'
                        : 'Withdrawal reason'
                      : isRtl
                      ? 'سبب الإيداع (مثلاً: فكة للدرج...)'
                      : 'Deposit reason'
                  }
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  required
                />
                <input
                  type="number"
                  min={1}
                  className="input tabular"
                  style={{ flex: 1, minWidth: 95 }}
                  placeholder={t.expenseAmount}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <select
                  className="select"
                  style={{ minWidth: 115 }}
                  value={entryMethod}
                  onChange={(e) => setEntryMethod(e.target.value as any)}
                >
                  <option value="cash">{t.cash}</option>
                  <option value="visa">{t.visa}</option>
                  <option value="instapay">{t.instapay}</option>
                  <option value="wallet">{t.wallet}</option>
                </select>
                <button type="submit" className="btn btn-primary">
                  <PlusCircle size={15} />
                  {t.save}
                </button>
              </form>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{isRtl ? 'النوع' : 'Type'}</th>
                      <th>{isRtl ? 'البيان' : 'Description'}</th>
                      <th>{isRtl ? 'المبلغ' : 'Amount'}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeSummary.movements || []).map((m: any) => (
                      <tr key={`m-${m.id}`}>
                        <td>
                          <span className={`badge ${m.type === 'in' ? 'badge-paid' : 'badge-partial'}`}>
                            {m.type === 'in' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {m.type === 'in'
                              ? isRtl
                                ? 'إيداع'
                                : 'Deposit'
                              : isRtl
                              ? 'سحب / توريد'
                              : 'Withdrawal'}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>
                          {m.reason}
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginInlineStart: 6 }}>
                            ({m.payment_method === 'visa' ? t.visa : m.payment_method === 'instapay' ? t.instapay : m.payment_method === 'wallet' ? t.wallet : t.cash})
                          </span>
                        </td>
                        <td className="tabular" style={{ fontWeight: 700, color: m.type === 'in' ? 'var(--emerald)' : 'var(--rose)' }}>
                          {m.type === 'in' ? '+' : '-'} {formatMoney(m.amount, lang)}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteMovement(m.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}

                    {(activeSummary.expenses || []).map((ex: any) => (
                      <tr key={`e-${ex.id}`}>
                        <td>
                          <span className="badge badge-unpaid">{isRtl ? 'مصروف' : 'Expense'}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>
                          {ex.description}
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginInlineStart: 6 }}>
                            ({ex.payment_method === 'visa' ? t.visa : ex.payment_method === 'instapay' ? t.instapay : ex.payment_method === 'wallet' ? t.wallet : t.cash})
                          </span>
                        </td>
                        <td className="tabular" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                          - {formatMoney(ex.amount, lang)}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteExpense(ex.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}

                    {(activeSummary.movements || []).length === 0 &&
                      (activeSummary.expenses || []).length === 0 && (
                        <tr>
                          <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                            {isRtl ? 'لا توجد حركات خزنة أو مصروفات في هذه الوردية بعد.' : 'No treasury entries yet.'}
                          </td>
                        </tr>
                      )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Close Shift Drawer Reconciliation */}
            <div className="card">
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
                <Lock size={16} color="var(--accent)" />
                {t.closeShiftBtn}
              </h3>
              <form className="form-grid" onSubmit={handleCloseShift}>
                <div>
                  <label className="form-label">{t.actualCash}</label>
                  <input
                    type="number"
                    className="input tabular"
                    style={{ fontSize: '1.05rem', fontWeight: 700 }}
                    value={closingCash}
                    onChange={(e) => setClosingCash(e.target.value)}
                    required
                  />
                </div>

                {/* Live Variance Indicator */}
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 6,
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    display: 'flex',
                    justifyContent: 'space-between',
                    background:
                      liveVariance === 0
                        ? 'var(--emerald-soft)'
                        : liveVariance < 0
                        ? 'var(--rose-soft)'
                        : 'var(--amber-soft)',
                    color:
                      liveVariance === 0
                        ? 'var(--emerald)'
                        : liveVariance < 0
                        ? 'var(--rose)'
                        : 'var(--amber)',
                  }}
                >
                  <span>
                    {liveVariance === 0
                      ? isRtl
                        ? 'الدرج مطابق تماماً'
                        : 'Exact Match'
                      : liveVariance < 0
                      ? isRtl
                        ? 'عجز في الدرج'
                        : 'Cash Shortage'
                      : isRtl
                      ? 'زيادة في الدرج'
                      : 'Cash Overage'}
                  </span>
                  <span className="tabular">{formatMoney(liveVariance, lang)}</span>
                </div>

                <div>
                  <label className="form-label">{t.generalNotes}</label>
                  <input
                    className="input"
                    placeholder={isRtl ? 'ملاحظات تقفيل الوردية (اختياري)...' : 'Closing notes (optional)...'}
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary">
                  <Lock size={15} />
                  {t.closeShiftBtn}
                </button>
              </form>
            </div>
          </div>
        </>
      ) : (
        <div className="card" style={{ maxWidth: 440, marginBottom: 16 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Unlock size={17} color="var(--emerald)" />
            {t.openShiftBtn}
          </h3>
          <form className="form-grid" onSubmit={handleOpenShift}>
            <div>
              <label className="form-label">{t.cashierName}</label>
              <input className="input" required value={cashierName} onChange={(e) => setCashierName(e.target.value)} />
            </div>
            <div>
              <label className="form-label">{t.openingCash}</label>
              <input type="number" className="input tabular" required value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-emerald">
              <Unlock size={15} />
              {t.openShiftBtn}
            </button>
          </form>
        </div>
      )}

      <div className="card">
        <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
          <Clock size={16} />
          {t.shiftHistory}
        </h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t.cashierName}</th>
                <th>{t.openingCash}</th>
                <th>{t.expectedCash}</th>
                <th>{t.actualCash}</th>
                <th>{isRtl ? 'غير نقدي' : 'Non-Cash'}</th>
                <th>{isRtl ? 'المصروفات' : 'Expenses'}</th>
                <th>{t.difference}</th>
                <th>{t.date}</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((s: any) => {
                const diff =
                  s.closing_cash != null && s.expected_cash != null
                    ? Number(s.closing_cash) - Number(s.expected_cash)
                    : null;
                const nonCash = Number(s.visa_total || 0) + Number(s.instapay_total || 0) + Number(s.wallet_total || 0);
                return (
                  <tr key={s.id}>
                    <td className="tabular">#{s.id}</td>
                    <td style={{ fontWeight: 700 }}>{s.opened_by}</td>
                    <td className="tabular">{formatMoney(s.opening_cash, lang)}</td>
                    <td className="tabular">{s.expected_cash != null ? formatMoney(s.expected_cash, lang) : '—'}</td>
                    <td className="tabular">{s.closing_cash != null ? formatMoney(s.closing_cash, lang) : '—'}</td>
                    <td className="tabular">{s.status === 'closed' ? formatMoney(nonCash, lang) : '—'}</td>
                    <td className="tabular">{s.status === 'closed' ? formatMoney(s.expenses_total || 0, lang) : '—'}</td>
                    <td className="tabular" style={{ fontWeight: 700, color: diff && diff < 0 ? 'var(--rose)' : 'var(--emerald)' }}>
                      {diff != null ? formatMoney(diff, lang) : <span className="badge badge-paid">{t.active}</span>}
                    </td>
                    <td className="tabular" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {s.opened_at}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
