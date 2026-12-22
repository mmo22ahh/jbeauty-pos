import { useEffect, useMemo, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Appointment, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';
import { buildBookingSelfConfirmMsg } from '../utils/bookingMessages';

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

function getNextDays(count: number) {
  const list: { iso: string; dayOfWeek: number; dateObj: Date }[] = [];
  const base = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    list.push({ iso: `${yyyy}-${mm}-${dd}`, dayOfWeek: d.getDay(), dateObj: d });
  }
  return list;
}

export function PublicBookingPage({ lang, onToggleLang }: PublicBookingPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';

  const next14Days = useMemo(() => getNextDays(14), []);
  const [weekOffset, setWeekOffset] = useState<0 | 7>(0);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [clinicInfo, setClinicInfo] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [bookedSlots, setBookedSlots] = useState<{ appointment_time: string }[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const [serviceId, setServiceId] = useState<string>('');
  const [date, setDate] = useState(next14Days[0].iso);
  const [time, setTime] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Appointment | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);

  useEffect(() => {
    setLoadingInfo(true);
    api
      .getPublicBookingInfo(date)
      .then((data) => {
        setClinicInfo(data.clinic || null);
        setServices(data.services || []);
        setStaff(data.staff || []);
        setBookedSlots(data.bookedSlots || []);
      })
      .finally(() => setLoadingInfo(false));
  }, [date]);

  const closedDaysList = useMemo(() => {
    return String(clinicInfo?.closed_days ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map(Number);
  }, [clinicInfo]);

  useEffect(() => {
    if (!clinicInfo) return;
    const curDow = new Date(`${date}T12:00:00`).getDay();
    if (closedDaysList.includes(curDow)) {
      const firstOpen = next14Days.find((d) => !closedDaysList.includes(d.dayOfWeek));
      if (firstOpen && firstOpen.iso !== date) {
        setDate(firstOpen.iso);
      }
    }
  }, [clinicInfo, closedDaysList]);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) {
      const key = s.category_ar;
      if (!map.has(key)) map.set(key, isRtl ? s.category_ar : s.category_en);
    }
    return Array.from(map.entries());
  }, [services, isRtl]);

  const filteredServices = useMemo(() => {
    if (selectedCategory === 'all') return services;
    return services.filter((s) => s.category_ar === selectedCategory);
  }, [services, selectedCategory]);

  const selectedService = useMemo(
    () => services.find((s) => String(s.id) === serviceId) || null,
    [services, serviceId]
  );

  const isSelectedDayClosed = useMemo(() => {
    const dayOfWeek = new Date(`${date}T12:00:00`).getDay();
    return closedDaysList.includes(dayOfWeek);
  }, [date, closedDaysList]);

  const allSlots = useMemo(() => {
    if (isSelectedDayClosed) return [];
    const start = Number(clinicInfo?.open_hour ?? 12);
    const end = Number(clinicInfo?.close_hour ?? 21);
    const capacity = Math.max(1, staff.length);
    const list: { slot: string; taken: boolean }[] = [];
    for (let h = start; h <= end; h++) {
      const slot = `${String(h).padStart(2, '0')}:00`;
      const takenCount = bookedSlots.filter((b) => b.appointment_time === slot).length;
      list.push({ slot, taken: takenCount >= capacity });
    }
    return list;
  }, [clinicInfo, bookedSlots, staff, isSelectedDayClosed]);

  useEffect(() => {
    const open = allSlots.filter((x) => !x.taken).map((x) => x.slot);
    if (open.length > 0 && !open.includes(time)) {
      setTime(open[0]);
    } else if (open.length === 0) {
      setTime('');
    }
  }, [allSlots]);

  const formatDayNice = (iso: string) => {
    const d = new Date(`${iso}T12:00:00`);
    return d.toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceId || !time || !name.trim() || !phone.trim()) {
      setError(isRtl ? 'يرجى كتابة الاسم ورقم الموبايل لإتمام الحجز' : 'Please enter your name and phone number');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const booking = await api.createPublicBooking({
        client_name: name.trim(),
        client_phone: phone.trim(),
        catalog_id: Number(serviceId),
        staff_id: staff[0]?.id ?? null,
        appointment_date: date,
        appointment_time: time,
        notes: notes.trim(),
      });
      setConfirmed(booking);
    } catch (err: any) {
      setError(err.message || (isRtl ? 'تعذر إتمام الحجز، حاولي مرة أخرى' : 'Booking failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const clinicPhoneClean = String(clinicInfo?.phone || '').replace(/[^0-9]/g, '');
  const clinicWhatsapp = clinicPhoneClean.startsWith('0') ? `2${clinicPhoneClean}` : clinicPhoneClean;
  const showPrices = clinicInfo?.booking_show_prices !== false;
  const bookingEnabled = clinicInfo?.booking_enabled !== false;
  const customNotice = isRtl ? clinicInfo?.booking_notice_ar : clinicInfo?.booking_notice_en;
  const customConfirmMsg = isRtl ? clinicInfo?.booking_confirm_msg_ar : clinicInfo?.booking_confirm_msg_en;
  const doctorName = staff[0] ? (isRtl ? staff[0].name_ar : staff[0].name_en) : isRtl ? 'د. جومانه' : 'Dr. Jomana';
  const visibleWeekDays = next14Days.slice(weekOffset, weekOffset + 7);
  const progressStep = confirmed ? 4 : step;

  return (
    <div className="booking-page">
      <div className="booking-shell">
        <div className="booking-card">
          {/* Ultra-Clean Minimal Header with Smooth Morphing Progress Indicator */}
          <header className="booking-header">
            <div>
              <h1
                className="wordmark"
                style={{
                  fontSize: '2.15rem',
                  fontWeight: 700,
                  fontStyle: 'italic',
                  color: '#4A182B',
                  lineHeight: 0.95,
                }}
              >
                {clinicInfo?.name || 'jBeauty'}
              </h1>
              <div style={{ fontSize: '0.8rem', color: '#8A767E', fontWeight: 600, marginTop: 5 }}>
                {isRtl
                  ? [doctorName, clinicInfo?.address_ar].filter(Boolean).join(' • ')
                  : [doctorName, clinicInfo?.address_en].filter(Boolean).join(' • ')}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="booking-progress-dots" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <span
                    key={n}
                    className="booking-dot"
                    style={{
                      width: progressStep === n ? 28 : 10,
                      backgroundColor: progressStep >= n ? '#4A182B' : '#EAE2E6',
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleLang}
                className="booking-press"
                style={{
                  background: '#FAF8F9',
                  border: 'none',
                  borderRadius: 9,
                  padding: '6px 10px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: '#7A6870',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {isRtl ? 'EN' : 'عربي'}
              </button>
            </div>
          </header>

          {/* Main Smooth Stage */}
          <div style={{ padding: '26px 24px 32px' }}>
            {!bookingEnabled ? (
              <div className="book-step-anim" style={{ textAlign: 'center', padding: '28px 0', display: 'grid', gap: 14 }}>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#1A1417' }}>
                  {isRtl ? 'الحجز الأونلاين متوقف مؤقتاً' : 'Online booking is currently paused'}
                </h2>
                <p style={{ fontSize: '0.88rem', color: '#8A767E' }}>
                  {isRtl ? 'يمكنك التواصل معنا مباشرة عبر واتساب لتحديد موعدك.' : 'Please message us on WhatsApp to book your appointment.'}
                </p>
                {clinicWhatsapp && (
                  <a
                    href={`https://wa.me/${clinicWhatsapp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary booking-press"
                    style={{ textDecoration: 'none', maxWidth: 280, margin: '0 auto', width: '100%', borderRadius: 13 }}
                  >
                    <MessageCircle size={17} />
                    {isRtl ? 'تواصل عبر واتساب' : 'Message on WhatsApp'}
                  </a>
                )}
              </div>
            ) : confirmed ? (
              <div key="step-done" className="book-step-anim" style={{ textAlign: 'center', padding: '22px 0 10px', display: 'grid', gap: 14 }}>
                <div
                  style={{
                    width: 66,
                    height: 66,
                    borderRadius: '50%',
                    background: '#F0FDF4',
                    display: 'grid',
                    placeItems: 'center',
                    margin: '0 auto',
                  }}
                >
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path className="book-check-path" d="M5 13l4 4L19 7" />
                  </svg>
                </div>

                <div>
                  <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1A1417' }}>
                    {isRtl ? 'تم تأكيد حجزك' : 'Your Booking is Confirmed'}
                  </h2>
                  <p style={{ fontSize: '0.9rem', color: '#7A6870', marginTop: 6 }}>
                    {isRtl ? confirmed.service_name_ar : confirmed.service_name_en} • {formatDayNice(confirmed.appointment_date)}{' '}
                    {isRtl ? 'الساعة' : 'at'} <span className="tabular">{formatHour12(confirmed.appointment_time, lang)}</span>
                  </p>
                  <p style={{ fontSize: '0.82rem', color: '#8A767E', marginTop: 6 }}>
                    {isRtl ? 'كود الحجز:' : 'Code:'}{' '}
                    <strong className="tabular" style={{ color: '#4A182B' }}>{confirmed.booking_code}</strong>
                  </p>
                </div>

                {customConfirmMsg && (
                  <div style={{ maxWidth: 400, margin: '0 auto', padding: '10px 14px', borderRadius: 12, background: '#FAF6F8', color: '#4A182B', fontSize: '0.84rem', fontWeight: 700 }}>
                    {customConfirmMsg}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 340, margin: '6px auto 0', width: '100%' }}>
                  {clinicWhatsapp && (
                    <a
                      href={`https://wa.me/${clinicWhatsapp}?text=${encodeURIComponent(
                        buildBookingSelfConfirmMsg(
                          {
                            clientName: confirmed.client_name,
                            serviceName: isRtl ? confirmed.service_name_ar : confirmed.service_name_en,
                            dateStr: confirmed.appointment_date,
                            timeStr: confirmed.appointment_time,
                            bookingCode: confirmed.booking_code,
                          },
                          lang,
                          clinicInfo?.name || 'J BEAUTY'
                        )
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary booking-press"
                      style={{ textDecoration: 'none', minHeight: 48, borderRadius: 13 }}
                    >
                      <MessageCircle size={17} />
                      {isRtl ? 'تأكيد عبر واتساب العيادة' : 'Confirm via WhatsApp'}
                    </a>
                  )}
                  <button
                    type="button"
                    className="booking-press"
                    style={{
                      background: '#FAF6F8',
                      color: '#4A182B',
                      border: 'none',
                      borderRadius: 13,
                      padding: '12px 20px',
                      fontFamily: 'inherit',
                      fontSize: '0.88rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setConfirmed(null);
                      setStep(1);
                      setServiceId('');
                      setName('');
                      setPhone('');
                      setNotes('');
                    }}
                  >
                    {isRtl ? 'حجز موعد آخر' : 'Book Another'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {clinicInfo?.promo_active && step === 1 && (
                  <div
                    style={{
                      marginBottom: 14,
                      padding: '10px 14px',
                      borderRadius: 13,
                      background: '#FDF3F6',
                      border: '1px solid #F4C9D6',
                      color: '#4A182B',
                      fontSize: '0.84rem',
                      fontWeight: 800,
                      textAlign: 'center',
                    }}
                  >
                    {isRtl ? clinicInfo.promo_name_ar || 'عرض أسبوع الافتتاح' : clinicInfo.promo_name_en || 'Opening Week Offer'}
                    {Number(clinicInfo.promo_percent || 0) > 0
                      ? isRtl
                        ? ` — خصم ${clinicInfo.promo_percent}%`
                        : ` — ${clinicInfo.promo_percent}% Off`
                      : ''}
                  </div>
                )}

                {customNotice && step === 1 && (
                  <div
                    style={{
                      marginBottom: 18,
                      padding: '10px 14px',
                      borderRadius: 13,
                      background: '#FAF6F8',
                      color: '#4A182B',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                    }}
                  >
                    {customNotice}
                  </div>
                )}

                {/* STEP 1: Clean 2-Column Floating Service Tiles */}
                {step === 1 && (
                  <div key="step-1" className="book-step-anim" style={{ display: 'grid', gap: 18 }}>
                    <div>
                      <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#1A1417' }}>
                        {isRtl ? 'اختاري الجلسة' : 'Choose a Treatment'}
                      </h2>
                      <p style={{ fontSize: '0.82rem', color: '#8A767E', marginTop: 3 }}>
                        {isRtl ? 'اضغطي على الجلسة المطلوبة لاختيار الموعد' : 'Tap any service to pick your time'}
                      </p>
                    </div>

                    {categories.length > 1 && (
                      <div className="pills" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className={`pill ${selectedCategory === 'all' ? 'active' : ''}`}
                          style={{ minHeight: 34, padding: '5px 12px', fontSize: '0.8rem' }}
                          onClick={() => setSelectedCategory('all')}
                        >
                          {isRtl ? 'الكل' : 'All'}
                        </button>
                        {categories.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={`pill ${selectedCategory === key ? 'active' : ''}`}
                            style={{ minHeight: 34, padding: '5px 12px', fontSize: '0.8rem' }}
                            onClick={() => setSelectedCategory(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="booking-tile-grid">
                      {filteredServices.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`booking-tile ${serviceId === String(s.id) ? 'selected' : ''}`}
                          onClick={() => {
                            setServiceId(String(s.id));
                            setStep(2);
                          }}
                        >
                          <div>
                            <div style={{ fontSize: '0.73rem', color: '#8A767E', fontWeight: 600 }}>
                              {s.sessions_count > 1
                                ? `${s.sessions_count} ${isRtl ? 'جلسات' : 'sessions'}`
                                : s.duration_min
                                  ? `${s.duration_min} ${isRtl ? 'دقيقة' : 'min'}`
                                  : isRtl
                                    ? s.category_ar
                                    : s.category_en}
                            </div>
                            <div style={{ fontSize: '0.94rem', fontWeight: 800, color: '#1A1417', marginTop: 4, lineHeight: 1.4 }}>
                              {isRtl ? s.name_ar : s.name_en}
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, width: '100%' }}>
                            {showPrices ? (
                              <span className="tabular" style={{ fontSize: '1rem', fontWeight: 800, color: '#4A182B' }}>
                                {formatMoney(s.price, lang)}
                              </span>
                            ) : (
                              <span />
                            )}
                            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#8A767E' }}>
                              {isRtl ? 'اختيار ←' : 'Select →'}
                            </span>
                          </div>
                        </button>
                      ))}
                      {!loadingInfo && filteredServices.length === 0 && (
                        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: '#8A767E' }}>
                          {isRtl ? 'لا توجد جلسات متاحة حالياً.' : 'No treatments available right now.'}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 2: Clean 7-Day Grid (with Next Week switch) + 4-Column Time Pills */}
                {step === 2 && (
                  <div key="step-2" className="booking-step-body book-step-anim">
                    {selectedService && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '13px 16px',
                          background: '#FAF6F8',
                          borderRadius: 15,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.73rem', color: '#8A767E', fontWeight: 600 }}>
                            {isRtl ? 'الجلسة المختارة' : 'Selected'}
                          </div>
                          <div style={{ fontSize: '0.94rem', fontWeight: 800, color: '#4A182B', marginTop: 2 }}>
                            {isRtl ? selectedService.name_ar : selectedService.name_en}
                            {showPrices && (
                              <>
                                {' — '}
                                <span className="tabular">{formatMoney(selectedService.price, lang)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="booking-press"
                          onClick={() => setStep(1)}
                          style={{
                            background: '#ffffff',
                            border: 'none',
                            borderRadius: 10,
                            padding: '7px 13px',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            color: '#4A182B',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.07)',
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          {isRtl ? 'تغيير' : 'Change'}
                        </button>
                      </div>
                    )}

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#1A1417' }}>
                          {isRtl ? 'اختاري اليوم' : 'Choose Day'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setWeekOffset(weekOffset === 0 ? 7 : 0)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#4A182B',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          {weekOffset === 0
                            ? isRtl
                              ? 'الأسبوع القادم ←'
                              : 'Next Week →'
                            : isRtl
                              ? '→ هذا الأسبوع'
                              : '← This Week'}
                        </button>
                      </div>

                      <div className="booking-day-grid">
                        {visibleWeekDays.map((d) => {
                          const isClosed = closedDaysList.includes(d.dayOfWeek);
                          const isActive = date === d.iso;
                          const weekday = d.dateObj.toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', { weekday: 'short' });
                          const dayNum = d.dateObj.getDate();
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              disabled={isClosed}
                              className={`booking-day-btn ${isActive ? 'active' : ''}`}
                              onClick={() => setDate(d.iso)}
                            >
                              <span style={{ fontSize: '0.7rem', opacity: isActive ? 0.9 : 0.72, fontWeight: 700 }}>
                                {weekday}
                              </span>
                              <span className="tabular" style={{ fontSize: '1.08rem', fontWeight: 800 }}>
                                {dayNum}
                              </span>
                              {isClosed && (
                                <span style={{ fontSize: '0.62rem', fontWeight: 700 }}>
                                  {isRtl ? 'إجازة' : 'Off'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: 12, color: '#1A1417' }}>
                        {isRtl ? 'اختاري الساعة' : 'Choose Time'}
                      </div>
                      {isSelectedDayClosed ? (
                        <div style={{ padding: 16, borderRadius: 14, background: '#FAF6F8', color: '#4A182B', fontWeight: 700, textAlign: 'center', fontSize: '0.88rem' }}>
                          {isRtl ? 'العيادة إجازة في هذا اليوم — اختاري يوماً آخر' : 'Clinic is closed on this day'}
                        </div>
                      ) : (
                        <div className="booking-time-grid">
                          {allSlots.map(({ slot, taken }) => (
                            <button
                              key={slot}
                              type="button"
                              disabled={taken}
                              className={`booking-time-btn tabular ${time === slot ? 'active' : ''}`}
                              onClick={() => setTime(slot)}
                            >
                              {formatHour12(slot, lang)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
                      <button
                        type="button"
                        className="booking-press"
                        onClick={() => setStep(1)}
                        style={{
                          padding: '13px 20px',
                          borderRadius: 13,
                          border: 'none',
                          background: '#F6F4F5',
                          color: '#1A1417',
                          fontFamily: 'inherit',
                          fontSize: '0.9rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary booking-press"
                        style={{ flex: 1, minHeight: 50, borderRadius: 13, fontSize: '0.96rem', boxShadow: '0 6px 18px rgba(74,24,43,0.18)' }}
                        disabled={!time || isSelectedDayClosed}
                        onClick={() => setStep(3)}
                      >
                        {isRtl ? 'المتابعة ←' : 'Continue →'}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: Minimal Centered Confirmation Form */}
                {step === 3 && (
                  <form
                    key="step-3"
                    className="book-step-anim"
                    onSubmit={handleSubmit}
                    style={{ maxWidth: 440, margin: '0 auto', display: 'grid', gap: 16 }}
                  >
                    <div style={{ padding: '14px 16px', borderRadius: 15, background: '#FAF6F8', display: 'grid', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#4A182B', fontSize: '0.95rem' }}>
                          {selectedService ? (isRtl ? selectedService.name_ar : selectedService.name_en) : ''}
                        </strong>
                        {showPrices && selectedService && (
                          <strong className="tabular" style={{ color: '#4A182B' }}>
                            {formatMoney(selectedService.price, lang)}
                          </strong>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#7A6870', fontWeight: 600 }}>
                        {formatDayNice(date)} • <span className="tabular">{formatHour12(time, lang)}</span> • {doctorName}
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A6870', marginBottom: 6 }}>
                        {isRtl ? 'الاسم' : 'Full Name'}
                      </label>
                      <input
                        className="booking-input"
                        required
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={isRtl ? 'اكتبي اسمك' : 'Enter your name'}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A6870', marginBottom: 6 }}>
                        {isRtl ? 'رقم الموبايل (واتساب)' : 'Mobile (WhatsApp)'}
                      </label>
                      <input
                        type="tel"
                        className="booking-input tabular"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A6870', marginBottom: 6 }}>
                        {isRtl ? 'ملاحظة (اختياري)' : 'Note (Optional)'}
                      </label>
                      <input
                        className="booking-input"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={isRtl ? 'أي ملاحظة قبل الموعد...' : 'Optional note...'}
                      />
                    </div>

                    {error && <div style={{ color: 'var(--rose)', fontSize: '0.84rem', fontWeight: 800 }}>{error}</div>}

                    <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
                      <button
                        type="button"
                        className="booking-press"
                        onClick={() => setStep(2)}
                        style={{
                          padding: '13px 20px',
                          borderRadius: 13,
                          border: 'none',
                          background: '#F6F4F5',
                          color: '#1A1417',
                          fontFamily: 'inherit',
                          fontSize: '0.9rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary booking-press"
                        style={{ flex: 1, minHeight: 50, borderRadius: 13, fontSize: '0.98rem', boxShadow: '0 6px 18px rgba(74,24,43,0.18)' }}
                        disabled={submitting}
                      >
                        {submitting ? t.processing : isRtl ? 'تأكيد الحجز' : 'Confirm Booking'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
