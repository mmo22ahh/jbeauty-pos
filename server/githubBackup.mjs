import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { activeDbPath, dbAll, dbGet, dbRun, storageMode } from './db.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.join(__dirname, '..');

let autoBackupTimer = null;
let isSyncing = false;
let lastError = '';
let cachedDefaultRepo = null;

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function detectDefaultRepoUrl() {
  if (cachedDefaultRepo !== null) return cachedDefaultRepo;
  if (process.env.GITHUB_BACKUP_REPO) {
    cachedDefaultRepo = process.env.GITHUB_BACKUP_REPO.trim();
    return cachedDefaultRepo;
  }
  try {
    const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
      cwd: PROJECT_ROOT,
      timeout: 4000,
    });
    cachedDefaultRepo = stdout.trim();
  } catch {
    cachedDefaultRepo = 'https://github.com/mmo22ahh/jbeauty-pos.git';
  }
  return cachedDefaultRepo;
}

export function parseGithubOwnerRepo(repoUrl) {
  const clean = String(repoUrl || '').trim();
  const match = clean.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?\/?$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

export function getLanUrls(port = process.env.PORT || 3456) {
  const urls = [];
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          urls.push(`http://${net.address}:${port}`);
        }
      }
    }
  } catch {
    // ignore
  }
  return urls;
}

export async function exportFullSnapshot() {
  const [
    clinic_settings_raw,
    staff,
    inventory_items,
    catalog,
    clients,
    shifts,
    invoices,
    invoice_items,
    invoice_payments,
    client_packages,
    session_redemptions,
    appointments,
    expenses,
    treasury_movements,
    clinical_records,
    inventory_logs,
    accounting_audit_log,
  ] = await Promise.all([
    dbAll('SELECT * FROM clinic_settings'),
    dbAll('SELECT * FROM staff'),
    dbAll('SELECT * FROM inventory_items'),
    dbAll('SELECT * FROM catalog'),
    dbAll('SELECT * FROM clients'),
    dbAll('SELECT * FROM shifts'),
    dbAll('SELECT * FROM invoices'),
    dbAll('SELECT * FROM invoice_items'),
    dbAll('SELECT * FROM invoice_payments'),
    dbAll('SELECT * FROM client_packages'),
    dbAll('SELECT * FROM session_redemptions'),
    dbAll('SELECT * FROM appointments'),
    dbAll('SELECT * FROM expenses'),
    dbAll('SELECT * FROM treasury_movements'),
    dbAll('SELECT * FROM clinical_records'),
    dbAll('SELECT * FROM inventory_logs'),
    dbAll('SELECT * FROM accounting_audit_log'),
  ]);

  // Never serialize github_token into git/backup files
  const clinic_settings = clinic_settings_raw.map((row) => ({
    ...row,
    github_token: '',
  }));

  return {
    version: 4,
    clinic: clinic_settings[0]?.clinic_name || 'jBeauty',
    exported_at: new Date().toISOString(),
    counts: {
      clients: clients.length,
      invoices: invoices.length,
      appointments: appointments.length,
      packages: client_packages.length,
      catalog: catalog.length,
    },
    clinic_settings,
    staff,
    inventory_items,
    catalog,
    clients,
    shifts,
    invoices,
    invoice_items,
    invoice_payments,
    client_packages,
    session_redemptions,
    appointments,
    expenses,
    treasury_movements,
    clinical_records,
    inventory_logs,
    accounting_audit_log,
  };
}

