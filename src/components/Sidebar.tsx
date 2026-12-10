import {
  ShoppingBag,
  CalendarCheck,
  Users,
  Wallet,
  Settings,
  Lock,
  Download,
} from 'lucide-react';
import { ClinicSettings, Lang, Shift, UserRole } from '../types';
import { translations } from '../i18n';

export type PageKey = 'pos' | 'appointments' | 'clients' | 'shifts' | 'settings';

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  lang: Lang;
  onToggleLang: () => void;
  shift: Shift | null;
  settings: ClinicSettings | null;
  role: UserRole;
  onOpenPinModal: () => void;
  onLockScreen: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  lowStockCount: number;
  pendingBookingsCount: number;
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
  canInstallPwa,
  onInstallPwa,
  lowStockCount,
  pendingBookingsCount,
}: SidebarProps) {
  const t = translations[lang];
  const brandName = settings?.clinic_name || 'jBeauty';

  const items: { key: PageKey; label: string; icon: any; badge?: number; adminOnly?: boolean }[] = [
    { key: 'pos', label: lang === 'ar' ? 'الكاشير' : 'Cashier', icon: ShoppingBag },
    {
      key: 'appointments',
      label: lang === 'ar' ? 'الحجوزات' : 'Bookings',
      icon: CalendarCheck,
      badge: pendingBookingsCount,
    },
    {
      key: 'clients',
      label: lang === 'ar' ? 'العملاء والباقات' : 'Clients & Packages',
      icon: Users,
    },
    {
      key: 'shifts',
      label: lang === 'ar' ? 'الخزنة والجرد' : 'Treasury & Audit',
      icon: Wallet,
    },
    {
      key: 'settings',
      label: lang === 'ar' ? 'الإدارة والأسعار' : 'Prices & Settings',
      icon: Settings,
      badge: lowStockCount,
      adminOnly: true,
    },
  ];

  const visibleItems = items.filter((it) => !it.adminOnly || role === 'admin');

  return (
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
              <Icon size={16} strokeWidth={1.7} />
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

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button className="sidebar-btn" onClick={onOpenPinModal}>
            {role === 'admin' ? (lang === 'ar' ? 'أدمن' : 'Admin') : lang === 'ar' ? 'كاشير' : 'Cashier'}
          </button>
          <button className="sidebar-btn" onClick={onLockScreen} title={lang === 'ar' ? 'قفل الشاشة' : 'Lock'}>
            <Lock size={13} strokeWidth={1.8} />
            <span>{lang === 'ar' ? 'قفل' : 'Lock'}</span>
          </button>
        </div>

        {canInstallPwa && (
          <button className="btn btn-primary btn-sm" onClick={onInstallPwa}>
            <Download size={13} />
            <span>{t.installApp}</span>
          </button>
        )}

        <button className="sidebar-btn" onClick={onToggleLang}>
          {lang === 'ar' ? 'English' : 'العربية'}
        </button>
      </div>
    </aside>
  );
}
