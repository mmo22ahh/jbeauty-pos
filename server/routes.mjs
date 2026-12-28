import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dbAll, dbGet, dbRun, storageMode } from './db.mjs';
import {
  exportFullSnapshot,
  getSyncStatus,
  restoreFromGithub,
  restoreSnapshot,
  runBackupAndSync,
  scheduleAutoBackup,
} from './githubBackup.mjs';

const __routesDir = path.dirname(fileURLToPath(import.meta.url));
function computeBuildVersion() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) {
    return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 10);
  }
  try {
    const html = fs.readFileSync(path.join(__routesDir, '..', 'dist', 'index.html'), 'utf8');
    return crypto.createHash('sha1').update(html).digest('hex').slice(0, 10);
  } catch {
    return 'dev-local';
  }
}

export const router = express.Router();

// Live build version endpoint for automatic zero-touch OTA updates across Mac, Windows & Android
router.get('/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({ version: computeBuildVersion(), storageMode });
});

// Native Android Tablet APK auto-update manifest endpoint
router.get('/android-update', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const manifestPath = path.join(__routesDir, '..', 'public', 'downloads', 'android-version.json');
    if (fs.existsSync(manifestPath)) {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      return res.json(raw);
    }
  } catch {
    // fallback below
  }
  res.json({
    versionCode: 206,
    versionName: '2.0.6',
    apkUrl: 'https://jbeauty-pos.vercel.app/downloads/jBeauty.apk',
    notesAr: 'إضافة حاسبة تكلفة الخامات لكل خدمة وقائمة الأرباح والخسائر (P&L) في الحسابات.',
  });
});

// Auto-backup locally + push to GitHub after any successful data change
router.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const p = req.path || '';
    if (!p.startsWith('/auth/') && !p.startsWith('/admin/github-')) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          scheduleAutoBackup(`${req.method} ${p}`);
        }
      });
    }
  }
  next();
});

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const VALID_METHODS = ['cash', 'visa', 'instapay', 'wallet'];
const METHOD_AR = { cash: 'كاش', visa: 'فيزا', instapay: 'إنستا باي', wallet: 'فودافون كاش', mixed: 'دفع مقسّم' };
const METHOD_EN = { cash: 'Cash', visa: 'Visa', instapay: 'InstaPay', wallet: 'Vodafone Cash', mixed: 'Split' };