export function buildCsvFiles(snapshot) {
  const clientMap = new Map((snapshot.clients || []).map((c) => [c.id, c]));

  const invHeader = ['Invoice No', 'Date', 'Client', 'Phone', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid', 'Remaining', 'Refunded'];
  const invRows = (snapshot.invoices || []).map((inv) => {
    const c = clientMap.get(inv.client_id);
    return [
      inv.invoice_no,
      inv.created_at,
      c?.name || 'Walk-in',
      c?.phone || '',
      inv.subtotal,
      inv.discount_amount,
      inv.tax_amount || 0,
      inv.total,
      inv.paid_amount,
      inv.remaining_amount,
      inv.is_refunded ? 'Yes' : 'No',
    ].map(csvEscape).join(',');
  });
  const invoicesCsv = '\uFEFF' + [invHeader.join(','), ...invRows].join('\n');

  const cliHeader = ['ID', 'Name', 'Phone', 'Skin Type', 'Medical Alerts', 'Allergies', 'Notes', 'Created At'];
  const cliRows = (snapshot.clients || []).map((c) =>
    [c.id, c.name, c.phone, c.skin_type || '', c.medical_alerts || '', c.allergies || '', c.notes || '', c.created_at || '']
      .map(csvEscape)
      .join(',')
  );
  const clientsCsv = '\uFEFF' + [cliHeader.join(','), ...cliRows].join('\n');

  return { invoicesCsv, clientsCsv };
}

export async function restoreSnapshot(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.catalog) || !Array.isArray(b.staff)) {
    throw new Error('Invalid backup file format');
  }

  // Preserve local github config if the restored snapshot cleared token/repo
  const existingSettings = await dbGet('SELECT github_token, github_repo_url, github_branch, github_backup_enabled FROM clinic_settings WHERE id = 1');

  const tablesInDeleteOrder = [
    'accounting_audit_log',
    'clinical_records',
    'inventory_logs',
    'session_redemptions',
    'client_packages',
    'invoice_payments',
    'invoice_items',
    'appointments',
    'invoices',
    'expenses',
    'treasury_movements',
    'shifts',
    'clients',
    'catalog',
    'inventory_items',
    'staff',
    'clinic_settings',
  ];
  const tablesInInsertOrder = [...tablesInDeleteOrder].reverse();

  for (const tbl of tablesInDeleteOrder) {
    await dbRun(`DELETE FROM ${tbl}`);
  }

  for (const tbl of tablesInInsertOrder) {
    const rows = Array.isArray(b[tbl]) ? b[tbl] : [];
    if (rows.length === 0) continue;
    const tableCols = (await dbAll(`PRAGMA table_info(${tbl})`)).map((c) => c.name);
    for (const rawRow of rows) {
      const row = { ...rawRow };
      if (tbl === 'clinic_settings' && existingSettings) {
        if (!row.github_token && existingSettings.github_token) row.github_token = existingSettings.github_token;
        if (!row.github_repo_url && existingSettings.github_repo_url) row.github_repo_url = existingSettings.github_repo_url;
      }
      const keys = Object.keys(row).filter((k) => tableCols.includes(k));
      if (keys.length === 0) continue;
      const placeholders = keys.map(() => '?').join(', ');
      const values = keys.map((k) => row[k]);
      await dbRun(`INSERT INTO ${tbl} (${keys.join(', ')}) VALUES (${placeholders})`, values);
    }
  }
}

export function saveLocalBackupFiles(snapshot) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const jsonStr = JSON.stringify(snapshot, null, 2);
  const { invoicesCsv, clientsCsv } = buildCsvFiles(snapshot);
  const savedDirs = [];

  const targetDirs = [
    process.env.VERCEL ? '/tmp/jbeauty-data/backups' : path.join(PROJECT_ROOT, 'data', 'backups'),
  ];
  if (!process.env.VERCEL) {
    targetDirs.push(path.join(os.homedir(), 'Documents', 'jBeauty-Backups'));
  }

  for (const dir of targetDirs) {
    try {
      fs.mkdirSync(path.join(dir, 'daily'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'jbeauty-latest.json'), jsonStr, 'utf8');
      fs.writeFileSync(path.join(dir, 'daily', `jbeauty-${dateStr}.json`), jsonStr, 'utf8');
      fs.writeFileSync(path.join(dir, 'invoices.csv'), invoicesCsv, 'utf8');
      fs.writeFileSync(path.join(dir, 'clients.csv'), clientsCsv, 'utf8');
      savedDirs.push(dir);
    } catch {
      // Ignore secondary directory errors (e.g., restricted folder)
    }
  }

  return { dateStr, jsonStr, invoicesCsv, clientsCsv, savedDirs };
}

