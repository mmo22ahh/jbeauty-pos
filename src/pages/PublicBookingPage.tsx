import { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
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

  // Automatically jump to the first open day if today is the clinic's off-day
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

  return (
    <div className="booking-page">
      <div className="booking-shell">
        <div className="booking-card">
          {/* Peony Luxury Top Accent */}
          <div style={{ height: 6, background: '#F4C9D6' }} />

          {/* Clinic Brand Header */}
          <div style={{ padding: '22px 22px 18px', borderBottom: '1px solid #f0e4e9', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <h1 className="wordmark" style={{ fontSize: '2.35rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 0.95 }}>
                {clinicInfo?.name || 'jBeauty'}
              </h1>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#4A182B', marginTop: 6 }}>
                {isRtl ? 'د. جومانه — عيادة التجميل اللا جراحي والعناية بالبشرة' : 'Dr. Jomana — Non-Surgical Aesthetics Clinic'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {(clinicInfo?.address_ar || clinicInfo?.address_en) && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <MapPin size={14} />
                    {isRtl ? clinicInfo.address_ar : clinicInfo.address_en}
                  </span>
                )}
                {clinicInfo?.phone && (
                  <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Phone size={14} />
                    {clinicInfo.phone}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 36, padding: '5px 12px' }}
              onClick={onToggleLang}
            >
              {isRtl ? 'EN' : 'عربي'}
            </button>
          </div>

          {confirmed ? (
            <div style={{ padding: '30px 24px', textAlign: 'center' }}>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: '50%',
                  background: '#F4C9D6',
                  color: '#4A182B',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto 14px',
                }}
              >
                <Check size={30} strokeWidth={2.5} />
              </div>

              <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1f1117' }}>
                {isRtl ? 'تم استلام حجزك بنجاح!' : 'Your Appointment is Booked!'}
              </h2>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 6 }}>
                {isRtl ? 'كود الحجز الخاص بك:' : 'Your booking reference:'}{' '}
                <strong className="tabular" style={{ color: '#4A182B', fontSize: '1.05rem' }}>
                  {confirmed.booking_code}
                </strong>
              </p>

              <div
                style={{
                  margin: '20px auto',
                  maxWidth: 420,
                  textAlign: 'start',
                  background: '#FDF4F7',
                  border: '1px solid #F4C9D6',
                  borderRadius: 14,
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
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {isRtl ? 'الطبيبة المعالجة: د. جومانه' : 'Doctor: Dr. Jomana'}
                </div>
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
                    style={{ textDecoration: 'none', minHeight: 48 }}
                  >
                    <MessageCircle size={18} />
                    {isRtl ? 'تأكيد الموعد عبر واتساب العيادة' : 'Confirm via Clinic WhatsApp'}
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 46 }}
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
              {/* Clean 3-Step Visual Progress Bar */}
              <div className="booking-steps">
                <button
                  type="button"
                  className={`booking-step-btn ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}
                  onClick={() => setStep(1)}
                >
                  <span className="booking-step-num">{step > 1 ? '✓' : '1'}</span>
                  <span>{isRtl ? 'اختاري الجلسة' : 'Treatment'}</span>
                </button>
                <button
                  type="button"
                  className={`booking-step-btn ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}
                  onClick={() => serviceId && setStep(2)}
                >
                  <span className="booking-step-num">{step > 2 ? '✓' : '2'}</span>
                  <span>{isRtl ? 'اليوم والوقت' : 'Date & Time'}</span>
                </button>
                <button
                  type="button"
                  className={`booking-step-btn ${step === 3 ? 'active' : ''}`}
                  onClick={() => serviceId && time && setStep(3)}
                >
                  <span className="booking-step-num">3</span>
                  <span>{isRtl ? 'تأكيد الحجز' : 'Confirm'}</span>
                </button>
              </div>

              <div style={{ padding: '20px 22px 26px' }}>
                {/* STEP 1: Visual Service Menu */}
                {step === 1 && (
                  <div style={{ display: 'grid', gap: 14 }}>
                    <div>
                      <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: '#1f1117' }}>
                        {isRtl ? 'اختاري الجلسة أو الباقة المناسبة لكِ' : 'Choose your treatment or package'}
                      </h2>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {isRtl ? 'اضغطي على الجلسة المطلوبة للانتقال لاختيار الموعد' : 'Tap any service to pick your preferred time'}
                      </p>
                    </div>

                    {categories.length > 1 && (
                      <div className="pills">
                        <button
                          type="button"
                          className={`pill ${selectedCategory === 'all' ? 'active' : ''}`}
                          onClick={() => setSelectedCategory('all')}
                        >
                          {isRtl ? 'الكل' : 'All'}
                        </button>
                        {categories.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={`pill ${selectedCategory === key ? 'active' : ''}`}
                            onClick={() => setSelectedCategory(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: 10 }}>
                      {filteredServices.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`booking-service-card ${serviceId === String(s.id) ? 'selected' : ''}`}
                          onClick={() => {
                            setServiceId(String(s.id));
                            setStep(2);
                          }}
                        >
                          <div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 2 }}>
                              {isRtl ? s.category_ar : s.category_en}
                              {s.sessions_count > 1
                                ? ` • ${s.sessions_count} ${isRtl ? 'جلسات' : 'sessions'}`
                                : s.duration_min
                                  ? ` • ${s.duration_min} ${isRtl ? 'دقيقة' : 'min'}`
                                  : ''}
                            </div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#1f1117' }}>
                              {isRtl ? s.name_ar : s.name_en}
                            </div>
                          </div>
                          <div style={{ textAlign: 'end', flexShrink: 0 }}>
                            <div className="tabular" style={{ fontSize: '1.05rem', fontWeight: 800, color: '#4A182B' }}>
                              {formatMoney(s.price, lang)}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: '#4A182B', fontWeight: 700, marginTop: 2 }}>
                              {isRtl ? 'اختيار ←' : 'Select →'}
                            </div>
                          </div>
                        </button>
                      ))}
                      {!loadingInfo && filteredServices.length === 0 && (
                        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                          {isRtl ? 'لا توجد خدمات متاحة حالياً.' : 'No treatments available right now.'}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 2: Visual 14-Day Strip + Live Time Slots */}
                {step === 2 && (
                  <div style={{ display: 'grid', gap: 18 }}>
                    {selectedService && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '11px 14px',
                          background: '#FDF4F7',
                          border: '1px solid #F4C9D6',
                          borderRadius: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                            {isRtl ? 'الجلسة المختارة' : 'Selected Treatment'}
                          </div>
                          <div style={{ fontWeight: 800, color: '#4A182B' }}>
                            {isRtl ? selectedService.name_ar : selectedService.name_en} —{' '}
                            <span className="tabular">{formatMoney(selectedService.price, lang)}</span>
                          </div>
                        </div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep(1)}>
                          {isRtl ? 'تغيير' : 'Change'}
                        </button>
                      </div>
                    )}

                    {/* 14-Day Visual Horizontal Strip */}
                    <div>
                      <div style={{ fontSize: '0.94rem', fontWeight: 800, marginBottom: 10 }}>
                        {isRtl ? 'اختاري اليوم المناسب:' : 'Select a day:'}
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
                              <span style={{ fontSize: '0.72rem', opacity: isActive ? 0.9 : 0.75, fontWeight: 700 }}>
                                {isClosed ? (isRtl ? 'إجازة' : 'Off') : month}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Visual Time Slot Grid */}
                    <div>
                      <div style={{ fontSize: '0.94rem', fontWeight: 800, marginBottom: 10 }}>
                        {isRtl ? `المواعيد المتاحة ليوم ${formatDayNice(date)}:` : `Available times for ${formatDayNice(date)}:`}
                      </div>
                      {isSelectedDayClosed ? (
                        <div style={{ padding: 16, borderRadius: 12, background: 'var(--amber-soft)', color: 'var(--amber)', fontWeight: 700, textAlign: 'center' }}>
                          {isRtl ? 'العيادة إجازة في هذا اليوم — اختاري يوماً آخر بالأعلى' : 'Clinic is closed on this day — please pick another day above'}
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
                      <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1, minHeight: 50, fontSize: '1rem' }}
                        disabled={!time || isSelectedDayClosed}
                        onClick={() => setStep(3)}
                      >
                        {isRtl ? 'التالي: إدخال بياناتك ←' : 'Continue to Details →'}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: Summary + Simple 2-Field Form */}
                {step === 3 && (
                  <form className="form-grid" onSubmit={handleSubmit}>
                    <div
                      style={{
                        background: '#FDF4F7',
                        border: '1px solid #F4C9D6',
                        borderRadius: 12,
                        padding: '14px 16px',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#4A182B', fontSize: '1rem' }}>
                          {selectedService ? (isRtl ? selectedService.name_ar : selectedService.name_en) : ''}
                        </strong>
                        <strong className="tabular" style={{ color: '#4A182B' }}>
                          {selectedService ? formatMoney(selectedService.price, lang) : ''}
                        </strong>
                      </div>
                      <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                        {formatDayNice(date)} • <span className="tabular">{formatHour12(time, lang)}</span> •{' '}
                        {isRtl ? 'د. جومانه' : 'Dr. Jomana'}
                      </div>
                    </div>

                    <div>
                      <label className="form-label">{isRtl ? 'الاسم بالكامل' : 'Full Name'}</label>
                      <input
                        className="input"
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
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                      />
                    </div>

                    <div>
                      <label className="form-label">{isRtl ? 'ملاحظة للعيادة (اختياري)' : 'Note for Clinic (Optional)'}</label>
                      <input
                        className="input"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={isRtl ? 'أي استفسار أو ملاحظة قبل الجلسة...' : 'Any notes before your visit...'}
                      />
                    </div>

                    {error && <div style={{ color: 'var(--rose)', fontSize: '0.86rem', fontWeight: 800 }}>{error}</div>}

                    <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setStep(2)}>
                        {isRtl ? 'رجوع' : 'Back'}
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ flex: 1, minHeight: 52, fontSize: '1.02rem' }}
                        disabled={submitting}
                      >
                        {submitting ? t.processing : isRtl ? 'تأكيد الحجز الآن' : 'Confirm Booking Now'}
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
