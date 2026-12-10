import { useEffect, useState } from 'react';
import { Search, UserPlus, Banknote, AlertTriangle, Trash2, Pencil, Layers } from 'lucide-react';
import { Client, Invoice, Lang, PaymentMethod } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface ClientsPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
  onViewInvoice: (invoice: Invoice) => void;
}

export function ClientsPage({ lang, onRefreshBootstrap, onViewInvoice }: ClientsPageProps) {
  const t = translations[lang];
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [selectedDetails, setSelectedDetails] = useState<any>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  // Add client form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [allergies, setAllergies] = useState('');
  const [notes, setNotes] = useState('');

  // Collect payment modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');

  const load = async (q = search) => {
    const rows = await api.getClients(q);
    setClients(rows);
  };

  useEffect(() => {
    load('');
  }, []);

  const openDetails = async (id: number) => {
    const details = await api.getClientDetails(id);
    setSelectedDetails(details);
  };

  const openAddModal = () => {
    setEditingClient(null);
    setName('');
    setPhone('');
    setAllergies('');
    setNotes('');
    setShowAdd(true);
  };

  const openEditModal = (c: Client) => {
    setEditingClient(c);
    setName(c.name);
    setPhone(c.phone);
    setAllergies(c.allergies || '');
    setNotes(c.notes || '');
    setShowAdd(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingClient) {
      await api.updateClient(editingClient.id, { name, phone, allergies, notes });
      if (selectedDetails?.client?.id === editingClient.id) {
        await openDetails(editingClient.id);
      }
    } else {
      await api.createClient({ name, phone, allergies, notes });
    }
    setEditingClient(null);
    setName('');
    setPhone('');
    setAllergies('');
    setNotes('');
    setShowAdd(false);
    await load();
    await onRefreshBootstrap();
  };

  const handleDeleteClient = async (id: number, clientName: string) => {
    const ok = window.confirm(
      lang === 'ar'
        ? `هل تريد حذف العميل "${clientName}" نهائياً؟`
        : `Delete client "${clientName}" permanently?`
    );
    if (!ok) return;
    await api.deleteClient(id);
    if (selectedDetails?.client?.id === id) setSelectedDetails(null);
    await load();
    await onRefreshBootstrap();
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    const updated = await api.addInvoicePayment(payInvoice.id, {
      amount: Number(payAmount),
      method: payMethod,
      note: 'تحصيل متبقي / Balance Settlement',
    });
    setPayInvoice(null);
    setPayAmount('');
    await load();
    if (selectedDetails) {
      await openDetails(selectedDetails.client.id);
    }
    onViewInvoice(updated);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.clientsTitle}</h2>
          <p>{t.brandSub}</p>
        </div>
        <button className="btn btn-primary" onClick={openAddModal}>
          <UserPlus size={16} />
          {t.addClient}
        </button>
      </div>

      <div className="two-col">
        <div className="card">
          <div style={{ position: 'relative', marginBottom: 14 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                top: '50%',
                transform: 'translateY(-50%)',
                insetInlineStart: 12,
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingInlineStart: 36 }}
              placeholder={t.searchClients}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                load(e.target.value);
              }}
            />
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.clientName}</th>
                  <th>{t.phone}</th>
                  <th>{t.totalSpent}</th>
                  <th>{t.balanceDue}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr
                    key={c.id}
                    style={{ cursor: 'pointer', background: selectedDetails?.client.id === c.id ? 'var(--brand-soft)' : undefined }}
                    onClick={() => openDetails(c.id)}
                  >
                    <td style={{ fontWeight: 700 }}>{c.name}</td>
                    <td className="tabular">{c.phone}</td>
                    <td className="tabular">{formatMoney(c.total_spent || 0, lang)}</td>
                    <td>
                      {Number(c.balance_due || 0) > 0 ? (
                        <span className="badge badge-unpaid tabular">{formatMoney(c.balance_due || 0, lang)}</span>
                      ) : (
                        <span className="badge badge-paid">0</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'end' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          title={t.edit}
                          onClick={() => openEditModal(c)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          title={t.delete}
                          onClick={() => handleDeleteClient(c.id, c.name)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          {!selectedDetails ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '48px 16px' }}>
              {t.selectClient}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{selectedDetails.client.name}</h3>
                  <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }} className="tabular">
                    {selectedDetails.client.phone}
                  </div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => openEditModal(selectedDetails.client)}>
                  <Pencil size={13} />
                  {t.edit}
                </button>
              </div>

              {selectedDetails.client.allergies && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--amber-soft)', color: 'var(--amber)', padding: '9px 12px', borderRadius: 10, fontSize: '0.84rem', fontWeight: 700 }}>
                  <AlertTriangle size={16} />
                  <span>
                    {t.allergies}: {selectedDetails.client.allergies}
                  </span>
                </div>
              )}

              {selectedDetails.client.notes && (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', background: 'var(--surface-soft)', padding: '8px 12px', borderRadius: 10 }}>
                  {selectedDetails.client.notes}
                </div>
              )}

              {selectedDetails.packages && selectedDetails.packages.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Layers size={15} />
                    {t.packages}
                  </h4>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {selectedDetails.packages.map((p: any) => (
                      <div key={p.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{lang === 'ar' ? p.package_name_ar : p.package_name_en}</strong>
                        <span className="tabular" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                          {p.used_sessions} / {p.total_sessions} {t.sessions}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 800, marginBottom: 8 }}>{t.recentInvoices}</h4>
                <div style={{ display: 'grid', gap: 8 }}>
                  {selectedDetails.invoices.map((inv: Invoice) => (
                    <div
                      key={inv.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '10px 12px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div className="tabular" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                          {inv.invoice_no}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }} className="tabular">
                          {t.total}: {formatMoney(inv.total, lang)} • {t.paid}: {formatMoney(inv.paid_amount, lang)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {inv.remaining_amount > 0 ? (
                          <button
                            className="btn btn-emerald btn-sm"
                            onClick={() => {
                              setPayInvoice(inv);
                              setPayAmount(String(inv.remaining_amount));
                            }}
                          >
                            <Banknote size={14} />
                            {t.collectPayment} ({formatMoney(inv.remaining_amount, lang)})
                          </button>
                        ) : (
                          <span className="badge badge-paid">{t.statusPaid}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Client Modal */}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {editingClient ? t.edit : t.addClient}
            </h3>
            <form className="form-grid" onSubmit={handleSaveClient}>
              <div>
                <label className="form-label">{t.clientName}</label>
                <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.phone}</label>
                <input className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.allergies}</label>
                <input className="input" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.generalNotes}</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>
                  {t.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {payInvoice && (
        <div className="modal-backdrop" onClick={() => setPayInvoice(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 6, fontWeight: 800 }}>{t.collectTitle}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 14 }}>
              {payInvoice.invoice_no} — {t.remaining}: {formatMoney(payInvoice.remaining_amount, lang)}
            </p>
            <form className="form-grid" onSubmit={handleCollect}>
              <div>
                <label className="form-label">{t.paidAmount}</label>
                <input
                  type="number"
                  min={1}
                  max={payInvoice.remaining_amount}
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setPayInvoice(null)}>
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
