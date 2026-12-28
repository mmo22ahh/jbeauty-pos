import { useEffect, useRef, useState } from 'react';
import {
  Appointment,
  CatalogItem,
  Client,
  ClinicSettings,
  Invoice,
  Lang,
  Shift,
  StaffMember,
  UserRole,
} from './types';
import { api } from './api';
import {
  flushOfflineQueue,
  getOfflineState,
  OfflineState,
  startOfflineSyncEngine,
} from './offlineSync';
import { translations } from './i18n';
import { PageKey, Sidebar } from './components/Sidebar';
import { ReceiptModal } from './components/ReceiptModal';
import { SnakeGameModal } from './components/SnakeGameModal';
import { PosPage } from './pages/PosPage';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { DashboardPage } from './pages/DashboardPage';
import { PackagesPage } from './pages/PackagesPage';
import { ClientsPage } from './pages/ClientsPage';
import { FollowupsPage } from './pages/FollowupsPage';
import { StaffPage } from './pages/StaffPage';
import { InventoryPage } from './pages/InventoryPage';
import { ShiftsPage } from './pages/ShiftsPage';
import { DailyAuditPage } from './pages/DailyAuditPage';
import { LedgerPage } from './pages/LedgerPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { SettingsCatalogPage } from './pages/SettingsCatalogPage';
import { PublicBookingPage } from './pages/PublicBookingPage';

