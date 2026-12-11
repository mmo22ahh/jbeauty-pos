import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Server,
  Upload,
} from 'lucide-react';
import { Lang } from '../types';
import { api } from '../api';

interface SyncServerPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SyncServerPage({ lang, onRefreshBootstrap, onNotify }: SyncServerPageProps) {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [enabled, setEnabled] = useState(true);
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('data-backups');
  const [token, setToken] = useState('');

  const restoreInputRef = useRef<HTMLInputElement>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const s = await api.getSyncStatus();
      setStatus(s);
      setEnabled(Boolean(s.github?.enabled));
      setRepoUrl(s.github?.repoUrl || '');
      setBranch(s.github?.branch || 'data-backups');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSaveGithubConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setErrorMsg('');
    try {
      const payload: any = { enabled, repoUrl, branch };
      if (token.trim()) payload.token = token.trim();
      const updated = await api.updateGithubConfig(payload);
      setStatus(updated);
      setToken('');
      await onRefreshBootstrap();
      onNotify(lang === 'ar' ? 'تم حفظ إعدادات النسخ الاحتياطي' : 'Backup settings saved');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setErrorMsg('');
    try {
      const res = await api.triggerGithubSync();
      await loadStatus();
      await onRefreshBootstrap();
      onNotify(
        res.githubSynced
          ? lang === 'ar'
            ? 'تم رفع كل البيانات على GitHub وحفظ نسخة على جهازك بنجاح'
            : 'All clinic data synced to GitHub and saved locally'
          : lang === 'ar'
            ? 'تم حفظ نسخة احتياطية على جهازك'
            : 'Saved local backup'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || (lang === 'ar' ? 'تعذر الرفع على GitHub' : 'GitHub sync failed'));
      await loadStatus();
    } finally {
      setSyncing(false);
    }
  };

  const handleRestoreFromGithub = async () => {
    const ok = window.confirm(
      lang === 'ar'
        ? 'سيتم استرجاع آخر نسخة محفوظة من GitHub (العملاء، الفواتير، الحجوزات، الباقات، الخزنة). هل تريد المتابعة؟'
        : 'This will restore the latest backup from GitHub (clients, invoices, bookings, packages, treasury). Continue?'
    );
    if (!ok) return;
    setRestoring(true);
    setErrorMsg('');
    try {
      await api.restoreFromGithub();
      await loadStatus();
      await onRefreshBootstrap();
      onNotify(lang === 'ar' ? 'تم استرجاع كل البيانات من GitHub بنجاح' : 'Data restored from GitHub successfully');
    } catch (err: any) {
      setErrorMsg(err?.message || (lang === 'ar' ? 'تعذر الاسترجاع من GitHub' : 'Restore failed'));
    } finally {
      setRestoring(false);
    }
  };

