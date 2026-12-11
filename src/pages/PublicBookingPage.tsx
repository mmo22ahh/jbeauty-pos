import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { Appointment, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface PublicBookingPageProps {
  lang: Lang;
  onToggleLang: () => void;
}

function formatHour12(hour24: string, lang: Lang): string {
  const h = Number(hour24.split(':')[0]);
  const suffix = h >= 12 ? (lang === 'ar' ? 'م' : 'PM') : lang === 'ar' ? 'ص' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

export function PublicBookingPage({ lang, onToggleLang }: PublicBookingPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const today = new Date().toISOString().slice(0, 10);

  const [clinicInfo, setClinicInfo] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [bookedSlots, setBookedSlots] = useState<{ appointment_time: string }[]>([]);

  const [serviceId, setServiceId] = useState<string>('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Appointment | null>(null);

  useEffect(() => {
    api.getPublicBookingInfo(date).then((data) => {
      setClinicInfo(data.clinic || null);
      setServices(data.services || []);
      setStaff(data.staff || []);
      setBookedSlots(data.bookedSlots || []);
      if (!serviceId && data.services?.length) {
        setServiceId(String(data.services[0].id));
      }
    });
  }, [date]);

  const closedDaysList = useMemo(() => {
    return String(clinicInfo?.closed_days ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map(Number);
  }, [clinicInfo]);

  const isSelectedDayClosed = useMemo(() => {
    const dayOfWeek = new Date(`${date}T12:00:00`).getDay();
    return closedDaysList.includes(dayOfWeek);
  }, [date, closedDaysList]);

  const availableSlots = useMemo(() => {
    if (isSelectedDayClosed) return [];
    const start = Number(clinicInfo?.open_hour ?? 12);
    const end = Number(clinicInfo?.close_hour ?? 21);
    const list: string[] = [];
    for (let h = start; h <= end; h++) {
      const slot = `${String(h).padStart(2, '0')}:00`;
      const takenCount = bookedSlots.filter((b) => b.appointment_time === slot).length;
      if (takenCount === 0 || takenCount < Math.max(1, staff.length)) {
        list.push(slot);
      }
    }
    return list;
  }, [clinicInfo, bookedSlots, staff, isSelectedDayClosed]);

  useEffect(() => {
    if (availableSlots.length > 0 && !availableSlots.includes(time)) {
      setTime(availableSlots[0]);
    }
  }, [availableSlots]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceId || !time || !name.trim() || !phone.trim()) {
      setError(isRtl ? 'يرجى استكمال كل البيانات' : 'Please fill all fields');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const booking = await api.createPublicBooking({
        client_name: name,
        client_phone: phone,
        catalog_id: Number(serviceId),
        staff_id: staff[0]?.id ?? null,
        appointment_date: date,
        appointment_time: time,
      });
      setConfirmed(booking);
    } catch (err: any) {
      setError(err.message || 'Booking failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#fdf6f8', padding: '28px 16px' }}>
      <div style={{ maxWidth: 420, margin: '0 auto' }}>
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #eedce2',
            borderRadius: 12,
            overflow: 'hidden',
          }}
        >
          <div style={{ height: 5, background: '#F4C9D6' }} />

          <div style={{ padding: '22px 20px 24px' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div>
                <h1 className="wordmark" style={{ fontSize: '1.9rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 1 }}>
                  {clinicInfo?.name || 'jBeauty'}
                </h1>
                <div style={{ fontSize: '0.8rem', color: '#7b5b67', marginTop: 3 }}>
                  {isRtl ? 'حجز موعد — د. جومانه' : 'Book Appointment — Dr. Jomana'}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleLang}
                style={{
                  background: 'none',
                  border: '1px solid #e7d5dc',
                  borderRadius: 6,
                  padding: '4px 9px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  color: '#4A182B',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {isRtl ? 'EN' : 'عربي'}
              </button>
            </div>

            {confirmed ? (
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: '#F4C9D6',
                    color: '#4A182B',
                    display: 'grid',
                    placeItems: 'center',
                    margin: '0 auto 12px',
                  }}
                >
                  <Check size={22} />
                </div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#24141a' }}>
                  {isRtl ? 'تم الحجز بنجاح!' : 'Booking Received!'}
                </h2>
                <p style={{ fontSize: '0.84rem', color: '#7b5b67', marginTop: 4, marginBottom: 16 }}>
                  {isRtl ? 'كود الحجز:' : 'Booking Code:'}{' '}
                  <strong className="tabular" style={{ color: '#4A182B' }}>{confirmed.booking_code}</strong>
                </p>

                <div style={{ textAlign: 'start', background: '#fdf6f8', borderRadius: 8, padding: 12, fontSize: '0.86rem', display: 'grid', gap: 6, marginBottom: 18 }}>
                  <div><strong>{isRtl ? confirmed.service_name_ar : confirmed.service_name_en}</strong></div>
                  <div className="tabular" style={{ color: '#7b5b67' }}>
                    {confirmed.appointment_date} • {formatHour12(confirmed.appointment_time, lang)}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setConfirmed(null);
                    setName('');
                    setPhone('');
                  }}
                >
                  {isRtl ? 'حجز موعد آخر' : 'Book Another'}
                </button>
              </div>
            ) : (
              <form className="form-grid" onSubmit={handleSubmit}>
                <div>
                  <label className="form-label">{isRtl ? 'الجلسة' : 'Treatment'}</label>
                  <select className="select" value={serviceId} onChange={(e) => setServiceId(e.target.value)} required>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {isRtl ? s.name_ar : s.name_en} — {formatMoney(s.price, lang)}
                        {s.duration_min ? ` (${s.duration_min} ${isRtl ? 'د' : 'm'})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="form-label">{isRtl ? 'اليوم' : 'Date'}</label>
                    <input
                      type="date"
                      min={today}
                      className="input tabular"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">{isRtl ? 'المعاد' : 'Time'}</label>
                    {isSelectedDayClosed ? (
                      <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--amber-soft)', color: 'var(--amber)', fontSize: '0.8rem', fontWeight: 700 }}>
                        {isRtl ? 'إجازة العيادة' : 'Clinic Closed'}
                      </div>
                    ) : (
                      <select className="select tabular" value={time} onChange={(e) => setTime(e.target.value)} required>
                        {availableSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {formatHour12(slot, lang)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <label className="form-label">{t.clientName}</label>
                  <input
                    className="input"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isRtl ? 'اكتبي اسمك' : 'Your name'}
                  />
                </div>

                <div>
                  <label className="form-label">{t.phone}</label>
                  <input
                    className="input tabular"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                  />
                </div>

                {error && <div style={{ color: 'var(--rose)', fontSize: '0.82rem', fontWeight: 700 }}>{error}</div>}

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '12px', marginTop: 4 }}
                  disabled={submitting || isSelectedDayClosed || availableSlots.length === 0}
                >
                  {submitting ? t.processing : isRtl ? 'احجز الآن' : 'Book Now'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