function roundMoney(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function cleanMethod(m) {
  return VALID_METHODS.includes(String(m || '')) ? String(m) : 'cash';
}

function derivePaymentMethod(paymentRows) {
  const positiveMethods = Array.from(
    new Set(paymentRows.filter((p) => Number(p.amount) > 0).map((p) => cleanMethod(p.method)))
  );
  if (positiveMethods.length === 0) return 'cash';
  if (positiveMethods.length === 1) return positiveMethods[0];
  return 'mixed';
}

function summarizePayments(paymentRows, lang = 'ar') {
  const labels = lang === 'ar' ? METHOD_AR : METHOD_EN;
  const byM = new Map();
  for (const p of paymentRows) {
    const amt = roundMoney(p.amount);
    if (amt <= 0) continue;
    const m = cleanMethod(p.method);
    byM.set(m, roundMoney((byM.get(m) || 0) + amt));
  }
  if (byM.size === 0) return lang === 'ar' ? 'بدون دفع (آجل)' : 'Unpaid';
  return Array.from(byM.entries())
    .map(([m, amt]) => `${labels[m] || m} ${amt}`)
    .join(' + ');
}

async function logAccountingAudit({ entityType, entityId = null, referenceNo = '', action, summaryAr, summaryEn, oldSnapshot = null, newSnapshot = null }) {
  try {
    await dbRun(
      `INSERT INTO accounting_audit_log (entity_type, entity_id, reference_no, action, summary_ar, summary_en, old_snapshot, new_snapshot)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entityType,
        entityId,
        referenceNo,
        action,
        summaryAr,
        summaryEn,
        oldSnapshot ? JSON.stringify(oldSnapshot) : '',
        newSnapshot ? JSON.stringify(newSnapshot) : '',
      ]
    );
  } catch {
    // Never break transaction if audit logging fails
  }
}

async function getActiveShift() {
  return dbGet("SELECT * FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1");
}

async function adjustStockWithLog(inventoryItemId, delta, reason) {
  if (!inventoryItemId || !delta) return;
  await dbRun('UPDATE inventory_items SET stock_qty = MAX(0, stock_qty + ?) WHERE id = ?', [delta, inventoryItemId]);
  const updated = await dbGet('SELECT stock_qty FROM inventory_items WHERE id = ?', [inventoryItemId]);
  if (updated) {
    await dbRun(
      'INSERT INTO inventory_logs (inventory_item_id, delta, balance_after, reason) VALUES (?, ?, ?, ?)',
      [inventoryItemId, delta, Number(updated.stock_qty || 0), reason]
    );
  }
}

async function enrichCatalogRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const [matRows, invRows] = await Promise.all([
    dbAll(
      `SELECT sm.id, sm.catalog_id, sm.inventory_item_id, sm.qty,
              inv.name_ar, inv.name_en, inv.unit_ar, inv.unit_en, inv.cost_price, inv.stock_qty
       FROM service_materials sm
       JOIN inventory_items inv ON inv.id = sm.inventory_item_id
       ORDER BY sm.id ASC`
    ),
    dbAll('SELECT id, cost_price FROM inventory_items'),
  ]);

  const invCostMap = new Map(invRows.map((r) => [Number(r.id), roundMoney(r.cost_price)]));
  const matsByCatalog = new Map();
  for (const m of matRows) {
    const cid = Number(m.catalog_id);
    if (!matsByCatalog.has(cid)) matsByCatalog.set(cid, []);
    const qty = Number(m.qty || 0);
    const unitCost = roundMoney(m.cost_price);
    matsByCatalog.get(cid).push({
      id: Number(m.id),
      inventory_item_id: Number(m.inventory_item_id),
      name_ar: m.name_ar,
      name_en: m.name_en,
      unit_ar: m.unit_ar,
      unit_en: m.unit_en,
      cost_price: unitCost,
      stock_qty: Number(m.stock_qty || 0),
      qty,
      line_cost: roundMoney(qty * unitCost),
    });
  }

  return rows.map((c) => {
    const cid = Number(c.id);
    const materials = matsByCatalog.get(cid) || [];
    const fixedCost = roundMoney(c.fixed_material_cost || 0);
    let recipeCost = roundMoney(materials.reduce((s, m) => s + m.line_cost, 0));

    if (materials.length === 0 && c.inventory_item_id) {
      const unitCost = invCostMap.get(Number(c.inventory_item_id)) || 0;
      const legacyQty = Number(c.consumable_qty || 0);
      if (legacyQty > 0) {
        recipeCost = roundMoney(legacyQty * unitCost);
      } else if (c.type === 'product' && fixedCost === 0) {
        recipeCost = unitCost;
      }
    }

    const perSessionCost = roundMoney(recipeCost + fixedCost);
    const sessMultiplier = c.type === 'package' ? Math.max(1, Number(c.sessions_count || 1)) : 1;
    const materialCost = roundMoney(perSessionCost * sessMultiplier);
    const sellPrice = roundMoney(c.price || 0);
    const estimatedProfit = roundMoney(sellPrice - materialCost);
    const marginPct = sellPrice > 0 ? Math.round((estimatedProfit / sellPrice) * 1000) / 10 : 0;

    return {
      ...c,
      fixed_material_cost: fixedCost,
      recipe_cost: recipeCost,
      per_session_material_cost: perSessionCost,
      material_cost: materialCost,
      estimated_profit: estimatedProfit,
      margin_pct: marginPct,
      materials,
    };
  });
}

async function getCatalogCostAndDeductions(catRow) {
  if (!catRow) return { unitCost: 0, perSessionCost: 0, deductions: [] };
  const matRows = await dbAll(
    `SELECT sm.inventory_item_id, sm.qty, inv.cost_price
     FROM service_materials sm
     JOIN inventory_items inv ON inv.id = sm.inventory_item_id
     WHERE sm.catalog_id = ?`,
    [Number(catRow.id)]
  );

  const deductions = [];
  let recipeCost = 0;

  if (matRows.length > 0) {
    for (const m of matRows) {
      const q = Number(m.qty || 0);
      if (q > 0) {
        deductions.push({ inventory_item_id: Number(m.inventory_item_id), qty: q });
        recipeCost = roundMoney(recipeCost + q * Number(m.cost_price || 0));
      }
    }
  } else if (catRow.inventory_item_id) {
    const inv = await dbGet('SELECT cost_price FROM inventory_items WHERE id = ?', [Number(catRow.inventory_item_id)]);
    const invCost = Number(inv?.cost_price || 0);
    const q = Number(catRow.consumable_qty || 0);
    if (q > 0) {
      deductions.push({ inventory_item_id: Number(catRow.inventory_item_id), qty: q });
      recipeCost = roundMoney(q * invCost);
    } else if (catRow.type === 'product' && Number(catRow.fixed_material_cost || 0) === 0) {
      deductions.push({ inventory_item_id: Number(catRow.inventory_item_id), qty: 1 });
      recipeCost = roundMoney(invCost);
    }
  }

  const fixedCost = roundMoney(catRow.fixed_material_cost || 0);
  const perSessionCost = roundMoney(recipeCost + fixedCost);
  const sessMultiplier = catRow.type === 'package' ? Math.max(1, Number(catRow.sessions_count || 1)) : 1;
  return {
    unitCost: roundMoney(perSessionCost * sessMultiplier),
    perSessionCost,
    deductions,
  };
}

async function saveCatalogMaterials(catalogId, materials, legacyInvId = null, legacyQty = 0) {
  await dbRun('DELETE FROM service_materials WHERE catalog_id = ?', [catalogId]);

  const byInv = new Map();
  if (Array.isArray(materials) && materials.length > 0) {
    for (const m of materials) {
      const invId = Number(m?.inventory_item_id || 0);
      const q = Number(m?.qty || 0);
      if (invId > 0 && q > 0) {
        byInv.set(invId, roundMoney((byInv.get(invId) || 0) + q));
      }
    }
  } else if (legacyInvId && Number(legacyQty) > 0) {
    byInv.set(Number(legacyInvId), Number(legacyQty));
  }

  for (const [invId, q] of byInv.entries()) {
    await dbRun('INSERT INTO service_materials (catalog_id, inventory_item_id, qty) VALUES (?, ?, ?)', [
      catalogId,
      invId,
      q,
    ]);
  }

  const first = Array.from(byInv.entries())[0];
  await dbRun('UPDATE catalog SET inventory_item_id = ?, consumable_qty = ? WHERE id = ?', [
    first ? first[0] : legacyInvId ? Number(legacyInvId) : null,
    first ? first[1] : legacyInvId ? Number(legacyQty) || 0 : 0,
    catalogId,
  ]);
}

async function generateInvoiceNo() {
  const year = new Date().getFullYear();
  const row = await dbGet('SELECT MAX(id) as maxId FROM invoices');
  const next = String(Number(row?.maxId || 0) + 1).padStart(4, '0');
  return `INV-${year}-${next}`;
}

async function generateBookingCode() {
  const row = await dbGet('SELECT MAX(id) as maxId FROM appointments');
  return `JB-${1001 + Number(row?.maxId || 0)}`;
}

async function getFullInvoice(id) {
  const invoice = await dbGet(
    `SELECT i.*, c.name as client_name, c.phone as client_phone
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.id = ?`,
    [id]
  );
  if (!invoice) return null;

  const items = await dbAll(
    `SELECT ii.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
     FROM invoice_items ii
     LEFT JOIN staff s ON s.id = ii.staff_id
     WHERE ii.invoice_id = ?`,
    [id]
  );

  const payments = await dbAll(
    'SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY id ASC',
    [id]
  );

  return { ...invoice, items, payments };
}

// --- BOOTSTRAP & DASHBOARD ---
router.get(
  '/bootstrap',
  asyncHandler(async (_req, res) => {
    const [shift, catalog, staff, clients, lowStockRow, pendingRow, invoicesRow, settings] = await Promise.all([
      getActiveShift(),
      dbAll(
        `SELECT c.*, inv.stock_qty as linked_stock_qty, inv.min_stock as linked_min_stock, inv.unit_ar as linked_unit_ar, inv.unit_en as linked_unit_en
         FROM catalog c
         LEFT JOIN inventory_items inv ON inv.id = c.inventory_item_id
         WHERE c.active = 1
         ORDER BY c.type, c.category_ar, c.name_ar`
      ),
      dbAll('SELECT * FROM staff WHERE active = 1 ORDER BY id ASC'),
      dbAll(
        `SELECT c.*,
          (SELECT COALESCE(SUM(remaining_amount), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as balance_due,
          (SELECT COUNT(*) FROM client_packages WHERE client_id = c.id AND status = 'active') as active_packages
         FROM clients c
         ORDER BY c.id DESC`
      ),
      dbGet('SELECT COUNT(*) as c FROM inventory_items WHERE stock_qty <= min_stock'),
      dbGet("SELECT COUNT(*) as c FROM appointments WHERE status = 'pending'"),
      dbGet('SELECT COUNT(*) as c FROM invoices'),
      dbGet('SELECT * FROM clinic_settings WHERE id = 1'),
    ]);

    const enrichedCatalog = await enrichCatalogRows(catalog);
    const safeSettings = settings ? { ...settings, github_token: settings.github_token ? '***' : '' } : null;

    res.json({
      shift,
      catalog: enrichedCatalog,
      staff,
      clients,
      lowStockCount: Number(lowStockRow?.c || 0),
      pendingBookingsCount: Number(pendingRow?.c || 0),
      invoicesCount: Number(invoicesRow?.c || 0),
      settings: safeSettings,
      storageMode,
    });
  })
);

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const s = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
    res.json(s ? { ...s, github_token: s.github_token ? '***' : '' } : null);
  })
);

router.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const cur = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
    const s = { ...cur, ...req.body };
    await dbRun(
      `UPDATE clinic_settings
       SET clinic_name = ?, tagline_ar = ?, tagline_en = ?, phone = ?, address_ar = ?, address_en = ?,
           receipt_footer_ar = ?, receipt_footer_en = ?, tax_rate = ?, open_hour = ?, close_hour = ?,
           closed_days = ?, admin_pin = ?, cashier_pin = ?,
           booking_enabled = ?, booking_show_hero = ?, booking_hero_image = ?, booking_show_prices = ?,
           booking_notice_ar = ?, booking_notice_en = ?, booking_confirm_msg_ar = ?, booking_confirm_msg_en = ?,
           promo_enabled = ?, promo_name_ar = ?, promo_name_en = ?, promo_percent = ?,
           promo_end_date = ?, promo_footer_ar = ?, promo_show_in_booking = ?
       WHERE id = 1`,
      [
        String(s.clinic_name || 'jBeauty').trim(),
        String(s.tagline_ar || '').trim(),
        String(s.tagline_en || '').trim(),
        String(s.phone || '').trim(),
        String(s.address_ar || '').trim(),
        String(s.address_en || '').trim(),
        String(s.receipt_footer_ar || '').trim(),
        String(s.receipt_footer_en || '').trim(),
        Number(s.tax_rate) || 0,
        Number(s.open_hour) || 12,
        Number(s.close_hour) || 21,
        String(s.closed_days ?? '5').trim(),
        String(s.admin_pin || '1234').trim(),
        String(s.cashier_pin || '0000').trim(),
        s.booking_enabled !== undefined ? (Number(s.booking_enabled) ? 1 : 0) : 1,
        s.booking_show_hero !== undefined ? (Number(s.booking_show_hero) ? 1 : 0) : 1,
        String(s.booking_hero_image || '').trim(),
        s.booking_show_prices !== undefined ? (Number(s.booking_show_prices) ? 1 : 0) : 1,
        String(s.booking_notice_ar || '').trim(),
        String(s.booking_notice_en || '').trim(),
        String(s.booking_confirm_msg_ar || '').trim(),
        String(s.booking_confirm_msg_en || '').trim(),
        s.promo_enabled !== undefined ? (Number(s.promo_enabled) ? 1 : 0) : 0,
        String(s.promo_name_ar || 'عرض أسبوع الافتتاح').trim(),
        String(s.promo_name_en || 'Opening Week Offer').trim(),
        Math.max(0, Math.min(100, Number(s.promo_percent) || 0)),
        String(s.promo_end_date || '').trim(),
        String(s.promo_footer_ar || 'تم تطبيق خصم بمناسبة أسبوع الافتتاح — أهلاً بكِ في jBeauty').trim(),
        s.promo_show_in_booking !== undefined ? (Number(s.promo_show_in_booking) ? 1 : 0) : 0,
      ]
    );
    const updated = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
    res.json(updated ? { ...updated, github_token: updated.github_token ? '***' : '' } : null);
  })
);

router.post(
  '/auth/verify-pin',
  asyncHandler(async (req, res) => {
    const pin = String(req.body.pin || '').trim();
    const s = await dbGet('SELECT admin_pin, cashier_pin FROM clinic_settings WHERE id = 1');
    if (pin === s?.admin_pin) return res.json({ ok: true, role: 'admin' });
    if (pin === s?.cashier_pin) return res.json({ ok: true, role: 'cashier' });
    return res.status(401).json({ ok: false, error: 'Invalid PIN' });
  })
);

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [
      shift,
      revenueRow,
      todayRevenueRow,
      totalReceivablesRow,
      activePackagesRow,
      clientsCountRow,
      totalCommissionsRow,
      totalCostRow,
      totalBilledRow,
      totalExpensesRow,
      operatingExpensesRow,
      inventoryPurchaseRow,
      paymentBreakdown,
      topServices,
      lowStock,
      recentInvoices,
      payByDay,
      expByDay,
      expiringSoon,
      dueFollowups,
    ] = await Promise.all([
      getActiveShift(),
      dbGet('SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments'),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE date(created_at) = date('now', 'localtime')"),
      dbGet('SELECT COALESCE(SUM(remaining_amount), 0) as total FROM invoices WHERE remaining_amount > 0 AND COALESCE(is_refunded, 0) = 0'),
      dbGet("SELECT COUNT(*) as c FROM client_packages WHERE status = 'active'"),
      dbGet('SELECT COUNT(*) as c FROM clients'),
      dbGet(
        `SELECT COALESCE(SUM(ii.commission_amount), 0) as total
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE COALESCE(i.is_refunded, 0) = 0`
      ),
      dbGet(
        `SELECT COALESCE(SUM(ii.cost_total), 0) as total
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE COALESCE(i.is_refunded, 0) = 0`
      ),
      dbGet('SELECT COALESCE(SUM(total), 0) as total FROM invoices WHERE COALESCE(is_refunded, 0) = 0'),
      dbGet('SELECT COALESCE(SUM(amount), 0) as total FROM expenses'),
      dbGet('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE COALESCE(is_inventory_purchase, 0) = 0'),
      dbGet('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE COALESCE(is_inventory_purchase, 0) = 1'),
      dbAll(
        `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
         FROM invoice_payments
         GROUP BY method`
      ),
      dbAll(
        `SELECT ii.name_ar, ii.name_en, ii.item_type, SUM(ii.qty) as total_qty, SUM(ii.line_total) as total_sales
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE COALESCE(i.is_refunded, 0) = 0
         GROUP BY ii.name_ar, ii.name_en, ii.item_type
         ORDER BY total_sales DESC
         LIMIT 6`
      ),
      dbAll('SELECT * FROM inventory_items WHERE stock_qty <= min_stock ORDER BY stock_qty ASC'),
      dbAll(
        `SELECT i.*, c.name as client_name, c.phone as client_phone
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id
         ORDER BY i.id DESC
         LIMIT 8`
      ),
      dbAll(
        `SELECT date(created_at) as d, COALESCE(SUM(amount), 0) as total
         FROM invoice_payments
         WHERE date(created_at) >= date('now', 'localtime', '-13 days')
         GROUP BY date(created_at)`
      ),
      dbAll(
        `SELECT date(created_at) as d, COALESCE(SUM(amount), 0) as total
         FROM expenses
         WHERE date(created_at) >= date('now', 'localtime', '-13 days')
         GROUP BY date(created_at)`
      ),
      dbAll(
        `SELECT * FROM inventory_items
         WHERE expiry_date != '' AND date(expiry_date) <= date('now', 'localtime', '+60 days')
         ORDER BY expiry_date ASC`
      ),
      dbAll(
        `SELECT cr.*, c.name as client_name, c.phone as client_phone
         FROM clinical_records cr
         JOIN clients c ON c.id = cr.client_id
         WHERE cr.followup_date != '' AND cr.followup_done = 0 AND date(cr.followup_date) <= date('now', 'localtime', '+7 days')
         ORDER BY cr.followup_date ASC
         LIMIT 10`
      ),
    ]);

    const payMap = new Map(payByDay.map((r) => [r.d, Number(r.total || 0)]));
    const expMap = new Map(expByDay.map((r) => [r.d, Number(r.total || 0)]));
    const dailySeries = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dailySeries.push({
        date: dt,
        revenue: payMap.get(dt) || 0,
        expenses: expMap.get(dt) || 0,
      });
    }

    const totalBilledVal = roundMoney(totalBilledRow?.total || 0);
    const totalCostVal = roundMoney(totalCostRow?.total || 0);
    const totalCommissionsVal = roundMoney(totalCommissionsRow?.total || 0);
    const operatingExpensesVal = roundMoney(operatingExpensesRow?.total || 0);

    res.json({
      shift,
      kpis: {
        totalCollected: Number(revenueRow?.total || 0),
        todayCollected: Number(todayRevenueRow?.total || 0),
        totalBilled: totalBilledVal,
        totalReceivables: Number(totalReceivablesRow?.total || 0),
        activePackages: Number(activePackagesRow?.c || 0),
        clientsCount: Number(clientsCountRow?.c || 0),
        totalMaterialCost: totalCostVal,
        totalCommissions: totalCommissionsVal,
        totalExpenses: Number(totalExpensesRow?.total || 0),
        operatingExpenses: operatingExpensesVal,
        inventoryPurchases: roundMoney(inventoryPurchaseRow?.total || 0),
        netProfit: roundMoney(totalBilledVal - totalCostVal - totalCommissionsVal - operatingExpensesVal),
      },
      paymentBreakdown,
      topServices,
      lowStock,
      expiringSoon,
      dueFollowups,
      dailySeries,
      recentInvoices,
    });
  })
);

// --- CLIENTS ---
router.get(
  '/clients',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const baseSql = `SELECT c.*,
      (SELECT COALESCE(SUM(remaining_amount), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as balance_due,
      (SELECT COALESCE(SUM(total), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as total_spent,
      (SELECT COUNT(*) FROM client_packages WHERE client_id = c.id AND status = 'active') as active_packages
     FROM clients c`;
    const rows = q
      ? await dbAll(`${baseSql} WHERE c.name LIKE ? OR c.phone LIKE ? ORDER BY c.id DESC`, [`%${q}%`, `%${q}%`])
      : await dbAll(`${baseSql} ORDER BY c.id DESC`);
    res.json(rows);
  })
);

router.post(
  '/clients',
  asyncHandler(async (req, res) => {
    const { name, phone, skin_type = '', medical_alerts = '', notes = '', allergies = '' } = req.body;
    if (!name || !phone) return res.status(400).json({ error: 'Name and phone are required' });
    const info = await dbRun(
      'INSERT INTO clients (name, phone, skin_type, medical_alerts, notes, allergies) VALUES (?, ?, ?, ?, ?, ?)',
      [
        String(name).trim(),
        String(phone).trim(),
        String(skin_type).trim(),
        String(medical_alerts).trim(),
        String(notes).trim(),
        String(allergies).trim(),
      ]
    );
    res.status(201).json(await dbGet('SELECT * FROM clients WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.put(
  '/clients/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { name, phone, skin_type = '', medical_alerts = '', notes = '', allergies = '' } = req.body;
    await dbRun(
      'UPDATE clients SET name = ?, phone = ?, skin_type = ?, medical_alerts = ?, notes = ?, allergies = ? WHERE id = ?',
      [
        String(name).trim(),
        String(phone).trim(),
        String(skin_type).trim(),
        String(medical_alerts).trim(),
        String(notes).trim(),
        String(allergies).trim(),
        id,
      ]
    );
    res.json(await dbGet('SELECT * FROM clients WHERE id = ?', [id]));
  })
);

router.delete(
  '/clients/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM clients WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

router.get(
  '/clients/:id/details',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const client = await dbGet('SELECT * FROM clients WHERE id = ?', [id]);
    if (!client) return res.status(404).json({ error: 'Client not found' });

    const [invoices, packages, redemptions, clinicalRecords] = await Promise.all([
      dbAll('SELECT * FROM invoices WHERE client_id = ? ORDER BY id DESC', [id]),
      dbAll('SELECT * FROM client_packages WHERE client_id = ? ORDER BY id DESC', [id]),
      dbAll(
        `SELECT sr.*, cp.package_name_ar, cp.package_name_en, s.name_ar as staff_name_ar, s.name_en as staff_name_en
         FROM session_redemptions sr
         JOIN client_packages cp ON cp.id = sr.client_package_id
         LEFT JOIN staff s ON s.id = sr.staff_id
         WHERE sr.client_id = ?
         ORDER BY sr.id DESC`,
        [id]
      ),
      dbAll(
        `SELECT cr.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
         FROM clinical_records cr
         LEFT JOIN staff s ON s.id = cr.staff_id
         WHERE cr.client_id = ?
         ORDER BY cr.visit_date DESC, cr.id DESC`,
        [id]
      ),
    ]);
    res.json({ client, invoices, packages, redemptions, clinicalRecords });
  })
);

// --- CLINICAL RECORDS & FOLLOW-UPS ---
router.post(
  '/clients/:id/clinical',
  asyncHandler(async (req, res) => {
    const clientId = Number(req.params.id);
    const {
      staff_id = null,
      procedure_name,
      treated_area = '',
      dosage_settings = '',
      lot_number = '',
      notes = '',
      followup_date = '',
      visit_date = new Date().toISOString().slice(0, 10),
    } = req.body;
    if (!procedure_name) return res.status(400).json({ error: 'Procedure name is required' });

    const info = await dbRun(
      `INSERT INTO clinical_records (client_id, staff_id, procedure_name, treated_area, dosage_settings, lot_number, notes, followup_date, visit_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        clientId,
        staff_id ? Number(staff_id) : null,
        String(procedure_name).trim(),
        String(treated_area).trim(),
        String(dosage_settings).trim(),
        String(lot_number).trim(),
        String(notes).trim(),
        String(followup_date).trim(),
        String(visit_date).trim(),
      ]
    );
    res.status(201).json(await dbGet('SELECT * FROM clinical_records WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.delete(
  '/clinical/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM clinical_records WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

router.patch(
  '/clinical/:id/followup-done',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const done = req.body.done ? 1 : 0;
    await dbRun('UPDATE clinical_records SET followup_done = ? WHERE id = ?', [done, id]);
    res.json(await dbGet('SELECT * FROM clinical_records WHERE id = ?', [id]));
  })
);

router.get(
  '/followups',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT cr.*, c.name as client_name, c.phone as client_phone
       FROM clinical_records cr
       JOIN clients c ON c.id = cr.client_id
       WHERE cr.followup_date != ''
       ORDER BY cr.followup_done ASC, cr.followup_date ASC
       LIMIT 100`
    );
    res.json(rows);
  })
);

router.get(
  '/rebooking-due',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT
         c.id as client_id,
         c.name as client_name,
         c.phone as client_phone,
         SUBSTR(MAX(i.created_at), 1, 10) as last_visit,
         CAST(JULIANDAY('now') - JULIANDAY(SUBSTR(MAX(i.created_at), 1, 10)) AS INTEGER) as days_since,
         COUNT(DISTINCT i.id) as visits_count,
         COALESCE(SUM(i.total), 0) as total_spent,
         (
           SELECT ii.name_ar
           FROM invoice_items ii
           JOIN invoices iv ON iv.id = ii.invoice_id
           WHERE iv.client_id = c.id AND iv.is_refunded = 0
           ORDER BY iv.id DESC, ii.id ASC
           LIMIT 1
         ) as last_service_ar
       FROM clients c
       JOIN invoices i ON i.client_id = c.id AND i.is_refunded = 0
       WHERE TRIM(COALESCE(c.phone, '')) != ''
         AND NOT EXISTS (
           SELECT 1 FROM appointments a
           WHERE (a.client_id = c.id OR (c.phone != '' AND a.client_phone = c.phone))
             AND a.status IN ('pending', 'confirmed')
             AND a.appointment_date >= DATE('now')
         )
       GROUP BY c.id
       HAVING JULIANDAY('now') - JULIANDAY(SUBSTR(MAX(i.created_at), 1, 10)) >= 25
       ORDER BY days_since DESC, total_spent DESC
       LIMIT 80`
    );
    res.json(rows);
  })
);

// --- CATALOG ---
router.get(
  '/catalog',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT c.*, inv.stock_qty as linked_stock_qty, inv.name_ar as inv_name_ar, inv.name_en as inv_name_en
       FROM catalog c
       LEFT JOIN inventory_items inv ON inv.id = c.inventory_item_id
       WHERE c.active = 1
       ORDER BY c.type, c.category_ar, c.name_ar`
    );
    res.json(await enrichCatalogRows(rows));
  })
);

router.post(
  '/catalog',
  asyncHandler(async (req, res) => {
    const {
      type,
      category_ar,
      category_en,
      name_ar,
      name_en,
      price,
      duration_min = 45,
      sessions_count = 1,
      fixed_material_cost = 0,
      inventory_item_id = null,
      consumable_qty = 0,
      materials = null,
    } = req.body;
    if (!type || !name_ar || !name_en || price == null) {
      return res.status(400).json({ error: 'Missing required catalog fields' });
    }
    const info = await dbRun(
      `INSERT INTO catalog (type, category_ar, category_en, name_ar, name_en, price, duration_min, sessions_count, fixed_material_cost, inventory_item_id, consumable_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        type,
        category_ar || 'عام',
        category_en || 'General',
        String(name_ar).trim(),
        String(name_en).trim(),
        Number(price),
        Number(duration_min) || 45,
        Number(sessions_count) || 1,
        Math.max(0, roundMoney(fixed_material_cost)),
        inventory_item_id ? Number(inventory_item_id) : null,
        Number(consumable_qty) || 0,
      ]
    );
    await saveCatalogMaterials(info.lastInsertRowid, materials, inventory_item_id, consumable_qty);
    const created = await dbGet('SELECT * FROM catalog WHERE id = ?', [info.lastInsertRowid]);
    const [enriched] = await enrichCatalogRows(created ? [created] : []);
    res.status(201).json(enriched || created);
  })
);

router.put(
  '/catalog/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const {
      type,
      category_ar,
      category_en,
      name_ar,
      name_en,
      price,
      duration_min = 45,
      sessions_count = 1,
      fixed_material_cost = 0,
      inventory_item_id = null,
      consumable_qty = 0,
      materials = null,
    } = req.body;
    await dbRun(
      `UPDATE catalog
       SET type = ?, category_ar = ?, category_en = ?, name_ar = ?, name_en = ?, price = ?,
           duration_min = ?, sessions_count = ?, fixed_material_cost = ?, inventory_item_id = ?, consumable_qty = ?
       WHERE id = ?`,
      [
        type,
        category_ar || 'عام',
        category_en || 'General',
        String(name_ar).trim(),
        String(name_en).trim(),
        Number(price),
        Number(duration_min) || 45,
        Number(sessions_count) || 1,
        Math.max(0, roundMoney(fixed_material_cost)),
        inventory_item_id ? Number(inventory_item_id) : null,
        Number(consumable_qty) || 0,
        id,
      ]
    );
    if (Array.isArray(materials) || inventory_item_id !== undefined) {
      await saveCatalogMaterials(id, materials, inventory_item_id, consumable_qty);
    }
    const updated = await dbGet('SELECT * FROM catalog WHERE id = ?', [id]);
    const [enriched] = await enrichCatalogRows(updated ? [updated] : []);
    res.json(enriched || updated);
  })
);

