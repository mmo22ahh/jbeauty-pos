import { useEffect, useState } from 'react';
import { Clock, PlusCircle, Lock, Unlock, Trash2 } from 'lucide-react';
import { Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface ShiftsPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
}

export function ShiftsPage({ lang, onRefreshBootstrap }: ShiftsPageProps) {
  const t = translations[lang];
  const [data, setData] = useState<any>(null);

  // Expense form
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');

  // Close shift form
  const [closingCash, setClosingCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  // Open shift form
  const [cashierName, setCashierName] = useState('سارة أحمد / Sara Ahmed');
  const [openingCash, setOpeningCash] = useState('2000');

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

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDesc || !expAmount) return;
    await api.createExpense({
      description: expDesc,
      amount: Number(expAmount),
    });
    setExpDesc('');
    setExpAmount('');
    await load();
  };

  const handleDeleteExpense = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذا المصروف؟' : 'Delete this expense?')) return;
    await api.deleteExpense(id);
    await load();
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.activeSummary) return;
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

  if (!data) return <div className="card">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;

  const { activeSummary, shifts } = data;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.shiftsTitle}</h2>
        </div>
      </div>

      {activeSummary ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div>
                <div className="kpi-label">{t.openingCash}</div>
                <div className="kpi-value tabular">{formatMoney(activeSummary.shift.opening_cash, lang)}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">{t.cashSales}</div>
                <div className="kpi-value tabular" style={{ color: 'var(--emerald)' }}>
                  {formatMoney(activeSummary.cashIn, lang)}
                </div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">{t.shiftExpenses}</div>
                <div className="kpi-value tabular" style={{ color: 'var(--rose)' }}>
                  - {formatMoney(activeSummary.totalExpenses, lang)}
                </div>
              </div>
            </div>
            <div className="kpi-card" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
              <div>
                <div className="kpi-label">{t.expectedCash}</div>
                <div className="kpi-value tabular" style={{ color: 'var(--accent)' }}>
                  {formatMoney(activeSummary.expectedCash, lang)}
                </div>
              </div>
            </div>
          </div>

          <div className="two-col" style={{ marginBottom: 18 }}>
            <div className="card">
              <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12 }}>{t.addExpense}</h3>
              <form style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }} onSubmit={handleAddExpense}>
                <input
                  className="input"
                  style={{ flex: 2, minWidth: 160 }}
                  placeholder={t.expenseDesc}
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  required
                />
                <input
                  type="number"
                  min={1}
                  className="input tabular"
                  style={{ flex: 1, minWidth: 110 }}
                  placeholder={t.expenseAmount}
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-primary">
                  <PlusCircle size={16} />
                  {t.save}
                </button>
              </form>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t.expenseDesc}</th>
                      <th>{t.expenseAmount}</th>
                      <th>{t.date}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeSummary.expenses.map((ex: any) => (
                      <tr key={ex.id}>
                        <td style={{ fontWeight: 600 }}>{ex.description}</td>
                        <td className="tabular" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                          {formatMoney(ex.amount, lang)}
                        </td>
                        <td className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                          {ex.created_at}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => handleDeleteExpense(ex.id)}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={17} color="var(--accent)" />
                {t.closeShiftBtn}
              </h3>
              <form className="form-grid" onSubmit={handleCloseShift}>
                <div>
                  <label className="form-label">{t.actualCash}</label>
                  <input
                    type="number"
                    className="input tabular"
                    value={closingCash}
                    onChange={(e) => setClosingCash(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">{t.generalNotes}</label>
                  <input
                    className="input"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-danger">
                  <Lock size={16} />
                  {t.closeShiftBtn}
                </button>
              </form>
            </div>
          </div>
        </>
      ) : (
        <div className="card" style={{ maxWidth: 460, marginBottom: 18 }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Unlock size={18} color="var(--emerald)" />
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
              <Unlock size={16} />
              {t.openShiftBtn}
            </button>
          </form>
        </div>
      )}

      <div className="card">
        <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Clock size={17} />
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
                return (
                  <tr key={s.id}>
                    <td className="tabular">#{s.id}</td>
                    <td style={{ fontWeight: 700 }}>{s.opened_by}</td>
                    <td className="tabular">{formatMoney(s.opening_cash, lang)}</td>
                    <td className="tabular">{s.expected_cash != null ? formatMoney(s.expected_cash, lang) : '—'}</td>
                    <td className="tabular">{s.closing_cash != null ? formatMoney(s.closing_cash, lang) : '—'}</td>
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