  const handleDownloadJson = async () => {
    const data = await api.getBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jBeauty-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUploadJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      await api.restoreBackup(parsed);
      await loadStatus();
      await onRefreshBootstrap();
      onNotify(lang === 'ar' ? 'تم استرجاع الملف بنجاح' : 'Backup file restored');
    } catch {
      setErrorMsg(lang === 'ar' ? 'ملف النسخة غير صالح' : 'Invalid backup JSON file');
    } finally {
      e.target.value = '';
    }
  };

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify(lang === 'ar' ? 'تم نسخ الرابط' : 'Link copied');
    } catch {
      // ignore
    }
  };

  const isLocal = status?.storageMode === 'local';
  const isTurso = status?.storageMode === 'turso';
  const lastSyncOk = String(status?.github?.lastBackupStatus || '').startsWith('github-ok');
  const lastBackupFormatted = status?.github?.lastBackupAt
    ? new Date(status.github.lastBackupAt).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')
    : lang === 'ar'
      ? 'لم يتم الرفع بعد'
      : 'Not synced yet';

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>{lang === 'ar' ? 'التشغيل (لوكال / سيرفر) والنسخ التلقائي على GitHub' : 'Local / Server Mode & Automatic GitHub Backup'}</h2>
          <p>
            {lang === 'ar'
              ? 'تحكم في مكان حفظ البيانات، اربط أجهزة العيادة محلياً أو أونلاين، واطمئن أن كل فاتورة وعميل بيترفع تلقائي على GitHub'
              : 'Control local vs cloud server mode, connect clinic devices over Wi-Fi or internet, and auto-sync all data to GitHub'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleSyncNow} disabled={syncing}>
          <CloudUpload size={16} />
          {syncing
            ? lang === 'ar'
              ? 'جاري الرفع على GitHub...'
              : 'Syncing to GitHub...'
            : lang === 'ar'
              ? 'رفع نسخة على GitHub الآن'
              : 'Backup to GitHub Now'}
        </button>
      </div>

      {errorMsg && (
        <div
          className="card"
          style={{ background: '#fff5f7', borderColor: '#f3c3cf', color: '#9f1239', fontSize: '0.88rem', fontWeight: 600 }}
        >
          {errorMsg}
        </div>
      )}

      {/* Live Data Counters */}
      {status && (
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-label">{lang === 'ar' ? 'إجمالي الفواتير المحفوظة' : 'Saved Invoices'}</span>
            <span className="stat-value tabular">{status.counts?.invoices ?? 0}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">{lang === 'ar' ? 'العملاء المسجلين' : 'Saved Clients'}</span>
            <span className="stat-value tabular">{status.counts?.clients ?? 0}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">{lang === 'ar' ? 'الحجوزات' : 'Bookings'}</span>
            <span className="stat-value tabular">{status.counts?.appointments ?? 0}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">{lang === 'ar' ? 'باقات الجلسات' : 'Packages'}</span>
            <span className="stat-value tabular">{status.counts?.packages ?? 0}</span>
          </div>
        </div>
      )}

      {/* Card 1: Local vs Server Mode */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          {isLocal ? <HardDrive size={19} color="#4A182B" /> : <Server size={19} color="#4A182B" />}
          <div>
            <h3 style={{ fontWeight: 800, fontSize: '1rem' }}>
              {lang === 'ar' ? 'وضع التشغيل الحالي: ' : 'Current Mode: '}
              <span style={{ color: '#4A182B' }}>
                {isLocal
                  ? lang === 'ar'
                    ? 'تشغيل محلي على جهازك (Local — شغال بدون إنترنت)'
                    : 'Local Mode (Offline-Ready on this computer)'
                  : isTurso
                    ? lang === 'ar'
                      ? 'سيرفر سحابي دائم (Vercel + Turso)'
                      : 'Permanent Cloud Server (Vercel + Turso)'
                    : lang === 'ar'
                      ? 'سيرفر سحابي مؤقت (يحتاج ربط Turso)'
                      : 'Temporary Cloud Storage (Connect Turso)'}
              </span>
            </h3>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 12, fontSize: '0.88rem' }}>
          {isLocal && status?.dbPath && (
            <div style={{ background: '#FAF6F8', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontWeight: 700, marginBottom: 4, color: '#4A182B' }}>
                {lang === 'ar' ? 'مكان قاعدة البيانات والنسخ المحلية على جهازك:' : 'Local Database & Backup Folder:'}
              </div>
              <div className="tabular" style={{ direction: 'ltr', textAlign: 'left', fontSize: '0.82rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                DB: {status.dbPath}
              </div>
              {status.localBackupDir && (
                <div className="tabular" style={{ direction: 'ltr', textAlign: 'left', fontSize: '0.82rem', color: 'var(--text-muted)', wordBreak: 'break-all', marginTop: 4 }}>
                  Backups: {status.localBackupDir}
                </div>
              )}
            </div>
          )}

          {isLocal && (
            <div style={{ background: '#FFF', border: '1px solid #F4C9D6', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontWeight: 700, color: '#4A182B', marginBottom: 6 }}>
                {lang === 'ar'
                  ? 'ربط الموبايل (Android APK) وجهاز الويندوز (EXE) بنفس الجهاز على واي فاي العيادة:'
                  : 'Connect Android APK & Windows EXE on Clinic Wi-Fi (Local Network):'}
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.83rem', marginBottom: 10 }}>
                {lang === 'ar'
                  ? 'لو عايز تشغل الكاشير لوكال جوا العيادة بدون سيرفر خارجي، انسخ الرابط ده وحطه في برنامج الأندرويد أو الويندوز، وكل الأجهزة هتسجل في نفس قاعدة البيانات فوراً:'
                  : 'To run locally across clinic devices without internet, paste this Wi-Fi address into the Android or Windows app:'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(status?.lanUrls?.length ? status.lanUrls : [status?.localUrl || 'http://localhost:3456']).map((u: string) => (
                  <div
                    key={u}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      background: '#FDF2F6',
                      border: '1px solid #F4C9D6',
                      borderRadius: 8,
                      padding: '6px 10px',
                      direction: 'ltr',
                    }}
                  >
                    <code style={{ fontWeight: 700, color: '#4A182B', fontSize: '0.86rem' }}>{u}</code>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyText(u)}>
                      <Copy size={13} />
                      {lang === 'ar' ? 'نسخ' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.65 }}>
            {lang === 'ar'
              ? '• للتبديل بين الوضع المحلي ووضع السيرفر في برنامج الماك أو الويندوز: اضغط قائمة jBeauty بالأعلى ثم «إعدادات السيرفر» (أو Cmd+, على ماك / Ctrl+, على ويندوز). وفي برنامج الأندرويد اضغط زرار «السيرفر» في الشريط العلوي.'
              : '• To switch between Local and Cloud Server on Mac/Windows: press Cmd+, (Mac) or Ctrl+, (Windows). On Android tap the "Server" button in the top bar.'}
          </div>
        </div>
      </div>

      {/* Card 2: Automatic GitHub Backup */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <CloudUpload size={19} color="#4A182B" />
            <div>
              <h3 style={{ fontWeight: 800, fontSize: '1rem' }}>
                {lang === 'ar' ? 'النسخ الاحتياطي التلقائي على GitHub' : 'Automatic GitHub Cloud Backup'}
              </h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {lang === 'ar'
                  ? 'يرفع نسخة كاملة من العملاء والفواتير والحجوزات والباقات والخزنة تلقائياً بعد كل عملية'
                  : 'Automatically uploads full JSON + Excel CSV backups of clients, invoices, bookings & shifts after every change'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
            {lastSyncOk ? (
              <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={13} />
                {lang === 'ar' ? 'متزامن على GitHub' : 'Synced to GitHub'}
              </span>
            ) : (
              <span className="badge">{lang === 'ar' ? 'في انتظار أول رفع' : 'Ready to sync'}</span>
            )}
            <span style={{ color: 'var(--text-muted)' }}>{lastBackupFormatted}</span>
          </div>
        </div>

        <form className="form-grid" onSubmit={handleSaveGithubConfig}>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              background: '#FAF6F8',
              borderRadius: 10,
              border: '1px solid var(--border)',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '0.9rem',
            }}
          >
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              style={{ width: 17, height: 17, accentColor: '#4A182B' }}
            />
            <span>
              {lang === 'ar'
                ? 'تفعيل الرفع التلقائي على GitHub بعد كل فاتورة أو تعديل (خلال 6 ثواني)'
                : 'Enable automatic push to GitHub after every invoice or edit'}
            </span>
          </label>

          <div className="form-row">
            <div>
              <label className="form-label">
                {lang === 'ar' ? 'رابط مستودع GitHub لحفظ البيانات (يفضّل Private Repo)' : 'GitHub Backup Repository URL (Private Recommended)'}
              </label>
              <input
                className="input"
                style={{ direction: 'ltr', textAlign: 'left' }}
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/mmo22ahh/jbeauty-pos.git"
                required
              />
            </div>
            <div>
              <label className="form-label">{lang === 'ar' ? 'اسم الفرع (Branch)' : 'Backup Branch'}</label>
              <input
                className="input"
                style={{ direction: 'ltr', textAlign: 'left' }}
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="data-backups"
                required
              />
            </div>
          </div>

          <div>
            <label className="form-label">
              {lang === 'ar'
                ? 'GitHub Token (اختياري — مطلوب فقط لو شغال على Vercel، على الماك شغال بدون Token تلقائياً)'
                : 'GitHub Token (Optional — only needed on Vercel cloud; local Mac pushes automatically)'}
            </label>
            <input
              type="password"
              className="input"
              style={{ direction: 'ltr', textAlign: 'left' }}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={
                status?.github?.hasToken
                  ? lang === 'ar'
                    ? '•••••••• (محفوظ مسبقاً — اتركه فارغاً للإبقاء عليه)'
                    : '•••••••• (Saved — leave blank to keep)'
                  : 'ghp_...'
              }
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={savingConfig}>
                {savingConfig ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleSyncNow} disabled={syncing}>
                <RefreshCw size={15} />
                {syncing ? (lang === 'ar' ? 'جاري الرفع...' : 'Syncing...') : lang === 'ar' ? 'رفع نسخة الآن' : 'Sync Now'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleRestoreFromGithub} disabled={restoring}>
                <RotateCcw size={15} />
                {restoring ? (lang === 'ar' ? 'جاري الاسترجاع...' : 'Restoring...') : lang === 'ar' ? 'استرجاع من GitHub' : 'Restore from GitHub'}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadJson}>
                <Download size={14} />
                {lang === 'ar' ? 'تحميل ملف JSON' : 'Download JSON'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => restoreInputRef.current?.click()}>
                <Upload size={14} />
                {lang === 'ar' ? 'استرجاع ملف' : 'Restore File'}
              </button>
              <input ref={restoreInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleUploadJson} />
            </div>
          </div>
        </form>
      </div>

      {loading && <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{lang === 'ar' ? 'جاري تحميل الحالة...' : 'Loading status...'}</div>}
    </div>
  );
}
