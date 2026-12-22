import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, MessageCircle } from 'lucide-react';
import { ClinicalRecord, Lang } from '../types';
import { api } from '../api';

interface RebookingRow {
  client_id: number;
  client_name: string;
  client_phone: string;
  last_visit: string;
  days_since: number;
  visits_count: number;
  total_spent: number;
  last_service_ar: string | null;
}

interface FollowupsPageProps {
  lang: Lang;
}

export function FollowupsPage({ lang }: FollowupsPageProps) {
  const isRtl = lang === 'ar';
  const [rows, setRows] = useState<ClinicalRecord[]>([]);
  const [rebooking, setRebooking] = useState<RebookingRow[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  const load = async () => {
    const [f, r] = await Promise.all([
      api.getFollowups().catch(() => []),
      api.getRebookingDue().catch(() => []),
    ]);
    setRows(Array.isArray(f) ? f : []);
    setRebooking(Array.isArray(r) ? r : []);
  };

  useEffect(() => {
    load();
  }, []);

  const toggleDone = async (rec: ClinicalRecord) => {
    await api.toggleFollowupDone(rec.id, !rec.followup_done);
    await load();
  };

  const sendWhatsApp = (rec: ClinicalRecord) => {
    const phone = (rec.client_phone || '').replace(/[^0-9]/g, '');
    const intl = phone.startsWith('0') ? `2${phone}` : phone;
    const msg = isRtl
      ? `أهلاً ${rec.client_name}، بنطمن عليكي من عيادة jBeauty (د. جومانه) بعد جلسة ${rec.procedure_name} وبنفكرك بميعاد المتابعة يوم ${rec.followup_date}. تحبي نأكدلك المعاد؟`
      : `Hi ${rec.client_name}, reminder from jBeauty (Dr. Jomana) for your follow-up on ${rec.followup_date} after ${rec.procedure_name}.`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const sendRebookingWhatsApp = (row: RebookingRow) => {
    const phone = (row.client_phone || '').replace(/[^0-9]/g, '');
    const intl = phone.startsWith('0') ? `2${phone}` : phone;
    const svc = row.last_service_ar || 'جلسة العناية بالبشرة';
    const msg = isRtl
      ? `أهلاً ${row.client_name} 🩷 وحشتينا في عيادة jBeauty (د. جومانه)! عدى حوالي ${row.days_since} يوم على آخر جلسة (${svc})، وبنحب نفكرك بوقت جلستك الجاية عشان تحافظي على نضارة بشرتك. تحبي نحجزلك معاد الأسبوع ده؟`
      : `Hi ${row.client_name}, we miss you at jBeauty (Dr. Jomana)! It has been ${row.days_since} days since your last session (${svc}). Would you like to book your next visit?`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <div className="page-header">
          <div>
            <h2>{isRtl ? 'مواعيد متابعة العملاء' : 'Client Follow-Up Reminders'}</h2>
            <p>{isRtl ? 'العملاء اللي معاد متابعتهم أو جلستهم الجاية قرّب بعد البوتوكس أو الديرمابن أو الفيلر' : 'Upcoming post-treatment follow-ups and touch-up reminders'}</p>
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{isRtl ? 'العميل' : 'Client'}</th>
                  <th>{isRtl ? 'الجلسة السابقة' : 'Procedure'}</th>
                  <th>{isRtl ? 'تاريخ المتابعة' : 'Follow-Up Date'}</th>
                  <th>{isRtl ? 'الحالة' : 'Status'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                      {isRtl ? 'لا توجد مواعيد متابعة طبية مسجلة بعد — سجليها من السجل الطبي جوه ملف أي عميلة.' : 'No follow-ups scheduled yet.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((rec) => {
                    const isOverdue = !rec.followup_done && rec.followup_date < today;
                    return (
                      <tr key={rec.id} style={{ opacity: rec.followup_done ? 0.55 : 1 }}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{rec.client_name}</div>
                          <div className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {rec.client_phone}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{rec.procedure_name}</div>
                          {rec.treated_area && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{rec.treated_area}</div>
                          )}
                        </td>
                        <td className="tabular" style={{ fontWeight: 700, color: isOverdue ? 'var(--rose)' : 'var(--accent)' }}>
                          {rec.followup_date}
                        </td>
                        <td>
                          {rec.followup_done ? (
                            <span className="badge badge-paid">{isRtl ? 'تمت المتابعة' : 'Done'}</span>
                          ) : isOverdue ? (
                            <span className="badge badge-unpaid">{isRtl ? 'متأخر' : 'Overdue'}</span>
                          ) : (
                            <span className="badge badge-partial">{isRtl ? 'قادم' : 'Upcoming'}</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'end' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => sendWhatsApp(rec)}>
                              <MessageCircle size={13} />
                              {isRtl ? 'واتساب' : 'WhatsApp'}
                            </button>
                            <button className="btn btn-primary btn-sm" onClick={() => toggleDone(rec)}>
                              <CheckCircle2 size={13} />
                              {rec.followup_done ? (isRtl ? 'إلغاء' : 'Undo') : isRtl ? 'تم' : 'Done'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Automatic 25+ Days Re-booking Reminders */}
      <div>
        <div className="page-header" style={{ marginBottom: 10 }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
              <Clock size={18} color="var(--accent)" />
              {isRtl ? `تذكير بالعودة — عميلات مرّ 25+ يوم على آخر زيارة (${rebooking.length})` : `Re-booking Due (25+ Days Since Last Visit)`}
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {isRtl ? 'تظهر تلقائياً للعميلات اللاتي مرّ 25 يوم أو أكثر دون حجز قادم' : 'Clients with 25+ days since last visit and no upcoming appointment'}
            </p>
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{isRtl ? 'العميلة' : 'Client'}</th>
                  <th>{isRtl ? 'آخر جلسة' : 'Last Session'}</th>
                  <th>{isRtl ? 'آخر زيارة' : 'Last Visit'}</th>
                  <th>{isRtl ? 'المدة' : 'Days Ago'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rebooking.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                      {isRtl ? 'كل العميلات زياراتهم قريبة أو عندهم حجوزات قادمة حالياً.' : 'No overdue re-bookings right now.'}
                    </td>
                  </tr>
                ) : (
                  rebooking.map((r) => (
                    <tr key={r.client_id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{r.client_name}</div>
                        <div className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {r.client_phone}
                        </div>
                      </td>
                      <td>{r.last_service_ar || 'جلسة عناية'}</td>
                      <td className="tabular">{r.last_visit}</td>
                      <td>
                        <span className="badge badge-partial tabular">
                          {isRtl ? `منذ ${r.days_since} يوم` : `${r.days_since}d`}
                        </span>
                      </td>
                      <td style={{ textAlign: 'end' }}>
                        <button className="btn btn-primary btn-sm" onClick={() => sendRebookingWhatsApp(r)}>
                          <MessageCircle size={13} />
                          {isRtl ? 'تذكير واتساب' : 'WhatsApp'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
