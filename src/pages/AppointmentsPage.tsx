import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  MessageCircle,
  CalendarPlus,
  CheckCircle2,
  ShoppingBag,
  XCircle,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Ticket,
} from 'lucide-react';
import { Appointment, CatalogItem, Client, ClinicSettings, Lang, StaffMember } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BookingCardModal } from '../components/BookingCardModal';
import { buildClientConfirmWhatsAppMsg, toIntlWhatsAppPhone } from '../utils/bookingMessages';

interface AppointmentsPageProps {
  lang: Lang;
  settings: ClinicSettings | null;
  catalog: CatalogItem[];
  staff: StaffMember[];
  clients: Client[];
  onRefreshBootstrap: () => Promise<void>;
  onSendToPos: (appointment: Appointment) => void;
}

export function AppointmentsPage({
  lang,
  settings,
  catalog,
  staff,
  clients,
  onRefreshBootstrap,
  onSendToPos,
}: AppointmentsPageProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const today = new Date().toISOString().slice(0, 10);

  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [calendarDate, setCalendarDate] = useState(today);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled'>('all');
  const [copied, setCopied] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Appointment | null>(null);
  const [cardTarget, setCardTarget] = useState<Appointment | null>(null);

  // Manual / Edit booking form
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [clientId, setClientId] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editClientPhone, setEditClientPhone] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('16:00');
  const [notes, setNotes] = useState('');

  const bookingUrl = `${window.location.origin}/book`;
  const bookableCatalog = catalog.filter((c) => c.type !== 'product');

  const formatTime12 = (t24: string) => {
    const [hStr, mStr = '00'] = (t24 || '12:00').split(':');
    const h = Number(hStr);
    const suffix = h >= 12 ? (isRtl ? 'م' : 'PM') : isRtl ? 'ص' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${mStr} ${suffix}`;
  };

  const load = async (status = 'all') => {
    setAppointments(await api.getAppointments(status));
  };

  useEffect(() => {
    load(viewMode === 'timeline' ? 'all' : filter);
  }, [filter, viewMode]);

  const hours = useMemo(() => {
    const start = Number(settings?.open_hour ?? 12);
    const end = Number(settings?.close_hour ?? 21);
    const list: string[] = [];
    for (let h = start; h <= end; h++) {
      list.push(`${String(h).padStart(2, '0')}:00`);
    }
    return list;
  }, [settings]);

  const dayAppointments = useMemo(
    () => appointments.filter((a) => a.appointment_date === calendarDate && a.status !== 'cancelled'),
    [appointments, calendarDate]
  );

  const shiftCalendarDay = (delta: number) => {
    const d = new Date(`${calendarDate}T12:00:00`);
    d.setDate(d.getDate() + delta);
    setCalendarDate(d.toISOString().slice(0, 10));
  };

  const copyBookingLink = async () => {
    await navigator.clipboard.writeText(bookingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareOnWhatsApp = () => {
    const msg = isRtl
      ? `احجزي جلستك أونلاين في عيادة ${settings?.clinic_name || 'jBeauty'} من اللينك ده:\n${bookingUrl}`
      : `Book your aesthetics session online at ${settings?.clinic_name || 'jBeauty'}:\n${bookingUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const confirmWhatsAppClient = (appt: Appointment) => {
    const intlPhone = toIntlWhatsAppPhone(appt.client_phone);
    const msg = buildClientConfirmWhatsAppMsg(appt, lang, settings);
    window.open(`https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const updateStatus = async (id: number, status: string) => {
    await api.updateAppointmentStatus(id, status);
    await load(viewMode === 'timeline' ? 'all' : filter);
    await onRefreshBootstrap();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await api.deleteAppointment(deleteTarget.id);
    setDeleteTarget(null);
    await load(viewMode === 'timeline' ? 'all' : filter);
    await onRefreshBootstrap();
  };

  const openNewAt = (targetDate: string, targetTime: string) => {
    setEditingAppt(null);
    setClientId(clients[0] ? String(clients[0].id) : '');
    setEditClientName('');
    setEditClientPhone('');
    setCatalogId(bookableCatalog[0] ? String(bookableCatalog[0].id) : '');
    setStaffId(staff[0] ? String(staff[0].id) : '');
    setDate(targetDate);
    setTime(targetTime);
    setNotes('');
    setShowAdd(true);
  };

  const openEditAppt = (appt: Appointment) => {
    setEditingAppt(appt);
    setEditClientName(appt.client_name);
    setEditClientPhone(appt.client_phone);
    setCatalogId(appt.catalog_id ? String(appt.catalog_id) : bookableCatalog[0] ? String(bookableCatalog[0].id) : '');
    setStaffId(appt.staff_id ? String(appt.staff_id) : staff[0] ? String(staff[0].id) : '');
    setDate(appt.appointment_date);
    setTime(appt.appointment_time);
    setNotes(appt.notes || '');
    setShowAdd(true);
  };

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingAppt) {
      await api.updateAppointment(editingAppt.id, {
        client_name: editClientName,
        client_phone: editClientPhone,
        catalog_id: catalogId ? Number(catalogId) : null,
        staff_id: staffId ? Number(staffId) : null,
        appointment_date: date,
        appointment_time: time,
        notes,
      });
    } else {
      if (!catalogId) return;
      await api.createAppointment({
        client_id: clientId ? Number(clientId) : null,
        client_name: editClientName,
        client_phone: editClientPhone,
        catalog_id: Number(catalogId),
        staff_id: staffId ? Number(staffId) : null,
        appointment_date: date,
        appointment_time: time,
        notes,
      });
    }
    setEditingAppt(null);
    setShowAdd(false);
    setNotes('');
    await load(viewMode === 'timeline' ? 'all' : filter);
    await onRefreshBootstrap();
  };

  const statusBadge = (status: Appointment['status']) => {
    if (status === 'pending') return <span className="badge badge-partial">{t.statusPending}</span>;
    if (status === 'confirmed') return <span className="badge badge-paid">{t.statusConfirmed}</span>;
    if (status === 'completed') return <span className="badge badge-paid">{t.statusCompleted}</span>;
    return <span className="badge badge-unpaid">{t.statusCancelled}</span>;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.appointmentsTitle}</h2>
        </div>
        <button className="btn btn-primary" onClick={() => openNewAt(calendarDate, '16:00')}>
          <CalendarPlus size={15} />
          {t.addBooking}
        </button>
      </div>

      {/* Shareable Online Booking Link Strip */}
      <div
        className="card"
        style={{
          marginBottom: 16,
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            {t.bookingLinkTitle}
          </div>
          <div className="tabular" style={{ fontSize: '0.9rem', fontWeight: 700, direction: 'ltr', textAlign: 'start', color: 'var(--accent)' }}>
            {bookingUrl}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-sm" onClick={copyBookingLink}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? t.copied : t.copyLink}
          </button>
          <a href="/book" target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
            <ExternalLink size={13} />
            {t.previewBooking}
          </a>
          <button className="btn btn-secondary btn-sm" onClick={shareOnWhatsApp}>
            <MessageCircle size={13} />
            {t.shareLinkWa}
          </button>
        </div>
      </div>

      {/* View Switcher */}
      <div className="subtabs">
        <button className={`subtab ${viewMode === 'timeline' ? 'active' : ''}`} onClick={() => setViewMode('timeline')}>
          {isRtl ? 'جدول اليوم (الساعات)' : 'Daily Schedule'}
        </button>
        <button className={`subtab ${viewMode === 'list' ? 'active' : ''}`} onClick={() => setViewMode('list')}>
          {isRtl ? `كل الحجوزات (${appointments.length})` : `All Bookings (${appointments.length})`}
        </button>
      </div>

      {viewMode === 'timeline' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => shiftCalendarDay(-1)}>
                {isRtl ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
              </button>
              <input
                type="date"
                className="input tabular"
                style={{ width: 155, padding: '5px 9px' }}
                value={calendarDate}
                onChange={(e) => setCalendarDate(e.target.value)}
              />
              <button className="btn btn-secondary btn-sm" onClick={() => shiftCalendarDay(1)}>
                {isRtl ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setCalendarDate(today)}>
                {isRtl ? 'اليوم' : 'Today'}
              </button>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              {isRtl ? `حجوزات اليوم: ${dayAppointments.length}` : `Bookings: ${dayAppointments.length}`}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            {hours.map((slot) => {
              const slotHour = slot.slice(0, 2);
              const slotAppts = dayAppointments.filter((a) => (a.appointment_time || '').startsWith(slotHour));
              return (
                <div
                  key={slot}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '88px 1fr',
                    gap: 12,
                    alignItems: 'stretch',
                    borderBottom: '1px solid var(--border)',
                    paddingBottom: 8,
                  }}
                >
                  <div className="tabular" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', paddingTop: 8 }}>
                    {formatTime12(slot)}
                  </div>

                  {slotAppts.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => openNewAt(calendarDate, slot)}
                      style={{
                        border: '1px dashed var(--border-strong)',
                        borderRadius: 7,
                        background: 'transparent',
                        padding: '8px 12px',
                        textAlign: 'start',
                        fontSize: '0.8rem',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {isRtl ? '+ متاح — اضغط للحجز في هذا المعاد' : '+ Available — click to book'}
                    </button>
                  ) : (
                    <div style={{ display: 'grid', gap: 6 }}>
                      {slotAppts.map((appt) => (
                        <div
                          key={appt.id}
                          style={{
                            border: '1px solid var(--border-strong)',
                            borderInlineStart: `4px solid ${
                              appt.status === 'pending'
                                ? '#d97706'
                                : appt.status === 'completed'
                                ? '#166534'
                                : '#4A182B'
                            }`,
                            borderRadius: 7,
                            background: appt.status === 'pending' ? 'var(--amber-soft)' : 'var(--peony-soft)',
                            padding: '9px 12px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{appt.client_name}</strong>
                              <span className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {appt.client_phone}
                              </span>
                              {statusBadge(appt.status)}
                              <span className="tabular" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                {appt.booking_code}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--accent)', fontWeight: 700, marginTop: 2 }}>
                              {isRtl ? appt.service_name_ar : appt.service_name_en} — {formatMoney(appt.price, lang)}
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {appt.status === 'pending' && (
                              <button className="btn btn-emerald btn-sm" onClick={() => updateStatus(appt.id, 'confirmed')}>
                                <CheckCircle2 size={13} />
                                {t.confirmBooking}
                              </button>
                            )}
                            {(appt.status === 'pending' || appt.status === 'confirmed') && (
                              <button className="btn btn-primary btn-sm" onClick={() => onSendToPos(appt)}>
                                <ShoppingBag size={13} />
                                {t.sendToPos}
                              </button>
                            )}
                            <button className="btn btn-secondary btn-sm" title={isRtl ? 'كارت حجز VIP' : 'VIP Card'} onClick={() => setCardTarget(appt)}>
                              <Ticket size={13} />
                            </button>
                            <button className="btn btn-secondary btn-sm" title={isRtl ? 'واتساب' : 'WhatsApp'} onClick={() => confirmWhatsAppClient(appt)}>
                              <MessageCircle size={13} />
                            </button>
                            <button className="btn btn-secondary btn-sm" title={t.edit} onClick={() => openEditAppt(appt)}>
                              <Pencil size={13} />
                            </button>
                            <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => setDeleteTarget(appt)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="pills" style={{ marginBottom: 14 }}>
            {(
              [
                ['all', t.all],
                ['pending', t.statusPending],
                ['confirmed', t.statusConfirmed],
                ['completed', t.statusCompleted],
                ['cancelled', t.statusCancelled],
              ] as const
            ).map(([key, label]) => (
              <button key={key} className={`pill ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.bookingCode}</th>
                  <th>{t.client}</th>
                  <th>{t.item}</th>
                  <th>{t.bookingDate}</th>
                  <th>{isRtl ? 'الحالة' : 'Status'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {appointments.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                      {isRtl ? 'لا توجد حجوزات حالياً.' : 'No bookings found.'}
                    </td>
                  </tr>
                ) : (
                  appointments.map((appt) => (
                    <tr key={appt.id}>
                      <td>
                        <div className="tabular" style={{ fontWeight: 700 }}>{appt.booking_code}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {appt.source === 'online' ? t.sourceOnline : t.sourceClinic}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{appt.client_name}</div>
                        <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{appt.client_phone}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{isRtl ? appt.service_name_ar : appt.service_name_en}</div>
                        <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 700 }}>
                          {formatMoney(appt.price, lang)}
                        </div>
                      </td>
                      <td className="tabular" style={{ fontWeight: 700 }}>
                        <div>{appt.appointment_date}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{formatTime12(appt.appointment_time)}</div>
                      </td>
                      <td>
                        {statusBadge(appt.status)}
                        {appt.invoice_no && (
                          <div className="tabular" style={{ fontSize: '0.72rem', color: 'var(--emerald)', marginTop: 2 }}>
                            {appt.invoice_no}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'end' }}>
                        <div style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {appt.status === 'pending' && (
                            <button className="btn btn-emerald btn-sm" onClick={() => updateStatus(appt.id, 'confirmed')}>
                              <CheckCircle2 size={13} />
                            </button>
                          )}
                          {(appt.status === 'pending' || appt.status === 'confirmed') && (
                            <>
                              <button className="btn btn-primary btn-sm" onClick={() => onSendToPos(appt)}>
                                <ShoppingBag size={13} />
                                {t.sendToPos}
                              </button>
                              <button className="btn btn-secondary btn-sm" title={t.cancelBooking} onClick={() => updateStatus(appt.id, 'cancelled')}>
                                <XCircle size={13} />
                              </button>
                            </>
                          )}
                          <button className="btn btn-secondary btn-sm" title={isRtl ? 'كارت حجز VIP' : 'VIP Card'} onClick={() => setCardTarget(appt)}>
                            <Ticket size={13} />
                          </button>
                          <button className="btn btn-secondary btn-sm" title={isRtl ? 'واتساب' : 'WhatsApp'} onClick={() => confirmWhatsAppClient(appt)}>
                            <MessageCircle size={13} />
                          </button>
                          <button className="btn btn-secondary btn-sm" title={t.edit} onClick={() => openEditAppt(appt)}>
                            <Pencil size={13} />
                          </button>
                          <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => setDeleteTarget(appt)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Booking Modal */}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {editingAppt ? (isRtl ? 'تعديل / تأجيل الحجز' : 'Edit / Reschedule') : t.addBooking}
            </h3>
            <form className="form-grid" onSubmit={handleSaveBooking}>
              {!editingAppt && clients.length > 0 && (
                <div>
                  <label className="form-label">{t.client}</label>
                  <select className="select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                    <option value="">{isRtl ? 'عميل جديد (اكتب بياناته تحت)' : 'New client (type below)'}</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.phone}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {(editingAppt || !clientId) && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="form-label">{t.clientName}</label>
                    <input className="input" required value={editClientName} onChange={(e) => setEditClientName(e.target.value)} />
                  </div>
                  <div>
                    <label className="form-label">{t.phone}</label>
                    <input className="input tabular" required value={editClientPhone} onChange={(e) => setEditClientPhone(e.target.value)} />
                  </div>
                </div>
              )}
              <div>
                <label className="form-label">{t.selectService}</label>
                <select className="select" required value={catalogId} onChange={(e) => setCatalogId(e.target.value)}>
                  {bookableCatalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isRtl ? c.name_ar : c.name_en} ({formatMoney(c.price, lang)})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.bookingDate}</label>
                  <input type="date" className="input tabular" required value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.bookingTime}</label>
                  <input type="time" className="input tabular" required value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="form-label">{t.generalNotes}</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>
                  {t.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        lang={lang}
        title={isRtl ? 'حذف الحجز' : 'Delete Booking'}
        message={
          isRtl
            ? `هل تريد حذف حجز ${deleteTarget?.client_name || ''} (${deleteTarget?.booking_code || ''})؟`
            : `Delete booking ${deleteTarget?.booking_code || ''}?`
        }
        confirmLabel={t.delete}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <BookingCardModal
        appointment={cardTarget}
        lang={lang}
        settings={settings}
        onClose={() => setCardTarget(null)}
      />
    </div>
  );
}