export function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [page, setPage] = useState<PageKey>('pos');
  const [clientsTab, setClientsTab] = useState<'clients' | 'packages' | 'followups'>('clients');
  const [ledgerTab, setLedgerTab] = useState<'ledger' | 'daily' | 'shifts' | 'reports'>('ledger');
  const [adminTab, setAdminTab] = useState<'catalog' | 'inventory' | 'staff'>('catalog');
  const prevPendingRef = useRef<number | null>(null);
  const appVersionRef = useRef<string | null>(null);
  const updatingRef = useRef(false);
  const [role, setRole] = useState<UserRole>('admin');
  const [locked, setLocked] = useState(false);
  const [showSnakeGame, setShowSnakeGame] = useState(false);
  const [toast, setToast] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };
  const [shift, setShift] = useState<Shift | null>(null);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [storageMode, setStorageMode] = useState<'turso' | 'local' | 'ephemeral'>('local');
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [pendingBookingsCount, setPendingBookingsCount] = useState(0);
  const [invoicesCount, setInvoicesCount] = useState(0);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [dataRevision, setDataRevision] = useState(0);
  const [prefillAppointment, setPrefillAppointment] = useState<Appointment | null>(null);
  const [offlineState, setOfflineState] = useState<OfflineState>(() => getOfflineState());

  // PIN Switch Modal
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // PWA Install Prompt
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  const isPublicBookingRoute = window.location.pathname.startsWith('/book');
  const t = translations[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const loadBootstrap = async () => {
    const data = await api.getBootstrap();
    setShift(data.shift);
    setSettings(data.settings || null);
    if (data.storageMode) setStorageMode(data.storageMode);
    setCatalog(data.catalog);
    setStaff(data.staff);
    setClients(data.clients);
    setLowStockCount(data.lowStockCount || 0);
    setInvoicesCount(data.invoicesCount || 0);
    const nextPending = data.pendingBookingsCount || 0;
    if (prevPendingRef.current !== null && nextPending > prevPendingRef.current) {
      notify(lang === 'ar' ? 'وصل حجز أونلاين جديد!' : 'New online booking received!');
    }
    prevPendingRef.current = nextPending;
    setPendingBookingsCount(nextPending);
  };

  useEffect(() => {
    if (!isPublicBookingRoute) {
      startOfflineSyncEngine();
      const onState = (e: Event) => {
        const ce = e as CustomEvent<OfflineState>;
        if (ce.detail) setOfflineState(ce.detail);
      };
      const onSyncDone = (e: Event) => {
        const ce = e as CustomEvent<{ syncedCount: number }>;
        const count = ce.detail?.syncedCount || 0;
        if (count > 0) {
          notify(
            lang === 'ar'
              ? `تم رفع ومزامنة ${count} عملية محفوظة أوفلاين إلى السيرفر وكل الأجهزة!`
              : `Synced ${count} offline transactions to server and all devices!`
          );
          loadBootstrap().catch(() => {});
        }
      };
      window.addEventListener('jbeauty-offline-state', onState);
      window.addEventListener('jbeauty-sync-completed', onSyncDone);

      loadBootstrap().catch(() => {});
      const timer = setInterval(() => {
        loadBootstrap().catch(() => {});
      }, 15000);

      // Automatic Over-The-Air (OTA) live update checker across Mac, Windows & Android
      const checkAppVersion = async () => {
        if (updatingRef.current || !navigator.onLine) return;
        try {
          const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          const serverVer = String(data?.version || '');
          if (!serverVer) return;
          if (appVersionRef.current === null) {
            appVersionRef.current = serverVer;
            return;
          }
          if (appVersionRef.current !== serverVer) {
            updatingRef.current = true;
            notify(
              lang === 'ar'
                ? 'نزل تحديث جديد للنظام — جاري التحديث تلقائياً...'
                : 'New update available — updating automatically...'
            );
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }
            setTimeout(() => window.location.reload(), 1600);
          }
        } catch {
          // Ignore while offline
        }
      };

      checkAppVersion();
      const versionTimer = setInterval(checkAppVersion, 45000);
      const onVisChange = () => {
        if (document.visibilityState === 'visible') checkAppVersion();
      };
      document.addEventListener('visibilitychange', onVisChange);

      return () => {
        clearInterval(timer);
        clearInterval(versionTimer);
        document.removeEventListener('visibilitychange', onVisChange);
        window.removeEventListener('jbeauty-offline-state', onState);
        window.removeEventListener('jbeauty-sync-completed', onSyncDone);
      };
    }
  }, [isPublicBookingRoute]);

  const toggleLang = () => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    try {
      const res = await api.verifyPin(pinInput);
      setRole(res.role);
      if (res.role === 'cashier' && page === 'settings') {
        setPage('pos');
      }
      setLocked(false);
      setShowPinModal(false);
      setPinInput('');
    } catch {
      setPinError(t.invalidPin);
    }
  };

  if (isPublicBookingRoute) {
    return <PublicBookingPage lang={lang} onToggleLang={toggleLang} />;
  }

  const handleSendToPos = (appt: Appointment) => {
    setPrefillAppointment(appt);
    setPage('pos');
  };

  return (
    <div className="app-shell">
      <Sidebar
        activePage={page}
        onNavigate={setPage}
        lang={lang}
        onToggleLang={toggleLang}
        shift={shift}
        settings={settings}
        storageMode={storageMode}
        role={role}
        onOpenPinModal={() => {
          setPinInput('');
          setPinError('');
          setShowPinModal(true);
        }}
        onLockScreen={() => {
          setPinInput('');
          setPinError('');
          setLocked(true);
        }}
        onOpenGame={() => setShowSnakeGame(true)}
        onOpenSync={() => {
          setAdminTab('catalog');
          setPage('settings');
        }}
        canInstallPwa={!!deferredPrompt}
        onInstallPwa={handleInstallPwa}
        lowStockCount={lowStockCount}
        pendingBookingsCount={pendingBookingsCount}
        invoicesCount={invoicesCount}
      />

      <main className={`main-content ${page === 'pos' ? 'pos-mode' : ''}`}>
        {(!offlineState.isOnline || offlineState.pendingCount > 0) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              padding: '9px 14px',
              marginBottom: page === 'pos' ? 0 : 12,
              background: !offlineState.isOnline ? '#FFFBEB' : '#FDF2F6',
              border: `1px solid ${!offlineState.isOnline ? '#FDE68A' : '#F4C9D6'}`,
              borderRadius: page === 'pos' ? 0 : 10,
              color: !offlineState.isOnline ? '#92400E' : '#4A182B',
              fontSize: '0.84rem',
              fontWeight: 700,
            }}
          >
            <div>
              {!offlineState.isOnline
                ? lang === 'ar'
                  ? 'وضع أوفلاين (بدون إنترنت) — كل فواتيرك وبياناتك بتتحفظ على الجهاز وهتترفع تلقائياً لكل الأجهزة أول ما النت يرجع'
                  : 'Offline Mode — All invoices & data are saved on this device and will auto-sync once internet returns'
                : offlineState.isSyncing
                  ? lang === 'ar'
                    ? `جاري رفع ومزامنة ${offlineState.pendingCount} عمليات إلى السيرفر...`
                    : `Syncing ${offlineState.pendingCount} offline items to server...`
                  : lang === 'ar'
                    ? `يوجد ${offlineState.pendingCount} عمليات محفوظة أوفلاين في انتظار الرفع إلى السيرفر`
                    : `${offlineState.pendingCount} offline items waiting to sync`}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {offlineState.pendingCount > 0 && (
                <span className="badge tabular" style={{ background: '#fff', color: '#4A182B' }}>
                  {lang === 'ar' ? `في الانتظار: ${offlineState.pendingCount}` : `Pending: ${offlineState.pendingCount}`}
                </span>
              )}
              {offlineState.pendingCount > 0 && !offlineState.isSyncing && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => flushOfflineQueue().catch(() => {})}
                >
                  {lang === 'ar' ? 'مزامنة الآن' : 'Sync Now'}
                </button>
              )}
            </div>
          </div>
        )}

        <div key={page} className={page === 'pos' ? '' : 'page-enter'}>
          {page === 'pos' && (
            <PosPage
              lang={lang}
              settings={settings}
              catalog={catalog}
              staff={staff}
              clients={clients}
              prefillAppointment={prefillAppointment}
              onClearPrefill={() => setPrefillAppointment(null)}
              onRefreshBootstrap={loadBootstrap}
              onInvoiceCreated={(inv) => setReceiptInvoice(inv)}
              onNotify={notify}
            />
          )}

          {page === 'invoices' && (
            <InvoicesPage
              key={`inv-${dataRevision}`}
              lang={lang}
              role={role}
              onViewInvoice={(inv) => setReceiptInvoice(inv)}
              onRefreshBootstrap={loadBootstrap}
            />
          )}

          {page === 'appointments' && (
            <AppointmentsPage
              lang={lang}
              settings={settings}
              catalog={catalog}
              staff={staff}
              clients={clients}
              onRefreshBootstrap={loadBootstrap}
              onSendToPos={handleSendToPos}
            />
          )}

          {page === 'clients' && (
            <div>
              <div className="subtabs">
                <button
                  className={`subtab ${clientsTab === 'clients' ? 'active' : ''}`}
                  onClick={() => setClientsTab('clients')}
                >
                  {lang === 'ar' ? 'العملاء والملف الطبي' : 'Clients & Medical File'}
                </button>
                <button
                  className={`subtab ${clientsTab === 'packages' ? 'active' : ''}`}
                  onClick={() => setClientsTab('packages')}
                >
                  {lang === 'ar' ? 'باقات الجلسات' : 'Session Packages'}
                </button>
                <button
                  className={`subtab ${clientsTab === 'followups' ? 'active' : ''}`}
                  onClick={() => setClientsTab('followups')}
                >
                  {lang === 'ar' ? 'مواعيد المتابعة' : 'Follow-Ups'}
                </button>
              </div>
              {clientsTab === 'clients' && (
                <ClientsPage
                  lang={lang}
                  onRefreshBootstrap={loadBootstrap}
                  onViewInvoice={(inv) => setReceiptInvoice(inv)}
                />
              )}
              {clientsTab === 'packages' && (
                <PackagesPage lang={lang} staff={staff} onRefreshBootstrap={loadBootstrap} />
              )}
              {clientsTab === 'followups' && <FollowupsPage lang={lang} />}
            </div>
          )}

          {page === 'shifts' && (
            <div>
              <div className="subtabs">
                <button
                  className={`subtab ${ledgerTab === 'ledger' ? 'active' : ''}`}
                  onClick={() => setLedgerTab('ledger')}
                >
                  {lang === 'ar' ? 'كشف الحساب' : 'Cash Flow'}
                </button>
                <button
                  className={`subtab ${ledgerTab === 'daily' ? 'active' : ''}`}
                  onClick={() => setLedgerTab('daily')}
                >
                  {lang === 'ar' ? 'الجرد (PDF / Excel)' : 'Z-Report'}
                </button>
                <button
                  className={`subtab ${ledgerTab === 'shifts' ? 'active' : ''}`}
                  onClick={() => setLedgerTab('shifts')}
                >
                  {lang === 'ar' ? 'الوردية والمصروفات' : 'Shift & Expenses'}
                </button>
                <button
                  className={`subtab ${ledgerTab === 'reports' ? 'active' : ''}`}
                  onClick={() => setLedgerTab('reports')}
                >
                  {lang === 'ar' ? 'الملخص' : 'Summary'}
                </button>
              </div>
              {ledgerTab === 'ledger' && (
                <LedgerPage key={`led-${dataRevision}`} lang={lang} onViewInvoice={(inv) => setReceiptInvoice(inv)} />
              )}
              {ledgerTab === 'daily' && (
                <DailyAuditPage
                  lang={lang}
                  settings={settings}
                  onViewInvoice={(inv) => setReceiptInvoice(inv)}
                />
              )}
              {ledgerTab === 'shifts' && (
                <ShiftsPage lang={lang} onRefreshBootstrap={loadBootstrap} />
              )}
              {ledgerTab === 'reports' && (
                <DashboardPage lang={lang} onViewInvoice={(inv) => setReceiptInvoice(inv)} />
              )}
            </div>
          )}

          {page === 'settings' && role === 'admin' && (
            <div>
              <div className="subtabs">
                <button
                  className={`subtab ${adminTab === 'catalog' ? 'active' : ''}`}
                  onClick={() => setAdminTab('catalog')}
                >
                  {lang === 'ar' ? 'الخدمات والأسعار والإعدادات' : 'Services, Prices & Settings'}
                </button>
                <button
                  className={`subtab ${adminTab === 'inventory' ? 'active' : ''}`}
                  onClick={() => setAdminTab('inventory')}
                >
                  {lang === 'ar' ? 'المخزون والمستهلكات' : 'Inventory & Supplies'}
                  {lowStockCount > 0 ? ` (${lowStockCount})` : ''}
                </button>
                <button
                  className={`subtab ${adminTab === 'staff' ? 'active' : ''}`}
                  onClick={() => setAdminTab('staff')}
                >
                  {lang === 'ar' ? 'الدكتورة والطاقم' : 'Doctor & Staff'}
                </button>
              </div>
              {adminTab === 'catalog' && (
                <SettingsCatalogPage
                  lang={lang}
                  settings={settings}
                  storageMode={storageMode}
                  catalog={catalog}
                  onRefreshBootstrap={loadBootstrap}
                />
              )}
              {adminTab === 'inventory' && (
                <InventoryPage lang={lang} onRefreshBootstrap={loadBootstrap} />
              )}
              {adminTab === 'staff' && (
                <StaffPage lang={lang} onRefreshBootstrap={loadBootstrap} />
              )}
            </div>
          )}
        </div>
      </main>

      <ReceiptModal
        invoice={receiptInvoice}
        lang={lang}
        settings={settings}
        role={role}
        onUpdated={(updated) => {
          setReceiptInvoice(updated);
          setDataRevision((n) => n + 1);
          loadBootstrap();
        }}
        onClose={() => setReceiptInvoice(null)}
      />

      {toast && <div className="toast">{toast}</div>}

      {showSnakeGame && (
        <SnakeGameModal lang={lang} onClose={() => setShowSnakeGame(false)} />
      )}

      {locked && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'linear-gradient(165deg, #fceaf0 0%, #f7dfe8 55%, #fef8fa 100%)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 200,
            padding: 20,
          }}
        >
          <div className="modal-card page-enter" style={{ maxWidth: 360, textAlign: 'center', padding: '28px 24px', borderRadius: 24 }}>
            <img
              src="/jbeauty-logo.png"
              alt={settings?.clinic_name || 'Jbeauty BY.JUMANA'}
              style={{ height: 56, width: 'auto', margin: '0 auto 10px', display: 'block', objectFit: 'contain' }}
            />
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 18 }}>
              {lang === 'ar' ? 'الشاشة مقفولة — أدخل الرقم السري للمتابعة' : 'Terminal Locked — Enter PIN to unlock'}
            </p>
            <form className="form-grid" onSubmit={handleVerifyPin}>
              <input
                type="password"
                inputMode="numeric"
                className="input tabular"
                style={{ fontSize: '1.3rem', letterSpacing: 6, textAlign: 'center' }}
                autoFocus
                placeholder="••••"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                required
              />
              {pinError && <div style={{ color: 'var(--rose)', fontSize: '0.82rem', fontWeight: 700 }}>{pinError}</div>}
              <button type="submit" className="btn btn-checkout-luxury" style={{ width: '100%' }}>
                {lang === 'ar' ? 'فتح الكاشير' : 'Unlock'}
              </button>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t.pinHint}</div>
            </form>
          </div>
        </div>
      )}

      {showPinModal && (
        <div className="modal-backdrop" onClick={() => setShowPinModal(false)}>
          <div className="modal-card" style={{ maxWidth: 340 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontWeight: 800, marginBottom: 4 }}>{t.switchRole}</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 14 }}>{t.pinHint}</p>
            <form className="form-grid" onSubmit={handleVerifyPin}>
              <div>
                <label className="form-label">{t.enterPin}</label>
                <input
                  type="password"
                  inputMode="numeric"
                  className="input tabular"
                  style={{ fontSize: '1.15rem', letterSpacing: 4, textAlign: 'center' }}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  required
                />
              </div>
              {pinError && <div style={{ color: 'var(--rose)', fontSize: '0.82rem', fontWeight: 700 }}>{pinError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowPinModal(false)}>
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
export default App;
