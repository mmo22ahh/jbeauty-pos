import { useEffect, useState } from 'react';
import { CheckCircle2, Languages } from 'lucide-react';
import { Appointment, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

const DEFAULT_SLOTS = ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];

interface PublicBookingPageProps {
  lang: Lang;
  onToggleLang: () => void;
}

export function PublicBookingPage({ lang, onToggleLang }: PublicBookingPageProps) {
  const t = translations[lang];
  const today = new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(today);
  const [clinicInfo, setClinicInfo] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [bookedSlots, setBookedSlots] = useState<{ appointment_time: string; staff_id: number | null }[]>([]);

  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Appointment | null>(null);

  useEffect(() => {
    api.getPublicBookingInfo(date).then((data) => {
      setClinicInfo(data.clinic || null);
      setServices(data.services || []);
      setStaff(data.staff || []);
      setBookedSlots(data.bookedSlots || []);
      if (!selectedServiceId && data.services?.length) {
        setSelectedServiceId(data.services[0].id);
      }
      if (data.staff?.length === 1) {
        setSelectedStaffId(String(data.staff[0].id));
      }
    });
  }, [date]);

  const dynamicSlots = (() => {
    const start = Number(clinicInfo?.open_hour ?? 12);
    const end = Number(clinicInfo?.close_hour ?? 21);
    const list: string[] = [];
    for (let h = start; h <= end; h++) {
      list.push(`${String(h).padStart(2, '0')}:00`);
    }
    return list.length ? list : DEFAULT_SLOTS;
  })();

  const isSlotTaken = (slot: string) => {
    if (!selectedStaffId) {
      const count = bookedSlots.filter((b) => b.appointment_time === slot).length;
      return staff.length > 0 && count >= staff.length;
    }
    return bookedSlots.some(
      (b) => b.appointment_time === slot && (b.staff_id === Number(selectedStaffId) || b.staff_id === null)
    );
  };

  const selectedService = services.find((s) => s.id === selectedServiceId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServiceId || !selectedTime || !clientName.trim() || !clientPhone.trim()) {
      setError(lang === 'ar' ? 'يرجى كتابة الاسم والموبايل واختيار المعاد' : 'Please enter your name, phone, and time slot');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const booking = await api.createPublicBooking({
        client_name: clientName,
        client_phone: clientPhone,
        catalog_id: selectedServiceId,
        staff_id: selectedStaffId ? Number(selectedStaffId) : staff[0]?.id ?? null,
        appointment_date: date,
        appointment_time: selectedTime,
        notes,
      });
      setConfirmed(booking);
    } catch (err: any) {
      setError(err.message || 'Booking failed');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setConfirmed(null);
    setSelectedTime('');
    setNotes('');
    api.getPublicBookingInfo(date).then((data) => setBookedSlots(data.bookedSlots || []));
  };

  return (
    <div style={{ minHeight: '100vh', background: '#fdf6f8', padding: '0 0 56px' }}>
      <div style={{ background: '#f4c9d6', borderBottom: '1px solid #e4b5c4', padding: '20px 16px', marginBottom: 24 }}>
        <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 className="wordmark" style={{ fontSize: '2.1rem', fontWeight: 700, fontStyle: 'italic', lineHeight: 1, color: '#4a182b' }}>
              {clinicInfo?.name || 'jBeauty'}
            </h1>
            <p style={{ fontSize: '0.84rem', color: '#4a182b', opacity: 0.85, marginTop: 4 }}>
              {lang === 'ar' ? 'د. جومانه • حجز جلسات العيادة أونلاين' : 'Dr. Jomana • Online Appointment Booking'}
            </p>
          </div>

          <button className="lang-toggle" style={{ background: '#ffffff', borderColor: '#d9a4b5', color: '#4a182b' }} onClick={onToggleLang}>
            <Languages size={14} />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px' }}>

        {confirmed ? (
          <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <CheckCircle2 size={42} color="var(--emerald)" style={{ margin: '0 auto 10px' }} />
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{t.bookingSuccessTitle}</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 4 }}>
              {t.bookingSuccessSub}
            </p>

            <div
              style={{
                margin: '18px auto',
                maxWidth: 380,
                background: 'var(--surface-soft)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                padding: 16,
                textAlign: 'start',
                display: 'grid',
                gap: 8,
                fontSize: '0.88rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>{t.bookingCode}</span>
                <strong className="tabular" style={{ color: 'var(--brand)', fontSize: '1rem' }}>
                  {confirmed.booking_code}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>{t.item}</span>
                <strong>{lang === 'ar' ? confirmed.service_name_ar : confirmed.service_name_en}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>{t.bookingDate}</span>
                <strong className="tabular">
                  {confirmed.appointment_date} • {confirmed.appointment_time}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>{t.price}</span>
                <strong className="tabular">{formatMoney(confirmed.price, lang)}</strong>
              </div>
            </div>

            <button className="btn btn-primary" onClick={resetForm}>
              {t.bookAnother}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 22 }}>
            {/* 1. Service menu list */}
            <div>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800, marginBottom: 10 }}>
                1. {t.selectService}
              </h3>
              <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                {services.map((svc, idx) => {
                  const active = selectedServiceId === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => setSelectedServiceId(svc.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        padding: '12px 14px',
                        border: 'none',
                        borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
                        background: active ? 'var(--brand-soft)' : '#ffffff',
                        cursor: 'pointer',
                        textAlign: 'start',
                        fontFamily: 'inherit',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: active ? 'var(--brand)' : 'var(--text)' }}>
                          {lang === 'ar' ? svc.name_ar : svc.name_en}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {lang === 'ar' ? svc.category_ar : svc.category_en}
                          {svc.type === 'package' ? ` • ${svc.sessions_count} ${t.sessions}` : ''}
                        </div>
                      </div>
                      <strong className="tabular" style={{ color: 'var(--brand)', whiteSpace: 'nowrap', fontSize: '0.92rem' }}>
                        {formatMoney(svc.price, lang)}
                      </strong>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Date & Time */}
            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>
                2. {t.bookingDate} & {t.bookingTime}
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: staff.length > 1 ? '1fr 1fr' : '1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.bookingDate}</label>
                  <input
                    type="date"
                    min={today}
                    className="input tabular"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setSelectedTime('');
                    }}
                    required
                  />
                </div>
                {staff.length > 1 && (
                  <div>
                    <label className="form-label">{t.specialist}</label>
                    <select className="select" value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)}>
                      <option value="">{t.anySpecialist}</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {lang === 'ar' ? s.name_ar : s.name_en}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(82px, 1fr))', gap: 7 }}>
                {dynamicSlots.map((slot) => {
                  const taken = isSlotTaken(slot);
                  const active = selectedTime === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={taken}
                      onClick={() => setSelectedTime(slot)}
                      className={`pay-btn tabular ${active ? 'active' : ''}`}
                      style={{
                        opacity: taken ? 0.35 : 1,
                        textDecoration: taken ? 'line-through' : 'none',
                        cursor: taken ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Details */}
            <div style={{ display: 'grid', gap: 10 }}>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 800 }}>3. {t.yourInfo}</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                <div>
                  <label className="form-label">{t.clientName}</label>
                  <input className="input" required value={clientName} onChange={(e) => setClientName(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.phone}</label>
                  <input className="input tabular" required value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="01xxxxxxxxx" />
                </div>
              </div>
              <div>
                <label className="form-label">{t.generalNotes}</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              {error && <div style={{ color: 'var(--rose)', fontWeight: 700, fontSize: '0.84rem' }}>{error}</div>}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <div>
                  {selectedService && (
                    <strong className="tabular" style={{ fontSize: '1.08rem', color: 'var(--brand)' }}>
                      {formatMoney(selectedService.price, lang)}
                    </strong>
                  )}
                </div>
                <button type="submit" className="btn btn-emerald" style={{ padding: '11px 24px' }} disabled={submitting}>
                  {submitting ? t.processing : t.bookNowBtn}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
