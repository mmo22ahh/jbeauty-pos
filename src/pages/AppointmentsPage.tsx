import { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  MessageCircle,
  CalendarPlus,
  CheckCircle2,
  ShoppingBag,
  XCircle,
  Trash2,
  Globe,
  Building2,
} from 'lucide-react';
import { Appointment, CatalogItem, Client, Lang, StaffMember } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface AppointmentsPageProps {
  lang: Lang;
  catalog: CatalogItem[];
  staff: StaffMember[];
  clients: Client[];
  onRefreshBootstrap: () => Promise<void>;
  onSendToPos: (appointment: Appointment) => void;
}

export function AppointmentsPage({
  lang,
  catalog,
  staff,
  clients,
  onRefreshBootstrap,
  onSendToPos,
}: AppointmentsPageProps) {
  const t = translations[lang];
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled'>('all');
  const [copied, setCopied] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  // Manual booking form
  const today = new Date().toISOString().slice(0, 10);
  const [clientId, setClientId] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('16:00');
  const [notes, setNotes] = useState('');

  const bookingUrl = `${window.location.origin}/book`;

  const load = async (status = filter) => {
    setAppointments(await api.getAppointments(status));
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  const copyBookingLink = async () => {
    await navigator.clipboard.writeText(bookingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareOnWhatsApp = () => {
    const msg =
      lang === 'ar'
        ? `احجزي جلستك أونلاين في عيادة jBeauty بكل سهولة من اللينك ده:\n${bookingUrl}`
        : `Book your aesthetics session online at jBeauty Clinic using this link:\n${bookingUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const updateStatus = async (id: number, status: string) => {
    await api.updateAppointmentStatus(id, status);
    await load(filter);
    await onRefreshBootstrap();
  };

  const handleDeleteBooking = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذا الحجز؟' : 'Delete this booking?')) return;
    await api.deleteAppointment(id);
    await load(filter);
    await onRefreshBootstrap();
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !catalogId) return;
    await api.createAppointment({
      client_id: Number(clientId),
      catalog_id: Number(catalogId),
      staff_id: staffId ? Number(staffId) : null,
      appointment_date: date,
      appointment_time: time,
      notes,
    });
    setShowAdd(false);
    setNotes('');
    await load(filter);
    await onRefreshBootstrap();
  };

  const statusBadge = (status: Appointment['status']) => {
    if (status === 'pending') return <span className="badge badge-partial">{t.statusPending}</span>;
    if (status === 'confirmed') return <span className="badge badge-paid">{t.statusConfirmed}</span>;
    if (status === 'completed') return <span className="badge badge-paid">{t.statusCompleted}</span>;
    return <span className="badge badge-unpaid">{t.statusCancelled}</span>;
  };

  const bookableCatalog = catalog.filter((c) => c.type !== 'product');

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.appointmentsTitle}</h2>
          <p>{t.appointmentsSub}</p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            setClientId(clients[0] ? String(clients[0].id) : '');
            setCatalogId(bookableCatalog[0] ? String(bookableCatalog[0].id) : '');
            setStaffId(staff[0] ? String(staff[0].id) : '');
            setShowAdd(true);
          }}
        >
          <CalendarPlus size={16} />
          {t.addBooking}
        </button>
      </div>

      {/* Shareable Booking Link Card */}
      <div
        className="card"
        style={{
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Globe size={15} />
            {t.bookingLinkTitle}
          </div>
          <div
            className="tabular"
            style={{
              fontSize: '0.96rem',
              fontWeight: 800,
              marginTop: 4,
              direction: 'ltr',
              textAlign: 'start',
            }}
          >
            {bookingUrl}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-sm" onClick={copyBookingLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? t.copied : t.copyLink}
          </button>
          <a
            href="/book"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            {t.previewBooking}
          </a>
          <button className="btn btn-emerald btn-sm" onClick={shareOnWhatsApp}>
            <MessageCircle size={14} />
            {t.shareLinkWa}
          </button>
        </div>
      </div>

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
            <button
              key={key}
              className={`pill ${filter === key ? 'active' : ''}`}
              onClick={() => setFilter(key)}
            >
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
                <th>{t.specialist}</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((appt) => (
                <tr key={appt.id}>
                  <td>
                    <div className="tabular" style={{ fontWeight: 800 }}>
                      {appt.booking_code}
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: appt.source === 'online' ? '#6941c6' : 'var(--text-muted)',
                      }}
                    >
                      {appt.source === 'online' ? <Globe size={11} /> : <Building2 size={11} />}
                      {appt.source === 'online' ? t.sourceOnline : t.sourceClinic}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{appt.client_name}</div>
                    <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {appt.client_phone}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>
                      {lang === 'ar' ? appt.service_name_ar : appt.service_name_en}
                    </div>
                    <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 700 }}>
                      {formatMoney(appt.price, lang)}
                    </div>
                    {appt.notes && (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{appt.notes}</div>
                    )}
                  </td>
                  <td className="tabular" style={{ fontWeight: 700 }}>
                    <div>{appt.appointment_date}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{appt.appointment_time}</div>
                  </td>
                  <td>
                    {appt.staff_name_ar
                      ? lang === 'ar'
                        ? appt.staff_name_ar
                        : appt.staff_name_en
                      : t.anySpecialist}
                  </td>
                  <td>
                    {statusBadge(appt.status)}
                    {appt.invoice_no && (
                      <div className="tabular" style={{ fontSize: '0.72rem', color: 'var(--emerald)', marginTop: 3 }}>
                        {appt.invoice_no}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'end' }}>
                    <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {appt.status === 'pending' && (
                        <button
                          className="btn btn-emerald btn-sm"
                          onClick={() => updateStatus(appt.id, 'confirmed')}
                        >
                          <CheckCircle2 size={14} />
                          {t.confirmBooking}
                        </button>
                      )}
                      {(appt.status === 'pending' || appt.status === 'confirmed') && (
                        <>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => onSendToPos(appt)}
                          >
                            <ShoppingBag size={14} />
                            {t.sendToPos}
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            title={t.cancelBooking}
                            onClick={() => updateStatus(appt.id, 'cancelled')}
                          >
                            <XCircle size={14} />
                          </button>
                        </>
                      )}
                      <button
                        className="btn btn-secondary btn-sm"
                        title={t.delete}
                        onClick={() => handleDeleteBooking(appt.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Manual Booking Modal */}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>{t.addBooking}</h3>
            <form className="form-grid" onSubmit={handleManualAdd}>
              <div>
                <label className="form-label">{t.client}</label>
                <select className="select" required value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.phone}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.selectService}</label>
                <select className="select" required value={catalogId} onChange={(e) => setCatalogId(e.target.value)}>
                  {bookableCatalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'ar' ? c.name_ar : c.name_en} ({formatMoney(c.price, lang)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.specialist}</label>
                <select className="select" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                  <option value="">{t.anySpecialist}</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {lang === 'ar' ? s.name_ar : s.name_en}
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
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
    </div>
  );
}
