import {
  enqueueOfflineMutation,
  getCachedResponse,
  getPendingOfflineInvoices,
  isNetworkError,
  setCachedResponse,
  setOnlineStatus,
} from './offlineSync';

const BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const canQueueOffline =
    !isGet &&
    !path.startsWith('/auth/') &&
    !path.startsWith('/admin/github-') &&
    !path.startsWith('/admin/restore');

  // If browser already knows it's offline, handle immediately without hanging
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setOnlineStatus(false);
    if (isGet) {
      return serveOfflineGet<T>(path);
    }
    if (canQueueOffline) {
      const parsedBody = options?.body ? JSON.parse(String(options.body)) : undefined;
      return enqueueOfflineMutation(method, path, parsedBody) as T;
    }
    throw new Error('لا يوجد اتصال بالإنترنت حالياً');
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), isGet ? 10000 : 12000);
    const res = await fetch(`${BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    setOnlineStatus(true);

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Request failed');
    }

    const data = await res.json();
    if (isGet) {
      setCachedResponse(path, data);
      if (path.startsWith('/invoices') && Array.isArray(data)) {
        const pending = getPendingOfflineInvoices();
        if (pending.length > 0) return [...pending, ...data] as T;
      }
    }
    return data;
  } catch (err: any) {
    if (isNetworkError(err)) {
      setOnlineStatus(false);
      if (isGet) {
        return serveOfflineGet<T>(path);
      }
      if (canQueueOffline) {
        const parsedBody = options?.body ? JSON.parse(String(options.body)) : undefined;
        return enqueueOfflineMutation(method, path, parsedBody) as T;
      }
    }
    throw err;
  }
}

function serveOfflineGet<T>(path: string): T {
  // Handle viewing an offline-created invoice directly
  if (path.startsWith('/invoices/')) {
    const idNum = Number(path.split('/')[2]);
    const offlineMatch = getPendingOfflineInvoices().find((inv) => Number(inv.id) === idNum);
    if (offlineMatch) return offlineMatch as T;
  }

  const cached = getCachedResponse<any>(path);
  if (cached !== null) {
    if (path.startsWith('/invoices') && Array.isArray(cached)) {
      const pending = getPendingOfflineInvoices();
      if (pending.length > 0) return [...pending, ...cached] as T;
    }
    return cached as T;
  }

  // Fallback for filtered lists when offline: try base endpoint cache
  const basePath = path.split('?')[0];
  const baseCached = getCachedResponse<any>(basePath);
  if (baseCached !== null) return baseCached as T;

  if (path.startsWith('/invoices')) {
    return getPendingOfflineInvoices() as T;
  }
  throw new Error('لا يوجد اتصال بالإنترنت — البيانات غير مخزنة محلياً بعد');
}

export const api = {
  getBootstrap: () => request<any>('/bootstrap'),
  getDashboard: () => request<any>('/dashboard'),

  // Clients
  getClients: (q = '') => request<any[]>(`/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createClient: (body: any) => request<any>('/clients', { method: 'POST', body: JSON.stringify(body) }),
  updateClient: (id: number, body: any) =>
    request<any>(`/clients/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteClient: (id: number) => request<any>(`/clients/${id}`, { method: 'DELETE' }),
  getClientDetails: (id: number) => request<any>(`/clients/${id}/details`),
  createClinicalRecord: (clientId: number, body: any) =>
    request<any>(`/clients/${clientId}/clinical`, { method: 'POST', body: JSON.stringify(body) }),
  deleteClinicalRecord: (id: number) => request<any>(`/clinical/${id}`, { method: 'DELETE' }),
  toggleFollowupDone: (id: number, done: boolean) =>
    request<any>(`/clinical/${id}/followup-done`, { method: 'PATCH', body: JSON.stringify({ done }) }),
  getFollowups: () => request<any[]>('/followups'),
  getRebookingDue: () => request<any[]>('/rebooking-due'),

  // Settings & PIN Auth
  getSettings: () => request<any>('/settings'),
  updateSettings: (body: any) => request<any>('/settings', { method: 'PUT', body: JSON.stringify(body) }),
  verifyPin: (pin: string) => request<any>('/auth/verify-pin', { method: 'POST', body: JSON.stringify({ pin }) }),

  // Catalog
  getCatalog: () => request<any[]>('/catalog'),
  createCatalogItem: (body: any) => request<any>('/catalog', { method: 'POST', body: JSON.stringify(body) }),
  updateCatalogItem: (id: number, body: any) =>
    request<any>(`/catalog/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteCatalogItem: (id: number) =>
    request<any>(`/catalog/${id}`, { method: 'DELETE' }),

  // Invoices
  getInvoices: (q = '', status = 'all') =>
    request<any[]>(`/invoices?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`),
  getInvoice: (id: number) => request<any>(`/invoices/${id}`),
  createInvoice: (body: any) => request<any>('/invoices', { method: 'POST', body: JSON.stringify(body) }),
  updateInvoice: (id: number, body: any) =>
    request<any>(`/invoices/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  addInvoicePayment: (id: number, body: any) =>
    request<any>(`/invoices/${id}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  refundInvoice: (id: number, reason: string, refund_method = 'original') =>
    request<any>(`/invoices/${id}/refund`, { method: 'POST', body: JSON.stringify({ reason, refund_method }) }),
  deleteInvoice: (id: number) => request<any>(`/invoices/${id}`, { method: 'DELETE' }),

  // Packages
  getPackages: () => request<any[]>('/packages'),
  redeemSession: (id: number, body: any) =>
    request<any>(`/packages/${id}/redeem`, { method: 'POST', body: JSON.stringify(body) }),
  undoPackageSession: (id: number) =>
    request<any>(`/packages/${id}/undo-session`, { method: 'POST' }),
  deletePackage: (id: number) => request<any>(`/packages/${id}`, { method: 'DELETE' }),

  // Staff
  getStaff: () => request<any[]>('/staff'),
  createStaff: (body: any) => request<any>('/staff', { method: 'POST', body: JSON.stringify(body) }),
  updateStaff: (id: number, body: any) =>
    request<any>(`/staff/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteStaff: (id: number) => request<any>(`/staff/${id}`, { method: 'DELETE' }),

  // Inventory
  getInventory: () => request<any[]>('/inventory'),
  createInventoryItem: (body: any) =>
    request<any>('/inventory', { method: 'POST', body: JSON.stringify(body) }),
  updateInventoryItem: (id: number, body: any) =>
    request<any>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteInventoryItem: (id: number) => request<any>(`/inventory/${id}`, { method: 'DELETE' }),
  adjustInventory: (id: number, delta: number, reason = '') =>
    request<any>(`/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify({ delta, reason }) }),
  getInventoryLogs: () => request<any[]>('/inventory/logs'),

  // Shifts & Expenses
  getShifts: () => request<any>('/shifts'),
  openShift: (body: any) => request<any>('/shifts/open', { method: 'POST', body: JSON.stringify(body) }),
  closeShift: (id: number, body: any) =>
    request<any>(`/shifts/${id}/close`, { method: 'POST', body: JSON.stringify(body) }),
  createExpense: (body: any) => request<any>('/expenses', { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (id: number) => request<any>(`/expenses/${id}`, { method: 'DELETE' }),
  createTreasuryMovement: (body: any) =>
    request<any>('/treasury', { method: 'POST', body: JSON.stringify(body) }),
  deleteTreasuryMovement: (id: number) =>
    request<any>(`/treasury/${id}`, { method: 'DELETE' }),

  // Appointments & Online Booking
  getPublicBookingInfo: (date: string) =>
    request<any>(`/public/booking-info?date=${encodeURIComponent(date)}`),
  createPublicBooking: (body: any) =>
    request<any>('/public/bookings', { method: 'POST', body: JSON.stringify(body) }),
  getAppointments: (status = 'all') =>
    request<any[]>(`/appointments?status=${encodeURIComponent(status)}`),
  createAppointment: (body: any) =>
    request<any>('/appointments', { method: 'POST', body: JSON.stringify(body) }),
  updateAppointment: (id: number, body: any) =>
    request<any>(`/appointments/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  updateAppointmentStatus: (id: number, status: string) =>
    request<any>(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteAppointment: (id: number) => request<any>(`/appointments/${id}`, { method: 'DELETE' }),

  // Daily / Date-Range Audit Report & Accounting P&L Summary & Admin Backup/Reset
  getAccountingSummary: (from: string, to?: string, all = false) =>
    request<any>(
      `/accounting/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to || from)}${all ? '&all=1' : ''}`
    ),
  getDailyReport: (from: string, to?: string) =>
    request<any>(`/reports/daily?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to || from)}`),
  getLedger: (from: string, to?: string) =>
    request<any>(`/ledger?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to || from)}`),
  getBackup: () => request<any>('/admin/backup'),
  restoreBackup: (backup: any) =>
    request<any>('/admin/restore', { method: 'POST', body: JSON.stringify(backup) }),
  resetTransactions: () => request<any>('/admin/reset-transactions', { method: 'POST' }),
  getSyncStatus: () => request<any>('/admin/sync-status'),
  updateGithubConfig: (body: { enabled?: boolean; repoUrl?: string; branch?: string; token?: string }) =>
    request<any>('/admin/github-config', { method: 'PUT', body: JSON.stringify(body) }),
  triggerGithubSync: () => request<any>('/admin/github-sync', { method: 'POST' }),
  restoreFromGithub: () => request<any>('/admin/github-restore', { method: 'POST' }),
};
