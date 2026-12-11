// Offline-First Cache + Persistent Write Queue + Automatic Sync Engine for jBeauty POS

const CACHE_KEY = 'jbeauty_offline_cache_v1';
const QUEUE_KEY = 'jbeauty_offline_queue_v1';
const OFFLINE_INVOICES_KEY = 'jbeauty_offline_invoices_v1';

export interface OfflineQueueItem {
  id: string;
  method: string;
  path: string;
  body: any;
  createdAt: string;
  tempId?: number;
  entityType?: 'client' | 'invoice' | 'appointment' | 'other';
}

export interface OfflineState {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  lastSyncedAt: string;
}

let onlineState = typeof navigator !== 'undefined' ? navigator.onLine : true;
let syncingFlag = false;
let lastSyncedAt = '';
let pollTimer: ReturnType<typeof setInterval> | null = null;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: any) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOfflineQueue(): OfflineQueueItem[] {
  return readJson<OfflineQueueItem[]>(QUEUE_KEY, []);
}

function saveOfflineQueue(items: OfflineQueueItem[]) {
  writeJson(QUEUE_KEY, items);
  emitState();
}

export function getPendingOfflineInvoices(): any[] {
  return readJson<any[]>(OFFLINE_INVOICES_KEY, []);
}

function savePendingOfflineInvoices(list: any[]) {
  writeJson(OFFLINE_INVOICES_KEY, list);
}

export function getCachedResponse<T>(path: string): T | null {
  const store = readJson<Record<string, T>>(CACHE_KEY, {});
  return path in store ? store[path] : null;
}

export function setCachedResponse(path: string, data: any) {
  const store = readJson<Record<string, any>>(CACHE_KEY, {});
  store[path] = data;
  writeJson(CACHE_KEY, store);
}

export function getOfflineState(): OfflineState {
  return {
    isOnline: onlineState,
    pendingCount: getOfflineQueue().length,
    isSyncing: syncingFlag,
    lastSyncedAt,
  };
}

export function setOnlineStatus(online: boolean) {
  if (onlineState !== online) {
    onlineState = online;
    emitState();
  }
}

function emitState() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jbeauty-offline-state', { detail: getOfflineState() }));
  }
}

function emitSyncDone(syncedCount: number) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jbeauty-sync-completed', { detail: { syncedCount } }));
  }
}

export function isNetworkError(err: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  if (err.name === 'AbortError' || err.name === 'TypeError') return true;
  const msg = String(err.message || err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('fetch') ||
    msg.includes('offline')
  );
}

