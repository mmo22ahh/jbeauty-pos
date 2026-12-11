import { useEffect, useState } from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { ClinicalRecord, Lang } from '../types';
import { api } from '../api';

interface FollowupsPageProps {
  lang: Lang;
}

export function FollowupsPage({ lang }: FollowupsPageProps) {
  const isRtl = lang === 'ar';
  const [rows, setRows] = useState<ClinicalRecord[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  const load = async () => {
    setRows(await api.getFollowups());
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

  return (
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
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                    {isRtl ? 'لا توجد مواعيد متابعة مسجلة بعد — سجليها من السجل الطبي جوه ملف أي عميلة.' : 'No follow-ups scheduled yet.'}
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
  );
}
