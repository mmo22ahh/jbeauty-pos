import { useEffect, useRef, useState } from 'react';
import { Settings, PlusCircle, Pencil, Trash2, Download, Upload, CheckCircle2, ExternalLink, Copy, Clock } from 'lucide-react';
import { CatalogItem, ClinicSettings, InventoryItem, Lang } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

function formatHourOption(h: number, lang: Lang): string {
  if (h === 24 || h === 0) return lang === 'ar' ? '12:00 منتصف الليل' : '12:00 AM';
  const suffix = h >= 12 ? (lang === 'ar' ? 'مساءً' : 'PM') : lang === 'ar' ? 'صباحاً' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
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
  const [tab, setTab] = useState<'catalog' | 'booking' | 'promo' | 'profile'>('catalog');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [savedMsg, setSavedMsg] = useState('');
  const restoreInputRef = useRef<HTMLInputElement>(null);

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
  const [fixedMaterialCost, setFixedMaterialCost] = useState('0');
  const [materialsList, setMaterialsList] = useState<{ inventory_item_id: string; qty: string }[]>([]);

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
    setFixedMaterialCost('0');
    setMaterialsList([]);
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
    setFixedMaterialCost(String(item.fixed_material_cost || 0));
    if (Array.isArray(item.materials) && item.materials.length > 0) {
      setMaterialsList(
        item.materials.map((m) => ({
          inventory_item_id: String(m.inventory_item_id),
          qty: String(m.qty),
        }))
      );
    } else if (item.inventory_item_id && Number(item.consumable_qty || 0) > 0) {
      setMaterialsList([
        {
          inventory_item_id: String(item.inventory_item_id),
          qty: String(item.consumable_qty || 1),
        },
      ]);
    } else {
      setMaterialsList([]);
    }
    setShowModal(true);
  };

  const handleSaveCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedMaterials = materialsList
      .filter((m) => Number(m.inventory_item_id) > 0 && Number(m.qty) > 0)
      .map((m) => ({
        inventory_item_id: Number(m.inventory_item_id),
        qty: Number(m.qty),
      }));

    const payload = {
      type: cType,
      category_ar: catAr,
      category_en: catEn,
      name_ar: nameAr,
      name_en: nameEn,
      price: Number(price),
      duration_min: Number(durationMin) || 45,
      sessions_count: cType === 'package' ? Math.max(1, Number(sessionsCount)) : 1,
      fixed_material_cost: Math.max(0, Number(fixedMaterialCost) || 0),
      materials: cleanedMaterials,
      inventory_item_id: cleanedMaterials[0]?.inventory_item_id ?? null,
      consumable_qty: cleanedMaterials[0]?.qty ?? 0,
    };

    if (editingItem) {
      await api.updateCatalogItem(editingItem.id, payload);
    } else {
      await api.createCatalogItem(payload);
    }
    setShowModal(false);
    await onRefreshBootstrap();
  };

  const liveRecipeCost = materialsList.reduce((sum, row) => {
    const inv = inventory.find((x) => x.id === Number(row.inventory_item_id));
    return sum + (Number(inv?.cost_price || 0) * Math.max(0, Number(row.qty) || 0));
  }, 0);
  const livePerSessionMatCost = Math.round((liveRecipeCost + Math.max(0, Number(fixedMaterialCost) || 0)) * 100) / 100;
  const liveTotalMatCost =
    cType === 'package'
      ? Math.round(livePerSessionMatCost * Math.max(1, Number(sessionsCount) || 1) * 100) / 100
      : livePerSessionMatCost;
  const livePriceNum = Number(price) || 0;
  const liveProfit = Math.round((livePriceNum - liveTotalMatCost) * 100) / 100;
  const liveMarginPct = livePriceNum > 0 ? Math.round((liveProfit / livePriceNum) * 1000) / 10 : 0;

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

  const toggleClosedDay = (dayIndex: number) => {
    const current = String(form.closed_days ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const key = String(dayIndex);
    const next = current.includes(key) ? current.filter((x) => x !== key) : [...current, key];
    setForm({ ...form, closed_days: next.join(',') });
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
          {lang === 'ar' ? 'مواعيد العمل وصفحة الحجز' : 'Hours & Online Booking'}
        </button>
        <button className={`pill ${tab === 'promo' ? 'active' : ''}`} onClick={() => setTab('promo')}>
          {lang === 'ar' ? 'العروض والخصومات' : 'Offers & Promos'}
        </button>
        <button className={`pill ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
          {t.clinicProfileTab}
        </button>
      </div>

      {tab === 'promo' ? (
        <form onSubmit={handleSaveSettings} style={{ maxWidth: 740, display: 'grid', gap: 16 }}>
          <div className="card" style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>
                  {lang === 'ar' ? 'عرض تلقائي نشط (مثل أسبوع الافتتاح)' : 'Active Auto-Promo (e.g. Opening Week)'}
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 3 }}>
                  {lang === 'ar'
                    ? 'لما تشغّله، بينزل الخصم واسم العرض تلقائياً في الكاشير وآخر الفاتورة وصورة الواتساب بدون أي أكواد.'
                    : 'When enabled, automatically applies the discount & promo label to bills and receipts.'}
                </p>
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  padding: '9px 14px',
                  borderRadius: 10,
                  background: Number(form.promo_enabled || 0) === 1 ? '#ECFDF3' : 'var(--surface-soft)',
                  border: `1.5px solid ${Number(form.promo_enabled || 0) === 1 ? '#BBF7D0' : 'var(--border)'}`,
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  color: Number(form.promo_enabled || 0) === 1 ? '#166534' : 'var(--text-muted)',
                }}
              >
                <input
                  type="checkbox"
                  checked={Number(form.promo_enabled || 0) === 1}
                  onChange={(e) => setForm({ ...form, promo_enabled: e.target.checked ? 1 : 0 })}
                  style={{ width: 17, height: 17, accentColor: '#166534' }}
                />
                {Number(form.promo_enabled || 0) === 1
                  ? lang === 'ar' ? 'العرض شغّال الآن' : 'Promo Active'
                  : lang === 'ar' ? 'العرض متوقف' : 'Promo Off'}
              </label>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'اسم العرض في الفاتورة' : 'Promo Name on Receipt'}</label>
                <input
                  className="input"
                  value={form.promo_name_ar || ''}
                  onChange={(e) => setForm({ ...form, promo_name_ar: e.target.value })}
                  placeholder={lang === 'ar' ? 'عرض أسبوع الافتتاح' : 'Opening Week Offer'}
                />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'نسبة الخصم الافتراضية % (0 = تختارها من الكاشير)' : 'Default Discount % (0 = manual quick %)'}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="input tabular"
                  value={Number(form.promo_percent ?? 0)}
                  onChange={(e) => setForm({ ...form, promo_percent: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'تاريخ انتهاء العرض تلقائياً (اختياري)' : 'Auto End Date (Optional)'}</label>
                <input
                  type="date"
                  className="input tabular"
                  value={form.promo_end_date || ''}
                  onChange={(e) => setForm({ ...form, promo_end_date: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'جملة آخر الفاتورة للعرض' : 'Promo Closing Line on Receipt'}</label>
                <input
                  className="input"
                  value={form.promo_footer_ar || ''}
                  onChange={(e) => setForm({ ...form, promo_footer_ar: e.target.value })}
                  placeholder={lang === 'ar' ? 'تم تطبيق خصم بمناسبة أسبوع الافتتاح — أهلاً بكِ في jBeauty' : ''}
                />
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--surface-soft)',
                fontWeight: 700,
                fontSize: '0.86rem',
              }}
            >
              <input
                type="checkbox"
                checked={Number(form.promo_show_in_booking || 0) === 1}
                onChange={(e) => setForm({ ...form, promo_show_in_booking: e.target.checked ? 1 : 0 })}
                style={{ width: 17, height: 17, accentColor: '#4A182B' }}
              />
              {lang === 'ar' ? 'إظهار تنبيه العرض في صفحة الحجز الأونلاين أيضاً' : 'Also show promo banner on online booking page'}
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="submit" className="btn btn-primary">
                <Settings size={15} />
                {lang === 'ar' ? 'حفظ إعدادات العرض' : 'Save Promo Settings'}
              </button>
              {savedMsg && (
                <span style={{ color: 'var(--emerald)', fontWeight: 700, fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={15} />
                  {savedMsg}
                </span>
              )}
            </div>
          </div>
        </form>
      ) : tab === 'booking' ? (
        <form onSubmit={handleSaveSettings} style={{ maxWidth: 740, display: 'grid', gap: 16 }}>
          {/* Section 1: Work Hours & Weekly Off Days */}
          <div className="card" style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color="#4A182B" />
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>
                {lang === 'ar' ? 'مواعيد العمل وأيام الإجازة' : 'Clinic Hours & Off Days'}
              </h3>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'بفتح من الساعة' : 'Opening Hour'}</label>
                <select
                  className="select"
                  value={Number(form.open_hour ?? 12)}
                  onChange={(e) => setForm({ ...form, open_hour: Number(e.target.value) })}
                >
                  {[8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((h) => (
                    <option key={h} value={h}>
                      {formatHourOption(h, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'بقفل الساعة' : 'Closing Hour'}</label>
                <select
                  className="select"
                  value={Number(form.close_hour ?? 21)}
                  onChange={(e) => setForm({ ...form, close_hour: Number(e.target.value) })}
                >
                  {[15, 16, 17, 18, 19, 20, 21, 22, 23].map((h) => (
                    <option key={h} value={h}>
                      {formatHourOption(h, lang)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="form-label" style={{ marginBottom: 8 }}>
                {lang === 'ar' ? 'أيام الأسبوع (اضغط على أي يوم عشان تخليه إجازة أو يوم عمل):' : 'Weekly Schedule (tap any day to toggle Off / Open):'}
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(86px, 1fr))', gap: 8 }}>
                {(
                  [
                    [6, lang === 'ar' ? 'السبت' : 'Sat'],
                    [0, lang === 'ar' ? 'الأحد' : 'Sun'],
                    [1, lang === 'ar' ? 'الإثنين' : 'Mon'],
                    [2, lang === 'ar' ? 'الثلاثاء' : 'Tue'],
                    [3, lang === 'ar' ? 'الأربعاء' : 'Wed'],
                    [4, lang === 'ar' ? 'الخميس' : 'Thu'],
                    [5, lang === 'ar' ? 'الجمعة' : 'Fri'],
                  ] as const
                ).map(([dayNum, label]) => {
                  const isClosed = String(form.closed_days ?? '')
                    .split(',')
                    .map((x) => x.trim())
                    .includes(String(dayNum));
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => toggleClosedDay(dayNum)}
                      style={{
                        padding: '10px 6px',
                        borderRadius: 10,
                        border: `1.5px solid ${isClosed ? '#f3cbd3' : '#d1fae5'}`,
                        background: isClosed ? '#fff1f2' : '#f0fdf4',
                        color: isClosed ? '#9f1239' : '#166534',
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <span style={{ fontSize: '0.86rem', fontWeight: 800 }}>{label}</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                        {isClosed ? (lang === 'ar' ? 'إجازة' : 'Off') : lang === 'ar' ? 'عمل' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Clean Online Booking Controls */}
          <div className="card" style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>
                {lang === 'ar' ? 'إعدادات صفحة الحجز الأونلاين' : 'Online Booking Page'}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={copyBookingUrl}>
                  <Copy size={14} />
                  {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
                </button>
                <a href="/book" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                  <ExternalLink size={14} />
                  {lang === 'ar' ? 'معاينة' : 'Preview'}
                </a>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-soft)', cursor: 'pointer', fontWeight: 700, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={form.booking_enabled !== 0}
                  onChange={(e) => setForm({ ...form, booking_enabled: e.target.checked ? 1 : 0 })}
                  style={{ width: 17, height: 17, accentColor: '#4A182B' }}
                />
                <span>{lang === 'ar' ? 'استقبال الحجوزات أونلاين' : 'Accept Online Bookings'}</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-soft)', cursor: 'pointer', fontWeight: 700, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={form.booking_show_prices !== 0}
                  onChange={(e) => setForm({ ...form, booking_show_prices: e.target.checked ? 1 : 0 })}
                  style={{ width: 17, height: 17, accentColor: '#4A182B' }}
                />
                <span>{lang === 'ar' ? 'إظهار الأسعار للعميلات' : 'Show Treatment Prices'}</span>
              </label>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'رقم واتساب العيادة' : 'Clinic WhatsApp'}</label>
                <input className="input tabular" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'العنوان الظاهر في الحجز' : 'Clinic Address'}</label>
                <input className="input" value={form.address_ar} onChange={(e) => setForm({ ...form, address_ar: e.target.value })} />
              </div>
            </div>

            <div className="form-row">
              <div>
                <label className="form-label">{lang === 'ar' ? 'تنبيه أعلى الصفحة (اختياري)' : 'Top Notice (Optional)'}</label>
                <input
                  className="input"
                  value={form.booking_notice_ar || ''}
                  onChange={(e) => setForm({ ...form, booking_notice_ar: e.target.value })}
                  placeholder={lang === 'ar' ? 'مثلاً: الحضور قبل الموعد بـ 10 دقائق' : 'Optional notice...'}
                />
              </div>
              <div>
                <label className="form-label">{lang === 'ar' ? 'رسالة بعد تأكيد الحجز (اختياري)' : 'Confirmation Note (Optional)'}</label>
                <input
                  className="input"
                  value={form.booking_confirm_msg_ar || ''}
                  onChange={(e) => setForm({ ...form, booking_confirm_msg_ar: e.target.value })}
                  placeholder={lang === 'ar' ? 'مثلاً: سنتواصل معكِ قبل الموعد بيوم' : 'Optional confirmation message...'}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 4 }}>
              <button type="submit" className="btn btn-primary">
                <Settings size={16} />
                {lang === 'ar' ? 'حفظ المواعيد والتعديلات' : 'Save Schedule & Booking Settings'}
              </button>
              {savedMsg && (
                <span style={{ color: 'var(--emerald)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.88rem' }}>
                  <CheckCircle2 size={16} />
                  {savedMsg}
                </span>
              )}
            </div>
          </div>
        </form>
      ) : tab === 'catalog' ? (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{lang === 'ar' ? 'النوع' : 'Type'}</th>
                  <th>{t.price}</th>
                  <th>{lang === 'ar' ? 'تكلفة الخامات' : 'Material Cost'}</th>
                  <th>{lang === 'ar' ? 'صافي المكسب' : 'Est. Profit'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {catalog.map((item) => {
                  const matCost = Number(item.material_cost || 0);
                  const estProfit = Number(item.estimated_profit ?? item.price - matCost);
                  const marginPct = Number(item.margin_pct ?? (item.price > 0 ? Math.round((estProfit / item.price) * 1000) / 10 : 0));
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{item.name_ar}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {item.name_en} • {lang === 'ar' ? item.category_ar : item.category_en}
                          {item.type === 'package' ? ` (${item.sessions_count} ${t.sessions})` : ''}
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
                      <td className="tabular" style={{ fontWeight: 700, color: matCost > 0 ? 'var(--text)' : 'var(--text-muted)' }}>
                        {matCost > 0 ? formatMoney(matCost, lang) : lang === 'ar' ? 'غير محددة' : 'Not set'}
                        {(item.materials?.length || 0) > 0 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {item.materials!.length} {lang === 'ar' ? 'صنف مخزون' : 'stock items'}
                          </div>
                        )}
                      </td>
                      <td className="tabular">
                        <span
                          style={{
                            fontWeight: 800,
                            color: estProfit <= 0 ? 'var(--rose)' : 'var(--emerald)',
                          }}
                        >
                          {formatMoney(estProfit, lang)}
                        </span>
                        <div style={{ fontSize: '0.74rem', color: marginPct < 30 ? 'var(--rose)' : 'var(--text-muted)', fontWeight: 700 }}>
                          {marginPct}%
                        </div>
                      </td>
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
                  );
                })}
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
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: '0.9rem', color: 'var(--accent)' }}>
                    {lang === 'ar' ? 'تكلفة الخامات والمكسب للخدمة' : 'Material Cost & Profit'}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setMaterialsList((prev) => [
                        ...prev,
                        { inventory_item_id: inventory[0] ? String(inventory[0].id) : '', qty: '1' },
                      ])
                    }
                    disabled={inventory.length === 0}
                  >
                    <PlusCircle size={13} />
                    {lang === 'ar' ? 'إضافة خامة من المخزون' : 'Add Stock Material'}
                  </button>
                </div>

                <div>
                  <label className="form-label">
                    {cType === 'package'
                      ? lang === 'ar'
                        ? 'تكلفة خامات إضافية/ثابتة للجلسة الواحدة (ج.م)'
                        : 'Fixed Material Cost Per Session (EGP)'
                      : lang === 'ar'
                        ? 'تكلفة خامات ثابتة/إضافية للجلسة (ج.م) — اختياري'
                        : 'Fixed / Direct Material Cost (EGP)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    className="input tabular"
                    value={fixedMaterialCost}
                    onChange={(e) => setFixedMaterialCost(e.target.value)}
                    placeholder="0"
                  />
                </div>

                {materialsList.length > 0 && (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {materialsList.map((row, idx) => {
                      const invItem = inventory.find((x) => x.id === Number(row.inventory_item_id));
                      const lineCost = Math.round(Number(invItem?.cost_price || 0) * Math.max(0, Number(row.qty) || 0) * 100) / 100;
                      return (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 0.8fr auto auto', gap: 8, alignItems: 'center' }}>
                          <select
                            className="select"
                            value={row.inventory_item_id}
                            onChange={(e) =>
                              setMaterialsList((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, inventory_item_id: e.target.value } : it))
                              )
                            }
                          >
                            <option value="">—</option>
                            {inventory.map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {lang === 'ar' ? inv.name_ar : inv.name_en} ({inv.cost_price} ج.م / {lang === 'ar' ? inv.unit_ar : inv.unit_en})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="0.1"
                            className="input tabular"
                            value={row.qty}
                            onChange={(e) =>
                              setMaterialsList((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, qty: e.target.value } : it))
                              )
                            }
                          />
                          <span className="tabular" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {formatMoney(lineCost, lang)}
                          </span>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setMaterialsList((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Instant Margin & Net Profit Preview */}
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: 10,
                    background: liveProfit <= 0 ? 'var(--rose-soft)' : 'var(--emerald-soft)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    fontSize: '0.84rem',
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>{lang === 'ar' ? 'إجمالي الخامات:' : 'Materials:'}</span>{' '}
                    <strong className="tabular">{formatMoney(liveTotalMatCost, lang)}</strong>
                    {cType === 'package' && Number(sessionsCount) > 1 && (
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {' '}({formatMoney(livePerSessionMatCost, lang)} × {sessionsCount})
                      </span>
                    )}
                  </div>
                  <div style={{ color: liveProfit <= 0 ? 'var(--rose)' : 'var(--emerald)', fontWeight: 800 }}>
                    {lang === 'ar' ? 'المكسب:' : 'Profit:'} <span className="tabular">{formatMoney(liveProfit, lang)}</span> ({liveMarginPct}%)
                  </div>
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
