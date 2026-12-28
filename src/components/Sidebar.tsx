import {
  ShoppingBag,
  ReceiptText,
  CalendarCheck,
  Users,
  Wallet,
  Settings,
  Lock,
  Download,
  Gamepad2,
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
  onOpenGame: () => void;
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
  role,
  onOpenPinModal,
  onLockScreen,
  onOpenGame,
  canInstallPwa,
  onInstallPwa,
  lowStockCount,
  pendingBookingsCount,
  invoicesCount,
}: SidebarProps) {
  const t = translations[lang];
  const brandName = settings?.clinic_name || 'jBeauty';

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
      label: lang === 'ar' ? 'العملاء' : 'Clients',
      shortLabel: lang === 'ar' ? 'العملاء' : 'Clients',
      icon: Users,
    },
    {
      key: 'shifts',
      label: lang === 'ar' ? 'الحسابات والخزنة' : 'Accounting',
      shortLabel: lang === 'ar' ? 'الحسابات' : 'Cash',
      icon: Wallet,
    },
    {
      key: 'settings',
      label: lang === 'ar' ? 'الإدارة' : 'Settings',
      shortLabel: lang === 'ar' ? 'الإدارة' : 'Admin',
      icon: Settings,
      badge: lowStockCount,
      adminOnly: true,
    },
  ];

  const visibleItems = items.filter((it) => !it.adminOnly || role === 'admin');
  const mobileBottomItems = items.slice(0, 5);

  return (
    <>
      {/* Quiet, Refined Desktop & Tablet Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo-wrap">
            <img src="/jbeauty-logo.png" alt={brandName} className="brand-logo-img" />
          </div>
          <p>{lang === 'ar' ? 'عيادة د. جومانه للتجميل' : 'Dr. Jumana Studio'}</p>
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
                <Icon size={18} strokeWidth={1.7} />
                <span>{item.label}</span>
                {item.badge ? <span className="nav-badge tabular">{item.badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: shift ? 'var(--emerald)' : 'var(--rose)' }}>
              <span className="shift-dot" />
              {shift ? t.shiftOpen : t.shiftClosed}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={onOpenGame}
                title={lang === 'ar' ? 'استراحة — لعبة الثعبان' : 'Break Game (Snake)'}
                style={{ background: 'none', border: 'none', color: 'var(--burgundy)', cursor: 'pointer', padding: 4 }}
              >
                <Gamepad2 size={15} />
              </button>
              <button
                type="button"
                onClick={onLockScreen}
                title={lang === 'ar' ? 'قفل الشاشة' : 'Lock'}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
              >
                <Lock size={15} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 6px', fontSize: '0.78rem' }}>
            <button
              type="button"
              onClick={onOpenPinModal}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer' }}
            >
              {role === 'admin' ? (lang === 'ar' ? 'تبديل: أدمن' : 'Role: Admin') : lang === 'ar' ? 'تبديل: كاشير' : 'Role: Cashier'}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              style={{ background: 'none', border: 'none', color: 'var(--accent)', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer' }}
            >
              {lang === 'ar' ? 'EN' : 'عربي'}
            </button>
          </div>

          {canInstallPwa && (
            <button className="btn btn-secondary btn-sm" onClick={onInstallPwa}>
              <Download size={13} />
              <span>{t.installApp}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Slim Top Bar (<= 768px) */}
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <img src="/jbeauty-logo.png" alt={brandName} className="mobile-logo-img" />
          <span
            title={shift ? t.shiftOpen : t.shiftClosed}
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: shift ? '#166534' : '#9f1239',
              boxShadow: shift ? '0 0 0 3px rgba(22, 101, 52, 0.14)' : '0 0 0 3px rgba(159, 18, 57, 0.14)',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 34, padding: '4px 8px', color: 'var(--burgundy)' }}
            title={lang === 'ar' ? 'لعبة الثعبان' : 'Snake Game'}
            onClick={onOpenGame}
          >
            <Gamepad2 size={15} />
          </button>
          {role === 'admin' && (
            <button
              type="button"
              className={`btn btn-sm ${activePage === 'settings' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ minHeight: 34, padding: '4px 10px' }}
              onClick={() => onNavigate('settings')}
            >
              <Settings size={14} />
              <span>{lang === 'ar' ? 'الإدارة' : 'Admin'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 34, padding: '4px 8px' }}
            onClick={onLockScreen}
          >
            <Lock size={14} />
          </button>
        </div>
      </header>

      {/* Mobile Native Bottom Tab Bar (<= 768px) */}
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
              <Icon size={20} strokeWidth={active ? 2.1 : 1.7} />
              <span>{item.shortLabel}</span>
              {item.badge ? <span className="mobile-nav-badge tabular">{item.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}