export function enqueueOfflineMutation(method: string, path: string, body: any): any {
  const nowIso = new Date().toISOString();
  const tempId = -Date.now();
  const queue = getOfflineQueue();

  let entityType: OfflineQueueItem['entityType'] = 'other';
  let optimisticResult: any = { ok: true, offline_pending: true, id: tempId };

  if (method === 'POST' && path === '/invoices') {
    entityType = 'invoice';
    const bootstrap = getCachedResponse<any>('/bootstrap');
    const clientsList: any[] = bootstrap?.clients || [];
    const matchedClient = body?.client_id
      ? clientsList.find((c) => Number(c.id) === Number(body.client_id))
      : null;

    const items = (body?.items || []).map((it: any, idx: number) => ({
      id: tempId - idx,
      item_type: it.item_type || 'service',
      name_ar: it.name_ar || '',
      name_en: it.name_en || it.name_ar || '',
      unit_price: Number(it.unit_price || 0),
      qty: Number(it.qty || 1),
      line_total: Number(it.unit_price || 0) * Number(it.qty || 1),
      staff_id: it.staff_id || null,
    }));
    const subtotal = items.reduce((s: number, it: any) => s + it.line_total, 0);
    const discount = Number(body?.discount_amount || 0);
    const taxRate = Number(bootstrap?.settings?.tax_rate || 0);
    const taxable = Math.max(0, subtotal - discount);
    const taxAmount = Math.round((taxable * taxRate) / 100);
    const total = taxable + taxAmount;

    const rawPayments = Array.isArray(body?.payments) && body.payments.length > 0
      ? body.payments
      : [{ method: body?.payment_method || 'cash', amount: body?.paid_amount ?? total }];
    const paidSum = Math.min(
      total,
      rawPayments.reduce((s: number, p: any) => s + Math.max(0, Number(p.amount || 0)), 0)
    );
    const remaining = Math.max(0, total - paidSum);

    const offlineInvNo = `OFF-${String(Date.now()).slice(-5)}`;
    optimisticResult = {
      id: tempId,
      invoice_no: offlineInvNo,
      client_id: body?.client_id || null,
      client_name: matchedClient?.name || body?.client_name || 'عميل نقدي',
      client_phone: matchedClient?.phone || body?.client_phone || '',
      subtotal,
      discount_amount: discount,
      tax_amount: taxAmount,
      total,
      paid_amount: paidSum,
      remaining_amount: remaining,
      notes: body?.notes || '',
      is_refunded: 0,
      offline_pending: true,
      created_at: nowIso.replace('T', ' ').slice(0, 19),
      items,
      payments: rawPayments.map((p: any, idx: number) => ({
        id: tempId - 100 - idx,
        method: p.method || 'cash',
        amount: Number(p.amount || 0),
        created_at: nowIso,
      })),
    };

    const pendingInvs = getPendingOfflineInvoices();
    savePendingOfflineInvoices([optimisticResult, ...pendingInvs]);

    if (bootstrap) {
      bootstrap.invoicesCount = Number(bootstrap.invoicesCount || 0) + 1;
      setCachedResponse('/bootstrap', bootstrap);
    }
  } else if (method === 'POST' && path === '/clients') {
    entityType = 'client';
    optimisticResult = {
      id: tempId,
      name: body?.name || '',
      phone: body?.phone || '',
      skin_type: body?.skin_type || '',
      medical_alerts: body?.medical_alerts || '',
      allergies: body?.allergies || '',
      notes: body?.notes || '',
      balance_due: 0,
      active_packages: 0,
      offline_pending: true,
      created_at: nowIso,
    };
    const bootstrap = getCachedResponse<any>('/bootstrap');
    if (bootstrap && Array.isArray(bootstrap.clients)) {
      bootstrap.clients = [optimisticResult, ...bootstrap.clients];
      setCachedResponse('/bootstrap', bootstrap);
    }
  } else if (method === 'POST' && path === '/appointments') {
    entityType = 'appointment';
    optimisticResult = {
      id: tempId,
      booking_code: `OFF-${String(Date.now()).slice(-4)}`,
      ...body,
      status: body?.status || 'confirmed',
      offline_pending: true,
      created_at: nowIso,
    };
  }

  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method,
    path,
    body,
    createdAt: nowIso,
    tempId,
    entityType,
  });
  saveOfflineQueue(queue);
  return optimisticResult;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  if (syncingFlag) {
    return { synced: 0, remaining: getOfflineQueue().length };
  }
  const queue = getOfflineQueue();
  if (queue.length === 0) {
    return { synced: 0, remaining: 0 };
  }

  syncingFlag = true;
  emitState();

  const tempClientIdMap = new Map<number, number>();
  let synced = 0;
  const remaining: OfflineQueueItem[] = [];
  let abortedOffline = false;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (abortedOffline) {
      remaining.push(item);
      continue;
    }

    // Rewrite any temporary offline client IDs to their real newly created server IDs
    let bodyToSend = item.body;
    if (bodyToSend && typeof bodyToSend === 'object' && bodyToSend.client_id && tempClientIdMap.has(Number(bodyToSend.client_id))) {
      bodyToSend = { ...bodyToSend, client_id: tempClientIdMap.get(Number(bodyToSend.client_id)) };
    }

    try {
      const res = await fetch(`/api${item.path}`, {
        method: item.method,
        headers: { 'Content-Type': 'application/json' },
        body: bodyToSend !== undefined ? JSON.stringify(bodyToSend) : undefined,
      });

      if (res.ok) {
        setOnlineStatus(true);
        const data = await res.json().catch(() => null);
        if (item.entityType === 'client' && item.tempId && data?.id) {
          tempClientIdMap.set(item.tempId, Number(data.id));
        }
        if (item.entityType === 'invoice' && item.tempId) {
          const kept = getPendingOfflineInvoices().filter((inv) => Number(inv.id) !== Number(item.tempId));
          savePendingOfflineInvoices(kept);
        }
        synced++;
      } else if (res.status >= 500) {
        // Server temporary error: keep item and stop flushing for now
        abortedOffline = true;
        remaining.push(item);
      } else {
        // 4xx validation/duplicate error: drop this item so it doesn't block the queue
        if (item.entityType === 'invoice' && item.tempId) {
          const kept = getPendingOfflineInvoices().filter((inv) => Number(inv.id) !== Number(item.tempId));
          savePendingOfflineInvoices(kept);
        }
      }
    } catch {
      setOnlineStatus(false);
      abortedOffline = true;
      remaining.push(item);
    }
  }

  if (remaining.length === 0) {
    savePendingOfflineInvoices([]);
  }
  saveOfflineQueue(remaining);

  if (synced > 0) {
    lastSyncedAt = new Date().toISOString();
    emitSyncDone(synced);
  }

  syncingFlag = false;
  emitState();
  return { synced, remaining: remaining.length };
}

async function checkConnectivityAndSync() {
  if (syncingFlag) return;
  const needCheck = !onlineState || getOfflineQueue().length > 0;
  if (!needCheck) return;

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/settings', { cache: 'no-store', signal: controller.signal });
    clearTimeout(t);
    if (res.ok) {
      setOnlineStatus(true);
      if (getOfflineQueue().length > 0) {
        await flushOfflineQueue();
      }
    }
  } catch {
    setOnlineStatus(false);
  }
}

export function startOfflineSyncEngine() {
  if (typeof window === 'undefined') return;
  if (pollTimer) return;

  window.addEventListener('online', () => {
    setOnlineStatus(true);
    flushOfflineQueue().catch(() => {});
  });

  window.addEventListener('offline', () => {
    setOnlineStatus(false);
  });

  // Periodic background connectivity & auto-flush every 10 seconds
  pollTimer = setInterval(() => {
    checkConnectivityAndSync().catch(() => {});
  }, 10000);

  // Also attempt flush on startup if anything was queued before closing the app
  if (navigator.onLine && getOfflineQueue().length > 0) {
    setTimeout(() => {
      flushOfflineQueue().catch(() => {});
    }, 1500);
  }
}
