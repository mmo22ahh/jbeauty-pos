import { Appointment, ClinicSettings, Lang } from '../types';

export const CLINIC_MAPS_URL = 'https://maps.app.goo.gl/5vzHNPTjwWpT8PJ58?g_st=ic';

export function formatTime12Clean(t24: string, lang: Lang): string {
  const [hStr, mStr = '00'] = (t24 || '12:00').split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return t24 || '';
  const suffix = h >= 12 ? (lang === 'ar' ? 'م' : 'PM') : lang === 'ar' ? 'ص' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function formatLuxuryDate(dateStr: string, lang: Lang): string {
  if (!dateStr) return '';
  try {
    const dt = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(dt.getTime())) return dateStr;
    if (lang === 'ar') {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(dt);
    }
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export function toIntlWhatsAppPhone(phoneRaw?: string | null): string {
  const phone = String(phoneRaw || '').replace(/[^0-9]/g, '');
  if (!phone) return '';
  return phone.startsWith('0') ? `2${phone}` : phone;
}

export function cleanLuxuryServiceTitle(raw?: string | null): string {
  return String(raw || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildClientConfirmWhatsAppMsg(
  appt: Appointment,
  lang: Lang,
  settings: ClinicSettings | null
): string {
  const isRtl = lang === 'ar';
  const clinicName = settings?.clinic_name?.trim() || 'J BEAUTY';
  const svcRaw = (isRtl ? appt.service_name_ar : appt.service_name_en) || appt.service_name_ar || appt.service_name_en;
  const svc = cleanLuxuryServiceTitle(svcRaw) || svcRaw;
  const niceDate = formatLuxuryDate(appt.appointment_date, lang);
  const niceTime = formatTime12Clean(appt.appointment_time, lang);
  const addr = (isRtl ? settings?.address_ar : settings?.address_en)?.trim() || '';
  const clientName = (appt.client_name || '').trim() || (isRtl ? 'عميلتنا العزيزة' : 'Guest');

  if (isRtl) {
    const lines = [
      `*${clinicName} by Jumana*`,
      `_Skin & Aesthetic Studio_`,
      ``,
      `أهلاً بكِ أ/ *${clientName}*،`,
      `يسعدنا تأكيد موعدكِ الخاص لدينا:`,
      ``,
      `• *الجلسة:* ${svc}`,
      `• *الموعد:* ${niceDate} — ${niceTime}`,
      `• *مرجع الحجز:* \`${appt.booking_code}\``,
    ];
    if (addr) {
      lines.push(``, `*الموقع:* ${addr}`, CLINIC_MAPS_URL);
    } else {
      lines.push(``, `*الموقع:*`, CLINIC_MAPS_URL);
    }
    lines.push(
      ``,
      `_لضمان راحتكِ الكاملة، يُرجى الحضور قبل الموعد بـ 10 دقائق. في حال رغبتكِ في تعديل الموعد، يُسعدنا إبلاغنا مسبقاً._`,
      ``,
      `ننتظركِ بكل ترحاب 🤍`
    );
    return lines.join('\n');
  }

  const lines = [
    `*${clinicName} by Jumana*`,
    `_Skin & Aesthetic Studio_`,
    ``,
    `Dear *${clientName}*,`,
    `We are delighted to confirm your private appointment:`,
    ``,
    `• *Treatment:* ${svc}`,
    `• *Date & Time:* ${niceDate} — ${niceTime}`,
    `• *Reference:* \`${appt.booking_code}\``,
  ];
  if (addr) {
    lines.push(``, `*Location:* ${addr}`, CLINIC_MAPS_URL);
  }
  lines.push(
    ``,
    `_Kindly arrive 10 minutes prior to your session. Should you need to reschedule, please let us know in advance._`,
    ``,
    `We look forward to welcoming you 🤍`
  );
  return lines.join('\n');
}

export function buildBookingSelfConfirmMsg(
  params: {
    clientName: string;
    serviceName: string;
    dateStr: string;
    timeStr: string;
    bookingCode: string;
  },
  lang: Lang,
  clinicName = 'J BEAUTY'
): string {
  const isRtl = lang === 'ar';
  const cleanSvc = cleanLuxuryServiceTitle(params.serviceName) || params.serviceName;
  const niceDate = formatLuxuryDate(params.dateStr, lang);
  const niceTime = formatTime12Clean(params.timeStr, lang);

  if (isRtl) {
    return [
      `*${clinicName} by Jumana*`,
      ``,
      `أهلاً، تم تسجيل طلبي لحجز موعد:`,
      `• *الاسم:* ${params.clientName}`,
      `• *الجلسة:* ${cleanSvc}`,
      `• *الموعد:* ${niceDate} — ${niceTime}`,
      `• *مرجع الحجز:* \`${params.bookingCode}\``,
      ``,
      `برجاء تأكيد الموعد 🤍`,
    ].join('\n');
  }

  return [
    `*${clinicName} by Jumana*`,
    ``,
    `Hello, I have booked an appointment:`,
    `• *Name:* ${params.clientName}`,
    `• *Treatment:* ${cleanSvc}`,
    `• *Date & Time:* ${niceDate} — ${niceTime}`,
    `• *Reference:* \`${params.bookingCode}\``,
    ``,
    `Please confirm my appointment 🤍`,
  ].join('\n');
}
