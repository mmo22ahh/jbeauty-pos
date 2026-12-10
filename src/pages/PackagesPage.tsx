import { useEffect, useState } from 'react';
import { CheckCircle2, Layers, PlusCircle, RotateCcw, Trash2 } from 'lucide-react';
import { ClientPackage, Lang, StaffMember } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface PackagesPageProps {
  lang: Lang;
  staff: StaffMember[];
  onRefreshBootstrap: () => Promise<void>;
}

export function PackagesPage({ lang, staff, onRefreshBootstrap }: PackagesPageProps) {
  const t = translations[lang];
  const [packages, setPackages] = useState<ClientPackage[]>([]);
  const [redeemTarget, setRedeemTarget] = useState<ClientPackage | null>(null);
  const [staffId, setStaffId] = useState<string>(staff[0] ? String(staff[0].id) : '');
  const [notes, setNotes] = useState('');

  const load = async () => {
    const data = await api.getPackages();
    setPackages(data);
  };

  useEffect(() => {
    load();
  }, []);

  const handleUndoLast = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'التراجع عن آخر جلسة مسجلة وإرجاع المستهلك؟' : 'Undo last logged session?')) return;
    await api.undoPackageSession(id);
    await load();
    await onRefreshBootstrap();
  };

  const handleDeletePkg = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذه الباقة؟' : 'Delete this package?')) return;
    await api.deletePackage(id);
    await load();
    await onRefreshBootstrap();
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemTarget) return;
    await api.redeemSession(redeemTarget.id, {
      staff_id: staffId ? Number(staffId) : null,
      notes,
    });
    setRedeemTarget(null);
    setNotes('');
    await load();
    await onRefreshBootstrap();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.packagesTitle}</h2>
          <p>{t.packagesSub}</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
        {packages.map((pkg) => {
          const remaining = Math.max(0, pkg.total_sessions - pkg.used_sessions);
          const pct = Math.round((pkg.used_sessions / pkg.total_sessions) * 100);
          return (
            <div key={pkg.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: '1rem' }}>
                    <Layers size={17} color="#6941c6" />
                    <span>{lang === 'ar' ? pkg.package_name_ar : pkg.package_name_en}</span>
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {pkg.client_name} • <span className="tabular">{pkg.client_phone}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className={`badge ${pkg.status === 'active' ? 'badge-paid' : 'badge-partial'}`}>
                    {pkg.status === 'active' ? t.active : t.completed}
                  </span>
                  <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => handleDeletePkg(pkg.id)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 6 }}>
                  <span style={{ fontWeight: 700 }} className="tabular">
                    {pkg.used_sessions} {t.usedOf} {pkg.total_sessions} {t.sessions}
                  </span>
                  <span style={{ color: 'var(--accent)', fontWeight: 800 }} className="tabular">
                    {remaining} {t.remainingSessions}
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>

              {Number(pkg.remaining_amount || 0) > 0 && (
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--rose)', background: 'var(--rose-soft)', padding: '6px 10px', borderRadius: 8 }}>
                  {t.hasBalanceDue}: {formatMoney(Number(pkg.remaining_amount), lang)} ({pkg.invoice_no})
                </div>
              )}

              {pkg.redemptions && pkg.redemptions.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                    {t.sessionHistory}
                  </div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                    {pkg.redemptions.map((r) => (
                      <div key={r.id} style={{ fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'var(--surface-soft)', padding: '6px 9px', borderRadius: 8 }}>
                        <div>
                          <strong>#{r.session_number}</strong>{' '}
                          {r.staff_name_ar ? `• ${lang === 'ar' ? r.staff_name_ar : r.staff_name_en}` : ''}
                          {r.notes ? <div style={{ color: 'var(--text-muted)' }}>{r.notes}</div> : null}
                        </div>
                        <span className="tabular" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {r.redeemed_at.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                {pkg.status === 'active' ? (
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setRedeemTarget(pkg);
                      setStaffId(staff[0] ? String(staff[0].id) : '');
                    }}
                  >
                    <PlusCircle size={15} />
                    {t.redeemSession} (#{pkg.used_sessions + 1})
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--emerald)', fontWeight: 700, fontSize: '0.85rem', flex: 1 }}>
                    <CheckCircle2 size={15} />
                    {t.completed}
                  </div>
                )}
                {pkg.used_sessions > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    title={lang === 'ar' ? 'تراجع عن آخر جلسة' : 'Undo last session'}
                    onClick={() => handleUndoLast(pkg.id)}
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {redeemTarget && (
        <div className="modal-backdrop" onClick={() => setRedeemTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontWeight: 800, marginBottom: 6 }}>{t.redeemSession}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 14 }}>
              {redeemTarget.client_name} — {lang === 'ar' ? redeemTarget.package_name_ar : redeemTarget.package_name_en} (#
              {redeemTarget.used_sessions + 1}/{redeemTarget.total_sessions})
            </p>
            <form className="form-grid" onSubmit={handleRedeem}>
              <div>
                <label className="form-label">{t.specialist}</label>
                <select className="select" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                  <option value="">{t.noStaff}</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {lang === 'ar' ? s.name_ar : s.name_en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.sessionNotes}</label>
                <input
                  className="input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.sessionNotes}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setRedeemTarget(null)}>
                  {t.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.confirmRedeem}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
