import { useEffect, useState } from 'react';
import { UserPlus, Stethoscope, Pencil, Trash2 } from 'lucide-react';
import { Lang, StaffMember } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface StaffPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
}

export function StaffPage({ lang, onRefreshBootstrap }: StaffPageProps) {
  const t = translations[lang];
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);

  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [roleAr, setRoleAr] = useState('');
  const [roleEn, setRoleEn] = useState('');
  const [rate, setRate] = useState('20');
  const [phone, setPhone] = useState('');
  const [syncPast, setSyncPast] = useState(false);

  const load = async () => {
    setStaff(await api.getStaff());
  };

  useEffect(() => {
    load();
  }, []);

  const openAddModal = () => {
    setEditingStaff(null);
    setNameAr('');
    setNameEn('');
    setRoleAr('');
    setRoleEn('');
    setRate('20');
    setPhone('');
    setSyncPast(false);
    setShowAdd(true);
  };

  const openEditModal = (s: StaffMember) => {
    setEditingStaff(s);
    setNameAr(s.name_ar);
    setNameEn(s.name_en);
    setRoleAr(s.role_ar);
    setRoleEn(s.role_en);
    setRate(String(s.commission_rate));
    setPhone(s.phone || '');
    setSyncPast(false);
    setShowAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name_ar: nameAr,
      name_en: nameEn,
      role_ar: roleAr,
      role_en: roleEn,
      commission_rate: Number(rate),
      phone,
      sync_past: editingStaff ? syncPast : false,
    };
    if (editingStaff) {
      await api.updateStaff(editingStaff.id, payload);
    } else {
      await api.createStaff(payload);
    }
    setEditingStaff(null);
    setShowAdd(false);
    await load();
    await onRefreshBootstrap();
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذا العضو؟' : 'Remove this staff member?')) return;
    await api.deleteStaff(id);
    await load();
    await onRefreshBootstrap();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.staffTitle}</h2>
          <p>{t.staffSub}</p>
        </div>
        <button className="btn btn-primary" onClick={openAddModal}>
          <UserPlus size={16} />
          {t.addStaff}
        </button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.specialist}</th>
                <th>{t.commissionRate}</th>
                <th>{t.sessionsBilled}</th>
                <th>{t.pkgSessionsDone}</th>
                <th>{t.generatedRevenue}</th>
                <th>{t.commissionEarned}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="kpi-icon" style={{ width: 36, height: 36, background: 'var(--brand-soft)', color: 'var(--brand)' }}>
                        <Stethoscope size={17} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700 }}>{lang === 'ar' ? s.name_ar : s.name_en}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {lang === 'ar' ? s.role_ar : s.role_en}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="tabular" style={{ fontWeight: 700 }}>{s.commission_rate}%</td>
                  <td className="tabular">{s.sessions_billed || 0}</td>
                  <td className="tabular">{s.package_sessions_done || 0}</td>
                  <td className="tabular">{formatMoney(s.total_revenue || 0, lang)}</td>
                  <td className="tabular" style={{ fontWeight: 800, color: 'var(--emerald)' }}>
                    {formatMoney(s.total_commission || 0, lang)}
                  </td>
                  <td style={{ textAlign: 'end' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button className="btn btn-secondary btn-sm" title={t.edit} onClick={() => openEditModal(s)}>
                        <Pencil size={13} />
                      </button>
                      {staff.length > 1 && (
                        <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => handleDelete(s.id)}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>{editingStaff ? t.edit : t.addStaff}</h3>
            <form className="form-grid" onSubmit={handleSave}>
              <div>
                <label className="form-label">{t.nameAr}</label>
                <input className="input" required value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.nameEn}</label>
                <input className="input" required value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.roleAr}</label>
                <input className="input" required value={roleAr} onChange={(e) => setRoleAr(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.roleEn}</label>
                <input className="input" required value={roleEn} onChange={(e) => setRoleEn(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.commissionRate}</label>
                <input type="number" min={0} max={100} className="input tabular" value={rate} onChange={(e) => setRate(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.phone}</label>
                <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              {editingStaff && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={syncPast}
                    onChange={(e) => setSyncPast(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#4A182B' }}
                  />
                  <span>
                    {lang === 'ar'
                      ? 'تطبيق هذه النسبة على الفواتير السابقة أيضاً'
                      : 'Apply this commission rate to past invoices too'}
                  </span>
                </label>
              )}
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
    </div>
  );
}