router.delete(
  '/catalog/:id',
  asyncHandler(async (req, res) => {
    await dbRun('UPDATE catalog SET active = 0 WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// --- INVOICES & POS CHECKOUT ---
router.get(
  '/invoices',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'all');

    let sql = `
      SELECT i.*, c.name as client_name, c.phone as client_phone,
        (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) as items_count
      FROM invoices i
      LEFT JOIN clients c ON c.id = i.client_id
      WHERE 1=1
    `;
    const params = [];

    if (status === 'refunded') {
      sql += ' AND COALESCE(i.is_refunded, 0) = 1';
    } else if (status === 'paid' || status === 'partial' || status === 'unpaid') {
      sql += ' AND i.status = ? AND COALESCE(i.is_refunded, 0) = 0';
      params.push(status);
    }

    if (q) {
      const like = `%${q}%`;
      sql += ' AND (i.invoice_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)';
      params.push(like, like, like);
    }

    sql += ' ORDER BY i.id DESC LIMIT 300';
    res.json(await dbAll(sql, params));
  })
);

router.get(
  '/invoices/:id',
  asyncHandler(async (req, res) => {
    const inv = await getFullInvoice(Number(req.params.id));
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    res.json(inv);
  })
);

router.get(
  '/public/receipt/:invoiceNo',
  asyncHandler(async (req, res) => {
    const row = await dbGet('SELECT id FROM invoices WHERE invoice_no = ?', [String(req.params.invoiceNo)]);
    if (!row) return res.status(404).json({ error: 'Receipt not found' });
    const inv = await getFullInvoice(row.id);
    const settings = await dbGet(
      'SELECT clinic_name, phone, address_ar, address_en, receipt_footer_ar, receipt_footer_en FROM clinic_settings WHERE id = 1'
    );
    res.json({ invoice: inv, settings });
  })
);

router.post(
  '/invoices',
  asyncHandler(async (req, res) => {
    const {
      client_id = null,
      client_name = '',
      client_phone = '',
      items = [],
      discount = 0,
      promo_name = '',
      promo_percent = 0,
      payments = [],
      notes = '',
      appointment_id = null,
    } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Invoice must have at least one item' });
    }

    const shift = await getActiveShift();
    const shiftId = shift ? shift.id : null;

    let resolvedClientId = client_id ? Number(client_id) : null;
    const cleanPhone = String(client_phone || '').trim();
    const cleanName = String(client_name || '').trim();
    if (!resolvedClientId && (cleanPhone || cleanName)) {
      const existing = cleanPhone ? await dbGet('SELECT id FROM clients WHERE phone = ?', [cleanPhone]) : null;
      if (existing) {
        resolvedClientId = existing.id;
      } else {
        const cInfo = await dbRun('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)', [
          cleanName || cleanPhone,
          cleanPhone || '-',
          '',
          '',
        ]);
        resolvedClientId = cInfo.lastInsertRowid;
      }
    }

    let subtotal = 0;
    const preparedItems = [];
    for (const item of items) {
      const cat = item.catalog_id ? await dbGet('SELECT * FROM catalog WHERE id = ?', [Number(item.catalog_id)]) : null;
      const qty = Math.max(1, Number(item.qty) || 1);
      const unitPrice = Number(item.unit_price ?? cat?.price ?? 0);
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;

      const staffId = item.staff_id ? Number(item.staff_id) : null;
      let commissionRate = 0;
      let commissionAmount = 0;
      if (staffId && (cat?.type || item.item_type) !== 'product') {
        const staffRow = await dbGet('SELECT commission_rate FROM staff WHERE id = ?', [staffId]);
        if (staffRow) {
          commissionRate = Number(staffRow.commission_rate);
          commissionAmount = Math.round((lineTotal * commissionRate) / 100);
        }
      }

      const costInfo = await getCatalogCostAndDeductions(cat);
      const unitCost = item.unit_cost != null ? roundMoney(item.unit_cost) : costInfo.unitCost;
      const costTotal = roundMoney(unitCost * qty);

      preparedItems.push({
        catalog_id: cat?.id || null,
        item_type: cat?.type || item.item_type || 'service',
        name_ar: cat?.name_ar || item.name_ar,
        name_en: cat?.name_en || item.name_en,
        sessions_count: cat?.sessions_count || 1,
        deductions: costInfo.deductions,
        staff_id: staffId,
        qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        unit_cost: unitCost,
        cost_total: costTotal,
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
      });
    }

    const discountNum = Math.max(0, Number(discount) || 0);
    const taxableBase = Math.max(0, subtotal - discountNum);
    const settingsRow = await dbGet('SELECT tax_rate FROM clinic_settings WHERE id = 1');
    const taxRate = Number(settingsRow?.tax_rate || 0);
    const taxAmount = Math.round((taxableBase * taxRate) / 100);
    const total = taxableBase + taxAmount;

    const rawPayments = (Array.isArray(payments) ? payments : [])
      .filter((p) => Number(p.amount) > 0)
      .map((p) => ({
        amount: Number(p.amount),
        method: p.method || 'cash',
        note: p.note || '',
      }));

    let remainingCap = total;
    const validPayments = [];
    for (const p of rawPayments) {
      if (remainingCap <= 0) break;
      const applied = Math.min(p.amount, remainingCap);
      validPayments.push({ ...p, amount: applied });
      remainingCap -= applied;
    }

    const paidAmount = validPayments.reduce((sum, p) => sum + p.amount, 0);
    const remainingAmount = Math.max(0, total - paidAmount);
    const status = remainingAmount <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    const paymentMethod =
      validPayments.length === 0 ? 'cash' : validPayments.length === 1 ? validPayments[0].method : 'mixed';

    const invoiceNo = await generateInvoiceNo();
    const invInfo = await dbRun(
      `INSERT INTO invoices (invoice_no, client_id, shift_id, subtotal, discount, tax_amount, total, paid_amount, remaining_amount, payment_method, status, notes, promo_name, promo_percent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoiceNo,
        resolvedClientId,
        shiftId,
        subtotal,
        discountNum,
        taxAmount,
        total,
        paidAmount,
        remainingAmount,
        paymentMethod,
        status,
        notes,
        discountNum > 0 ? String(promo_name || '').trim() : '',
        discountNum > 0 ? Math.max(0, Math.min(100, Number(promo_percent) || 0)) : 0,
      ]
    );
    const invoiceId = invInfo.lastInsertRowid;

    for (const it of preparedItems) {
      await dbRun(
        `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, unit_cost, cost_total, commission_rate, commission_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceId,
          it.catalog_id,
          it.item_type,
          it.name_ar,
          it.name_en,
          it.staff_id,
          it.qty,
          it.unit_price,
          it.line_total,
          it.unit_cost,
          it.cost_total,
          it.commission_rate,
          it.commission_amount,
        ]
      );

      if (it.deductions?.length > 0 && it.item_type !== 'package') {
        for (const ded of it.deductions) {
          await adjustStockWithLog(ded.inventory_item_id, -(ded.qty * it.qty), `فاتورة ${invoiceNo} — ${it.name_ar}`);
        }
      }

      if (it.item_type === 'package' && resolvedClientId) {
        for (let i = 0; i < it.qty; i++) {
          await dbRun(
            `INSERT INTO client_packages (client_id, invoice_id, catalog_id, package_name_ar, package_name_en, total_sessions, used_sessions, status)
             VALUES (?, ?, ?, ?, ?, ?, 0, 'active')`,
            [resolvedClientId, invoiceId, it.catalog_id, it.name_ar, it.name_en, it.sessions_count]
          );
        }
      }
    }

    for (const p of validPayments) {
      await dbRun(
        'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)',
        [invoiceId, shiftId, p.amount, p.method, p.note]
      );
    }

    if (appointment_id) {
      await dbRun("UPDATE appointments SET status = 'completed', invoice_id = ? WHERE id = ?", [
        invoiceId,
        Number(appointment_id),
      ]);
    }

    res.status(201).json(await getFullInvoice(invoiceId));
  })
);

