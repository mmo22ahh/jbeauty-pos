import {
  ShoppingBag,
  ReceiptText,
  CalendarCheck,
  Users,
  Wallet,
  Settings,
  Lock,
  Download,
  CloudUpload,
} from 'lucide-react';
import { ClinicSettings, Lang, Shift, UserRole } from '../types';
import { translations } from '../i18n';

export type PageKey = 'pos' | 'invoices' | 'appointments' | 'clients' | 'shifts' | 'settings';

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  lang: Lang;
  onToggleLang: () => void;
  shift: Shift | null;
  settings: ClinicSettings | null;
  storageMode: 'turso' | 'local' | 'ephemeral';
  role: UserRole;
  onOpenPinModal: () => void;
  onLockScreen: () => void;
  onOpenSync: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  lowStockCount: number;
  pendingBookingsCount: number;
  invoicesCount: number;
}

export function Sidebar({
  activePage,
  onNavigate,
  lang,
  onToggleLang,
  shift,
  settings,
  storageMode,
  role,
  onOpenPinModal,
  onLockScreen,
  onOpenSync,
  canInstallPwa,
  onInstallPwa,
  lowStockCount,
  pendingBookingsCount,
  invoicesCount,
}: SidebarProps) {
  const t = translations[lang];
  const brandName = settings?.clinic_name || 'jBeauty';
  const isGithubOk = String(settings?.last_backup_status || '').startsWith('github-ok');

  const items: { key: PageKey; label: string; shortLabel: string; icon: any; badge?: number; adminOnly?: boolean }[] = [
    { key: 'pos', label: lang === 'ar' ? 'الكاشير' : 'Cashier', shortLabel: lang === 'ar' ? 'الكاشير' : 'POS', icon: ShoppingBag },
    {
      key: 'invoices',
      label: lang === 'ar' ? 'الفواتير' : 'Invoices',
      shortLabel: lang === 'ar' ? 'الفواتير' : 'Bills',
      icon: ReceiptText,
      badge: invoicesCount,
    },
    {
      key: 'appointments',
      label: lang === 'ar' ? 'الحجوزات' : 'Bookings',
      shortLabel: lang === 'ar' ? 'الحجوزات' : 'Book',
      icon: CalendarCheck,
      badge: pendingBookingsCount,
    },
    {
      key: 'clients',
      label: lang === 'ar' ? 'العملاء والباقات' : 'Clients & Packages',
      shortLabel: lang === 'ar' ? 'العملاء' : 'Clients',
      icon: Users,
    },
    {
      key: 'shifts',
      label: lang === 'ar' ? 'الخزنة والجرد' : 'Treasury & Audit',
      shortLabel: lang === 'ar' ? 'الخزنة' : 'Cash',
      icon: Wallet,
    },
    {
      key: 'settings',
      label: lang === 'ar' ? 'الإدارة والنسخ' : 'Admin & Backup',
      shortLabel: lang === 'ar' ? 'الإدارة' : 'Admin',
      icon: Settings,
      badge: lowStockCount,
      adminOnly: true,
    },
  ];

  const visibleItems = items.filter((it) => !it.adminOnly || role === 'admin');
  const mobileBottomItems = items.slice(0, 5); // 5 big clear thumb-friendly bottom tabs

  return (
    <>
      {/* Desktop & Tablet Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <h1>{brandName}</h1>
          <p>{lang === 'ar' ? 'د. جومانه' : 'Dr. Jomana'}</p>
        </div>

        <nav className="nav-list">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`nav-item ${activePage === item.key ? 'active' : ''}`}
                onClick={() => onNavigate(item.key)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.badge ? <span className="nav-badge tabular">{item.badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className={`shift-pill ${shift ? 'open' : 'closed'}`}>
            <span className="shift-dot" />
            <span>{shift ? t.shiftOpen : t.shiftClosed}</span>
          </div>

          {role === 'admin' && (
            <button
              className="sidebar-btn"
              onClick={onOpenSync}
              style={{
                justifyContent: 'space-between',
                fontSize: '0.78rem',
                borderColor: storageMode === 'turso' || isGithubOk ? '#bbf7d0' : undefined,
                background: storageMode === 'turso' || isGithubOk ? '#f0fdf4' : undefined,
                color: storageMode === 'turso' || isGithubOk ? '#166534' : undefined,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <CloudUpload size={14} strokeWidth={1.8} />
                <span>
                  {storageMode === 'turso'
                    ? lang === 'ar'
                      ? 'سيرفر دائم • متزامن'
                      : 'Cloud Synced'
                    : lang === 'ar'
                      ? 'لوكال • GitHub'
                      : 'Local • GitHub'}
                </span>
              </span>
              <span style={{ fontWeight: 800 }}>✓</span>
            </button>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button className="sidebar-btn" onClick={onOpenPinModal}>
              {role === 'admin' ? (lang === 'ar' ? 'أدمن' : 'Admin') : lang === 'ar' ? 'كاشير' : 'Cashier'}
            </button>
            <button className="sidebar-btn" onClick={onLockScreen} title={lang === 'ar' ? 'قفل الشاشة' : 'Lock'}>
              <Lock size={14} strokeWidth={1.8} />
              <span>{lang === 'ar' ? 'قفل' : 'Lock'}</span>
            </button>
          </div>

          {canInstallPwa && (
            <button className="btn btn-primary btn-sm" onClick={onInstallPwa}>
              <Download size={14} />
              <span>{t.installApp}</span>
            </button>
          )}

          <button className="sidebar-btn" onClick={onToggleLang}>
            {lang === 'ar' ? 'English' : 'العربية'}
          </button>
        </div>
      </aside>

      {/* Mobile Slim Top Bar (<= 768px) */}
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="wordmark" style={{ fontSize: '1.65rem', fontWeight: 700, fontStyle: 'italic', color: '#4A182B', lineHeight: 1 }}>
            {brandName}
          </span>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: shift ? '#166534' : '#9f1239',
            }}
            title={shift ? t.shiftOpen : t.shiftClosed}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {role === 'admin' && (
            <button
              type="button"
              className={`btn btn-sm ${activePage === 'settings' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ minHeight: 36, padding: '5px 10px' }}
              onClick={() => onNavigate('settings')}
            >
              <Settings size={15} />
              <span>{lang === 'ar' ? 'الإدارة' : 'Admin'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 36, padding: '5px 9px' }}
            onClick={onLockScreen}
            title={lang === 'ar' ? 'قفل' : 'Lock'}
          >
            <Lock size={15} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 36, padding: '5px 9px' }}
            onClick={onToggleLang}
          >
            {lang === 'ar' ? 'EN' : 'عربي'}
          </button>
        </div>
      </header>

      {/* Mobile Native-Style Bottom Navigation Bar (<= 768px) */}
      <nav className="mobile-bottom-nav">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`mobile-nav-btn ${active ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.75} />
              <span>{item.shortLabel}</span>
              {item.badge ? <span className="mobile-nav-badge tabular">{item.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}
