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
      <div className="booking-aura booking-aura-1" aria-hidden="true" />
      <div className="booking-aura booking-aura-2" aria-hidden="true" />

      <div className="booking-shell">
        <div className="booking-card">
          {/* Soft Pink Feminine Header with Official Logo & Morphing Progress Dots */}
          <header className="booking-header">
            <div className="booking-head-top">
              <div className="booking-progress-dots" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <span
                    key={n}
                    className="booking-dot"
                    style={{
                      width: progressStep === n ? 28 : 9,
                      backgroundColor: progressStep >= n ? '#7D1234' : '#E9CDD7',
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleLang}
                className="booking-lang-pill booking-press"
              >
                {isRtl ? 'EN' : 'عربي'}
              </button>
            </div>

            <img
              className="booking-logo"
              src="/jbeauty-logo.png"
              alt={clinicInfo?.name || 'JBEAUTY by Jumana'}
            />

            <div className="booking-subline">
              {isRtl
                ? [doctorName, clinicInfo?.address_ar].filter(Boolean).join(' • ')
                : [doctorName, clinicInfo?.address_en].filter(Boolean).join(' • ')}
            </div>
          </header>

          {/* Main Smooth Stage */}
          <div className="booking-stage">
            {!bookingEnabled ? (
              <div className="book-step-anim" style={{ textAlign: 'center', padding: '28px 0', display: 'grid', gap: 14 }}>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#4A182B' }}>
                  {isRtl ? 'الحجز الأونلاين متوقف مؤقتاً' : 'Online booking is currently paused'}
                </h2>
                <p style={{ fontSize: '0.88rem', color: '#8A6573' }}>
                  {isRtl ? 'يمكنكِ التواصل معنا مباشرة عبر واتساب لتحديد موعدكِ.' : 'Please message us on WhatsApp to book your appointment.'}
                </p>
                {clinicWhatsapp && (
                  <a
                    href={`https://wa.me/${clinicWhatsapp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="booking-btn-primary booking-press"
                    style={{ textDecoration: 'none', maxWidth: 280, margin: '0 auto', width: '100%' }}
                  >
                    <MessageCircle size={17} />
                    {isRtl ? 'تواصل عبر واتساب' : 'Message on WhatsApp'}
                  </a>
                )}
              </div>
            ) : confirmed ? (
              <div key="step-done" className="book-step-anim" style={{ textAlign: 'center', padding: '14px 0 6px', display: 'grid', gap: 14 }}>
                <div className="booking-ok-circle">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#7D1234" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path className="book-check-path" d="M5 13l4 4L19 7" />
                  </svg>
                </div>

                <div>
                  <h2 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#4A182B' }}>
                    {isRtl ? 'تم حجز موعدكِ بنجاح 🤍' : 'Your Booking is Confirmed 🤍'}
                  </h2>
                </div>

                <div className="booking-ticket">
                  <span className="booking-code-pill tabular">{confirmed.booking_code}</span>
                  <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#4A182B' }}>
                    {isRtl ? confirmed.service_name_ar : confirmed.service_name_en}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: '#8A6573', fontWeight: 600 }}>
                    {formatDayNice(confirmed.appointment_date)} •{' '}
                    <span className="tabular">{formatHour12(confirmed.appointment_time, lang)}</span>
                  </div>
                </div>

                {customConfirmMsg && (
                  <div style={{ maxWidth: 420, margin: '0 auto', padding: '10px 14px', borderRadius: 12, background: '#FAF0F4', color: '#7D1234', fontSize: '0.84rem', fontWeight: 700 }}>
                    {customConfirmMsg}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 360, margin: '2px auto 0', width: '100%' }}>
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
                          clinicInfo?.name || 'JBEAUTY by Jumana'
                        )
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="booking-btn-primary booking-press"
                      style={{ textDecoration: 'none' }}
                    >
                      <MessageCircle size={17} />
                      {isRtl ? 'تأكيد عبر واتساب العيادة' : 'Confirm via WhatsApp'}
                    </a>
                  )}
                  <button
                    type="button"
                    className="booking-btn-back booking-press"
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
                      borderRadius: 14,
                      background: 'linear-gradient(135deg, #FCEBF1 0%, #F7DAE4 100%)',
                      border: '1px solid #EDC4D2',
                      color: '#7D1234',
                      fontSize: '0.84rem',
                      fontWeight: 700,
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
                      marginBottom: 16,
                      padding: '10px 14px',
                      borderRadius: 14,
                      background: '#FFF4F8',
                      border: '1px solid #F3DCE4',
                      color: '#7D1234',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      textAlign: 'center',
                    }}
                  >
                    {customNotice}
                  </div>
                )}

                {/* STEP 1: Clean 2-Column Soft Pink Service Tiles */}
                {step === 1 && (
                  <div key="step-1" className="book-step-anim" style={{ display: 'grid', gap: 14 }}>
                    <div>
                      <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#4A182B' }}>
                        {isRtl ? 'اختاري الجلسة' : 'Choose a Treatment'}
                      </h2>
                      <p style={{ fontSize: '0.8rem', color: '#8A6573', marginTop: 2 }}>
                        {isRtl ? 'اضغطي على الجلسة المطلوبة لاختيار الموعد' : 'Tap any treatment to pick your time'}
                      </p>
                    </div>

                    {categories.length > 1 && (
                      <div className="booking-cat-bar">
                        <button
                          type="button"
                          className={`booking-cat-btn ${selectedCategory === 'all' ? 'active' : ''}`}
                          onClick={() => setSelectedCategory('all')}
                        >
                          {isRtl ? 'الكل' : 'All'}
                        </button>
                        {categories.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={`booking-cat-btn ${selectedCategory === key ? 'active' : ''}`}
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
                            <div style={{ fontSize: '0.7rem', color: '#9A7280', fontWeight: 600 }}>
                              {s.sessions_count > 1
                                ? `${s.sessions_count} ${isRtl ? 'جلسات' : 'sessions'}`
                                : s.duration_min
                                  ? `${s.duration_min} ${isRtl ? 'دقيقة' : 'min'}`
                                  : isRtl
                                    ? s.category_ar
                                    : s.category_en}
                            </div>
                            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#3D1020', marginTop: 4, lineHeight: 1.38 }}>
                              {isRtl ? s.name_ar : s.name_en}
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, width: '100%' }}>
                            {showPrices ? (
                              <span className="tabular" style={{ fontSize: '0.92rem', fontWeight: 700, color: '#7D1234' }}>
                                {formatMoney(s.price, lang)}
                              </span>
                            ) : (
                              <span />
                            )}
                            <span className="booking-tile-arrow">
                              {isRtl ? 'اختيار ←' : 'Select →'}
                            </span>
                          </div>
                        </button>
                      ))}
                      {!loadingInfo && filteredServices.length === 0 && (
                        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: '#8A6573' }}>
                          {isRtl ? 'لا توجد جلسات متاحة حالياً.' : 'No treatments available right now.'}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 2: Clean 7-Day Grid + 3-Column Time Pills */}
                {step === 2 && (
                  <div key="step-2" className="booking-step-body book-step-anim">
                    {selectedService && (
                      <div className="booking-summary-chip">
                        <div>
                          <div style={{ fontSize: '0.7rem', color: '#8A6573', fontWeight: 600 }}>
                            {isRtl ? 'الجلسة المختارة' : 'Selected'}
                          </div>
                          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#4A182B', marginTop: 2 }}>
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
                          className="booking-change-btn booking-press"
                          onClick={() => setStep(1)}
                        >
                          {isRtl ? 'تغيير' : 'Change'}
                        </button>
                      </div>
                    )}

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#4A182B' }}>
                          {isRtl ? 'اختاري اليوم' : 'Choose Day'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setWeekOffset(weekOffset === 0 ? 7 : 0)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#7D1234',
                            fontSize: '0.76rem',
                            fontWeight: 700,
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
                              <span style={{ fontSize: '0.68rem', opacity: isActive ? 0.9 : 0.72, fontWeight: 700 }}>
                                {weekday}
                              </span>
                              <span className="tabular" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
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
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: 10, color: '#4A182B' }}>
                        {isRtl ? 'اختاري الساعة' : 'Choose Time'}
                      </div>
                      {isSelectedDayClosed ? (
                        <div style={{ padding: 16, borderRadius: 14, background: '#FAF0F4', color: '#7D1234', fontWeight: 700, textAlign: 'center', fontSize: '0.88rem' }}>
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
                        className="booking-btn-back booking-press"
                        onClick={() => setStep(1)}
                      >
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="button"
                        className="booking-btn-primary booking-press"
                        disabled={!time || isSelectedDayClosed}
                        onClick={() => setStep(3)}
                      >
                        {isRtl ? 'متابعة ←' : 'Continue →'}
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
                    style={{ maxWidth: 440, margin: '0 auto', display: 'grid', gap: 15 }}
                  >
                    <div className="booking-summary-chip" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#4A182B', fontSize: '0.94rem' }}>
                          {selectedService ? (isRtl ? selectedService.name_ar : selectedService.name_en) : ''}
                        </strong>
                        {showPrices && selectedService && (
                          <strong className="tabular" style={{ color: '#7D1234' }}>
                            {formatMoney(selectedService.price, lang)}
                          </strong>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#8A6573', fontWeight: 600 }}>
                        {formatDayNice(date)} • <span className="tabular">{formatHour12(time, lang)}</span> • {doctorName}
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A5462', marginBottom: 6 }}>
                        {isRtl ? 'الاسم' : 'Full Name'}
                      </label>
                      <input
                        className="booking-input"
                        required
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={isRtl ? 'اكتبي اسمكِ' : 'Enter your name'}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A5462', marginBottom: 6 }}>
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
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7A5462', marginBottom: 6 }}>
                        {isRtl ? 'ملاحظة (اختياري)' : 'Note (Optional)'}
                      </label>
                      <input
                        className="booking-input"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={isRtl ? 'أي ملاحظة قبل الموعد...' : 'Optional note...'}
                      />
                    </div>

                    {error && <div style={{ color: 'var(--rose)', fontSize: '0.84rem', fontWeight: 700 }}>{error}</div>}

                    <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
                      <button
                        type="button"
                        className="booking-btn-back booking-press"
                        onClick={() => setStep(2)}
                      >
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="submit"
                        className="booking-btn-primary booking-press"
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