router.put(
  '/invoices/:id',
  asyncHandler(async (req, res) => {
    const invoiceId = Number(req.params.id);
    const oldInv = await getFullInvoice(invoiceId);
    if (!oldInv) return res.status(404).json({ error: 'Invoice not found' });
    if (oldInv.is_refunded) return res.status(400).json({ error: 'Cannot edit a refunded invoice' });

    const {
      client_id = oldInv.client_id,
      client_name = '',
      client_phone = '',
      items = null,
      discount = oldInv.discount,
      payments = null,
      notes = oldInv.notes,
    } = req.body;

    // Resolve client if changed
    let resolvedClientId = client_id ? Number(client_id) : null;
    const cleanPhone = String(client_phone || '').trim();
    const cleanName = String(client_name || '').trim();
    if (!resolvedClientId && (cleanPhone || cleanName)) {
      const existing = cleanPhone ? await dbGet('SELECT id FROM clients WHERE phone = ?', [cleanPhone]) : null;
      if (existing) {
        resolvedClientId = existing.id;
      } else {
        const cInfo = await dbRun('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)', [
          cleanName || cleanPhone,
          cleanPhone || '-',
          '',
          '',
        ]);
        resolvedClientId = cInfo.lastInsertRowid;
      }
    }

    // Recompute items & adjust inventory deltas if items array was sent
    let subtotal = roundMoney(oldInv.subtotal);
    if (Array.isArray(items) && items.length > 0) {
      // Compute old consumable usage per inventory item
      const oldUsage = new Map();
      for (const oldIt of oldInv.items || []) {
        if (oldIt.catalog_id && oldIt.item_type !== 'package') {
          const oldCat = await dbGet('SELECT * FROM catalog WHERE id = ?', [oldIt.catalog_id]);
          const { deductions } = await getCatalogCostAndDeductions(oldCat);
          for (const ded of deductions) {
            oldUsage.set(ded.inventory_item_id, (oldUsage.get(ded.inventory_item_id) || 0) + ded.qty * Number(oldIt.qty));
          }
        }
      }

      subtotal = 0;
      const preparedItems = [];
      const newUsage = new Map();

      for (const it of items) {
        const cat = it.catalog_id ? await dbGet('SELECT * FROM catalog WHERE id = ?', [Number(it.catalog_id)]) : null;
        const qty = Math.max(1, Number(it.qty) || 1);
        const unitPrice = roundMoney(it.unit_price ?? cat?.price ?? 0);
        const lineTotal = roundMoney(unitPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);

        const staffId = it.staff_id ? Number(it.staff_id) : null;
        let commissionRate = 0;
        let commissionAmount = 0;
        if (staffId && (cat?.type || it.item_type) !== 'product') {
          const staffRow = await dbGet('SELECT commission_rate FROM staff WHERE id = ?', [staffId]);
          if (staffRow) {
            commissionRate = Number(staffRow.commission_rate);
            commissionAmount = roundMoney((lineTotal * commissionRate) / 100);
          }
        }

        const costInfo = await getCatalogCostAndDeductions(cat);
        const unitCost = it.unit_cost != null ? roundMoney(it.unit_cost) : costInfo.unitCost;
        const costTotal = roundMoney(unitCost * qty);
        if ((cat?.type || it.item_type) !== 'package') {
          for (const ded of costInfo.deductions) {
            newUsage.set(ded.inventory_item_id, (newUsage.get(ded.inventory_item_id) || 0) + ded.qty * qty);
          }
        }

        preparedItems.push({
          catalog_id: cat?.id || (it.catalog_id ? Number(it.catalog_id) : null),
          item_type: cat?.type || it.item_type || 'service',
          name_ar: it.name_ar || cat?.name_ar || '',
          name_en: it.name_en || cat?.name_en || it.name_ar || '',
          staff_id: staffId,
          qty,
          unit_price: unitPrice,
          line_total: lineTotal,
          unit_cost: unitCost,
          cost_total: costTotal,
          commission_rate: commissionRate,
          commission_amount: commissionAmount,
        });
      }

      // Apply exact inventory deltas
      const allInvIds = new Set([...oldUsage.keys(), ...newUsage.keys()]);
      for (const invId of allInvIds) {
        const delta = (oldUsage.get(invId) || 0) - (newUsage.get(invId) || 0);
        if (delta !== 0) {
          await adjustStockWithLog(invId, delta, `تعديل فاتورة ${oldInv.invoice_no}`);
        }
      }

      await dbRun('DELETE FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
      for (const it of preparedItems) {
        await dbRun(
          `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, unit_cost, cost_total, commission_rate, commission_amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invoiceId,
            it.catalog_id,
            it.item_type,
            it.name_ar,
            it.name_en,
            it.staff_id,
            it.qty,
            it.unit_price,
            it.line_total,
            it.unit_cost,
            it.cost_total,
            it.commission_rate,
            it.commission_amount,
          ]
        );
      }
    }

    const discountNum = roundMoney(Math.max(0, Number(discount) || 0));
    const taxableBase = roundMoney(Math.max(0, subtotal - discountNum));
    const settingsRow = await dbGet('SELECT tax_rate FROM clinic_settings WHERE id = 1');
    const taxRate = Number(settingsRow?.tax_rate || 0);
    const taxAmount = roundMoney((taxableBase * taxRate) / 100);
    const total = roundMoney(taxableBase + taxAmount);

    // Replace payments if sent (preserving original shift_id and created_at so Treasury & Z-Report match 100%)
    if (Array.isArray(payments)) {
      const cleaned = payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({
          amount: roundMoney(p.amount),
          method: cleanMethod(p.method),
          note: String(p.note || 'تعديل دفع / Payment updated').trim(),
        }));

      let remainingCap = total;
      const validPayments = [];
      for (const p of cleaned) {
        if (remainingCap <= 0) break;
        const applied = roundMoney(Math.min(p.amount, remainingCap));
        if (applied > 0) {
          validPayments.push({ ...p, amount: applied });
          remainingCap = roundMoney(remainingCap - applied);
        }
      }

      const targetShiftId = oldInv.shift_id || (await getActiveShift())?.id || null;
      await dbRun('DELETE FROM invoice_payments WHERE invoice_id = ?', [invoiceId]);
      for (const p of validPayments) {
        await dbRun(
          'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [invoiceId, targetShiftId, p.amount, p.method, p.note, oldInv.created_at]
        );
      }
    }

    const finalPayments = await dbAll('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY id ASC', [invoiceId]);
    const paidAmount = roundMoney(finalPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
    const remainingAmount = roundMoney(Math.max(0, total - paidAmount));
    const status = remainingAmount <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    const paymentMethod = derivePaymentMethod(finalPayments);

    await dbRun(
      `UPDATE invoices
       SET client_id = ?, subtotal = ?, discount = ?, tax_amount = ?, total = ?,
           paid_amount = ?, remaining_amount = ?, payment_method = ?, status = ?, notes = ?
       WHERE id = ?`,
      [
        resolvedClientId,
        subtotal,
        discountNum,
        taxAmount,
        total,
        paidAmount,
        remainingAmount,
        paymentMethod,
        status,
        String(notes || '').trim(),
        invoiceId,
      ]
    );

    const updatedInv = await getFullInvoice(invoiceId);
    const oldPayAr = summarizePayments(oldInv.payments || [], 'ar');
    const newPayAr = summarizePayments(updatedInv.payments || [], 'ar');
    const oldPayEn = summarizePayments(oldInv.payments || [], 'en');
    const newPayEn = summarizePayments(updatedInv.payments || [], 'en');

    await logAccountingAudit({
      entityType: 'invoice',
      entityId: invoiceId,
      referenceNo: updatedInv.invoice_no,
      action: 'edit',
      summaryAr: `تعديل فاتورة ${updatedInv.invoice_no}: الإجمالي ${oldInv.total} ← ${updatedInv.total} ج.م | الدفع: (${oldPayAr}) ← (${newPayAr})`,
      summaryEn: `Edited ${updatedInv.invoice_no}: Total ${oldInv.total} → ${updatedInv.total} EGP | Payment: (${oldPayEn}) → (${newPayEn})`,
      oldSnapshot: { total: oldInv.total, discount: oldInv.discount, paid: oldInv.paid_amount, payments: oldInv.payments },
      newSnapshot: { total: updatedInv.total, discount: updatedInv.discount, paid: updatedInv.paid_amount, payments: updatedInv.payments },
    });

    res.json(updatedInv);
  })
);

router.post(
  '/invoices/:id/payments',
  asyncHandler(async (req, res) => {
    const invoiceId = Number(req.params.id);
    const { amount, method = 'cash', note = '' } = req.body;
    const rawAmt = roundMoney(amount);
    if (!rawAmt || rawAmt <= 0) return res.status(400).json({ error: 'Valid payment amount required' });

    const inv = await dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.is_refunded) return res.status(400).json({ error: 'Cannot collect payment on a refunded invoice' });

    const remainingNow = roundMoney(Math.max(0, Number(inv.total) - Number(inv.paid_amount)));
    if (remainingNow <= 0) return res.status(400).json({ error: 'Invoice is already fully paid' });

    const appliedAmt = roundMoney(Math.min(rawAmt, remainingNow));
    const cleanM = cleanMethod(method);
    const shift = await getActiveShift();

    await dbRun(
      'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)',
      [invoiceId, shift ? shift.id : null, appliedAmt, cleanM, String(note || 'تحصيل متبقي / Balance Settlement').trim()]
    );

    const allPay = await dbAll('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY id ASC', [invoiceId]);
    const newPaid = roundMoney(allPay.reduce((s, p) => s + Number(p.amount || 0), 0));
    const newRemaining = roundMoney(Math.max(0, Number(inv.total) - newPaid));
    const newStatus = newRemaining <= 0 ? 'paid' : 'partial';
    const newMethod = derivePaymentMethod(allPay);

    await dbRun('UPDATE invoices SET paid_amount = ?, remaining_amount = ?, payment_method = ?, status = ? WHERE id = ?', [
      newPaid,
      newRemaining,
      newMethod,
      newStatus,
      invoiceId,
    ]);

    await logAccountingAudit({
      entityType: 'invoice',
      entityId: invoiceId,
      referenceNo: inv.invoice_no,
      action: 'collect_balance',
      summaryAr: `تحصيل متبقي على فاتورة ${inv.invoice_no}: +${appliedAmt} ج.م (${METHOD_AR[cleanM]})`,
      summaryEn: `Balance collected on ${inv.invoice_no}: +${appliedAmt} EGP (${METHOD_EN[cleanM]})`,
    });

    res.json(await getFullInvoice(invoiceId));
  })
);

router.post(
  '/invoices/:id/refund',
  asyncHandler(async (req, res) => {
    const invoiceId = Number(req.params.id);
    const { reason = '', refund_method = 'original' } = req.body;
    const inv = await dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.is_refunded) return res.status(400).json({ error: 'Invoice already refunded' });

    const shift = await getActiveShift();
    const items = await dbAll('SELECT * FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
    for (const it of items) {
      if (it.catalog_id && it.item_type !== 'package') {
        const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [it.catalog_id]);
        const { deductions } = await getCatalogCostAndDeductions(cat);
        for (const ded of deductions) {
          await adjustStockWithLog(ded.inventory_item_id, ded.qty * it.qty, `مرتجع فاتورة ${inv.invoice_no}`);
        }
      }
    }

    const existingPayments = await dbAll('SELECT * FROM invoice_payments WHERE invoice_id = ?', [invoiceId]);
    const netPaidTotal = roundMoney(existingPayments.reduce((s, p) => s + Number(p.amount || 0), 0));

    if (netPaidTotal > 0) {
      if (refund_method && VALID_METHODS.includes(refund_method)) {
        // Explicit single refund channel chosen by cashier (e.g. refund all in Cash)
        await dbRun(
          'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)',
          [invoiceId, shift ? shift.id : null, -netPaidTotal, refund_method, `مرتجع / Refund: ${reason}`]
        );
      } else {
        // Exact per-method reversal so mixed Cash+Visa/InstaPay/Vodafone Cash stay 100% balanced!
        const byMethod = new Map();
        for (const p of existingPayments) {
          const m = cleanMethod(p.method);
          byMethod.set(m, roundMoney((byMethod.get(m) || 0) + Number(p.amount || 0)));
        }
        for (const [m, amt] of byMethod.entries()) {
          if (amt > 0) {
            await dbRun(
              'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)',
              [invoiceId, shift ? shift.id : null, -amt, m, `مرتجع / Refund: ${reason}`]
            );
          }
        }
      }
    }

    await dbRun('UPDATE invoices SET is_refunded = 1, refund_reason = ?, remaining_amount = 0 WHERE id = ?', [
      String(reason || '').trim(),
      invoiceId,
    ]);
    await dbRun('UPDATE invoice_items SET commission_amount = 0 WHERE invoice_id = ?', [invoiceId]);
    await dbRun('DELETE FROM client_packages WHERE invoice_id = ? AND used_sessions = 0', [invoiceId]);

    await logAccountingAudit({
      entityType: 'invoice',
      entityId: invoiceId,
      referenceNo: inv.invoice_no,
      action: 'refund',
      summaryAr: `مرتجع فاتورة ${inv.invoice_no} بمبلغ ${netPaidTotal} ج.م${reason ? ` (${reason})` : ''}`,
      summaryEn: `Refunded ${inv.invoice_no} for ${netPaidTotal} EGP${reason ? ` (${reason})` : ''}`,
    });

    res.json(await getFullInvoice(invoiceId));
  })
);

router.delete(
  '/invoices/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const inv = await dbGet('SELECT * FROM invoices WHERE id = ?', [id]);
    if (inv && !inv.is_refunded) {
      const items = await dbAll('SELECT * FROM invoice_items WHERE invoice_id = ?', [id]);
      for (const it of items) {
        if (it.catalog_id && it.item_type !== 'package') {
          const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [it.catalog_id]);
          const { deductions } = await getCatalogCostAndDeductions(cat);
          for (const ded of deductions) {
            await adjustStockWithLog(ded.inventory_item_id, ded.qty * it.qty, `حذف فاتورة ${inv.invoice_no}`);
          }
        }
      }
    }
    await dbRun('DELETE FROM client_packages WHERE invoice_id = ?', [id]);
    await dbRun('UPDATE appointments SET invoice_id = NULL WHERE invoice_id = ?', [id]);
    await dbRun('DELETE FROM invoices WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

// --- PACKAGES & SESSIONS ---
router.get(
  '/packages',
  asyncHandler(async (_req, res) => {
    const [rows, redemptions] = await Promise.all([
      dbAll(
        `SELECT cp.*, c.name as client_name, c.phone as client_phone, i.invoice_no, i.remaining_amount
         FROM client_packages cp
         JOIN clients c ON c.id = cp.client_id
         LEFT JOIN invoices i ON i.id = cp.invoice_id
         ORDER BY CASE WHEN cp.status = 'active' THEN 0 ELSE 1 END, cp.id DESC`
      ),
      dbAll(
        `SELECT sr.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
         FROM session_redemptions sr
         LEFT JOIN staff s ON s.id = sr.staff_id
         ORDER BY sr.id DESC`
      ),
    ]);

    const byPkg = new Map();
    for (const r of redemptions) {
      if (!byPkg.has(r.client_package_id)) byPkg.set(r.client_package_id, []);
      byPkg.get(r.client_package_id).push(r);
    }

    res.json(rows.map((p) => ({ ...p, redemptions: byPkg.get(p.id) || [] })));
  })
);

router.post(
  '/packages/:id/redeem',
  asyncHandler(async (req, res) => {
    const pkgId = Number(req.params.id);
    const { staff_id = null, notes = '' } = req.body;
    const pkg = await dbGet('SELECT * FROM client_packages WHERE id = ?', [pkgId]);
    if (!pkg) return res.status(404).json({ error: 'Package not found' });
    if (pkg.used_sessions >= pkg.total_sessions) {
      return res.status(400).json({ error: 'All sessions already used' });
    }

    const nextSession = pkg.used_sessions + 1;
    const newStatus = nextSession >= pkg.total_sessions ? 'completed' : 'active';

    let sessionCost = 0;
    let pkgDeductions = [];
    if (pkg.catalog_id) {
      const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [pkg.catalog_id]);
      const costInfo = await getCatalogCostAndDeductions(cat);
      sessionCost = costInfo.perSessionCost;
      pkgDeductions = costInfo.deductions;
    }

    await dbRun(
      'INSERT INTO session_redemptions (client_package_id, client_id, staff_id, session_number, notes, material_cost) VALUES (?, ?, ?, ?, ?, ?)',
      [pkgId, pkg.client_id, staff_id ? Number(staff_id) : null, nextSession, notes, sessionCost]
    );
    await dbRun('UPDATE client_packages SET used_sessions = ?, status = ? WHERE id = ?', [
      nextSession,
      newStatus,
      pkgId,
    ]);

    for (const ded of pkgDeductions) {
      await adjustStockWithLog(ded.inventory_item_id, -ded.qty, `جلسة #${nextSession} — ${pkg.package_name_ar}`);
    }

    res.json({ ok: true, used_sessions: nextSession, status: newStatus });
  })
);

router.post(
  '/packages/:id/undo-session',
  asyncHandler(async (req, res) => {
    const pkgId = Number(req.params.id);
    const pkg = await dbGet('SELECT * FROM client_packages WHERE id = ?', [pkgId]);
    if (!pkg) return res.status(404).json({ error: 'Package not found' });
    if (pkg.used_sessions <= 0) return res.status(400).json({ error: 'No sessions to undo' });

    const lastRedemption = await dbGet(
      'SELECT * FROM session_redemptions WHERE client_package_id = ? ORDER BY id DESC LIMIT 1',
      [pkgId]
    );
    if (lastRedemption) {
      await dbRun('DELETE FROM session_redemptions WHERE id = ?', [lastRedemption.id]);
    }
    const nextUsed = Math.max(0, pkg.used_sessions - 1);
    await dbRun("UPDATE client_packages SET used_sessions = ?, status = 'active' WHERE id = ?", [nextUsed, pkgId]);

    if (pkg.catalog_id) {
      const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [pkg.catalog_id]);
      const { deductions } = await getCatalogCostAndDeductions(cat);
      for (const ded of deductions) {
        await adjustStockWithLog(ded.inventory_item_id, ded.qty, `تراجع عن جلسة — ${pkg.package_name_ar}`);
      }
    }

    res.json({ ok: true, used_sessions: nextUsed });
  })
);

router.delete(
  '/packages/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM client_packages WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// --- STAFF ---
router.get(
  '/staff',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT s.*,
        (SELECT COUNT(*) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as sessions_billed,
        (SELECT COALESCE(SUM(ii.line_total), 0) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as total_revenue,
        (SELECT COALESCE(SUM(ii.commission_amount), 0) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as total_commission,
        (SELECT COUNT(*) FROM session_redemptions sr WHERE sr.staff_id = s.id) as package_sessions_done
       FROM staff s
       WHERE s.active = 1
       ORDER BY total_commission DESC, s.id ASC`
    );
    res.json(rows);
  })
);

router.post(
  '/staff',
  asyncHandler(async (req, res) => {
    const { name_ar, name_en, role_ar, role_en, commission_rate = 15, phone = '' } = req.body;
    if (!name_ar || !name_en) return res.status(400).json({ error: 'Staff names required' });
    const info = await dbRun(
      'INSERT INTO staff (name_ar, name_en, role_ar, role_en, commission_rate, phone) VALUES (?, ?, ?, ?, ?, ?)',
      [String(name_ar).trim(), String(name_en).trim(), role_ar || 'أخصائي', role_en || 'Specialist', Number(commission_rate), phone]
    );
    res.status(201).json(await dbGet('SELECT * FROM staff WHERE id = ?', [info.lastInsertRowid]));
  })
);

async function recalculateStaffCommissions(staffId, rate, staffNameAr = '') {
  const cleanRate = Math.max(0, Math.min(100, Number(rate) || 0));
  const items = await dbAll(
    `SELECT ii.id, ii.line_total, ii.item_type
     FROM invoice_items ii
     JOIN invoices i ON i.id = ii.invoice_id
     WHERE ii.staff_id = ? AND COALESCE(i.is_refunded, 0) = 0`,
    [staffId]
  );
  for (const it of items) {
    const isProduct = it.item_type === 'product';
    const nextRate = isProduct ? 0 : cleanRate;
    const nextAmount = isProduct ? 0 : roundMoney((Number(it.line_total || 0) * cleanRate) / 100);
    await dbRun('UPDATE invoice_items SET commission_rate = ?, commission_amount = ? WHERE id = ?', [
      nextRate,
      nextAmount,
      it.id,
    ]);
  }
  await logAccountingAudit({
    entityType: 'staff',
    entityId: staffId,
    action: 'recalculate_commissions',
    summaryAr: `تحديث عمولة الفواتير السابقة لـ ${staffNameAr || `#${staffId}`} إلى ${cleanRate}% (${items.length} بند)`,
    summaryEn: `Recalculated past invoice commissions for #${staffId} to ${cleanRate}% (${items.length} items)`,
  });
  return items.length;
}

router.put(
  '/staff/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await dbGet('SELECT * FROM staff WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ error: 'Staff not found' });
    const s = { ...cur, ...req.body };
    const nextRate = Math.max(0, Math.min(100, Number(s.commission_rate) || 0));
    await dbRun(
      'UPDATE staff SET name_ar = ?, name_en = ?, role_ar = ?, role_en = ?, commission_rate = ?, phone = ? WHERE id = ?',
      [s.name_ar, s.name_en, s.role_ar, s.role_en, nextRate, s.phone || '', id]
    );
    if (req.body.sync_past || nextRate === 0) {
      await recalculateStaffCommissions(id, nextRate, s.name_ar);
    }
    res.json(await dbGet('SELECT * FROM staff WHERE id = ?', [id]));
  })
);