async function githubApiPutFile({ owner, repo, branch, token, filePath, contentText, message }) {
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'jBeauty-POS-Backup',
    'Content-Type': 'application/json',
  };

  let existingSha = undefined;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) {
    const data = await getRes.json();
    existingSha = data.sha;
  }

  const body = {
    message,
    content: Buffer.from(contentText, 'utf8').toString('base64'),
    branch,
    ...(existingSha ? { sha: existingSha } : {}),
  };

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });
  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`GitHub API ${putRes.status}: ${errText.slice(0, 180)}`);
  }
}

async function ensureGithubApiBranch({ owner, repo, branch, token }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'jBeauty-POS-Backup',
    'Content-Type': 'application/json',
  };

  const refRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, { headers });
  if (refRes.ok) return;

  // Create branch from repo default branch HEAD
  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!repoRes.ok) throw new Error(`Cannot access GitHub repo ${owner}/${repo} (${repoRes.status})`);
  const repoData = await repoRes.json();
  const defBranch = repoData.default_branch || 'main';
  const defRefRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(defBranch)}`, { headers });
  if (!defRefRes.ok) throw new Error(`Cannot read default branch ${defBranch}`);
  const defRef = await defRefRes.json();

  const createRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/refs`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ref: `refs/heads/${branch}`,
      sha: defRef.object.sha,
    }),
  });
  if (!createRes.ok && createRes.status !== 422) {
    throw new Error(`Could not create branch ${branch} (${createRes.status})`);
  }
}

async function pushViaLocalGit({ repoUrl, branch, dateStr, jsonStr, invoicesCsv, clientsCsv, commitMsg }) {
  const workDir = path.join(PROJECT_ROOT, 'data', '.backup-git');
  fs.mkdirSync(workDir, { recursive: true });

  const runGit = (args) =>
    execFileAsync('git', args, {
      cwd: workDir,
      timeout: 30000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });

  if (!fs.existsSync(path.join(workDir, '.git'))) {
    await runGit(['init']);
    await runGit(['config', 'user.name', 'jBeauty POS Backup']);
    await runGit(['config', 'user.email', 'backup@jbeauty.clinic']);
  }

  // Ensure origin matches configured repoUrl
  try {
    await runGit(['remote', 'set-url', 'origin', repoUrl]);
  } catch {
    await runGit(['remote', 'add', 'origin', repoUrl]);
  }

  // Try fetching existing backup branch so history is preserved
  let remoteExists = false;
  try {
    await runGit(['fetch', '--depth=1', 'origin', branch]);
    remoteExists = true;
  } catch {
    remoteExists = false;
  }

  if (remoteExists) {
    await runGit(['checkout', '-B', branch, 'FETCH_HEAD']);
  } else {
    try {
      await runGit(['checkout', branch]);
    } catch {
      await runGit(['checkout', '--orphan', branch]);
    }
  }

  fs.mkdirSync(path.join(workDir, 'backups', 'daily'), { recursive: true });
  fs.writeFileSync(path.join(workDir, 'backups', 'jbeauty-latest.json'), jsonStr, 'utf8');
  fs.writeFileSync(path.join(workDir, 'backups', 'daily', `jbeauty-${dateStr}.json`), jsonStr, 'utf8');
  fs.writeFileSync(path.join(workDir, 'backups', 'invoices.csv'), invoicesCsv, 'utf8');
  fs.writeFileSync(path.join(workDir, 'backups', 'clients.csv'), clientsCsv, 'utf8');
  fs.writeFileSync(
    path.join(workDir, 'README.md'),
    `# jBeauty Clinic Automatic Data Backups\n\n- Latest full restore snapshot: \`backups/jbeauty-latest.json\`\n- Daily snapshots: \`backups/daily/\`\n- Invoices Excel/CSV: \`backups/invoices.csv\`\n- Clients Excel/CSV: \`backups/clients.csv\`\n- Last synced: ${new Date().toISOString()}\n`,
    'utf8'
  );

  await runGit(['add', '-A']);
  try {
    await runGit(['commit', '-m', commitMsg]);
  } catch (err) {
    // If nothing changed since last commit, still ensure remote is up to date
    if (!String(err?.stdout || err?.message || '').includes('nothing to commit')) {
      throw err;
    }
  }
  await runGit(['push', '-u', 'origin', branch]);
}

