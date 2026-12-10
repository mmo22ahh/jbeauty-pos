import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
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

function getUpcomingDays(count: number, lang: Lang) {
  const days: { iso: string; dayName: string; dayNum: string; month: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.now() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dayName =
      i === 0
        ? lang === 'ar'
          ? 'اليوم'
          : 'Today'
        : i === 1
        ? lang === 'ar'
          ? 'بكرة'
          : 'Tomorrow'
        : d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { weekday: 'short' });
    const dayNum = String(d.getDate());
    const month = d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { month: 'short' });
    days.push({ iso, dayName, dayNum, month });
  }
  return days;
}

export function PublicBookingPage({ lang, onToggleLang }: PublicBookingPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const days = useMemo(() => getUpcomingDays(7, lang), [lang]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<string>('all');
  const [date, setDate] = useState(days[0].iso);
  const [clinicInfo, setClinicInfo] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [bookedSlots, setBookedSlots] = useState<{ appointment_time: string; staff_id: number | null }[]>([]);

  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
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
    });
  }, [date]);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) {
      const key = s.category_ar;
      if (!map.has(key)) map.set(key, isRtl ? s.category_ar : s.category_en);
    }
    return Array.from(map.entries());
  }, [services, isRtl]);

  const visibleServices = useMemo(() => {
    if (category === 'all') return services;
    return services.filter((s) => s.category_ar === category);
  }, [services, category]);

  const dynamicSlots = useMemo(() => {
    const start = Number(clinicInfo?.open_hour ?? 12);
    const end = Number(clinicInfo?.close_hour ?? 21);
    const list: string[] = [];
    for (let h = start; h <= end; h++) {
      list.push(`${String(h).padStart(2, '0')}:00`);
    }
    return list;
  }, [clinicInfo]);

  const isSlotTaken = (slot: string) => {
    const count = bookedSlots.filter((b) => b.appointment_time === slot).length;
    return count > 0 && count >= Math.max(1, staff.length);
  };

  const selectedService = services.find((s) => s.id === selectedServiceId);
  const BackIcon = isRtl ? ChevronRight : ChevronLeft;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServiceId || !selectedTime || !clientName.trim() || !clientPhone.trim()) {
      setError(isRtl ? 'اكتبي الاسم ورقم الموبايل' : 'Please enter your name and phone');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const booking = await api.createPublicBooking({
        client_name: clientName,
        client_phone: clientPhone,
        catalog_id: selectedServiceId,
        staff_id: staff[0]?.id ?? null,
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

  const resetAll = () => {
    setConfirmed(null);
    setSelectedServiceId(null);
    setSelectedTime('');
    setNotes('');
    setStep(1);
    api.getPublicBookingInfo(date).then((data) => setBookedSlots(data.bookedSlots || []));
  };

  return (
    <div style={{ minHeight: '100vh', background: '#ffffff', color: '#24141a' }}>
      {/* Minimal Top Bar with thin Peony accent */}
      <header style={{ borderBottom: '1px solid #f0e4e8', background: '#ffffff' }}>
        <div style={{ height: 4, background: '#F4C9D6' }} />
        <div
          style={{
            maxWidth: 540,
            margin: '0 auto',
            padding: '18px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h1 className="wordmark" style={{ fontSize: '2rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 1 }}>
              {clinicInfo?.name || 'jBeauty'}
            </h1>
            <div style={{ fontSize: '0.8rem', color: '#7b5b67', marginTop: 3 }}>
              {isRtl ? 'د. جومانه' : 'Dr. Jomana'}
              {clinicInfo?.address_ar ? ` • ${isRtl ? clinicInfo.address_ar : clinicInfo.address_en}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            style={{
              background: 'none',
              border: '1px solid #e7d5dc',
              borderRadius: 6,
              padding: '5px 10px',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#4A182B',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {isRtl ? 'EN' : 'عربي'}
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 540, margin: '0 auto', padding: '24px 20px 60px' }}>
        {confirmed ? (
          <div style={{ paddingTop: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: '#F4C9D6',
                color: '#4A182B',
                display: 'grid',
                placeItems: 'center',
                marginBottom: 16,
              }}
            >
              <Check size={24} />
            </div>

            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#24141a' }}>
              {isRtl ? 'تم تسجيل حجزك' : 'Booking Confirmed'}
            </h2>
            <p style={{ color: '#7b5b67', fontSize: '0.88rem', marginTop: 4, marginBottom: 24 }}>
              {isRtl ? 'هنتواصل معاكي قريباً لتأكيد المعاد.' : 'We will reach out shortly to confirm your visit.'}
            </p>

            <div style={{ borderTop: '1px solid #eee2e6', borderBottom: '1px solid #eee2e6', padding: '16px 0', display: 'grid', gap: 10, fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#7b5b67' }}>{t.bookingCode}</span>
                <strong className="tabular" style={{ color: '#4A182B' }}>{confirmed.booking_code}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#7b5b67' }}>{isRtl ? 'الجلسة' : 'Service'}</span>
                <strong>{isRtl ? confirmed.service_name_ar : confirmed.service_name_en}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#7b5b67' }}>{isRtl ? 'المعاد' : 'Date & Time'}</span>
                <strong className="tabular">
                  {confirmed.appointment_date} — {formatHour12(confirmed.appointment_time, lang)}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#7b5b67' }}>{t.price}</span>
                <strong className="tabular">{formatMoney(confirmed.price, lang)}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={resetAll}
              style={{
                marginTop: 24,
                width: '100%',
                padding: '12px',
                background: '#4A182B',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                fontFamily: 'inherit',
                fontSize: '0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t.bookAnother}
            </button>
          </div>
        ) : (
          <>
            {/* Subtle Step Indicator */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 22 }}>
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  style={{
                    flex: 1,
                    height: 3,
                    borderRadius: 2,
                    background: n <= step ? '#4A182B' : '#f1e4e8',
                  }}
                />
              ))}
            </div>

            {/* STEP 1: Pick a Service */}
            {step === 1 && (
              <div>
                <h2 style={{ fontSize: '1.18rem', fontWeight: 800, marginBottom: 14 }}>
                  {isRtl ? 'اختاري الجلسة' : 'Choose a treatment'}
                </h2>

                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 12, marginBottom: 8 }}>
                  <button
                    type="button"
                    onClick={() => setCategory('all')}
                    style={{
                      padding: '6px 13px',
                      borderRadius: 999,
                      border: '1px solid',
                      borderColor: category === 'all' ? '#4A182B' : '#e8d8de',
                      background: category === 'all' ? '#F4C9D6' : '#fff',
                      color: '#4A182B',
                      fontFamily: 'inherit',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {t.all}
                  </button>
                  {categories.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategory(key)}
                      style={{
                        padding: '6px 13px',
                        borderRadius: 999,
                        border: '1px solid',
                        borderColor: category === key ? '#4A182B' : '#e8d8de',
                        background: category === key ? '#F4C9D6' : '#fff',
                        color: '#4A182B',
                        fontFamily: 'inherit',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div>
                  {visibleServices.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => {
                        setSelectedServiceId(svc.id);
                        setStep(2);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 14,
                        padding: '15px 4px',
                        border: 'none',
                        borderBottom: '1px solid #f0e4e8',
                        background: 'transparent',
                        cursor: 'pointer',
                        textAlign: 'start',
                        fontFamily: 'inherit',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#24141a' }}>
                          {isRtl ? svc.name_ar : svc.name_en}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#8a6b76', marginTop: 2 }}>
                          {isRtl ? svc.category_ar : svc.category_en}
                          {svc.type === 'package' ? ` • ${svc.sessions_count} ${t.sessions}` : ''}
                        </div>
                      </div>
                      <span className="tabular" style={{ fontWeight: 700, fontSize: '0.92rem', color: '#4A182B', whiteSpace: 'nowrap' }}>
                        {formatMoney(svc.price, lang)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 2: Pick Day & Time */}
            {step === 2 && (
              <div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'none',
                    border: 'none',
                    color: '#7b5b67',
                    fontFamily: 'inherit',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginBottom: 14,
                  }}
                >
                  <BackIcon size={16} />
                  {isRtl ? 'تغيير الجلسة' : 'Change service'}
                </button>

                {selectedService && (
                  <div style={{ padding: '12px 14px', background: '#fdf6f8', borderRadius: 8, marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                      {isRtl ? selectedService.name_ar : selectedService.name_en}
                    </span>
                    <strong className="tabular" style={{ color: '#4A182B', fontSize: '0.9rem' }}>
                      {formatMoney(selectedService.price, lang)}
                    </strong>
                  </div>
                )}

                <h2 style={{ fontSize: '1.12rem', fontWeight: 800, marginBottom: 12 }}>
                  {isRtl ? 'اختاري اليوم' : 'Select a day'}
                </h2>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 22 }}>
                  {days.map((d) => {
                    const active = date === d.iso;
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        onClick={() => {
                          setDate(d.iso);
                          setSelectedTime('');
                        }}
                        style={{
                          padding: '9px 4px',
                          borderRadius: 8,
                          border: '1px solid',
                          borderColor: active ? '#4A182B' : '#ebd9e0',
                          background: active ? '#F4C9D6' : '#fff',
                          color: '#4A182B',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: '0.68rem', opacity: 0.8 }}>{d.dayName}</div>
                        <div className="tabular" style={{ fontSize: '0.95rem', fontWeight: 800, marginTop: 2 }}>{d.dayNum}</div>
                      </button>
                    );
                  })}
                </div>

                <h2 style={{ fontSize: '1.12rem', fontWeight: 800, marginBottom: 12 }}>
                  {isRtl ? 'اختاري المعاد' : 'Select a time'}
                </h2>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {dynamicSlots.map((slot) => {
                    const taken = isSlotTaken(slot);
                    const active = selectedTime === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={taken}
                        onClick={() => {
                          setSelectedTime(slot);
                          setStep(3);
                        }}
                        className="tabular"
                        style={{
                          padding: '11px 8px',
                          borderRadius: 8,
                          border: '1px solid',
                          borderColor: active ? '#4A182B' : '#e8d8de',
                          background: active ? '#F4C9D6' : '#fff',
                          color: taken ? '#c0aeb5' : '#24141a',
                          textDecoration: taken ? 'line-through' : 'none',
                          fontFamily: 'inherit',
                          fontSize: '0.88rem',
                          fontWeight: 700,
                          cursor: taken ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {formatHour12(slot, lang)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3: Name & Phone */}
            {step === 3 && (
              <form onSubmit={handleSubmit}>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'none',
                    border: 'none',
                    color: '#7b5b67',
                    fontFamily: 'inherit',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginBottom: 14,
                  }}
                >
                  <BackIcon size={16} />
                  {isRtl ? 'تغيير المعاد' : 'Change time'}
                </button>

                <div style={{ padding: '13px 15px', background: '#fdf6f8', borderRadius: 8, marginBottom: 22, display: 'grid', gap: 4, fontSize: '0.88rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{selectedService ? (isRtl ? selectedService.name_ar : selectedService.name_en) : ''}</strong>
                    <strong className="tabular" style={{ color: '#4A182B' }}>
                      {selectedService ? formatMoney(selectedService.price, lang) : ''}
                    </strong>
                  </div>
                  <div className="tabular" style={{ color: '#7b5b67', fontSize: '0.82rem' }}>
                    {date} • {formatHour12(selectedTime, lang)}
                  </div>
                </div>

                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: 14 }}>
                  {isRtl ? 'بياناتك' : 'Your details'}
                </h2>

                <div style={{ display: 'grid', gap: 14 }}>
                  <div>
                    <label className="form-label">{t.clientName}</label>
                    <input
                      className="input"
                      style={{ padding: '11px 12px' }}
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder={isRtl ? 'الاسم' : 'Full name'}
                    />
                  </div>
                  <div>
                    <label className="form-label">{t.phone}</label>
                    <input
                      className="input tabular"
                      style={{ padding: '11px 12px' }}
                      required
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                    />
                  </div>
                  <div>
                    <label className="form-label">{isRtl ? 'ملاحظات (اختياري)' : 'Notes (optional)'}</label>
                    <input
                      className="input"
                      style={{ padding: '11px 12px' }}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>

                  {error && <div style={{ color: 'var(--rose)', fontSize: '0.84rem', fontWeight: 700 }}>{error}</div>}

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      marginTop: 6,
                      width: '100%',
                      padding: '13px',
                      background: '#4A182B',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 8,
                      fontFamily: 'inherit',
                      fontSize: '0.95rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {submitting ? t.processing : t.bookNowBtn}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