router.post(
  '/staff/:id/recalculate-commissions',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const staff = await dbGet('SELECT * FROM staff WHERE id = ?', [id]);
    if (!staff) return res.status(404).json({ error: 'Staff not found' });
    const rate = req.body?.commission_rate !== undefined ? Number(req.body.commission_rate) : Number(staff.commission_rate || 0);
    const updatedCount = await recalculateStaffCommissions(id, rate, staff.name_ar);
    res.json({ ok: true, updatedCount, commission_rate: rate });
  })
);

router.delete(
  '/staff/:id',
  asyncHandler(async (req, res) => {
    await dbRun('UPDATE staff SET active = 0 WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// --- INVENTORY ---
router.get(
  '/inventory',
  asyncHandler(async (_req, res) => {
    res.json(await dbAll('SELECT * FROM inventory_items ORDER BY (stock_qty <= min_stock) DESC, item_type, name_ar'));
  })
);

router.post(
  '/inventory',
  asyncHandler(async (req, res) => {
    const {
      item_type = 'consumable',
      name_ar,
      name_en,
      sku = '',
      lot_number = '',
      unit_ar = 'قطعة',
      unit_en = 'pcs',
      stock_qty = 0,
      min_stock = 5,
      cost_price = 0,
      sell_price = 0,
      expiry_date = '',
    } = req.body;
    if (!name_ar || !name_en) return res.status(400).json({ error: 'Item names required' });

    const info = await dbRun(
      `INSERT INTO inventory_items (item_type, name_ar, name_en, sku, lot_number, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item_type,
        String(name_ar).trim(),
        String(name_en).trim(),
        String(sku).trim(),
        String(lot_number || '').trim(),
        unit_ar,
        unit_en,
        Number(stock_qty),
        Number(min_stock),
        Number(cost_price),
        Number(sell_price),
        expiry_date,
      ]
    );
    res.status(201).json(await dbGet('SELECT * FROM inventory_items WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.put(
  '/inventory/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await dbGet('SELECT * FROM inventory_items WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ error: 'Item not found' });
    const it = { ...cur, ...req.body };
    await dbRun(
      `UPDATE inventory_items
       SET item_type = ?, name_ar = ?, name_en = ?, sku = ?, lot_number = ?, unit_ar = ?, unit_en = ?,
           stock_qty = ?, min_stock = ?, cost_price = ?, sell_price = ?, expiry_date = ?
       WHERE id = ?`,
      [
        it.item_type,
        it.name_ar,
        it.name_en,
        it.sku || '',
        it.lot_number || '',
        it.unit_ar,
        it.unit_en,
        Number(it.stock_qty),
        Number(it.min_stock),
        Number(it.cost_price),
        Number(it.sell_price),
        it.expiry_date || '',
        id,
      ]
    );
    res.json(await dbGet('SELECT * FROM inventory_items WHERE id = ?', [id]));
  })
);

router.delete(
  '/inventory/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM inventory_items WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

router.post(
  '/inventory/:id/adjust',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const delta = Number(req.body.delta || 0);
    const reason = String(req.body.reason || (delta > 0 ? 'توريد / إضافة رصيد' : 'خصم يدوي')).trim();
    await adjustStockWithLog(id, delta, reason);
    res.json(await dbGet('SELECT * FROM inventory_items WHERE id = ?', [id]));
  })
);

router.get(
  '/inventory/logs',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT l.*, inv.name_ar, inv.name_en, inv.unit_ar, inv.unit_en
       FROM inventory_logs l
       JOIN inventory_items inv ON inv.id = l.inventory_item_id
       ORDER BY l.id DESC
       LIMIT 100`
    );
    res.json(rows);
  })
);

// --- SHIFTS, TREASURY & EXPENSES ---
router.get(
  '/shifts',
  asyncHandler(async (_req, res) => {
    const shifts = await dbAll('SELECT * FROM shifts ORDER BY id DESC LIMIT 20');
    const activeShift = await getActiveShift();
    let summary = null;

    if (activeShift) {
      const [payRows, expenses, movements] = await Promise.all([
        dbAll(
          `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
           FROM invoice_payments
           WHERE shift_id = ?
           GROUP BY method`,
          [activeShift.id]
        ),
        dbAll('SELECT * FROM expenses WHERE shift_id = ? ORDER BY id DESC', [activeShift.id]),
        dbAll('SELECT * FROM treasury_movements WHERE shift_id = ? ORDER BY id DESC', [activeShift.id]),
      ]);

      const cashIn = roundMoney(payRows.find((r) => r.method === 'cash')?.total || 0);
      const visaIn = roundMoney(payRows.find((r) => r.method === 'visa')?.total || 0);
      const instapayIn = roundMoney(payRows.find((r) => r.method === 'instapay')?.total || 0);
      const walletIn = roundMoney(payRows.find((r) => r.method === 'wallet')?.total || 0);
      const totalCollected = roundMoney(payRows.reduce((s, r) => s + Number(r.total || 0), 0));

      const sumExp = (m) => roundMoney(expenses.filter((e) => cleanMethod(e.payment_method) === m).reduce((s, e) => s + Number(e.amount || 0), 0));
      const sumMov = (type, m) =>
        roundMoney(movements.filter((mv) => mv.type === type && cleanMethod(mv.payment_method) === m).reduce((s, mv) => s + Number(mv.amount || 0), 0));

      const cashExpenses = sumExp('cash');
      const visaExpenses = sumExp('visa');
      const instapayExpenses = sumExp('instapay');
      const walletExpenses = sumExp('wallet');
      const totalExpenses = roundMoney(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));

      const cashDeposits = sumMov('in', 'cash');
      const cashWithdrawals = sumMov('out', 'cash');
      const totalDeposits = roundMoney(movements.filter((m) => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0));
      const totalWithdrawals = roundMoney(movements.filter((m) => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0));

      // Physical Cash Drawer ONLY counts cash inflows/outflows (never corrupted by InstaPay/Visa expenses!)
      const expectedCash = roundMoney(
        Number(activeShift.opening_cash) + cashIn + cashDeposits - cashExpenses - cashWithdrawals
      );

      const channelBalances = {
        cash: expectedCash,
        visa: roundMoney(visaIn + sumMov('in', 'visa') - visaExpenses - sumMov('out', 'visa')),
        instapay: roundMoney(instapayIn + sumMov('in', 'instapay') - instapayExpenses - sumMov('out', 'instapay')),
        wallet: roundMoney(walletIn + sumMov('in', 'wallet') - walletExpenses - sumMov('out', 'wallet')),
      };

      summary = {
        shift: activeShift,
        paymentBreakdown: payRows,
        expenses,
        movements,
        cashIn,
        visaIn,
        instapayIn,
        walletIn,
        cashExpenses,
        nonCashExpenses: roundMoney(totalExpenses - cashExpenses),
        cashDeposits,
        cashWithdrawals,
        totalDeposits,
        totalWithdrawals,
        totalCollected,
        totalExpenses,
        expectedCash,
        channelBalances,
      };
    }

    res.json({ shifts, activeSummary: summary });
  })
);

router.post(
  '/shifts/open',
  asyncHandler(async (req, res) => {
    const existing = await getActiveShift();
    if (existing) return res.status(400).json({ error: 'A shift is already open' });
    const { opened_by = 'Cashier', opening_cash = 0 } = req.body;
    const info = await dbRun('INSERT INTO shifts (opened_by, opening_cash, status) VALUES (?, ?, ?)', [
      String(opened_by).trim(),
      Number(opening_cash) || 0,
      'open',
    ]);
    res.status(201).json(await dbGet('SELECT * FROM shifts WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.post(
  '/shifts/:id/close',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { closing_cash = 0, notes = '' } = req.body;
    const shift = await dbGet('SELECT * FROM shifts WHERE id = ?', [id]);
    if (!shift) return res.status(404).json({ error: 'Shift not found' });

    const [cashRow, visaRow, instapayRow, walletRow, cashExpRow, allExpRow, cashDepRow, cashWithRow, allDepRow, allWithRow, invRow] = await Promise.all([
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'cash'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'visa'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'instapay'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'wallet'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE shift_id = ? AND COALESCE(payment_method, 'cash') = 'cash'", [id]),
      dbGet('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE shift_id = ?', [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'in' AND COALESCE(payment_method, 'cash') = 'cash'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'out' AND COALESCE(payment_method, 'cash') = 'cash'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'in'", [id]),
      dbGet("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'out'", [id]),
      dbGet('SELECT COUNT(*) as c FROM invoices WHERE shift_id = ? AND COALESCE(is_refunded, 0) = 0', [id]),
    ]);

    const cashIn = roundMoney(cashRow?.total || 0);
    const visaIn = roundMoney(visaRow?.total || 0);
    const instapayIn = roundMoney(instapayRow?.total || 0);
    const walletIn = roundMoney(walletRow?.total || 0);
    const cashExpenses = roundMoney(cashExpRow?.total || 0);
    const totalExpenses = roundMoney(allExpRow?.total || 0);
    const cashDeposits = roundMoney(cashDepRow?.total || 0);
    const cashWithdrawals = roundMoney(cashWithRow?.total || 0);
    const totalDeposits = roundMoney(allDepRow?.total || 0);
    const totalWithdrawals = roundMoney(allWithRow?.total || 0);
    const invCount = Number(invRow?.c || 0);
    const expectedCash = roundMoney(Number(shift.opening_cash) + cashIn + cashDeposits - cashExpenses - cashWithdrawals);

    await dbRun(
      `UPDATE shifts
       SET closing_cash = ?, expected_cash = ?, visa_total = ?, instapay_total = ?, wallet_total = ?,
           expenses_total = ?, deposits_total = ?, withdrawals_total = ?, invoices_count = ?,
           status = 'closed', notes = ?, closed_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [
        Number(closing_cash),
        expectedCash,
        visaIn,
        instapayIn,
        walletIn,
        totalExpenses,
        totalDeposits,
        totalWithdrawals,
        invCount,
        notes,
        id,
      ]
    );
    res.json(await dbGet('SELECT * FROM shifts WHERE id = ?', [id]));
  })
);

router.post(
  '/expenses',
  asyncHandler(async (req, res) => {
    const {
      category_ar = 'مصروفات عامة',
      category_en = 'General Expense',
      description,
      amount,
      payment_method = 'cash',
      is_inventory_purchase = undefined,
    } = req.body;
    if (!description || !amount) return res.status(400).json({ error: 'Description and amount required' });
    const shift = await getActiveShift();
    const cleanM = cleanMethod(payment_method);
    const amt = roundMoney(Math.abs(Number(amount)));
    const invFlag =
      is_inventory_purchase !== undefined
        ? Number(is_inventory_purchase)
          ? 1
          : 0
        : String(category_ar).includes('مخزون') || String(category_ar).includes('خامات')
          ? 1
          : 0;
    const info = await dbRun(
      'INSERT INTO expenses (shift_id, category_ar, category_en, description, amount, payment_method, is_inventory_purchase) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [shift ? shift.id : null, category_ar, category_en, String(description).trim(), amt, cleanM, invFlag]
    );
    await logAccountingAudit({
      entityType: 'expense',
      entityId: info.lastInsertRowid,
      action: 'create',
      summaryAr: `${invFlag ? 'شراء مخزون' : 'مصروف'} (${category_ar}): ${String(description).trim()} — ${amt} ج.م (${METHOD_AR[cleanM]})`,
      summaryEn: `${invFlag ? 'Inventory Purchase' : 'Expense'} (${category_en}): ${String(description).trim()} — ${amt} EGP (${METHOD_EN[cleanM]})`,
    });
    res.status(201).json(await dbGet('SELECT * FROM expenses WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.delete(
  '/expenses/:id',
  asyncHandler(async (req, res) => {
    const exp = await dbGet('SELECT * FROM expenses WHERE id = ?', [Number(req.params.id)]);
    await dbRun('DELETE FROM expenses WHERE id = ?', [Number(req.params.id)]);
    if (exp) {
      await logAccountingAudit({
        entityType: 'expense',
        entityId: exp.id,
        action: 'delete',
        summaryAr: `حذف مصروف: ${exp.description} (${exp.amount} ج.م)`,
        summaryEn: `Deleted expense: ${exp.description} (${exp.amount} EGP)`,
      });
    }
    res.json({ ok: true });
  })
);

router.post(
  '/treasury',
  asyncHandler(async (req, res) => {
    const { type, reason, amount, payment_method = 'cash' } = req.body;
    if (!['in', 'out'].includes(type) || !reason || !Number(amount)) {
      return res.status(400).json({ error: 'Valid type, reason, and amount required' });
    }
    const shift = await getActiveShift();
    const cleanM = cleanMethod(payment_method);
    const amt = roundMoney(Math.abs(Number(amount)));
    const info = await dbRun(
      'INSERT INTO treasury_movements (shift_id, type, reason, amount, payment_method) VALUES (?, ?, ?, ?, ?)',
      [shift ? shift.id : null, type, String(reason).trim(), amt, cleanM]
    );
    await logAccountingAudit({
      entityType: 'treasury',
      entityId: info.lastInsertRowid,
      action: type,
      summaryAr: `${type === 'in' ? 'إيداع خزنة' : 'سحب / توريد'}: ${String(reason).trim()} — ${amt} ج.م (${METHOD_AR[cleanM]})`,
      summaryEn: `${type === 'in' ? 'Deposit' : 'Withdrawal'}: ${String(reason).trim()} — ${amt} EGP (${METHOD_EN[cleanM]})`,
    });
    res.status(201).json(await dbGet('SELECT * FROM treasury_movements WHERE id = ?', [info.lastInsertRowid]));
  })
);

router.delete(
  '/treasury/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM treasury_movements WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// --- PUBLIC ONLINE BOOKING & APPOINTMENTS ---
router.get(
  '/public/booking-info',
  asyncHandler(async (req, res) => {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    const [services, staff, bookedSlots, settings] = await Promise.all([
      dbAll(
        `SELECT id, type, category_ar, category_en, name_ar, name_en, price, duration_min, sessions_count
         FROM catalog
         WHERE active = 1 AND type IN ('service', 'package')
         ORDER BY type DESC, category_ar, name_ar`
      ),
      dbAll('SELECT id, name_ar, name_en, role_ar, role_en FROM staff WHERE active = 1 ORDER BY id ASC'),
      dbAll(
        `SELECT appointment_time, staff_id FROM appointments
         WHERE appointment_date = ? AND status IN ('pending', 'confirmed')`,
        [date]
      ),
      dbGet(
        `SELECT clinic_name, tagline_ar, tagline_en, phone, address_ar, address_en, open_hour, close_hour, closed_days,
                booking_enabled, booking_show_hero, booking_hero_image, booking_show_prices,
                booking_notice_ar, booking_notice_en, booking_confirm_msg_ar, booking_confirm_msg_en,
                promo_enabled, promo_name_ar, promo_name_en, promo_percent, promo_end_date, promo_show_in_booking
         FROM clinic_settings WHERE id = 1`
      ),
    ]);

    const todayIso = new Date().toISOString().slice(0, 10);
    const promoStillValid =
      Number(settings?.promo_enabled || 0) === 1 &&
      (!settings?.promo_end_date || String(settings.promo_end_date) >= todayIso);

    res.json({
      clinic: {
        name: settings?.clinic_name || 'jBeauty',
        tagline_ar: settings?.tagline_ar || 'عيادة التجميل اللا جراحي والعناية بالبشرة',
        tagline_en: settings?.tagline_en || 'Non-Surgical Aesthetics & Skincare Clinic',
        phone: settings?.phone || '',
        address_ar: settings?.address_ar || '',
        address_en: settings?.address_en || '',
        open_hour: settings?.open_hour ?? 12,
        close_hour: settings?.close_hour ?? 21,
        closed_days: settings?.closed_days ?? '5',
        booking_enabled: settings?.booking_enabled !== 0,
        booking_show_hero: settings?.booking_show_hero !== 0,
        booking_hero_image: settings?.booking_hero_image || '',
        booking_show_prices: settings?.booking_show_prices !== 0,
        booking_notice_ar: settings?.booking_notice_ar || '',
        booking_notice_en: settings?.booking_notice_en || '',
        booking_confirm_msg_ar: settings?.booking_confirm_msg_ar || '',
        booking_confirm_msg_en: settings?.booking_confirm_msg_en || '',
        promo_active: promoStillValid && Number(settings?.promo_show_in_booking || 0) === 1,
        promo_name_ar: settings?.promo_name_ar || '',
        promo_name_en: settings?.promo_name_en || '',
        promo_percent: Number(settings?.promo_percent || 0),
      },
      services,
      staff,
      bookedSlots,
    });
  })
);

const BOOKING_PUSH_TOPIC = process.env.BOOKING_PUSH_TOPIC || 'jb-pos-9f4e2a7c1d8b-alerts';

async function notifyBookingWake(created) {
  if (!BOOKING_PUSH_TOPIC) return;
  try {
    await fetch(`https://ntfy.sh/${BOOKING_PUSH_TOPIC}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event: 'new_booking',
        id: Number(created?.id || 0),
        code: String(created?.booking_code || ''),
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch (err) {
    console.warn('Booking wake push failed:', err?.message || err);
  }
}

router.get(
  '/booking-alert-latest',
  asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const pendingRow = await dbGet("SELECT COUNT(*) as c FROM appointments WHERE status = 'pending'");
    const latest = await dbAll(
      `SELECT id, booking_code, client_name, service_name_ar, service_name_en, appointment_date, appointment_time, created_at
       FROM appointments
       WHERE status = 'pending' AND source = 'online'
       ORDER BY id DESC
       LIMIT 5`
    );
    res.json({
      pendingCount: Number(pendingRow?.c || 0),
      topic: BOOKING_PUSH_TOPIC,
      latest,
    });
  })
);

router.post(
  '/public/bookings',
  asyncHandler(async (req, res) => {
    const {
      client_name,
      client_phone,
      catalog_id,
      staff_id = null,
      appointment_date,
      appointment_time,
      notes = '',
    } = req.body;
    if (!client_name || !client_phone || !catalog_id || !appointment_date || !appointment_time) {
      return res.status(400).json({ error: 'Missing required booking fields' });
    }

    const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [Number(catalog_id)]);
    if (!cat) return res.status(404).json({ error: 'Service not found' });

    const cleanPhone = String(client_phone).trim();
    const cleanName = String(client_name).trim();

    let client = await dbGet('SELECT * FROM clients WHERE phone = ?', [cleanPhone]);
    if (!client) {
      const cInfo = await dbRun('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)', [
        cleanName,
        cleanPhone,
        'حجز أونلاين',
        '',
      ]);
      client = await dbGet('SELECT * FROM clients WHERE id = ?', [cInfo.lastInsertRowid]);
    }

    const bookingCode = await generateBookingCode();
    const info = await dbRun(
      `INSERT INTO appointments
       (booking_code, client_id, client_name, client_phone, catalog_id, service_name_ar, service_name_en, price, staff_id, appointment_date, appointment_time, source, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', 'pending', ?)`,
      [
        bookingCode,
        client.id,
        cleanName,
        cleanPhone,
        cat.id,
        cat.name_ar,
        cat.name_en,
        cat.price,
        staff_id ? Number(staff_id) : null,
        appointment_date,
        appointment_time,
        String(notes || '').trim(),
      ]
    );

    const created = await dbGet(
      `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.id = ?`,
      [info.lastInsertRowid]
    );
    await notifyBookingWake(created);
    res.status(201).json(created);
  })
);

router.get(
  '/appointments',
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || 'all');
    let query = `
      SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.invoice_no
      FROM appointments a
      LEFT JOIN staff s ON s.id = a.staff_id
      LEFT JOIN invoices i ON i.id = a.invoice_id
    `;
    const params = [];
    if (status !== 'all') {
      query += ' WHERE a.status = ?';
      params.push(status);
    }
    query += " ORDER BY CASE WHEN a.status = 'pending' THEN 0 WHEN a.status = 'confirmed' THEN 1 ELSE 2 END, a.appointment_date ASC, a.appointment_time ASC";
    res.json(await dbAll(query, params));
  })
);

router.post(
  '/appointments',
  asyncHandler(async (req, res) => {
    const {
      client_id = null,
      client_name,
      client_phone,
      catalog_id,
      staff_id = null,
      appointment_date,
      appointment_time,
      notes = '',
    } = req.body;
    if (!catalog_id || !appointment_date || !appointment_time) {
      return res.status(400).json({ error: 'Service, date, and time are required' });
    }

    const cat = await dbGet('SELECT * FROM catalog WHERE id = ?', [Number(catalog_id)]);
    if (!cat) return res.status(404).json({ error: 'Service not found' });

    let resolvedClient = client_id ? await dbGet('SELECT * FROM clients WHERE id = ?', [Number(client_id)]) : null;
    if (!resolvedClient && client_name && client_phone) {
      const existing = await dbGet('SELECT * FROM clients WHERE phone = ?', [String(client_phone).trim()]);
      if (existing) {
        resolvedClient = existing;
      } else {
        const cInfo = await dbRun('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)', [
          String(client_name).trim(),
          String(client_phone).trim(),
          '',
          '',
        ]);
        resolvedClient = await dbGet('SELECT * FROM clients WHERE id = ?', [cInfo.lastInsertRowid]);
      }
    }
    if (!resolvedClient) return res.status(400).json({ error: 'Client is required' });

    const bookingCode = await generateBookingCode();
    const info = await dbRun(
      `INSERT INTO appointments
       (booking_code, client_id, client_name, client_phone, catalog_id, service_name_ar, service_name_en, price, staff_id, appointment_date, appointment_time, source, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'clinic', 'confirmed', ?)`,
      [
        bookingCode,
        resolvedClient.id,
        resolvedClient.name,
        resolvedClient.phone,
        cat.id,
        cat.name_ar,
        cat.name_en,
        cat.price,
        staff_id ? Number(staff_id) : null,
        appointment_date,
        appointment_time,
        String(notes || '').trim(),
      ]
    );

    res.status(201).json(
      await dbGet(
        `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
         FROM appointments a
         LEFT JOIN staff s ON s.id = a.staff_id
         WHERE a.id = ?`,
        [info.lastInsertRowid]
      )
    );
  })
);

router.put(
  '/appointments/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await dbGet('SELECT * FROM appointments WHERE id = ?', [id]);
    if (!cur) return res.status(404).json({ error: 'Appointment not found' });

    const catalogId = req.body.catalog_id ? Number(req.body.catalog_id) : cur.catalog_id;
    const cat = catalogId ? await dbGet('SELECT * FROM catalog WHERE id = ?', [catalogId]) : null;

    await dbRun(
      `UPDATE appointments
       SET client_name = ?, client_phone = ?, catalog_id = ?, service_name_ar = ?, service_name_en = ?,
           price = ?, staff_id = ?, appointment_date = ?, appointment_time = ?, notes = ?
       WHERE id = ?`,
      [
        String(req.body.client_name ?? cur.client_name).trim(),
        String(req.body.client_phone ?? cur.client_phone).trim(),
        catalogId,
        cat ? cat.name_ar : cur.service_name_ar,
        cat ? cat.name_en : cur.service_name_en,
        cat ? cat.price : cur.price,
        req.body.staff_id !== undefined ? (req.body.staff_id ? Number(req.body.staff_id) : null) : cur.staff_id,
        String(req.body.appointment_date ?? cur.appointment_date),
        String(req.body.appointment_time ?? cur.appointment_time),
        String(req.body.notes ?? cur.notes).trim(),
        id,
      ]
    );

    res.json(
      await dbGet(
        `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.invoice_no
         FROM appointments a
         LEFT JOIN staff s ON s.id = a.staff_id
         LEFT JOIN invoices i ON i.id = a.invoice_id
         WHERE a.id = ?`,
        [id]
      )
    );
  })
);

router.patch(
  '/appointments/:id/status',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    await dbRun('UPDATE appointments SET status = ? WHERE id = ?', [status, id]);
    res.json(
      await dbGet(
        `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.invoice_no
         FROM appointments a
         LEFT JOIN staff s ON s.id = a.staff_id
         LEFT JOIN invoices i ON i.id = a.invoice_id
         WHERE a.id = ?`,
        [id]
      )
    );
  })
);

