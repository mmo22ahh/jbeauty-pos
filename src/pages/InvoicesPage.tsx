import { useEffect, useState } from 'react';
import { Search, Receipt, Banknote, Trash2 } from 'lucide-react';
import { Invoice, Lang, PaymentMethod, UserRole } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface InvoicesPageProps {
  lang: Lang;
  role: UserRole;
  onViewInvoice: (invoice: Invoice) => void;
  onRefreshBootstrap: () => Promise<void>;
}

export function InvoicesPage({ lang, role, onViewInvoice, onRefreshBootstrap }: InvoicesPageProps) {
  const t = translations[lang];
  const [invoices, setInvoices] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'paid' | 'partial' | 'refunded'>('all');

  // Collect balance modal
  const [payInv, setPayInv] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');

  const load = async (q = search, st = status) => {
    setInvoices(await api.getInvoices(q, st));
  };

  useEffect(() => {
    load(search, status);
  }, [status]);

  const openReceipt = async (id: number) => {
    const full = await api.getInvoice(id);
    onViewInvoice(full);
  };

  const handleDelete = async (id: number, invNo: string) => {
    if (!window.confirm(lang === 'ar' ? `حذف الفاتورة ${invNo} نهائياً؟` : `Delete invoice ${invNo} permanently?`)) return;
    await api.deleteInvoice(id);
    await load();
    await onRefreshBootstrap();
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    const updated = await api.addInvoicePayment(payInv.id, {
      amount: Number(payAmount),
      method: payMethod,
      note: 'تحصيل متبقي / Balance Settlement',
    });
    setPayInv(null);
    setPayAmount('');
    await load();
    await onRefreshBootstrap();
    onViewInvoice(updated);
  };

  const activeInvoices = invoices.filter((i) => !i.is_refunded);
  const sumTotal = activeInvoices.reduce((s, i) => s + Number(i.total || 0), 0);
  const sumPaid = activeInvoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const sumRemaining = activeInvoices.reduce((s, i) => s + Number(i.remaining_amount || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{lang === 'ar' ? 'سجل الفواتير' : 'Invoices History'}</h2>
          <p>{lang === 'ar' ? 'كل الفواتير الصادرة محفوظة هنا — ابحث برقم الفاتورة أو اسم العميل أو الموبايل، واطبع أو ابعت واتساب أو حصّل المتبقي' : 'All issued invoices are stored here — search by invoice #, client or phone, reprint, WhatsApp, or collect balances'}</p>
        </div>
        <button className="btn btn-secondary" onClick={() => load(search, status)}>
          {lang === 'ar' ? 'تحديث القائمة' : 'Refresh'}
        </button>
      </div>

      <div className="stats-grid" style={{ marginBottom: 16 }}>
        <div className="stat-card">
          <span className="stat-label">{lang === 'ar' ? 'عدد الفواتير' : 'Total Invoices'}</span>
          <span className="stat-value tabular">{invoices.length}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{lang === 'ar' ? 'إجمالي المبيعات' : 'Total Billed'}</span>
          <span className="stat-value tabular">{formatMoney(sumTotal, lang)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{lang === 'ar' ? 'إجمالي المحصّل' : 'Collected'}</span>
          <span className="stat-value tabular" style={{ color: 'var(--emerald)' }}>{formatMoney(sumPaid, lang)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{lang === 'ar' ? 'متبقي عند العملاء' : 'Balance Due'}</span>
          <span className="stat-value tabular" style={{ color: sumRemaining > 0 ? 'var(--rose)' : undefined }}>{formatMoney(sumRemaining, lang)}</span>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={15}
              style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', insetInlineStart: 11, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingInlineStart: 34 }}
              placeholder={lang === 'ar' ? 'بحث برقم الفاتورة أو الاسم أو الموبايل...' : 'Search invoice #, client, or phone...'}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                load(e.target.value, status);
              }}
            />
          </div>

          <div className="pills">
            {(
              [
                ['all', t.all],
                ['paid', t.statusPaid],
                ['partial', lang === 'ar' ? 'عليها متبقي' : 'Balance Due'],
                ['refunded', t.refundedBadge],
              ] as const
            ).map(([k, label]) => (
              <button key={k} className={`pill ${status === k ? 'active' : ''}`} onClick={() => setStatus(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.invoiceNo}</th>
                <th>{t.client}</th>
                <th>{t.date}</th>
                <th>{t.total}</th>
                <th>{t.paid}</th>
                <th>{t.remaining}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                    {lang === 'ar' ? 'لا توجد فواتير مطابقة.' : 'No matching invoices.'}
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} style={{ opacity: inv.is_refunded ? 0.55 : 1 }}>
                    <td className="tabular" style={{ fontWeight: 700 }}>
                      <div>{inv.invoice_no}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {inv.payment_method === 'visa'
                          ? t.visa
                          : inv.payment_method === 'instapay'
                            ? t.instapay
                            : inv.payment_method === 'wallet'
                              ? t.wallet
                              : inv.payment_method === 'mixed'
                                ? lang === 'ar'
                                  ? 'دفع مقسّم'
                                  : 'Split'
                                : t.cash}
                      </div>
                      {inv.offline_pending ? (
                        <span
                          className="badge"
                          style={{ marginInlineStart: 6, background: '#FEF3C7', color: '#92400E', borderColor: '#FDE68A' }}
                        >
                          {lang === 'ar' ? 'أوفلاين — في انتظار الرفع' : 'Offline — Pending Sync'}
                        </span>
                      ) : null}
                      {inv.is_refunded ? <span className="badge badge-unpaid" style={{ marginInlineStart: 6 }}>{t.refundedBadge}</span> : null}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{inv.client_name || t.walkInClient}</div>
                      {inv.client_phone && (
                        <div className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {inv.client_phone}
                        </div>
                      )}
                    </td>
                    <td className="tabular" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {inv.created_at}
                    </td>
                    <td className="tabular" style={{ fontWeight: 700 }}>{formatMoney(inv.total, lang)}</td>
                    <td className="tabular" style={{ color: 'var(--emerald)', fontWeight: 700 }}>
                      {formatMoney(inv.paid_amount, lang)}
                    </td>
                    <td className="tabular" style={{ color: inv.remaining_amount > 0 ? 'var(--rose)' : 'var(--text-muted)', fontWeight: 700 }}>
                      {inv.remaining_amount > 0 ? formatMoney(inv.remaining_amount, lang) : '0'}
                    </td>
                    <td style={{ textAlign: 'end' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {inv.remaining_amount > 0 && !inv.is_refunded && (
                          <button
                            className="btn btn-emerald btn-sm"
                            onClick={() => {
                              setPayInv(inv);
                              setPayAmount(String(inv.remaining_amount));
                            }}
                          >
                            <Banknote size={13} />
                            {t.collectPayment}
                          </button>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => openReceipt(inv.id)} title={t.viewReceipt}>
                          <Receipt size={14} />
                        </button>
                        {role === 'admin' && (
                          <button className="btn btn-danger btn-sm" onClick={() => handleDelete(inv.id, inv.invoice_no)} title={t.delete}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {payInv && (
        <div className="modal-backdrop" onClick={() => setPayInv(null)}>
          <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 6, fontWeight: 800 }}>{t.collectTitle}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 14 }}>
              {payInv.invoice_no} — {t.remaining}: {formatMoney(payInv.remaining_amount, lang)}
            </p>
            <form className="form-grid" onSubmit={handleCollect}>
              <div>
                <label className="form-label">{t.paidAmount}</label>
                <input
                  type="number"
                  min={1}
                  max={payInv.remaining_amount}
                  className="input tabular"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{t.paymentMethod}</label>
                <select className="select" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
                  <option value="cash">{t.cash}</option>
                  <option value="visa">{t.visa}</option>
                  <option value="instapay">{t.instapay}</option>
                  <option value="wallet">{t.wallet}</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setPayInv(null)}>
                  {t.cancel}
                </button>
                <button type="submit" className="btn btn-emerald">
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
