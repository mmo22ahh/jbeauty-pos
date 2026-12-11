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

  const items: { key: PageKey; label: string; icon: any; badge?: number; adminOnly?: boolean }[] = [
    { key: 'pos', label: lang === 'ar' ? 'الكاشير' : 'Cashier', icon: ShoppingBag },
    {
      key: 'invoices',
      label: lang === 'ar' ? 'الفواتير' : 'Invoices',
      icon: ReceiptText,
      badge: invoicesCount,
    },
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
      label: lang === 'ar' ? 'الإدارة والنسخ' : 'Admin & Backup',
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

        {role === 'admin' && (
          <button
            className="sidebar-btn"
            onClick={onOpenSync}
            style={{
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              borderColor: isGithubOk ? '#bbf7d0' : undefined,
              background: isGithubOk ? '#f0fdf4' : undefined,
              color: isGithubOk ? '#166534' : undefined,
            }}
            title={lang === 'ar' ? 'إعدادات التشغيل المحلي والسيرفر والنسخ على GitHub' : 'Local/Server & GitHub Sync'}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <CloudUpload size={13} strokeWidth={1.8} />
              <span>
                {storageMode === 'local'
                  ? lang === 'ar'
                    ? 'لوكال • GitHub'
                    : 'Local • GitHub'
                  : lang === 'ar'
                    ? 'سيرفر • GitHub'
                    : 'Cloud • GitHub'}
              </span>
            </span>
            <span style={{ fontWeight: 700 }}>{isGithubOk ? '✓' : '•'}</span>
          </button>
        )}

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