router.delete(
  '/appointments/:id',
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM appointments WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// --- FULL CLINIC ACCOUNTING & P&L SUMMARY ---
router.get(
  '/accounting/summary',
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const allTime = String(req.query.all || '') === '1';
    const fromDate = String(req.query.from || today);
    const toDate = String(req.query.to || fromDate);

    const invWhere = allTime ? 'COALESCE(i.is_refunded, 0) = 0' : 'COALESCE(i.is_refunded, 0) = 0 AND date(i.created_at) BETWEEN ? AND ?';
    const dateParams = allTime ? [] : [fromDate, toDate];

    const [
      catalogRows,
      inventoryRows,
      activeInvoices,
      itemRows,
      paymentRows,
      expenseRows,
      movementRows,
      unpaidRows,
      allReceivablesRow,
    ] = await Promise.all([
      dbAll('SELECT * FROM catalog WHERE active = 1 ORDER BY type, category_ar, name_ar'),
      dbAll('SELECT * FROM inventory_items'),
      dbAll(`SELECT * FROM invoices i WHERE ${invWhere}`, dateParams),
      dbAll(
        `SELECT ii.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.subtotal as inv_subtotal, i.discount as inv_discount
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         LEFT JOIN staff s ON s.id = ii.staff_id
         WHERE ${invWhere}
         ORDER BY ii.id DESC`,
        dateParams
      ),
      dbAll(
        allTime
          ? 'SELECT method, COALESCE(SUM(amount), 0) as total FROM invoice_payments GROUP BY method'
          : 'SELECT method, COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE date(created_at) BETWEEN ? AND ? GROUP BY method',
        dateParams
      ),
      dbAll(
        allTime
          ? 'SELECT * FROM expenses ORDER BY id DESC'
          : 'SELECT * FROM expenses WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC',
        dateParams
      ),
      dbAll(
        allTime
          ? 'SELECT * FROM treasury_movements ORDER BY id DESC'
          : 'SELECT * FROM treasury_movements WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC',
        dateParams
      ),
      dbAll(
        `SELECT i.id, i.invoice_no, i.total, i.paid_amount, i.remaining_amount, i.created_at,
                c.name as client_name, c.phone as client_phone
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id
         WHERE COALESCE(i.is_refunded, 0) = 0 AND i.remaining_amount > 0
         ORDER BY i.remaining_amount DESC, i.id DESC
         LIMIT 50`
      ),
      dbGet('SELECT COALESCE(SUM(remaining_amount), 0) as total FROM invoices WHERE COALESCE(is_refunded, 0) = 0 AND remaining_amount > 0'),
    ]);

    const enrichedCatalog = await enrichCatalogRows(catalogRows);
    const catalogCostMap = new Map(enrichedCatalog.map((c) => [Number(c.id), Number(c.material_cost || 0)]));

    const grossSales = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.subtotal || 0), 0));
    const totalDiscounts = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.discount || 0), 0));
    const netSales = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.subtotal || 0) - Number(i.discount || 0), 0));
    const totalTax = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.tax_amount || 0), 0));
    const periodReceivables = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.remaining_amount || 0), 0));
    const totalCollected = roundMoney(paymentRows.reduce((s, p) => s + Number(p.total || 0), 0));

    let materialCostCogs = 0;
    let totalCommissions = 0;
    const svcMap = new Map();
    const staffMap = new Map();

    for (const it of itemRows) {
      const qty = Math.max(1, Number(it.qty || 1));
      const snapCost = Number(it.cost_total || 0);
      const fallbackUnitCost = it.catalog_id ? catalogCostMap.get(Number(it.catalog_id)) || 0 : 0;
      const lineCost = snapCost > 0 ? roundMoney(snapCost) : roundMoney(fallbackUnitCost * qty);
      const comm = roundMoney(it.commission_amount || 0);
      // Allocate proportional invoice discount onto item net sales
      const invSub = Number(it.inv_subtotal || 0);
      const invDisc = Number(it.inv_discount || 0);
      const lineGross = roundMoney(it.line_total || 0);
      const lineNet = invSub > 0 && invDisc > 0 ? roundMoney(lineGross * (1 - invDisc / invSub)) : lineGross;

      materialCostCogs = roundMoney(materialCostCogs + lineCost);
      totalCommissions = roundMoney(totalCommissions + comm);

      const svcKey = `${it.catalog_id || 0}::${it.name_ar}`;
      if (!svcMap.has(svcKey)) {
        svcMap.set(svcKey, {
          catalog_id: it.catalog_id,
          name_ar: it.name_ar,
          name_en: it.name_en,
          item_type: it.item_type,
          qty: 0,
          sales_total: 0,
          cost_total: 0,
          commission_total: 0,
          net_profit: 0,
          margin_pct: 0,
        });
      }
      const sv = svcMap.get(svcKey);
      sv.qty += qty;
      sv.sales_total = roundMoney(sv.sales_total + lineNet);
      sv.cost_total = roundMoney(sv.cost_total + lineCost);
      sv.commission_total = roundMoney(sv.commission_total + comm);

      if (it.staff_id) {
        const sid = Number(it.staff_id);
        if (!staffMap.has(sid)) {
          staffMap.set(sid, {
            staff_id: sid,
            name_ar: it.staff_name_ar || '-',
            name_en: it.staff_name_en || '-',
            sessions_count: 0,
            sales_total: 0,
            commission_total: 0,
          });
        }
        const st = staffMap.get(sid);
        st.sessions_count += qty;
        st.sales_total = roundMoney(st.sales_total + lineNet);
        st.commission_total = roundMoney(st.commission_total + comm);
      }
    }

    const serviceBreakdown = Array.from(svcMap.values())
      .map((s) => {
        const netProfit = roundMoney(s.sales_total - s.cost_total - s.commission_total);
        const marginPct = s.sales_total > 0 ? Math.round((netProfit / s.sales_total) * 1000) / 10 : 0;
        return { ...s, net_profit: netProfit, margin_pct: marginPct };
      })
      .sort((a, b) => b.net_profit - a.net_profit);

    const expCatMap = new Map();
    let operatingExpenses = 0;
    let inventoryPurchases = 0;
    for (const e of expenseRows) {
      const amt = roundMoney(e.amount || 0);
      const isInv = Number(e.is_inventory_purchase || 0) === 1;
      if (isInv) inventoryPurchases = roundMoney(inventoryPurchases + amt);
      else operatingExpenses = roundMoney(operatingExpenses + amt);

      const catKey = `${e.category_ar}::${isInv ? 1 : 0}`;
      if (!expCatMap.has(catKey)) {
        expCatMap.set(catKey, {
          category_ar: e.category_ar,
          category_en: e.category_en,
          is_inventory_purchase: isInv,
          total: 0,
          count: 0,
        });
      }
      const ec = expCatMap.get(catKey);
      ec.total = roundMoney(ec.total + amt);
      ec.count += 1;
    }

    const totalExpenses = roundMoney(operatingExpenses + inventoryPurchases);
    const totalDeposits = roundMoney(movementRows.filter((m) => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0));
    const totalWithdrawals = roundMoney(movementRows.filter((m) => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0));

    const grossProfit = roundMoney(netSales - materialCostCogs);
    const grossMarginPct = netSales > 0 ? Math.round((grossProfit / netSales) * 1000) / 10 : 0;
    const netProfit = roundMoney(grossProfit - totalCommissions - operatingExpenses);
    const netMarginPct = netSales > 0 ? Math.round((netProfit / netSales) * 1000) / 10 : 0;

    const cashFlowIn = roundMoney(totalCollected + totalDeposits);
    const cashFlowOut = roundMoney(totalExpenses + totalWithdrawals);
    const netCashFlow = roundMoney(cashFlowIn - cashFlowOut);

    const inventoryValuation = roundMoney(
      inventoryRows.reduce((s, i) => s + Number(i.stock_qty || 0) * Number(i.cost_price || 0), 0)
    );

    res.json({
      from: allTime ? 'all' : fromDate,
      to: allTime ? 'all' : toDate,
      overview: {
        invoicesCount: activeInvoices.length,
        grossSales,
        totalDiscounts,
        netSales,
        totalTax,
        totalCollected,
        periodReceivables,
        allTimeReceivables: roundMoney(allReceivablesRow?.total || 0),
        materialCostCogs,
        grossProfit,
        grossMarginPct,
        totalCommissions,
        operatingExpenses,
        inventoryPurchases,
        totalExpenses,
        netProfit,
        netMarginPct,
        cashFlowIn,
        cashFlowOut,
        netCashFlow,
        inventoryValuation,
      },
      serviceBreakdown,
      staffCommissions: Array.from(staffMap.values()).sort((a, b) => b.commission_total - a.commission_total),
      expensesByCategory: Array.from(expCatMap.values()).sort((a, b) => b.total - a.total),
      paymentBreakdown: paymentRows,
      unpaidInvoices: unpaidRows,
      catalogMargins: enrichedCatalog.map((c) => ({
        id: c.id,
        type: c.type,
        name_ar: c.name_ar,
        name_en: c.name_en,
        price: c.price,
        material_cost: c.material_cost,
        estimated_profit: c.estimated_profit,
        margin_pct: c.margin_pct,
        materials_count: (c.materials || []).length,
        fixed_material_cost: c.fixed_material_cost || 0,
      })),
    });
  })
);

