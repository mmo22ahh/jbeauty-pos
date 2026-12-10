import { useEffect, useState } from 'react';
import { UserPlus, Stethoscope } from 'lucide-react';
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

  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [roleAr, setRoleAr] = useState('');
  const [roleEn, setRoleEn] = useState('');
  const [rate, setRate] = useState('20');
  const [phone, setPhone] = useState('');

  const load = async () => {
    setStaff(await api.getStaff());
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createStaff({
      name_ar: nameAr,
      name_en: nameEn,
      role_ar: roleAr,
      role_en: roleEn,
      commission_rate: Number(rate),
      phone,
    });
    setShowAdd(false);
    setNameAr('');
    setNameEn('');
    setRoleAr('');
    setRoleEn('');
    setPhone('');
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
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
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
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="kpi-icon" style={{ width: 36, height: 36, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>{t.addStaff}</h3>
            <form className="form-grid" onSubmit={handleAdd}>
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
