import { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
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
  const openHourLabel = formatHour12(`${String(clinicInfo?.open_hour ?? 12).padStart(2, '0')}:00`, lang);
  const closeHourLabel = formatHour12(`${String(clinicInfo?.close_hour ?? 21).padStart(2, '0')}:00`, lang);
  const showHero = clinicInfo?.booking_show_hero !== false;
  const heroSrc = clinicInfo?.booking_hero_image || '/clinic-hero.jpg';
  const showPrices = clinicInfo?.booking_show_prices !== false;
  const bookingEnabled = clinicInfo?.booking_enabled !== false;
  const customNotice = isRtl ? clinicInfo?.booking_notice_ar : clinicInfo?.booking_notice_en;
  const customConfirmMsg = isRtl ? clinicInfo?.booking_confirm_msg_ar : clinicInfo?.booking_confirm_msg_en;
  const doctorName = staff[0] ? (isRtl ? staff[0].name_ar : staff[0].name_en) : isRtl ? 'د. جومانه' : 'Dr. Jomana';

  return (
    <div className="booking-page">
      <div className="booking-shell">
        <div className="booking-card">
          {/* Editorial Architectural Clinic Hero Photo (Editable from Settings) */}
          {showHero ? (
            <div className="booking-hero">
              <img src={heroSrc} alt={clinicInfo?.name || 'jBeauty'} />
              <div className="booking-hero-fade" />
              <button type="button" className="booking-lang-pill" onClick={onToggleLang}>
                {isRtl ? 'English' : 'العربية'}
              </button>
            </div>
          ) : (
            <div style={{ padding: '14px 20px 0', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onToggleLang}>
                {isRtl ? 'English' : 'العربية'}
              </button>
            </div>
          )}

          {/* Serene Clinic Identity */}
          <div style={{ padding: showHero ? '4px 24px 20px' : '12px 24px 20px', textAlign: 'center' }}>
            <h1
              className="wordmark"
              style={{
                fontSize: '2.7rem',
                fontWeight: 700,
                fontStyle: 'italic',
                color: '#4A182B',
                lineHeight: 0.95,
              }}
            >
              {clinicInfo?.name || 'jBeauty'}
            </h1>
            <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#2b1820', marginTop: 8 }}>
              {isRtl
                ? clinicInfo?.tagline_ar || `${doctorName} — التجميل اللا جراحي والعناية بالبشرة`
                : clinicInfo?.tagline_en || `${doctorName} — Non-Surgical Aesthetics & Skincare`}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: '8px 16px',
                marginTop: 10,
                fontSize: '0.8rem',
                color: '#7c6a70',
                fontWeight: 600,
              }}
            >
              {(clinicInfo?.address_ar || clinicInfo?.address_en) && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={14} strokeWidth={1.8} />
                  {isRtl ? clinicInfo.address_ar : clinicInfo.address_en}
                </span>
              )}
              {clinicInfo?.phone && (
                <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Phone size={14} strokeWidth={1.8} />
                  {clinicInfo.phone}
                </span>
              )}
              <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={14} strokeWidth={1.8} />
                {openHourLabel} — {closeHourLabel}
              </span>
            </div>

            {customNotice && (
              <div
                style={{
                  marginTop: 14,
                  padding: '9px 14px',
                  borderRadius: 12,
                  background: '#FAF6F4',
                  border: '1px solid #EDE3DE',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color: '#4A182B',
                }}
              >
                {customNotice}
              </div>
            )}
          </div>

          {!bookingEnabled ? (
            <div className="book-step-anim" style={{ padding: '24px 24px 36px', textAlign: 'center', display: 'grid', gap: 14 }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#4A182B' }}>
                {isRtl ? 'الحجز الأونلاين متوقف مؤقتاً حالياً' : 'Online booking is temporarily paused'}
              </div>
              <p style={{ fontSize: '0.88rem', color: '#7c6a70' }}>
                {isRtl ? 'للحجز أو الاستفسار يرجى التواصل معنا مباشرة عبر واتساب العيادة.' : 'Please contact us directly via WhatsApp to schedule your visit.'}
              </p>
              {clinicWhatsapp && (
                <a
                  href={`https://wa.me/${clinicWhatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary"
                  style={{ textDecoration: 'none', maxWidth: 300, margin: '0 auto', width: '100%' }}
                >
                  <MessageCircle size={17} />
                  {isRtl ? 'تواصل عبر واتساب' : 'Message on WhatsApp'}
                </a>
              )}
            </div>
          ) : confirmed ? (
            <div className="book-step-anim" style={{ padding: '16px 24px 34px', textAlign: 'center' }}>
              <div
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: '50%',
                  background: '#F0FDF4',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto 14px',
                }}
              >
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <path className="book-check-path" d="M5 13l4 4L19 7" />
                </svg>
              </div>

              <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1f1117' }}>
                {isRtl ? 'تم تأكيد حجزك بنجاح' : 'Your Appointment is Confirmed'}
              </h2>
              <p style={{ fontSize: '0.88rem', color: '#7c6a70', marginTop: 6 }}>
                {isRtl ? 'رقم الحجز:' : 'Booking Code:'}{' '}
                <strong className="tabular" style={{ color: '#4A182B', fontSize: '1.06rem' }}>
                  {confirmed.booking_code}
                </strong>
              </p>

              <div
                style={{
                  margin: '20px auto',
                  maxWidth: 420,
                  textAlign: 'start',
                  background: '#FAF7F5',
                  border: '1px solid #EDE3DE',
                  borderRadius: 16,
                  padding: 18,
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '1.02rem', color: '#4A182B' }}>
                  {isRtl ? confirmed.service_name_ar : confirmed.service_name_en}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem', color: '#1f1117', fontWeight: 700 }}>
                  <Calendar size={16} color="#4A182B" />
                  <span>{formatDayNice(confirmed.appointment_date)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem', color: '#1f1117', fontWeight: 700 }}>
                  <Clock size={16} color="#4A182B" />
                  <span className="tabular">{formatHour12(confirmed.appointment_time, lang)}</span>
                </div>
                <div style={{ fontSize: '0.84rem', color: '#7c6a70' }}>
                  {isRtl ? `مع ${doctorName}` : `With ${doctorName}`}
                </div>
                {customConfirmMsg && (
                  <div style={{ fontSize: '0.84rem', color: '#4A182B', fontWeight: 700, paddingTop: 6, borderTop: '1px solid #EDE3DE' }}>
                    {customConfirmMsg}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 420, margin: '0 auto' }}>
                {clinicWhatsapp && (
                  <a
                    href={`https://wa.me/${clinicWhatsapp}?text=${encodeURIComponent(
                      isRtl
                        ? `أهلاً عيادة jBeauty، حجزت موعد (${confirmed.booking_code}) لـ ${confirmed.service_name_ar} يوم ${confirmed.appointment_date} الساعة ${formatHour12(confirmed.appointment_time, 'ar')}`
                        : `Hello jBeauty, I booked (${confirmed.booking_code}) for ${confirmed.service_name_en} on ${confirmed.appointment_date} at ${formatHour12(confirmed.appointment_time, 'en')}`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary"
                    style={{ textDecoration: 'none', minHeight: 50, borderRadius: 12 }}
                  >
                    <MessageCircle size={18} />
                    {isRtl ? 'تأكيد عبر واتساب العيادة' : 'Confirm via Clinic WhatsApp'}
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 46, borderRadius: 12 }}
                  onClick={() => {
                    setConfirmed(null);
                    setStep(1);
                    setServiceId('');
                    setName('');
                    setPhone('');
                    setNotes('');
                  }}
                >
                  {isRtl ? 'حجز موعد آخر' : 'Book Another Appointment'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Calm 3-Step Indicator */}
              <div className="booking-steps">
                <button
                  type="button"
                  className={`booking-step-btn ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}
                  onClick={() => setStep(1)}
                >
                  <span className="booking-step-num">{step > 1 ? '✓' : '1'}</span>
                  <span>{isRtl ? 'الجلسة' : 'Treatment'}</span>
                </button>
                <button
                  type="button"
                  className={`booking-step-btn ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}
                  onClick={() => serviceId && setStep(2)}
                >
                  <span className="booking-step-num">{step > 2 ? '✓' : '2'}</span>
                  <span>{isRtl ? 'الموعد' : 'Date & Time'}</span>
                </button>
                <button
                  type="button"
                  className={`booking-step-btn ${step === 3 ? 'active' : ''}`}
                  onClick={() => serviceId && time && setStep(3)}
                >
                  <span className="booking-step-num">3</span>
                  <span>{isRtl ? 'التأكيد' : 'Confirm'}</span>
                </button>
              </div>

              <div style={{ padding: '22px 22px 28px' }}>
                {/* STEP 1: Refined Editorial Treatment Menu */}
                {step === 1 && (
                  <div key="step-1" className="book-step-anim" style={{ display: 'grid', gap: 16 }}>
                    {categories.length > 1 && (
                      <div
                        className="pills"
                        style={{
                          flexWrap: 'nowrap',
                          overflowX: 'auto',
                          paddingBottom: 4,
                          scrollbarWidth: 'none',
                        }}
                      >
                        <button
                          type="button"
                          className={`pill ${selectedCategory === 'all' ? 'active' : ''}`}
                          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                          onClick={() => setSelectedCategory('all')}
                        >
                          {isRtl ? 'الكل' : 'All'}
                        </button>
                        {categories.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={`pill ${selectedCategory === key ? 'active' : ''}`}
                            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                            onClick={() => setSelectedCategory(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: 4 }}>
                      {filteredServices.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`booking-menu-row ${serviceId === String(s.id) ? 'selected' : ''}`}
                          onClick={() => {
                            setServiceId(String(s.id));
                            setStep(2);
                          }}
                        >
                          <div>
                            <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#201218' }}>
                              {isRtl ? s.name_ar : s.name_en}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: '#867278', fontWeight: 600, marginTop: 3 }}>
                              {isRtl ? s.category_ar : s.category_en}
                              {s.sessions_count > 1
                                ? ` • ${s.sessions_count} ${isRtl ? 'جلسات' : 'sessions'}`
                                : s.duration_min
                                  ? ` • ${s.duration_min} ${isRtl ? 'دقيقة' : 'min'}`
                                  : ''}
                            </div>
                          </div>
                          <div style={{ textAlign: 'end', flexShrink: 0 }}>
                            {showPrices && (
                              <div className="tabular" style={{ fontSize: '1.02rem', fontWeight: 800, color: '#4A182B' }}>
                                {formatMoney(s.price, lang)}
                              </div>
                            )}
                            <div style={{ fontSize: '0.74rem', color: '#867278', fontWeight: 700, marginTop: showPrices ? 2 : 0 }}>
                              {isRtl ? 'اختيار ←' : 'Select →'}
                            </div>
                          </div>
                        </button>
                      ))}
                      {!loadingInfo && filteredServices.length === 0 && (
                        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                          {isRtl ? 'لا توجد جلسات متاحة حالياً.' : 'No treatments available right now.'}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 2: Smooth 14-Day Strip + Live Time Slots */}
                {step === 2 && (
                  <div key="step-2" className="booking-step-body book-step-anim">
                    {selectedService && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '12px 15px',
                          background: '#FAF7F5',
                          border: '1px solid #EDE3DE',
                          borderRadius: 14,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.74rem', color: '#867278', fontWeight: 700 }}>
                            {isRtl ? 'الجلسة المختارة' : 'Selected Treatment'}
                          </div>
                          <div style={{ fontWeight: 800, color: '#4A182B', marginTop: 2 }}>
                            {isRtl ? selectedService.name_ar : selectedService.name_en}
                            {showPrices && (
                              <>
                                {' — '}
                                <span className="tabular">{formatMoney(selectedService.price, lang)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep(1)}>
                          {isRtl ? 'تغيير' : 'Change'}
                        </button>
                      </div>
                    )}

                    <div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: 10, color: '#201218' }}>
                        {isRtl ? 'اختاري اليوم المناسب' : 'Choose a Day'}
                      </div>
                      <div className="day-strip">
                        {next14Days.map((d) => {
                          const isClosed = closedDaysList.includes(d.dayOfWeek);
                          const isActive = date === d.iso;
                          const weekday = d.dateObj.toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', { weekday: 'short' });
                          const month = d.dateObj.toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', { month: 'short' });
                          const dayNum = d.dateObj.getDate();
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              disabled={isClosed}
                              className={`day-card ${isActive ? 'active' : ''}`}
                              onClick={() => setDate(d.iso)}
                            >
                              <span style={{ fontSize: '0.74rem', opacity: isActive ? 0.9 : 0.7, fontWeight: 700 }}>{weekday}</span>
                              <span className="tabular" style={{ fontSize: '1.22rem', fontWeight: 800 }}>{dayNum}</span>
                              <span style={{ fontSize: '0.72rem', opacity: isActive ? 0.9 : 0.72, fontWeight: 700 }}>
                                {isClosed ? (isRtl ? 'إجازة' : 'Off') : month}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: 10, color: '#201218' }}>
                        {isRtl ? `المواعيد المتاحة — ${formatDayNice(date)}` : `Available Times — ${formatDayNice(date)}`}
                      </div>
                      {isSelectedDayClosed ? (
                        <div style={{ padding: 16, borderRadius: 14, background: 'var(--amber-soft)', color: 'var(--amber)', fontWeight: 700, textAlign: 'center' }}>
                          {isRtl ? 'العيادة إجازة في هذا اليوم — اختاري يوماً آخر' : 'Clinic is closed on this day'}
                        </div>
                      ) : (
                        <div className="time-grid">
                          {allSlots.map(({ slot, taken }) => (
                            <button
                              key={slot}
                              type="button"
                              disabled={taken}
                              className={`time-slot-btn tabular ${time === slot ? 'active' : ''}`}
                              onClick={() => setTime(slot)}
                            >
                              {formatHour12(slot, lang)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                      <button type="button" className="btn btn-secondary" style={{ borderRadius: 12 }} onClick={() => setStep(1)}>
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1, minHeight: 50, fontSize: '0.98rem', borderRadius: 12 }}
                        disabled={!time || isSelectedDayClosed}
                        onClick={() => setStep(3)}
                      >
                        {isRtl ? 'التالي ←' : 'Continue →'}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: Summary + Clean 2-Field Form */}
                {step === 3 && (
                  <form key="step-3" className="form-grid book-step-anim" onSubmit={handleSubmit}>
                    <div
                      style={{
                        background: '#FAF7F5',
                        border: '1px solid #EDE3DE',
                        borderRadius: 14,
                        padding: '15px 16px',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#4A182B', fontSize: '1rem' }}>
                          {selectedService ? (isRtl ? selectedService.name_ar : selectedService.name_en) : ''}
                        </strong>
                        {showPrices && (
                          <strong className="tabular" style={{ color: '#4A182B' }}>
                            {selectedService ? formatMoney(selectedService.price, lang) : ''}
                          </strong>
                        )}
                      </div>
                      <div style={{ fontSize: '0.86rem', color: '#7c6a70', fontWeight: 700 }}>
                        {formatDayNice(date)} • <span className="tabular">{formatHour12(time, lang)}</span> • {doctorName}
                      </div>
                    </div>

                    <div>
                      <label className="form-label">{isRtl ? 'الاسم الكامل' : 'Full Name'}</label>
                      <input
                        className="input"
                        style={{ borderRadius: 12 }}
                        required
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={isRtl ? 'اكتبي اسمك هنا' : 'Enter your name'}
                      />
                    </div>

                    <div>
                      <label className="form-label">{isRtl ? 'رقم الموبايل (واتساب)' : 'Mobile Number (WhatsApp)'}</label>
                      <input
                        type="tel"
                        className="input tabular"
                        style={{ borderRadius: 12 }}
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                      />
                    </div>

                    <div>
                      <label className="form-label">{isRtl ? 'ملاحظة (اختياري)' : 'Note (Optional)'}</label>
                      <input
                        className="input"
                        style={{ borderRadius: 12 }}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={isRtl ? 'أي ملاحظة قبل الزيارة...' : 'Any note before your visit...'}
                      />
                    </div>

                    {error && <div style={{ color: 'var(--rose)', fontSize: '0.86rem', fontWeight: 800 }}>{error}</div>}

                    <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                      <button type="button" className="btn btn-secondary" style={{ borderRadius: 12 }} onClick={() => setStep(2)}>
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ flex: 1, minHeight: 52, fontSize: '1rem', borderRadius: 12 }}
                        disabled={submitting}
                      >
                        {submitting ? t.processing : isRtl ? 'تأكيد الحجز' : 'Confirm Booking'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
