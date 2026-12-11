import { useEffect, useRef, useState } from 'react';
import { Settings, PlusCircle, Pencil, Trash2, Download, Upload, CheckCircle2, Image as ImageIcon, ExternalLink, Copy } from 'lucide-react';
import { CatalogItem, ClinicSettings, InventoryItem, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

function compressHeroImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const maxW = 1280;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface SettingsCatalogPageProps {
  lang: Lang;
  settings: ClinicSettings | null;
  storageMode: 'turso' | 'local' | 'ephemeral';
  catalog: CatalogItem[];
  onRefreshBootstrap: () => Promise<void>;
}

export function SettingsCatalogPage({
  lang,
  settings,
  catalog,
  onRefreshBootstrap,
}: SettingsCatalogPageProps) {
  const t = translations[lang];
  const [tab, setTab] = useState<'catalog' | 'profile' | 'booking'>('catalog');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [savedMsg, setSavedMsg] = useState('');
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const heroUploadRef = useRef<HTMLInputElement>(null);

  // Clinic profile form
  const [form, setForm] = useState<ClinicSettings>(
    settings || {
      clinic_name: 'jBeauty',
      tagline_ar: 'عيادة التجميل اللا جراحي والعناية بالبشرة',
      tagline_en: 'Non-Surgical Aesthetics & Skincare Clinic',
      phone: '01000000000',
      address_ar: 'القاهرة - مدينة نصر',
      address_en: 'Nasr City, Cairo',
      receipt_footer_ar: 'شكراً لزيارتكم عيادة jBeauty للتجميل اللا جراحي',
      receipt_footer_en: 'Thank you for visiting jBeauty Aesthetics Clinic',
      tax_rate: 0,
      open_hour: 12,
      close_hour: 21,
      admin_pin: '1234',
      cashier_pin: '0000',
    }
  );

  useEffect(() => {
    if (settings) setForm(settings);
    api.getInventory().then(setInventory);
  }, [settings]);

  // Catalog Add/Edit Modal
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [cType, setCType] = useState<'service' | 'package' | 'product'>('service');
  const [catAr, setCatAr] = useState('العناية بالبشرة');
  const [catEn, setCatEn] = useState('Skin Rejuvenation');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [price, setPrice] = useState('1000');
  const [durationMin, setDurationMin] = useState('45');
  const [sessionsCount, setSessionsCount] = useState('1');
  const [invId, setInvId] = useState('');
  const [consumableQty, setConsumableQty] = useState('0');

  const openAddModal = () => {
    setEditingItem(null);
    setCType('service');
    setCatAr('العناية بالبشرة');
    setCatEn('Skin Rejuvenation');
    setNameAr('');
    setNameEn('');
    setPrice('1000');
    setDurationMin('45');
    setSessionsCount('1');
    setInvId('');
    setConsumableQty('0');
    setShowModal(true);
  };

  const openEditModal = (item: CatalogItem) => {
    setEditingItem(item);
    setCType(item.type);
    setCatAr(item.category_ar);
    setCatEn(item.category_en);
    setNameAr(item.name_ar);
    setNameEn(item.name_en);
    setPrice(String(item.price));
    setDurationMin(String(item.duration_min || 45));
    setSessionsCount(String(item.sessions_count || 1));
    setInvId(item.inventory_item_id ? String(item.inventory_item_id) : '');
    setConsumableQty(String(item.consumable_qty || 0));
    setShowModal(true);
  };

  const handleSaveCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      type: cType,
      category_ar: catAr,
      category_en: catEn,
      name_ar: nameAr,
      name_en: nameEn,
      price: Number(price),
      duration_min: Number(durationMin) || 45,
      sessions_count: cType === 'package' ? Math.max(1, Number(sessionsCount)) : 1,
      inventory_item_id: invId ? Number(invId) : null,
      consumable_qty: invId ? Math.max(0, Number(consumableQty) || 1) : 0,
    };

    if (editingItem) {
      await api.updateCatalogItem(editingItem.id, payload);
    } else {
      await api.createCatalogItem(payload);
    }
    setShowModal(false);
    await onRefreshBootstrap();
  };

  const handleDeleteCatalog = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذا البند من الكتالوج؟' : 'Remove this item from catalog?')) {
      return;
    }
    await api.deleteCatalogItem(id);
    await onRefreshBootstrap();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.updateSettings(form);
    await onRefreshBootstrap();
    setSavedMsg(t.savedSuccess);
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const handleHeroFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressHeroImage(file);
      setForm((prev) => ({ ...prev, booking_hero_image: dataUrl, booking_show_hero: 1 }));
    } finally {
      e.target.value = '';
    }
  };

  const bookingUrl = `${window.location.origin}/book`;

  const copyBookingUrl = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setSavedMsg(lang === 'ar' ? 'تم نسخ رابط صفحة الحجز' : 'Booking link copied');
      setTimeout(() => setSavedMsg(''), 2200);
    } catch {
      // ignore
    }
  };

  const handleDownloadBackup = async () => {
    const data = await api.getBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jBeauty-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await api.restoreBackup(parsed);
      await onRefreshBootstrap();
      setSavedMsg(lang === 'ar' ? 'تم استعادة النسخة الاحتياطية بنجاح!' : 'Backup restored successfully!');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch {
      setSavedMsg(lang === 'ar' ? 'ملف النسخة الاحتياطية غير صالح.' : 'Invalid backup file.');
      setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      e.target.value = '';
    }
  };

  const handleResetAll = async () => {
    const ok = window.confirm(
      lang === 'ar'
        ? 'هل أنت متأكد؟ سيتم مسح كل العملاء والفواتير والحجوزات والمصروفات مع الإبقاء على الخدمات والمخزون ود. جومانه.'
        : 'Are you sure? This deletes all clients, invoices, bookings, and expenses while keeping services, inventory, and staff.'
    );
    if (!ok) return;
    await api.resetTransactions();
    await onRefreshBootstrap();
    setSavedMsg(lang === 'ar' ? 'تم تصفير بيانات التجربة بنجاح!' : 'Test data cleared!');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.settingsTitle}</h2>
          <p>{t.settingsSub}</p>
        </div>
        {tab === 'catalog' && (
          <button className="btn btn-primary" onClick={openAddModal}>
            <PlusCircle size={16} />
            {t.addCatalogItem}
          </button>
        )}
      </div>

      <div className="pills" style={{ marginBottom: 16 }}>
        <button className={`pill ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
          {t.catalogManagerTab}
        </button>
        <button className={`pill ${tab === 'booking' ? 'active' : ''}`} onClick={() => setTab('booking')}>
          {lang === 'ar' ? 'تعديل صفحة الحجز الأونلاين' : 'Edit Online Booking Page'}
        </button>
        <button className={`pill ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
          {t.clinicProfileTab}
        </button>
      </div>

      {tab === 'booking' ? (
        <div className="card" style={{ maxWidth: 760 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>
                {lang === 'ar' ? 'تخصيص صفحة الحجز الأونلاين' : 'Customize Online Booking Page'}
              </h3>
              <div className="tabular" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2, direction: 'ltr', textAlign: 'start' }}>
                {bookingUrl}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyBookingUrl}>
                <Copy size={14} />
                {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
              </button>
              <a href="/book" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                <ExternalLink size={14} />
                {lang === 'ar' ? 'معاينة الصفحة' : 'Preview'}
              </a>
            </div>
          </div>

          <form className="form-grid" onSubmit={handleSaveSettings}>
            {/* Hero Image Live Preview + Upload */}
            <div style={{ background: 'var(--surface-soft)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.88rem', fontWeight: 800 }}>
                  {lang === 'ar' ? 'صورة غلاف العيادة في صفحة الحجز' : 'Clinic Hero Photo'}
                </span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.booking_show_hero !== 0}
                    onChange={(e) => setForm({ ...form, booking_show_hero: e.target.checked ? 1 : 0 })}
                    style={{ width: 16, height: 16, accentColor: '#4A182B' }}
                  />
                  {lang === 'ar' ? 'إظهار صورة الغلاف' : 'Show Hero Photo'}
                </label>
              </div>

              {form.booking_show_hero !== 0 && (
                <div style={{ borderRadius: 10, overflow: 'hidden', height: 165, border: '1px solid var(--border)', background: '#ede6e0' }}>
                  <img
                    src={form.booking_hero_image || '/clinic-hero.jpg'}
                    alt="Clinic hero"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => heroUploadRef.current?.click()}>
                  <ImageIcon size={15} />
                  {lang === 'ar' ? 'ارفع صورة من جهازك' : 'Upload Photo'}
                </button>
                {form.booking_hero_image && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setForm({ ...form, booking_hero_image: '' })}
                  >
                    {lang === 'ar' ? 'استعادة الصورة الافتراضية' : 'Reset Default Photo'}
                  </button>
                )}
                <input
                  ref={heroUploadRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleHeroFile}
                />
              </div>
            </div>

            {/* Clean Booking Toggles */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={form.booking_enabled !== 0}
                  onChange={(e) => setForm({ ...form, booking_enabled: e.target.checked ? 1 : 0 })}
                  style={{ width: 17, height: 17, accentColor: '#4A182B' }}
                />
                <span>{lang === 'ar' ? 'تفعيل استقبال الحجوزات أونلاين' : 'Accept Online Bookings'}</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={form.booking_show_prices !== 0}
                  onChange={(e) => setForm({ ...form, booking_show_prices: e.target.checked ? 1 : 0 })}
                  style={{ width: 17, height: 17, accentColor: '#4A182B' }}
                />
                <span>{lang === 'ar' ? 'إظهار الأسعار للعميلات في صفحة الحجز' : 'Show Prices on Booking Page'}</span>
              </label>
            </div>

            {/* Editable Texts */}
            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'اسم العيادة (في أعلى الصفحة)' : 'Clinic Name'}</label>
                <input className="input" value={form.clinic_name} onChange={(e) => setForm({ ...form, clinic_name: e.target.value })} required />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'رقم واتساب العيادة' : 'Clinic WhatsApp Phone'}</label>
                <input className="input tabular" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'العنوان الفرعي تحت الاسم (عربي)' : 'Subtitle (Arabic)'}</label>
                <input className="input" value={form.tagline_ar} onChange={(e) => setForm({ ...form, tagline_ar: e.target.value })} />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'العنوان في صفحة الحجز' : 'Clinic Address'}</label>
                <input className="input" value={form.address_ar} onChange={(e) => setForm({ ...form, address_ar: e.target.value })} />
              </div>
            </div>

            <div>
              <label className="form-label">{lang === 'ar' ? 'رسالة أو تنبيه فوق الجلسات (اختياري — مثلاً: الحضور قبل الموعد بـ 10 دقائق)' : 'Notice Banner (Optional)'}</label>
              <input
                className="input"
                value={form.booking_notice_ar || ''}
                onChange={(e) => setForm({ ...form, booking_notice_ar: e.target.value })}
                placeholder={lang === 'ar' ? 'اتركها فارغة لو مش عايز رسالة تنبيه...' : 'Leave blank for no notice...'}
              />
            </div>

            <div>
              <label className="form-label">{lang === 'ar' ? 'رسالة تظهر للعميلة بعد تأكيد الحجز (اختياري)' : 'Post-Booking Confirmation Message (Optional)'}</label>
              <input
                className="input"
                value={form.booking_confirm_msg_ar || ''}
                onChange={(e) => setForm({ ...form, booking_confirm_msg_ar: e.target.value })}
                placeholder={lang === 'ar' ? 'مثلاً: سيتم التواصل معكِ لتأكيد الموعد قبل الجلسة بيوم...' : 'e.g. We will confirm via WhatsApp...'}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}>
              <button type="submit" className="btn btn-primary">
                <Settings size={16} />
                {lang === 'ar' ? 'حفظ تعديلات صفحة الحجز' : 'Save Booking Page Changes'}
              </button>
              {savedMsg && (
                <span style={{ color: 'var(--emerald)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.88rem' }}>
                  <CheckCircle2 size={16} />
                  {savedMsg}
                </span>
              )}
            </div>
          </form>
        </div>
      ) : tab === 'catalog' ? (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{lang === 'ar' ? 'النوع' : 'Type'}</th>
                  <th>{t.price}</th>
                  <th>{t.sessions}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {catalog.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{item.name_ar}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {item.name_en} • {lang === 'ar' ? item.category_ar : item.category_en}
                      </div>
                    </td>
                    <td>
                      <span className="catalog-tag">
                        {item.type === 'service' ? t.services : item.type === 'package' ? t.packages : t.products}
                      </span>
                    </td>
                    <td className="tabular" style={{ fontWeight: 800, color: 'var(--accent)' }}>
                      {formatMoney(item.price, lang)}
                    </td>
                    <td className="tabular">{item.sessions_count}</td>
                    <td style={{ textAlign: 'end' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => openEditModal(item)}>
                          <Pencil size={14} />
                          {t.edit}
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteCatalog(item.id)}>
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
      ) : (
        <div className="card" style={{ maxWidth: 760 }}>
          <div
            style={{
              marginBottom: 16,
              padding: '10px 13px',
              borderRadius: 7,
              fontSize: '0.82rem',
              fontWeight: 700,
              background: 'var(--emerald-soft)',
              color: 'var(--emerald)',
            }}
          >
            {lang === 'ar'
              ? 'البيانات محفوظة ومتزامنة تلقائياً على كل الأجهزة.'
              : 'All clinic data is saved and synced automatically across devices.'}
          </div>
          <form className="form-grid" onSubmit={handleSaveSettings}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">{t.clinicNameLabel}</label>
                <input
                  className="input"
                  value={form.clinic_name}
                  onChange={(e) => setForm({ ...form, clinic_name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="form-label">{t.clinicPhoneLabel}</label>
                <input
                  className="input tabular"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">{lang === 'ar' ? 'وصف العيادة (عربي)' : 'Tagline (Arabic)'}</label>
                <input
                  className="input"
                  value={form.tagline_ar}
                  onChange={(e) => setForm({ ...form, tagline_ar: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'وصف العيادة (إنجليزي)' : 'Tagline (English)'}</label>
                <input
                  className="input"
                  value={form.tagline_en}
                  onChange={(e) => setForm({ ...form, tagline_en: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">{t.addressAr}</label>
                <input
                  className="input"
                  value={form.address_ar}
                  onChange={(e) => setForm({ ...form, address_ar: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{t.addressEn}</label>
                <input
                  className="input"
                  value={form.address_en}
                  onChange={(e) => setForm({ ...form, address_en: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">{t.footerAr}</label>
                <input
                  className="input"
                  value={form.receipt_footer_ar}
                  onChange={(e) => setForm({ ...form, receipt_footer_ar: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{t.footerEn}</label>
                <input
                  className="input"
                  value={form.receipt_footer_en}
                  onChange={(e) => setForm({ ...form, receipt_footer_en: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <div>
                <label className="form-label">{t.taxRateLabel}</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  className="input tabular"
                  value={form.tax_rate}
                  onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="form-label">{t.openHourLabel}</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  className="input tabular"
                  value={form.open_hour}
                  onChange={(e) => setForm({ ...form, open_hour: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="form-label">{t.closeHourLabel}</label>
                <input
                  type="number"
                  min={1}
                  max={23}
                  className="input tabular"
                  value={form.close_hour}
                  onChange={(e) => setForm({ ...form, close_hour: Number(e.target.value) })}
                />
              </div>
            </div>

            <div>
              <label className="form-label">{lang === 'ar' ? 'أيام الإجازة الأسبوعية (تُغلق تلقائياً في الحجز الأونلاين)' : 'Weekly Closed Days'}</label>
              <div className="pills">
                {[
                  [6, lang === 'ar' ? 'السبت' : 'Sat'],
                  [0, lang === 'ar' ? 'الأحد' : 'Sun'],
                  [1, lang === 'ar' ? 'الاثنين' : 'Mon'],
                  [2, lang === 'ar' ? 'الثلاثاء' : 'Tue'],
                  [3, lang === 'ar' ? 'الأربعاء' : 'Wed'],
                  [4, lang === 'ar' ? 'الخميس' : 'Thu'],
                  [5, lang === 'ar' ? 'الجمعة' : 'Fri'],
                ].map(([dayIdx, label]) => {
                  const current = String(form.closed_days ?? '5')
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean);
                  const isClosed = current.includes(String(dayIdx));
                  const toggleDay = () => {
                    const next = isClosed
                      ? current.filter((d) => d !== String(dayIdx))
                      : [...current, String(dayIdx)];
                    setForm({ ...form, closed_days: next.join(',') });
                  };
                  return (
                    <button
                      key={String(dayIdx)}
                      type="button"
                      className={`pill ${isClosed ? 'active' : ''}`}
                      onClick={toggleDay}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
              <div>
                <label className="form-label">{t.adminPinLabel}</label>
                <input
                  className="input tabular"
                  value={form.admin_pin}
                  onChange={(e) => setForm({ ...form, admin_pin: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="form-label">{t.cashierPinLabel}</label>
                <input
                  className="input tabular"
                  value={form.cashier_pin}
                  onChange={(e) => setForm({ ...form, cashier_pin: e.target.value })}
                  required
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button type="submit" className="btn btn-primary">
                  <Settings size={16} />
                  {t.save}
                </button>
                {savedMsg && (
                  <span style={{ color: 'var(--emerald)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.88rem' }}>
                    <CheckCircle2 size={16} />
                    {savedMsg}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadBackup}>
                  <Download size={14} />
                  {lang === 'ar' ? 'تحميل نسخة احتياطية' : 'Download Backup'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => restoreInputRef.current?.click()}>
                  <Upload size={14} />
                  {lang === 'ar' ? 'استعادة نسخة احتياطية' : 'Restore Backup'}
                </button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={handleRestoreFile}
                />
                <button type="button" className="btn btn-danger btn-sm" onClick={handleResetAll}>
                  <Trash2 size={14} />
                  {lang === 'ar' ? 'تصفير بيانات التجربة' : 'Reset Test Data'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Catalog Item Modal */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {editingItem ? t.edit : t.addCatalogItem}
            </h3>
            <form className="form-grid" onSubmit={handleSaveCatalog}>
              <div>
                <label className="form-label">{lang === 'ar' ? 'النوع' : 'Type'}</label>
                <select className="select" value={cType} onChange={(e) => setCType(e.target.value as any)}>
                  <option value="service">{t.services}</option>
                  <option value="package">{t.packages}</option>
                  <option value="product">{t.products}</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.nameAr}</label>
                  <input className="input" required value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.nameEn}</label>
                  <input className="input" required value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">القسم (عربي)</label>
                  <input className="input" required value={catAr} onChange={(e) => setCatAr(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Category (EN)</label>
                  <input className="input" required value={catEn} onChange={(e) => setCatEn(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.price} ({t.currency})</label>
                  <input type="number" min={0} className="input tabular" required value={price} onChange={(e) => setPrice(e.target.value)} />
                </div>
                {cType === 'package' ? (
                  <div>
                    <label className="form-label">{t.sessions}</label>
                    <input type="number" min={1} className="input tabular" value={sessionsCount} onChange={(e) => setSessionsCount(e.target.value)} />
                  </div>
                ) : cType === 'service' ? (
                  <div>
                    <label className="form-label">{lang === 'ar' ? 'مدة الجلسة (دقيقة)' : 'Duration (min)'}</label>
                    <input type="number" min={10} step={5} className="input tabular" value={durationMin} onChange={(e) => setDurationMin(e.target.value)} />
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.consumables} / {t.retail}</label>
                  <select className="select" value={invId} onChange={(e) => setInvId(e.target.value)}>
                    <option value="">—</option>
                    {inventory.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {lang === 'ar' ? inv.name_ar : inv.name_en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">{t.qty}</label>
                  <input type="number" min={0} className="input tabular" value={consumableQty} onChange={(e) => setConsumableQty(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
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
