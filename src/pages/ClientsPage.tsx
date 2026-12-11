import { useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Banknote,
  AlertTriangle,
  Trash2,
  Pencil,
  Layers,
  PlusCircle,
  MessageCircle,
  Receipt,
} from 'lucide-react';
import { Client, ClinicalRecord, Invoice, Lang, PaymentMethod } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ClientsPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
  onViewInvoice: (invoice: Invoice) => void;
}

const SKIN_TYPES_AR = ['عادية', 'دهنية', 'جافة', 'مختلطة', 'حساسة'];
const SKIN_TYPES_EN = ['Normal', 'Oily', 'Dry', 'Combination', 'Sensitive'];

export function ClientsPage({ lang, onRefreshBootstrap, onViewInvoice }: ClientsPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [selectedDetails, setSelectedDetails] = useState<any>(null);
  const [profileTab, setProfileTab] = useState<'clinical' | 'invoices' | 'packages'>('clinical');
  const [showAdd, setShowAdd] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);

  // Add/Edit client form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [skinType, setSkinType] = useState('');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [allergies, setAllergies] = useState('');
  const [notes, setNotes] = useState('');

  // Add Clinical Record modal
  const [showClinicalModal, setShowClinicalModal] = useState(false);
  const [procName, setProcName] = useState('');
  const [treatedArea, setTreatedArea] = useState('');
  const [dosage, setDosage] = useState('');
  const [lotNum, setLotNum] = useState('');
  const [clinNotes, setClinNotes] = useState('');
  const [followupDate, setFollowupDate] = useState('');

  // Collect payment modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');

  const load = async (q = search) => {
    setClients(await api.getClients(q));
  };

  useEffect(() => {
    load('');
  }, []);

  const openDetails = async (id: number) => {
    setSelectedDetails(await api.getClientDetails(id));
  };

  const openAddModal = () => {
    setEditingClient(null);
    setName('');
    setPhone('');
    setSkinType('');
    setMedicalAlerts('');
    setAllergies('');
    setNotes('');
    setShowAdd(true);
  };

  const openEditModal = (c: Client) => {
    setEditingClient(c);
    setName(c.name);
    setPhone(c.phone);
    setSkinType(c.skin_type || '');
    setMedicalAlerts(c.medical_alerts || '');
    setAllergies(c.allergies || '');
    setNotes(c.notes || '');
    setShowAdd(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name,
      phone,
      skin_type: skinType,
      medical_alerts: medicalAlerts,
      allergies,
      notes,
    };
    if (editingClient) {
      await api.updateClient(editingClient.id, payload);
      if (selectedDetails?.client?.id === editingClient.id) {
        await openDetails(editingClient.id);
      }
    } else {
      const created = await api.createClient(payload);
      await openDetails(created.id);
    }
    setEditingClient(null);
    setShowAdd(false);
    await load();
    await onRefreshBootstrap();
  };

  const confirmDeleteClient = async () => {
    if (!deleteTarget) return;
    await api.deleteClient(deleteTarget.id);
    if (selectedDetails?.client?.id === deleteTarget.id) setSelectedDetails(null);
    setDeleteTarget(null);
    await load();
    await onRefreshBootstrap();
  };

  const handleAddClinical = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetails?.client || !procName.trim()) return;
    await api.createClinicalRecord(selectedDetails.client.id, {
      procedure_name: procName,
      treated_area: treatedArea,
      dosage_settings: dosage,
      lot_number: lotNum,
      notes: clinNotes,
      followup_date: followupDate,
    });
    setShowClinicalModal(false);
    setProcName('');
    setTreatedArea('');
    setDosage('');
    setLotNum('');
    setClinNotes('');
    setFollowupDate('');
    await openDetails(selectedDetails.client.id);
  };

  const handleDeleteClinical = async (id: number) => {
    if (!selectedDetails?.client) return;
    await api.deleteClinicalRecord(id);
    await openDetails(selectedDetails.client.id);
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    const updated = await api.addInvoicePayment(payInvoice.id, {
      amount: Number(payAmount),
      method: payMethod,
      note: 'تحصيل متبقي',
    });
    setPayInvoice(null);
    setPayAmount('');
    await load();
    if (selectedDetails) await openDetails(selectedDetails.client.id);
    onViewInvoice(updated);
  };

  const openReceipt = async (id: number) => {
    onViewInvoice(await api.getInvoice(id));
  };

  const sendFollowupWhatsApp = (rec: ClinicalRecord) => {
    const c = selectedDetails?.client;
    if (!c) return;
    const phoneNum = (c.phone || '').replace(/[^0-9]/g, '');
    const intl = phoneNum.startsWith('0') ? `2${phoneNum}` : phoneNum;
    const msg = isRtl
      ? `أهلاً ${c.name}، بنطمن عليكي من عيادة jBeauty (د. جومانه) بعد جلسة ${rec.procedure_name} وبنفكرك بميعاد المتابعة يوم ${rec.followup_date}. تنورينا!`
      : `Hi ${c.name}, checking in from jBeauty (Dr. Jomana) after your ${rec.procedure_name} session — reminder for your follow-up on ${rec.followup_date}.`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.clientsTitle}</h2>
        </div>
        <button className="btn btn-primary" onClick={openAddModal}>
          <UserPlus size={15} />
          {t.addClient}
        </button>
      </div>

      <div className="two-col">
        {/* Clients Table */}
        <div className="card">
          <div style={{ position: 'relative', marginBottom: 14 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                top: '50%',
                transform: 'translateY(-50%)',
                insetInlineStart: 11,
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingInlineStart: 34 }}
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
                {clients.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                      {isRtl ? 'لا يوجد عملاء بعد — أضف أول عميل أو أصدر فاتورة من الكاشير.' : 'No clients yet.'}
                    </td>
                  </tr>
                ) : (
                  clients.map((c) => (
                    <tr
                      key={c.id}
                      style={{
                        cursor: 'pointer',
                        background: selectedDetails?.client.id === c.id ? 'var(--peony-soft)' : undefined,
                      }}
                      onClick={() => openDetails(c.id)}
                    >
                      <td>
                        <div style={{ fontWeight: 700 }}>{c.name}</div>
                        {c.skin_type && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {isRtl ? `بشرة: ${c.skin_type}` : `Skin: ${c.skin_type}`}
                          </div>
                        )}
                      </td>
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
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          <button className="btn btn-secondary btn-sm" title={t.edit} onClick={() => openEditModal(c)}>
                            <Pencil size={13} />
                          </button>
                          <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => setDeleteTarget(c)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Client Full Medical & Financial Profile */}
        <div className="card">
          {!selectedDetails ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '56px 16px', fontSize: '0.88rem' }}>
              {isRtl ? 'اختاري أي عميلة من القائمة لعرض ملفها الطبي، جلساتها، فواتيرها، وباقاتها.' : 'Select a client to view medical file, sessions, invoices & packages.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{selectedDetails.client.name}</h3>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }} className="tabular">
                    {selectedDetails.client.phone}
                    {selectedDetails.client.skin_type ? ` • ${isRtl ? 'البشرة:' : 'Skin:'} ${selectedDetails.client.skin_type}` : ''}
                  </div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => openEditModal(selectedDetails.client)}>
                  <Pencil size={13} />
                  {t.edit}
                </button>
              </div>

              {(selectedDetails.client.allergies || selectedDetails.client.medical_alerts) && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'var(--amber-soft)', color: 'var(--amber)', padding: '9px 12px', borderRadius: 7, fontSize: '0.82rem', fontWeight: 700 }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    {selectedDetails.client.allergies && (
                      <div>
                        {t.allergies}: {selectedDetails.client.allergies}
                      </div>
                    )}
                    {selectedDetails.client.medical_alerts && (
                      <div>
                        {isRtl ? 'تنبيهات طبية:' : 'Medical Alerts:'} {selectedDetails.client.medical_alerts}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedDetails.client.notes && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', background: 'var(--surface-soft)', padding: '8px 11px', borderRadius: 7 }}>
                  {selectedDetails.client.notes}
                </div>
              )}

              {/* Profile Sub-tabs */}
              <div className="subtabs" style={{ marginBottom: 4 }}>
                <button className={`subtab ${profileTab === 'clinical' ? 'active' : ''}`} onClick={() => setProfileTab('clinical')}>
                  {isRtl ? `السجل الطبي (${selectedDetails.clinicalRecords?.length || 0})` : `Clinical (${selectedDetails.clinicalRecords?.length || 0})`}
                </button>
                <button className={`subtab ${profileTab === 'invoices' ? 'active' : ''}`} onClick={() => setProfileTab('invoices')}>
                  {isRtl ? `الفواتير (${selectedDetails.invoices?.length || 0})` : `Invoices (${selectedDetails.invoices?.length || 0})`}
                </button>
                <button className={`subtab ${profileTab === 'packages' ? 'active' : ''}`} onClick={() => setProfileTab('packages')}>
                  {isRtl ? `الباقات (${selectedDetails.packages?.length || 0})` : `Packages (${selectedDetails.packages?.length || 0})`}
                </button>
              </div>

              {profileTab === 'clinical' && (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button className="btn btn-primary btn-sm" onClick={() => setShowClinicalModal(true)}>
                      <PlusCircle size={13} />
                      {isRtl ? 'تسجيل جلسة طبية' : 'Log Clinical Visit'}
                    </button>
                  </div>

                  {(selectedDetails.clinicalRecords || []).length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem', textAlign: 'center', padding: 20 }}>
                      {isRtl ? 'لا توجد جلسات طبية مسجلة لهذه العميلة بعد.' : 'No clinical sessions logged yet.'}
                    </div>
                  ) : (
                    (selectedDetails.clinicalRecords || []).map((rec: ClinicalRecord) => (
                      <div key={rec.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '11px 12px', display: 'grid', gap: 5, fontSize: '0.83rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong>{rec.procedure_name}</strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              {rec.visit_date}
                            </span>
                            <button className="qty-btn" style={{ color: 'var(--rose)' }} onClick={() => handleDeleteClinical(rec.id)}>
                              ×
                            </button>
                          </div>
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                          {rec.treated_area && <span>{isRtl ? 'المنطقة:' : 'Area:'} {rec.treated_area}</span>}
                          {rec.dosage_settings && <span>{isRtl ? 'الجرعة/العمق:' : 'Dosage/Depth:'} {rec.dosage_settings}</span>}
                          {rec.lot_number && <span className="tabular">{isRtl ? 'تشغيلة:' : 'Lot:'} {rec.lot_number}</span>}
                        </div>
                        {rec.notes && <div style={{ color: 'var(--text)' }}>{rec.notes}</div>}
                        {rec.followup_date && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 5, borderTop: '1px solid var(--border)' }}>
                            <span className="tabular" style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent)' }}>
                              {isRtl ? 'المتابعة القادمة:' : 'Follow-up:'} {rec.followup_date}
                            </span>
                            <button className="btn btn-secondary btn-sm" style={{ padding: '3px 8px', fontSize: '0.72rem' }} onClick={() => sendFollowupWhatsApp(rec)}>
                              <MessageCircle size={12} />
                              {isRtl ? 'تذكير واتساب' : 'WhatsApp'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {profileTab === 'invoices' && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {(selectedDetails.invoices || []).length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem', textAlign: 'center', padding: 20 }}>
                      {isRtl ? 'لا توجد فواتير لهذه العميلة.' : 'No invoices yet.'}
                    </div>
                  ) : (
                    selectedDetails.invoices.map((inv: Invoice) => (
                      <div
                        key={inv.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          padding: '10px 12px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          opacity: inv.is_refunded ? 0.55 : 1,
                        }}
                      >
                        <div>
                          <div className="tabular" style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                            {inv.invoice_no}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }} className="tabular">
                            {t.total}: {formatMoney(inv.total, lang)} • {t.paid}: {formatMoney(inv.paid_amount, lang)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {inv.remaining_amount > 0 && !inv.is_refunded ? (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayAmount(String(inv.remaining_amount));
                              }}
                            >
                              <Banknote size={13} />
                              {formatMoney(inv.remaining_amount, lang)}
                            </button>
                          ) : (
                            <span className={`badge ${inv.is_refunded ? 'badge-unpaid' : 'badge-paid'}`}>
                              {inv.is_refunded ? t.refundedBadge : t.statusPaid}
                            </span>
                          )}
                          <button className="btn btn-secondary btn-sm" onClick={() => openReceipt(inv.id)}>
                            <Receipt size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {profileTab === 'packages' && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {(selectedDetails.packages || []).length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem', textAlign: 'center', padding: 20 }}>
                      {isRtl ? 'لا توجد باقات جلسات لهذه العميلة.' : 'No session packages.'}
                    </div>
                  ) : (
                    selectedDetails.packages.map((p: any) => (
                      <div key={p.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Layers size={14} color="var(--accent)" />
                          <strong>{isRtl ? p.package_name_ar : p.package_name_en}</strong>
                        </div>
                        <span className="tabular" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                          {p.used_sessions} / {p.total_sessions} {t.sessions}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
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
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.clientName}</label>
                  <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.phone}</label>
                  <input className="input tabular" required value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="form-label">{isRtl ? 'نوع البشرة' : 'Skin Type'}</label>
                <select className="select" value={skinType} onChange={(e) => setSkinType(e.target.value)}>
                  <option value="">—</option>
                  {(isRtl ? SKIN_TYPES_AR : SKIN_TYPES_EN).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.allergies}</label>
                <input className="input" placeholder={isRtl ? 'مثلاً: حساسية مخدر موضعي، ريتينول...' : 'e.g. Lidocaine, Retinol...'} value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{isRtl ? 'تنبيهات طبية (حمل، روأكيوتان، أمراض جلدية)' : 'Medical Alerts (Pregnancy, Accutane, etc.)'}</label>
                <input className="input" value={medicalAlerts} onChange={(e) => setMedicalAlerts(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.generalNotes}</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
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

      {/* Add Clinical Record Modal */}
      {showClinicalModal && (
        <div className="modal-backdrop" onClick={() => setShowClinicalModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {isRtl ? 'تسجيل جلسة طبية — د. جومانه' : 'Log Clinical Treatment'}
            </h3>
            <form className="form-grid" onSubmit={handleAddClinical}>
              <div>
                <label className="form-label">{isRtl ? 'الإجراء / الجلسة' : 'Procedure'}</label>
                <input
                  className="input"
                  required
                  placeholder={isRtl ? 'مثلاً: ديرمابن + ميزو، حقن بوتوكس، فيلر شفايف...' : 'e.g. Dermapen, Botox, Lip Filler'}
                  value={procName}
                  onChange={(e) => setProcName(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{isRtl ? 'المنطقة المعالجة' : 'Treated Area'}</label>
                  <input className="input" placeholder={isRtl ? 'الوجه / الجبهة / الشفايف' : 'Face / Forehead / Lips'} value={treatedArea} onChange={(e) => setTreatedArea(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{isRtl ? 'الجرعة / العمق / الباور' : 'Dosage / Depth / Power'}</label>
                  <input className="input" placeholder={isRtl ? '1.5 مم / 30 وحدة / 1 مل' : '1.5mm / 30U / 1ml'} value={dosage} onChange={(e) => setDosage(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.lotNumber}</label>
                  <input className="input tabular" placeholder="LOT-..." value={lotNum} onChange={(e) => setLotNum(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{isRtl ? 'تاريخ المتابعة القادم' : 'Next Follow-up Date'}</label>
                  <input type="date" className="input tabular" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="form-label">{isRtl ? 'ملاحظات د. جومانه' : 'Doctor Notes'}</label>
                <input className="input" value={clinNotes} onChange={(e) => setClinNotes(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowClinicalModal(false)}>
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
          <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setPayInvoice(null)}>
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

      <ConfirmDialog
        open={!!deleteTarget}
        lang={lang}
        title={isRtl ? 'حذف العميل' : 'Delete Client'}
        message={isRtl ? `هل تريد حذف العميل "${deleteTarget?.name || ''}" نهائياً؟` : `Delete "${deleteTarget?.name || ''}" permanently?`}
        confirmLabel={t.delete}
        onConfirm={confirmDeleteClient}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