export async function runBackupAndSync({ manual = false, reason = 'auto' } = {}) {
  if (isSyncing) {
    return { ok: false, skipped: true, message: 'Backup already in progress' };
  }
  isSyncing = true;
  lastError = '';

  try {
    const settings = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
    const enabled = settings?.github_backup_enabled !== 0;
    const repoUrl = (settings?.github_repo_url || '').trim() || (await detectDefaultRepoUrl());
    const branch = (settings?.github_branch || '').trim() || 'data-backups';
    const token = (settings?.github_token || '').trim() || (process.env.GITHUB_BACKUP_TOKEN || '').trim();

    const snapshot = await exportFullSnapshot();
    const { dateStr, jsonStr, invoicesCsv, clientsCsv, savedDirs } = saveLocalBackupFiles(snapshot);
    const nowIso = new Date().toISOString();

    if (!enabled && !manual) {
      await dbRun('UPDATE clinic_settings SET last_backup_at = ?, last_backup_status = ? WHERE id = 1', [
        nowIso,
        'local-only',
      ]);
      return { ok: true, mode: 'local-only', savedDirs, counts: snapshot.counts, timestamp: nowIso };
    }

    const commitMsg = `jBeauty backup (${reason}) — ${snapshot.counts.invoices} invoices, ${snapshot.counts.clients} clients — ${dateStr}`;
    let githubSynced = false;

    if (token) {
      const parsed = parseGithubOwnerRepo(repoUrl);
      if (!parsed) throw new Error('Invalid GitHub repository URL');
      await ensureGithubApiBranch({ ...parsed, branch, token });
      await githubApiPutFile({ ...parsed, branch, token, filePath: 'backups/jbeauty-latest.json', contentText: jsonStr, message: commitMsg });
      await githubApiPutFile({ ...parsed, branch, token, filePath: `backups/daily/jbeauty-${dateStr}.json`, contentText: jsonStr, message: commitMsg });
      await githubApiPutFile({ ...parsed, branch, token, filePath: 'backups/invoices.csv', contentText: invoicesCsv, message: commitMsg });
      await githubApiPutFile({ ...parsed, branch, token, filePath: 'backups/clients.csv', contentText: clientsCsv, message: commitMsg });
      githubSynced = true;
    } else if (!process.env.VERCEL && repoUrl) {
      await pushViaLocalGit({ repoUrl, branch, dateStr, jsonStr, invoicesCsv, clientsCsv, commitMsg });
      githubSynced = true;
    } else if (process.env.VERCEL && !token) {
      throw new Error('Add a GitHub Personal Access Token in Sync Settings to enable cloud GitHub backup.');
    }

    const statusStr = githubSynced ? `github-ok:${branch}` : 'local-ok';
    await dbRun('UPDATE clinic_settings SET last_backup_at = ?, last_backup_status = ? WHERE id = 1', [
      nowIso,
      statusStr,
    ]);

    return {
      ok: true,
      githubSynced,
      repoUrl,
      branch,
      savedDirs,
      counts: snapshot.counts,
      timestamp: nowIso,
    };
  } catch (err) {
    lastError = err?.message || String(err);
    try {
      await dbRun('UPDATE clinic_settings SET last_backup_status = ? WHERE id = 1', [`error:${lastError.slice(0, 120)}`]);
    } catch {
      // ignore
    }
    return { ok: false, error: lastError };
  } finally {
    isSyncing = false;
  }
}