// --- DAILY / DATE-RANGE AUDIT (Z-REPORT) ---
router.get(
  '/reports/daily',
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const fromDate = String(req.query.from || req.query.date || today);
    const toDate = String(req.query.to || req.query.date || fromDate);

    const [rawInvoices, invoiceItemsRows, paymentsByMethod, servicesSold, expenses, packageSessions] =
      await Promise.all([
        dbAll(
          `SELECT i.*, c.name as client_name, c.phone as client_phone
           FROM invoices i
           LEFT JOIN clients c ON c.id = i.client_id
           WHERE date(i.created_at) BETWEEN ? AND ?
           ORDER BY i.id DESC`,
          [fromDate, toDate]
        ),
        dbAll(
          `SELECT ii.*
           FROM invoice_items ii
           JOIN invoices i ON i.id = ii.invoice_id
           WHERE date(i.created_at) BETWEEN ? AND ?
           ORDER BY ii.id ASC`,
          [fromDate, toDate]
        ),
        dbAll(
          `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
           FROM invoice_payments
           WHERE date(created_at) BETWEEN ? AND ?
           GROUP BY method`,
          [fromDate, toDate]
        ),
        dbAll(
          `SELECT ii.name_ar, ii.name_en, ii.item_type, SUM(ii.qty) as qty, SUM(ii.line_total) as total
           FROM invoice_items ii
           JOIN invoices i ON i.id = ii.invoice_id
           WHERE date(i.created_at) BETWEEN ? AND ? AND COALESCE(i.is_refunded, 0) = 0
           GROUP BY ii.name_ar, ii.name_en, ii.item_type
           ORDER BY total DESC`,
          [fromDate, toDate]
        ),
        dbAll('SELECT * FROM expenses WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC', [
          fromDate,
          toDate,
        ]),
        dbAll(
          `SELECT sr.*, c.name as client_name, cp.package_name_ar, cp.package_name_en
           FROM session_redemptions sr
           JOIN clients c ON c.id = sr.client_id
           JOIN client_packages cp ON cp.id = sr.client_package_id
           WHERE date(sr.redeemed_at) BETWEEN ? AND ?
           ORDER BY sr.id DESC`,
          [fromDate, toDate]
        ),
      ]);

    const itemsByInvoice = new Map();
    for (const row of invoiceItemsRows) {
      if (!itemsByInvoice.has(row.invoice_id)) itemsByInvoice.set(row.invoice_id, []);
      itemsByInvoice.get(row.invoice_id).push(row);
    }

    const invoices = rawInvoices.map((inv) => ({
      ...inv,
      items: itemsByInvoice.get(inv.id) || [],
    }));

    const activeInvoices = invoices.filter((i) => !i.is_refunded);
    const totalBilled = activeInvoices.reduce((s, i) => s + Number(i.total || 0), 0);
    const totalDiscounts = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.discount || 0), 0));
    const totalReceivables = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.remaining_amount || 0), 0));
    const totalCollected = roundMoney(paymentsByMethod.reduce((s, p) => s + Number(p.total || 0), 0));
    const cashCollected = roundMoney(paymentsByMethod.find((p) => p.method === 'cash')?.total || 0);
    const totalExpenses = roundMoney(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
    const cashExpenses = roundMoney(
      expenses.filter((e) => cleanMethod(e.payment_method) === 'cash').reduce((s, e) => s + Number(e.amount || 0), 0)
    );

    res.json({
      date: fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`,
      fromDate,
      toDate,
      summary: {
        invoicesCount: activeInvoices.length,
        refundedCount: invoices.length - activeInvoices.length,
        totalBilled: roundMoney(totalBilled),
        totalDiscounts,
        totalCollected,
        cashCollected,
        totalExpenses,
        cashExpenses,
        netTotal: roundMoney(totalCollected - totalExpenses),
        netCash: roundMoney(cashCollected - cashExpenses),
        totalReceivables,
        packageSessionsCount: packageSessions.length,
      },
      paymentsByMethod,
      servicesSold,
      invoices,
      expenses,
      packageSessions,
    });
  })
);

// --- COMPLETE CASH-FLOW LEDGER ("الرايح والجاي") & AUDIT LOG ---
router.get(
  '/ledger',
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const fromDate = String(req.query.from || today);
    const toDate = String(req.query.to || fromDate);

    const [payments, expenses, movements, auditLogs, receivablesRow] = await Promise.all([
      dbAll(
        `SELECT ip.*, i.invoice_no, i.is_refunded, c.name as client_name, c.phone as client_phone
         FROM invoice_payments ip
         LEFT JOIN invoices i ON i.id = ip.invoice_id
         LEFT JOIN clients c ON c.id = i.client_id
         WHERE date(ip.created_at) BETWEEN ? AND ?
         ORDER BY ip.created_at DESC, ip.id DESC`,
        [fromDate, toDate]
      ),
      dbAll(
        `SELECT * FROM expenses WHERE date(created_at) BETWEEN ? AND ? ORDER BY created_at DESC, id DESC`,
        [fromDate, toDate]
      ),
      dbAll(
        `SELECT * FROM treasury_movements WHERE date(created_at) BETWEEN ? AND ? ORDER BY created_at DESC, id DESC`,
        [fromDate, toDate]
      ),
      dbAll(
        `SELECT * FROM accounting_audit_log WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC LIMIT 150`,
        [fromDate, toDate]
      ),
      dbGet(
        `SELECT COALESCE(SUM(remaining_amount), 0) as total FROM invoices WHERE COALESCE(is_refunded, 0) = 0`
      ),
    ]);

    const channels = {
      cash: { method: 'cash', in: 0, out: 0, net: 0 },
      visa: { method: 'visa', in: 0, out: 0, net: 0 },
      instapay: { method: 'instapay', in: 0, out: 0, net: 0 },
      wallet: { method: 'wallet', in: 0, out: 0, net: 0 },
    };

    const entries = [];

    for (const p of payments) {
      const m = cleanMethod(p.method);
      const amt = roundMoney(p.amount);
      if (amt >= 0) {
        channels[m].in = roundMoney(channels[m].in + amt);
        entries.push({
          id: `pay-${p.id}`,
          direction: 'in',
          kind: 'invoice_payment',
          method: m,
          amount: amt,
          title_ar: `فاتورة ${p.invoice_no || ''} — ${p.client_name || 'عميل نقدي'}`,
          title_en: `Invoice ${p.invoice_no || ''} — ${p.client_name || 'Walk-in'}`,
          note: p.note || '',
          invoice_id: p.invoice_id,
          created_at: p.created_at,
        });
      } else {
        const absAmt = roundMoney(Math.abs(amt));
        channels[m].out = roundMoney(channels[m].out + absAmt);
        entries.push({
          id: `ref-${p.id}`,
          direction: 'out',
          kind: 'refund',
          method: m,
          amount: absAmt,
          title_ar: `مرتجع فاتورة ${p.invoice_no || ''} — ${p.client_name || 'عميل نقدي'}`,
          title_en: `Refund ${p.invoice_no || ''} — ${p.client_name || 'Walk-in'}`,
          note: p.note || '',
          invoice_id: p.invoice_id,
          created_at: p.created_at,
        });
      }
    }

    for (const e of expenses) {
      const m = cleanMethod(e.payment_method);
      const amt = roundMoney(e.amount);
      channels[m].out = roundMoney(channels[m].out + amt);
      entries.push({
        id: `exp-${e.id}`,
        direction: 'out',
        kind: 'expense',
        method: m,
        amount: amt,
        title_ar: `مصروف: ${e.description}`,
        title_en: `Expense: ${e.description}`,
        note: e.category_ar || '',
        created_at: e.created_at,
      });
    }

    for (const mv of movements) {
      const m = cleanMethod(mv.payment_method);
      const amt = roundMoney(mv.amount);
      if (mv.type === 'in') {
        channels[m].in = roundMoney(channels[m].in + amt);
        entries.push({
          id: `mov-${mv.id}`,
          direction: 'in',
          kind: 'deposit',
          method: m,
          amount: amt,
          title_ar: `إيداع / تغذية: ${mv.reason}`,
          title_en: `Deposit: ${mv.reason}`,
          note: '',
          created_at: mv.created_at,
        });
      } else {
        channels[m].out = roundMoney(channels[m].out + amt);
        entries.push({
          id: `mov-${mv.id}`,
          direction: 'out',
          kind: 'withdrawal',
          method: m,
          amount: amt,
          title_ar: `سحب / توريد: ${mv.reason}`,
          title_en: `Withdrawal: ${mv.reason}`,
          note: '',
          created_at: mv.created_at,
        });
      }
    }

    let totalIn = 0;
    let totalOut = 0;
    for (const key of VALID_METHODS) {
      channels[key].net = roundMoney(channels[key].in - channels[key].out);
      totalIn = roundMoney(totalIn + channels[key].in);
      totalOut = roundMoney(totalOut + channels[key].out);
    }

    entries.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    res.json({
      fromDate,
      toDate,
      totals: {
        totalIn,
        totalOut,
        netFlow: roundMoney(totalIn - totalOut),
        totalReceivables: roundMoney(receivablesRow?.total || 0),
      },
      channels: Object.values(channels),
      entries,
      auditLogs,
    });
  })
);

// --- ADMIN BACKUP, GITHUB AUTO-SYNC, RESTORE & RESET ---
router.get(
  '/admin/sync-status',
  asyncHandler(async (_req, res) => {
    res.json(await getSyncStatus());
  })
);

router.put(
  '/admin/github-config',
  asyncHandler(async (req, res) => {
    const cur = await dbGet('SELECT * FROM clinic_settings WHERE id = 1');
    const enabled = req.body.enabled !== undefined ? (req.body.enabled ? 1 : 0) : cur?.github_backup_enabled ?? 1;
    const repoUrl = req.body.repoUrl !== undefined ? String(req.body.repoUrl).trim() : cur?.github_repo_url ?? '';
    const branch = req.body.branch !== undefined ? String(req.body.branch).trim() || 'data-backups' : cur?.github_branch ?? 'data-backups';
    let token = cur?.github_token ?? '';
    if (req.body.token !== undefined && req.body.token !== '***') {
      token = String(req.body.token).trim();
    }
    await dbRun(
      `UPDATE clinic_settings
       SET github_backup_enabled = ?, github_repo_url = ?, github_branch = ?, github_token = ?
       WHERE id = 1`,
      [enabled, repoUrl, branch, token]
    );
    res.json(await getSyncStatus());
  })
);

router.post(
  '/admin/github-sync',
  asyncHandler(async (_req, res) => {
    const result = await runBackupAndSync({ manual: true, reason: 'manual' });
    if (!result.ok) {
      return res.status(500).json(result);
    }
    res.json(result);
  })
);

router.post(
  '/admin/github-restore',
  asyncHandler(async (_req, res) => {
    const result = await restoreFromGithub();
    res.json(result);
  })
);

router.get(
  '/admin/backup',
  asyncHandler(async (_req, res) => {
    res.json(await exportFullSnapshot());
  })
);

router.post(
  '/admin/restore',
  asyncHandler(async (req, res) => {
    try {
      await restoreSnapshot(req.body);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Invalid backup file format' });
    }
  })
);

router.post(
  '/admin/reset-transactions',
  asyncHandler(async (_req, res) => {
    for (const tbl of [
      'session_redemptions',
      'client_packages',
      'invoice_payments',
      'invoice_items',
      'appointments',
      'invoices',
      'expenses',
      'treasury_movements',
      'clients',
      'shifts',
    ]) {
      await dbRun(`DELETE FROM ${tbl}`);
    }
    await dbRun("INSERT INTO shifts (opened_by, opening_cash, status) VALUES ('الكاشير / Cashier', 0, 'open')");
    res.json({ ok: true });
  })
);