export async function restoreFromGithub() {
  const settings = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
  const repoUrl = (settings?.github_repo_url || '').trim() || (await detectDefaultRepoUrl());
  const branch = (settings?.github_branch || '').trim() || 'data-backups';
  const token = (settings?.github_token || '').trim() || (process.env.GITHUB_BACKUP_TOKEN || '').trim();
  const parsed = parseGithubOwnerRepo(repoUrl);

  let rawJson = '';

  if (token && parsed) {
    const res = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents/backups/jbeauty-latest.json?ref=${encodeURIComponent(branch)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'jBeauty-POS-Backup',
        },
      }
    );
    if (!res.ok) throw new Error(`Could not fetch backup from GitHub (${res.status})`);
    rawJson = await res.text();
  } else if (!process.env.VERCEL && repoUrl) {
    const workDir = path.join(PROJECT_ROOT, 'data', '.backup-git');
    fs.mkdirSync(workDir, { recursive: true });
    const runGit = (args) =>
      execFileAsync('git', args, {
        cwd: workDir,
        timeout: 30000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      });
    if (!fs.existsSync(path.join(workDir, '.git'))) {
      await runGit(['init']);
    }
    try {
      await runGit(['remote', 'set-url', 'origin', repoUrl]);
    } catch {
      await runGit(['remote', 'add', 'origin', repoUrl]);
    }
    await runGit(['fetch', '--depth=1', 'origin', branch]);
    const { stdout } = await runGit(['show', 'FETCH_HEAD:backups/jbeauty-latest.json']);
    rawJson = stdout;
  } else if (parsed) {
    const res = await fetch(
      `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(branch)}/backups/jbeauty-latest.json`
    );
    if (!res.ok) throw new Error(`Could not download backup (${res.status})`);
    rawJson = await res.text();
  } else {
    throw new Error('GitHub repository URL is not configured');
  }

  const snapshot = JSON.parse(rawJson);
  await restoreSnapshot(snapshot);
  return {
    ok: true,
    exported_at: snapshot.exported_at,
    counts: snapshot.counts || {
      clients: (snapshot.clients || []).length,
      invoices: (snapshot.invoices || []).length,
    },
  };
}

export function scheduleAutoBackup(reason = 'auto') {
  if (autoBackupTimer) clearTimeout(autoBackupTimer);
  autoBackupTimer = setTimeout(() => {
    autoBackupTimer = null;
    runBackupAndSync({ manual: false, reason }).catch(() => {});
  }, 6000);
}

// When running locally, automatically retry failed GitHub pushes every 60s once internet returns
if (!process.env.VERCEL) {
  setInterval(async () => {
    if (isSyncing) return;
    try {
      const s = await dbGet('SELECT github_backup_enabled, last_backup_status FROM clinic_settings WHERE id = 1');
      if (s?.github_backup_enabled !== 0 && String(s?.last_backup_status || '').startsWith('error:')) {
        await runBackupAndSync({ manual: false, reason: 'reconnect-retry' });
      }
    } catch {
      // ignore
    }
  }, 60000);
}

export async function getSyncStatus() {
  const [settings, cRow, iRow, aRow, pRow] = await Promise.all([
    dbGet('SELECT * FROM clinic_settings WHERE id = 1'),
    dbGet('SELECT COUNT(*) as c FROM clients'),
    dbGet('SELECT COUNT(*) as c FROM invoices'),
    dbGet('SELECT COUNT(*) as c FROM appointments'),
    dbGet('SELECT COUNT(*) as c FROM client_packages'),
  ]);

  const defaultRepo = await detectDefaultRepoUrl();
  const port = process.env.PORT || 3456;

  return {
    storageMode,
    dbPath: storageMode === 'local' ? activeDbPath : '',
    localBackupDir: process.env.VERCEL ? '' : path.join(os.homedir(), 'Documents', 'jBeauty-Backups'),
    localUrl: `http://localhost:${port}`,
    lanUrls: process.env.VERCEL ? [] : getLanUrls(port),
    counts: {
      clients: Number(cRow?.c || 0),
      invoices: Number(iRow?.c || 0),
      appointments: Number(aRow?.c || 0),
      packages: Number(pRow?.c || 0),
    },
    github: {
      enabled: settings?.github_backup_enabled !== 0,
      repoUrl: (settings?.github_repo_url || '').trim() || defaultRepo,
      branch: (settings?.github_branch || '').trim() || 'data-backups',
      hasToken: Boolean((settings?.github_token || '').trim() || (process.env.GITHUB_BACKUP_TOKEN || '').trim()),
      lastBackupAt: settings?.last_backup_at || '',
      lastBackupStatus: settings?.last_backup_status || '',
      lastError,
      isSyncing,
    },
  };
}
