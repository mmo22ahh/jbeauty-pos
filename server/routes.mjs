import express from 'express';
import { db } from './db.mjs';

export const router = express.Router();

function getActiveShift() {
  return db.prepare("SELECT * FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1").get() || null;
}

function generateInvoiceNo() {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT COUNT(*) as c FROM invoices').get();
  const next = String((row?.c || 0) + 1).padStart(4, '0');
  return `INV-${year}-${next}`;
}

function getFullInvoice(id) {
  const invoice = db
    .prepare(
      `SELECT i.*, c.name as client_name, c.phone as client_phone
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.id = ?`
    )
    .get(id);
  if (!invoice) return null;

  const items = db
    .prepare(
      `SELECT ii.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM invoice_items ii
       LEFT JOIN staff s ON s.id = ii.staff_id
       WHERE ii.invoice_id = ?`
    )
    .all(id);

  const payments = db
    .prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY id ASC')
    .all(id);

  return { ...invoice, items, payments };
}

// --- BOOTSTRAP & DASHBOARD ---
router.get('/bootstrap', (_req, res) => {
  const shift = getActiveShift();
  const catalog = db
    .prepare(
      `SELECT c.*, inv.stock_qty as linked_stock_qty, inv.min_stock as linked_min_stock, inv.unit_ar as linked_unit_ar, inv.unit_en as linked_unit_en
       FROM catalog c
       LEFT JOIN inventory_items inv ON inv.id = c.inventory_item_id
       WHERE c.active = 1
       ORDER BY c.type, c.category_ar, c.name_ar`
    )
    .all();
  const staff = db.prepare('SELECT * FROM staff WHERE active = 1 ORDER BY id ASC').all();
  const clients = db
    .prepare(
      `SELECT c.*,
        (SELECT COALESCE(SUM(remaining_amount), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as balance_due,
        (SELECT COUNT(*) FROM client_packages WHERE client_id = c.id AND status = 'active') as active_packages
       FROM clients c
       ORDER BY c.id DESC`
    )
    .all();
  const lowStockCount = db
    .prepare('SELECT COUNT(*) as c FROM inventory_items WHERE stock_qty <= min_stock')
    .get().c;
  const pendingBookingsCount = db
    .prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'pending'")
    .get().c;
  const settings = db.prepare('SELECT * FROM clinic_settings WHERE id = 1').get();

  res.json({ shift, catalog, staff, clients, lowStockCount, pendingBookingsCount, settings });
});

// --- CLINIC SETTINGS & PIN AUTH ---
router.get('/settings', (_req, res) => {
  res.json(db.prepare('SELECT * FROM clinic_settings WHERE id = 1').get());
});

router.put('/settings', (req, res) => {
  const cur = db.prepare('SELECT * FROM clinic_settings WHERE id = 1').get();
  const s = { ...cur, ...req.body };
  db.prepare(
    `UPDATE clinic_settings
     SET clinic_name = ?, tagline_ar = ?, tagline_en = ?, phone = ?, address_ar = ?, address_en = ?,
         receipt_footer_ar = ?, receipt_footer_en = ?, tax_rate = ?, open_hour = ?, close_hour = ?,
         admin_pin = ?, cashier_pin = ?
     WHERE id = 1`
  ).run(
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
    String(s.admin_pin || '1234').trim(),
    String(s.cashier_pin || '0000').trim()
  );
  res.json(db.prepare('SELECT * FROM clinic_settings WHERE id = 1').get());
});

router.post('/auth/verify-pin', (req, res) => {
  const pin = String(req.body.pin || '').trim();
  const s = db.prepare('SELECT admin_pin, cashier_pin FROM clinic_settings WHERE id = 1').get();
  if (pin === s.admin_pin) return res.json({ ok: true, role: 'admin' });
  if (pin === s.cashier_pin) return res.json({ ok: true, role: 'cashier' });
  return res.status(401).json({ ok: false, error: 'Invalid PIN' });
});

router.get('/dashboard', (_req, res) => {
  const shift = getActiveShift();
  const revenueRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments')
    .get();
  const todayRevenueRow = db
    .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE date(created_at) = date('now', 'localtime')")
    .get();
  const totalReceivablesRow = db
    .prepare('SELECT COALESCE(SUM(remaining_amount), 0) as total FROM invoices WHERE remaining_amount > 0 AND COALESCE(is_refunded, 0) = 0')
    .get();
  const activePackagesRow = db
    .prepare("SELECT COUNT(*) as c FROM client_packages WHERE status = 'active'")
    .get();
  const clientsCountRow = db.prepare('SELECT COUNT(*) as c FROM clients').get();
  const totalCommissionsRow = db
    .prepare(
      `SELECT COALESCE(SUM(ii.commission_amount), 0) as total
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE COALESCE(i.is_refunded, 0) = 0`
    )
    .get();
  const totalExpensesRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM expenses')
    .get();

  const paymentBreakdown = db
    .prepare(
      `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
       FROM invoice_payments
       GROUP BY method`
    )
    .all();

  const topServices = db
    .prepare(
      `SELECT ii.name_ar, ii.name_en, ii.item_type, SUM(ii.qty) as total_qty, SUM(ii.line_total) as total_sales
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE COALESCE(i.is_refunded, 0) = 0
       GROUP BY ii.name_ar, ii.name_en, ii.item_type
       ORDER BY total_sales DESC
       LIMIT 6`
    )
    .all();

  const lowStock = db
    .prepare('SELECT * FROM inventory_items WHERE stock_qty <= min_stock ORDER BY stock_qty ASC')
    .all();

  const recentInvoices = db
    .prepare(
      `SELECT i.*, c.name as client_name, c.phone as client_phone
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       ORDER BY i.id DESC
       LIMIT 8`
    )
    .all();

  res.json({
    shift,
    kpis: {
      totalCollected: revenueRow.total,
      todayCollected: todayRevenueRow.total,
      totalReceivables: totalReceivablesRow.total,
      activePackages: activePackagesRow.c,
      clientsCount: clientsCountRow.c,
      totalCommissions: totalCommissionsRow.total,
      totalExpenses: totalExpensesRow.total,
    },
    paymentBreakdown,
    topServices,
    lowStock,
    recentInvoices,
  });
});

// --- CLIENTS ---
router.get('/clients', (req, res) => {
  const q = String(req.query.q || '').trim();
  let rows;
  if (q) {
    const like = `%${q}%`;
    rows = db
      .prepare(
        `SELECT c.*,
          (SELECT COALESCE(SUM(remaining_amount), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as balance_due,
          (SELECT COALESCE(SUM(total), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as total_spent,
          (SELECT COUNT(*) FROM client_packages WHERE client_id = c.id AND status = 'active') as active_packages
         FROM clients c
         WHERE c.name LIKE ? OR c.phone LIKE ?
         ORDER BY c.id DESC`
      )
      .all(like, like);
  } else {
    rows = db
      .prepare(
        `SELECT c.*,
          (SELECT COALESCE(SUM(remaining_amount), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as balance_due,
          (SELECT COALESCE(SUM(total), 0) FROM invoices WHERE client_id = c.id AND COALESCE(is_refunded, 0) = 0) as total_spent,
          (SELECT COUNT(*) FROM client_packages WHERE client_id = c.id AND status = 'active') as active_packages
         FROM clients c
         ORDER BY c.id DESC`
      )
      .all();
  }
  res.json(rows);
});

router.post('/clients', (req, res) => {
  const { name, phone, notes = '', allergies = '' } = req.body;
  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and phone are required' });
  }
  const info = db
    .prepare('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)')
    .run(name.trim(), phone.trim(), notes.trim(), allergies.trim());
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(client);
});

router.put('/clients/:id', (req, res) => {
  const id = Number(req.params.id);
  const { name, phone, notes = '', allergies = '' } = req.body;
  db.prepare('UPDATE clients SET name = ?, phone = ?, notes = ?, allergies = ? WHERE id = ?').run(
    name.trim(),
    phone.trim(),
    notes.trim(),
    allergies.trim(),
    id
  );
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  res.json(client);
});

router.delete('/clients/:id', (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM clients WHERE id = ?').run(id);
  res.json({ ok: true });
});

router.get('/clients/:id/details', (req, res) => {
  const id = Number(req.params.id);
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  if (!client) return res.status(404).json({ error: 'Client not found' });

  const invoices = db
    .prepare('SELECT * FROM invoices WHERE client_id = ? ORDER BY id DESC')
    .all(id);
  const packages = db
    .prepare('SELECT * FROM client_packages WHERE client_id = ? ORDER BY id DESC')
    .all(id);
  const redemptions = db
    .prepare(
      `SELECT sr.*, cp.package_name_ar, cp.package_name_en, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM session_redemptions sr
       JOIN client_packages cp ON cp.id = sr.client_package_id
       LEFT JOIN staff s ON s.id = sr.staff_id
       WHERE sr.client_id = ?
       ORDER BY sr.id DESC`
    )
    .all(id);

  res.json({ client, invoices, packages, redemptions });
});

// --- CATALOG ---
router.get('/catalog', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, inv.stock_qty as linked_stock_qty, inv.name_ar as inv_name_ar, inv.name_en as inv_name_en
       FROM catalog c
       LEFT JOIN inventory_items inv ON inv.id = c.inventory_item_id
       WHERE c.active = 1
       ORDER BY c.type, c.category_ar, c.name_ar`
    )
    .all();
  res.json(rows);
});

router.post('/catalog', (req, res) => {
  const {
    type,
    category_ar,
    category_en,
    name_ar,
    name_en,
    price,
    sessions_count = 1,
    inventory_item_id = null,
    consumable_qty = 0,
  } = req.body;
  if (!type || !name_ar || !name_en || price == null) {
    return res.status(400).json({ error: 'Missing required catalog fields' });
  }
  const info = db
    .prepare(
      `INSERT INTO catalog (type, category_ar, category_en, name_ar, name_en, price, sessions_count, inventory_item_id, consumable_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      type,
      category_ar || 'عام',
      category_en || 'General',
      name_ar.trim(),
      name_en.trim(),
      Number(price),
      Number(sessions_count) || 1,
      inventory_item_id ? Number(inventory_item_id) : null,
      Number(consumable_qty) || 0
    );
  const item = db.prepare('SELECT * FROM catalog WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(item);
});

router.put('/catalog/:id', (req, res) => {
  const id = Number(req.params.id);
  const {
    type,
    category_ar,
    category_en,
    name_ar,
    name_en,
    price,
    sessions_count = 1,
    inventory_item_id = null,
    consumable_qty = 0,
  } = req.body;
  db.prepare(
    `UPDATE catalog
     SET type = ?, category_ar = ?, category_en = ?, name_ar = ?, name_en = ?, price = ?,
         sessions_count = ?, inventory_item_id = ?, consumable_qty = ?
     WHERE id = ?`
  ).run(
    type,
    category_ar || 'عام',
    category_en || 'General',
    name_ar.trim(),
    name_en.trim(),
    Number(price),
    Number(sessions_count) || 1,
    inventory_item_id ? Number(inventory_item_id) : null,
    Number(consumable_qty) || 0,
    id
  );
  res.json(db.prepare('SELECT * FROM catalog WHERE id = ?').get(id));
});

router.delete('/catalog/:id', (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE catalog SET active = 0 WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- INVOICES & POS CHECKOUT ---
router.get('/invoices', (req, res) => {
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
  const rows = db.prepare(sql).all(...params);
  res.json(rows);
});

router.get('/invoices/:id', (req, res) => {
  const inv = getFullInvoice(Number(req.params.id));
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  res.json(inv);
});

router.get('/public/receipt/:invoiceNo', (req, res) => {
  const row = db
    .prepare('SELECT id FROM invoices WHERE invoice_no = ?')
    .get(String(req.params.invoiceNo));
  if (!row) return res.status(404).json({ error: 'Receipt not found' });
  const inv = getFullInvoice(row.id);
  const settings = db.prepare('SELECT clinic_name, phone, address_ar, address_en, receipt_footer_ar, receipt_footer_en FROM clinic_settings WHERE id = 1').get();
  res.json({ invoice: inv, settings });
});

router.post('/invoices', (req, res) => {
  const {
    client_id = null,
    client_name = '',
    client_phone = '',
    items = [],
    discount = 0,
    payments = [],
    notes = '',
    appointment_id = null,
  } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Invoice must have at least one item' });
  }

  const shift = getActiveShift();
  const shiftId = shift ? shift.id : null;

  try {
    db.exec('BEGIN');

    // Auto-match or auto-create client when phone or name is typed directly in POS
    let resolvedClientId = client_id ? Number(client_id) : null;
    const cleanPhone = String(client_phone || '').trim();
    const cleanName = String(client_name || '').trim();
    if (!resolvedClientId && (cleanPhone || cleanName)) {
      let existing = cleanPhone
        ? db.prepare('SELECT id FROM clients WHERE phone = ?').get(cleanPhone)
        : null;
      if (existing) {
        resolvedClientId = existing.id;
      } else {
        const cInfo = db
          .prepare('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)')
          .run(cleanName || cleanPhone, cleanPhone || '-', '', '');
        resolvedClientId = Number(cInfo.lastInsertRowid);
      }
    }

    let subtotal = 0;
    const preparedItems = items.map((item) => {
      const cat = item.catalog_id
        ? db.prepare('SELECT * FROM catalog WHERE id = ?').get(Number(item.catalog_id))
        : null;
      const qty = Math.max(1, Number(item.qty) || 1);
      const unitPrice = Number(item.unit_price ?? cat?.price ?? 0);
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;

      const staffId = item.staff_id ? Number(item.staff_id) : null;
      let commissionRate = 0;
      let commissionAmount = 0;
      if (staffId && (cat?.type || item.item_type) !== 'product') {
        const staffRow = db.prepare('SELECT commission_rate FROM staff WHERE id = ?').get(staffId);
        if (staffRow) {
          commissionRate = Number(staffRow.commission_rate);
          commissionAmount = Math.round((lineTotal * commissionRate) / 100);
        }
      }

      return {
        catalog_id: cat?.id || null,
        item_type: cat?.type || item.item_type || 'service',
        name_ar: cat?.name_ar || item.name_ar,
        name_en: cat?.name_en || item.name_en,
        sessions_count: cat?.sessions_count || 1,
        inventory_item_id: cat?.inventory_item_id || null,
        consumable_qty: cat?.consumable_qty || 0,
        staff_id: staffId,
        qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
      };
    });

    const discountNum = Math.max(0, Number(discount) || 0);
    const taxableBase = Math.max(0, subtotal - discountNum);
    const settingsRow = db.prepare('SELECT tax_rate FROM clinic_settings WHERE id = 1').get();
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

    // Cap recorded payments to invoice total so over-tendered cash change never inflates revenue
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
      validPayments.length === 0
        ? 'cash'
        : validPayments.length === 1
        ? validPayments[0].method
        : 'mixed';

    const invoiceNo = generateInvoiceNo();
    const invInfo = db
      .prepare(
        `INSERT INTO invoices (invoice_no, client_id, shift_id, subtotal, discount, tax_amount, total, paid_amount, remaining_amount, payment_method, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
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
        notes
      );
    const invoiceId = Number(invInfo.lastInsertRowid);

    const insertItem = db.prepare(
      `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const deductStock = db.prepare(
      'UPDATE inventory_items SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?'
    );
    const insertPkg = db.prepare(
      `INSERT INTO client_packages (client_id, invoice_id, catalog_id, package_name_ar, package_name_en, total_sessions, used_sessions, status)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'active')`
    );

    for (const it of preparedItems) {
      insertItem.run(
        invoiceId,
        it.catalog_id,
        it.item_type,
        it.name_ar,
        it.name_en,
        it.staff_id,
        it.qty,
        it.unit_price,
        it.line_total,
        it.commission_rate,
        it.commission_amount
      );

      // Deduct inventory for single services & retail products immediately
      // (For packages, consumables are deducted upon each session redemption)
      if (it.inventory_item_id && it.consumable_qty > 0 && it.item_type !== 'package') {
        deductStock.run(it.consumable_qty * it.qty, it.inventory_item_id);
      }

      // Create client package(s) if package item & client selected
      if (it.item_type === 'package' && resolvedClientId) {
        for (let i = 0; i < it.qty; i++) {
          insertPkg.run(
            resolvedClientId,
            invoiceId,
            it.catalog_id,
            it.name_ar,
            it.name_en,
            it.sessions_count
          );
        }
      }
    }

    const insertPay = db.prepare(
      'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)'
    );
    for (const p of validPayments) {
      insertPay.run(invoiceId, shiftId, p.amount, p.method, p.note);
    }

    if (appointment_id) {
      db.prepare("UPDATE appointments SET status = 'completed', invoice_id = ? WHERE id = ?").run(
        invoiceId,
        Number(appointment_id)
      );
    }

    db.exec('COMMIT');
    res.status(201).json(getFullInvoice(invoiceId));
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Invoice creation error:', err);
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

router.post('/invoices/:id/payments', (req, res) => {
  const invoiceId = Number(req.params.id);
  const { amount, method = 'cash', note = '' } = req.body;
  const amt = Number(amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Valid payment amount required' });

  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });

  const shift = getActiveShift();
  const newPaid = Number(inv.paid_amount) + amt;
  const newRemaining = Math.max(0, Number(inv.total) - newPaid);
  const newStatus = newRemaining <= 0 ? 'paid' : 'partial';

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)'
    ).run(invoiceId, shift ? shift.id : null, amt, method, note);

    db.prepare(
      'UPDATE invoices SET paid_amount = ?, remaining_amount = ?, status = ? WHERE id = ?'
    ).run(newPaid, newRemaining, newStatus, invoiceId);

    db.exec('COMMIT');
    res.json(getFullInvoice(invoiceId));
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

router.post('/invoices/:id/refund', (req, res) => {
  const invoiceId = Number(req.params.id);
  const { reason = '' } = req.body;
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  if (inv.is_refunded) return res.status(400).json({ error: 'Invoice already refunded' });

  const shift = getActiveShift();
  db.exec('BEGIN');
  try {
    // Restore deducted inventory for single services & retail products
    const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(invoiceId);
    for (const it of items) {
      if (it.catalog_id && it.item_type !== 'package') {
        const cat = db.prepare('SELECT inventory_item_id, consumable_qty FROM catalog WHERE id = ?').get(it.catalog_id);
        if (cat?.inventory_item_id && cat?.consumable_qty > 0) {
          db.prepare('UPDATE inventory_items SET stock_qty = stock_qty + ? WHERE id = ?').run(
            cat.consumable_qty * it.qty,
            cat.inventory_item_id
          );
        }
      }
    }

    // Record negative refund payment so cash/totals reconcile accurately
    if (Number(inv.paid_amount) > 0) {
      const method = ['cash', 'visa', 'instapay', 'wallet'].includes(inv.payment_method)
        ? inv.payment_method
        : 'cash';
      db.prepare(
        'INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)'
      ).run(invoiceId, shift ? shift.id : null, -Number(inv.paid_amount), method, `مرتجع / Refund: ${reason}`);
    }

    db.prepare(
      'UPDATE invoices SET is_refunded = 1, refund_reason = ?, remaining_amount = 0 WHERE id = ?'
    ).run(String(reason || '').trim(), invoiceId);

    db.prepare('UPDATE invoice_items SET commission_amount = 0 WHERE invoice_id = ?').run(invoiceId);
    // Cancel any unused packages spawned by this refunded invoice
    db.prepare("DELETE FROM client_packages WHERE invoice_id = ? AND used_sessions = 0").run(invoiceId);

    db.exec('COMMIT');
    res.json(getFullInvoice(invoiceId));
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to refund invoice' });
  }
});

// --- PACKAGES & SESSIONS ---
router.get('/packages', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT cp.*, c.name as client_name, c.phone as client_phone, i.invoice_no, i.remaining_amount
       FROM client_packages cp
       JOIN clients c ON c.id = cp.client_id
       LEFT JOIN invoices i ON i.id = cp.invoice_id
       ORDER BY CASE WHEN cp.status = 'active' THEN 0 ELSE 1 END, cp.id DESC`
    )
    .all();

  const redemptions = db
    .prepare(
      `SELECT sr.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM session_redemptions sr
       LEFT JOIN staff s ON s.id = sr.staff_id
       ORDER BY sr.id DESC`
    )
    .all();

  const byPkg = new Map();
  for (const r of redemptions) {
    if (!byPkg.has(r.client_package_id)) byPkg.set(r.client_package_id, []);
    byPkg.get(r.client_package_id).push(r);
  }

  res.json(rows.map((p) => ({ ...p, redemptions: byPkg.get(p.id) || [] })));
});

router.post('/packages/:id/redeem', (req, res) => {
  const pkgId = Number(req.params.id);
  const { staff_id = null, notes = '' } = req.body;

  const pkg = db.prepare('SELECT * FROM client_packages WHERE id = ?').get(pkgId);
  if (!pkg) return res.status(404).json({ error: 'Package not found' });
  if (pkg.used_sessions >= pkg.total_sessions) {
    return res.status(400).json({ error: 'All sessions already used' });
  }

  const nextSession = pkg.used_sessions + 1;
  const newStatus = nextSession >= pkg.total_sessions ? 'completed' : 'active';

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO session_redemptions (client_package_id, client_id, staff_id, session_number, notes) VALUES (?, ?, ?, ?, ?)'
    ).run(pkgId, pkg.client_id, staff_id ? Number(staff_id) : null, nextSession, notes);

    db.prepare('UPDATE client_packages SET used_sessions = ?, status = ? WHERE id = ?').run(
      nextSession,
      newStatus,
      pkgId
    );

    // Deduct linked consumable if package catalog item has one
    if (pkg.catalog_id) {
      const cat = db.prepare('SELECT inventory_item_id, consumable_qty FROM catalog WHERE id = ?').get(pkg.catalog_id);
      if (cat?.inventory_item_id && cat?.consumable_qty > 0) {
        db.prepare('UPDATE inventory_items SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').run(
          cat.consumable_qty,
          cat.inventory_item_id
        );
      }
    }

    db.exec('COMMIT');
    res.json({ ok: true, used_sessions: nextSession, status: newStatus });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to redeem session' });
  }
});

router.delete('/packages/:id', (req, res) => {
  db.prepare('DELETE FROM client_packages WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.post('/packages/:id/undo-session', (req, res) => {
  const pkgId = Number(req.params.id);
  const pkg = db.prepare('SELECT * FROM client_packages WHERE id = ?').get(pkgId);
  if (!pkg) return res.status(404).json({ error: 'Package not found' });
  if (pkg.used_sessions <= 0) return res.status(400).json({ error: 'No sessions to undo' });

  const lastRedemption = db
    .prepare('SELECT * FROM session_redemptions WHERE client_package_id = ? ORDER BY id DESC LIMIT 1')
    .get(pkgId);

  db.exec('BEGIN');
  try {
    if (lastRedemption) {
      db.prepare('DELETE FROM session_redemptions WHERE id = ?').run(lastRedemption.id);
    }
    const nextUsed = Math.max(0, pkg.used_sessions - 1);
    db.prepare("UPDATE client_packages SET used_sessions = ?, status = 'active' WHERE id = ?").run(
      nextUsed,
      pkgId
    );
    // Restore linked consumable
    if (pkg.catalog_id) {
      const cat = db.prepare('SELECT inventory_item_id, consumable_qty FROM catalog WHERE id = ?').get(pkg.catalog_id);
      if (cat?.inventory_item_id && cat?.consumable_qty > 0) {
        db.prepare('UPDATE inventory_items SET stock_qty = stock_qty + ? WHERE id = ?').run(
          cat.consumable_qty,
          cat.inventory_item_id
        );
      }
    }
    db.exec('COMMIT');
    res.json({ ok: true, used_sessions: nextUsed });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to undo session' });
  }
});

// --- STAFF & COMMISSIONS ---
router.get('/staff', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as sessions_billed,
        (SELECT COALESCE(SUM(ii.line_total), 0) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as total_revenue,
        (SELECT COALESCE(SUM(ii.commission_amount), 0) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.staff_id = s.id AND COALESCE(i.is_refunded, 0) = 0) as total_commission,
        (SELECT COUNT(*) FROM session_redemptions sr WHERE sr.staff_id = s.id) as package_sessions_done
       FROM staff s
       WHERE s.active = 1
       ORDER BY total_commission DESC, s.id ASC`
    )
    .all();
  res.json(rows);
});

router.post('/staff', (req, res) => {
  const { name_ar, name_en, role_ar, role_en, commission_rate = 15, phone = '' } = req.body;
  if (!name_ar || !name_en) return res.status(400).json({ error: 'Staff names required' });
  const info = db
    .prepare(
      'INSERT INTO staff (name_ar, name_en, role_ar, role_en, commission_rate, phone) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(name_ar.trim(), name_en.trim(), role_ar || 'أخصائي', role_en || 'Specialist', Number(commission_rate), phone);
  const row = db.prepare('SELECT * FROM staff WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(row);
});

router.put('/staff/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Staff not found' });
  const s = { ...cur, ...req.body };
  db.prepare(
    'UPDATE staff SET name_ar = ?, name_en = ?, role_ar = ?, role_en = ?, commission_rate = ?, phone = ? WHERE id = ?'
  ).run(s.name_ar, s.name_en, s.role_ar, s.role_en, Number(s.commission_rate), s.phone || '', id);
  res.json(db.prepare('SELECT * FROM staff WHERE id = ?').get(id));
});

router.delete('/staff/:id', (req, res) => {
  db.prepare('UPDATE staff SET active = 0 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/staff/:id/commissions', (req, res) => {
  const id = Number(req.params.id);
  const items = db
    .prepare(
      `SELECT ii.*, i.invoice_no, i.created_at, c.name as client_name
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE ii.staff_id = ?
       ORDER BY ii.id DESC`
    )
    .all(id);
  res.json(items);
});

// --- INVENTORY ---
router.get('/inventory', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM inventory_items ORDER BY (stock_qty <= min_stock) DESC, item_type, name_ar')
    .all();
  res.json(rows);
});

router.post('/inventory', (req, res) => {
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

  const info = db
    .prepare(
      `INSERT INTO inventory_items (item_type, name_ar, name_en, sku, lot_number, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      item_type,
      name_ar.trim(),
      name_en.trim(),
      sku.trim(),
      String(lot_number || '').trim(),
      unit_ar,
      unit_en,
      Number(stock_qty),
      Number(min_stock),
      Number(cost_price),
      Number(sell_price),
      expiry_date
    );
  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

router.put('/inventory/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Item not found' });
  const it = { ...cur, ...req.body };
  db.prepare(
    `UPDATE inventory_items
     SET item_type = ?, name_ar = ?, name_en = ?, sku = ?, lot_number = ?, unit_ar = ?, unit_en = ?,
         stock_qty = ?, min_stock = ?, cost_price = ?, sell_price = ?, expiry_date = ?
     WHERE id = ?`
  ).run(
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
    id
  );
  res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id));
});

router.delete('/inventory/:id', (req, res) => {
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.post('/inventory/:id/adjust', (req, res) => {
  const id = Number(req.params.id);
  const delta = Number(req.body.delta || 0);
  db.prepare('UPDATE inventory_items SET stock_qty = MAX(0, stock_qty + ?) WHERE id = ?').run(delta, id);
  res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id));
});

// --- SHIFTS & EXPENSES ---
router.get('/shifts', (_req, res) => {
  const shifts = db.prepare('SELECT * FROM shifts ORDER BY id DESC LIMIT 20').all();
  const activeShift = getActiveShift();
  let summary = null;

  if (activeShift) {
    const payRows = db
      .prepare(
        `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
         FROM invoice_payments
         WHERE shift_id = ?
         GROUP BY method`
      )
      .all(activeShift.id);

    const expenses = db
      .prepare('SELECT * FROM expenses WHERE shift_id = ? ORDER BY id DESC')
      .all(activeShift.id);

    const movements = db
      .prepare('SELECT * FROM treasury_movements WHERE shift_id = ? ORDER BY id DESC')
      .all(activeShift.id);

    const cashIn = payRows.find((r) => r.method === 'cash')?.total || 0;
    const visaIn = payRows.find((r) => r.method === 'visa')?.total || 0;
    const instapayIn = payRows.find((r) => r.method === 'instapay')?.total || 0;
    const walletIn = payRows.find((r) => r.method === 'wallet')?.total || 0;
    const totalCollected = payRows.reduce((s, r) => s + r.total, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const totalDeposits = movements.filter((m) => m.type === 'in').reduce((s, m) => s + m.amount, 0);
    const totalWithdrawals = movements.filter((m) => m.type === 'out').reduce((s, m) => s + m.amount, 0);
    const expectedCash =
      Number(activeShift.opening_cash) + cashIn + totalDeposits - totalExpenses - totalWithdrawals;

    summary = {
      shift: activeShift,
      paymentBreakdown: payRows,
      expenses,
      movements,
      cashIn,
      visaIn,
      instapayIn,
      walletIn,
      totalDeposits,
      totalWithdrawals,
      totalCollected,
      totalExpenses,
      expectedCash,
    };
  }

  res.json({ shifts, activeSummary: summary });
});

router.post('/shifts/open', (req, res) => {
  const existing = getActiveShift();
  if (existing) return res.status(400).json({ error: 'A shift is already open' });
  const { opened_by = 'Cashier', opening_cash = 0 } = req.body;
  const info = db
    .prepare('INSERT INTO shifts (opened_by, opening_cash, status) VALUES (?, ?, ?)')
    .run(opened_by.trim(), Number(opening_cash) || 0, 'open');
  res.status(201).json(db.prepare('SELECT * FROM shifts WHERE id = ?').get(Number(info.lastInsertRowid)));
});

router.post('/shifts/:id/close', (req, res) => {
  const id = Number(req.params.id);
  const { closing_cash = 0, notes = '' } = req.body;
  const shift = db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
  if (!shift) return res.status(404).json({ error: 'Shift not found' });

  const cashIn =
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'cash'")
      .get(id).total || 0;
  const visaIn =
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'visa'")
      .get(id).total || 0;
  const instapayIn =
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'instapay'")
      .get(id).total || 0;
  const walletIn =
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM invoice_payments WHERE shift_id = ? AND method = 'wallet'")
      .get(id).total || 0;
  const totalExpenses =
    db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE shift_id = ?').get(id).total || 0;
  const totalDeposits =
    db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'in'").get(id).total || 0;
  const totalWithdrawals =
    db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM treasury_movements WHERE shift_id = ? AND type = 'out'").get(id).total || 0;
  const invCount =
    db.prepare('SELECT COUNT(*) as c FROM invoices WHERE shift_id = ? AND COALESCE(is_refunded, 0) = 0').get(id).c || 0;
  const expectedCash = Number(shift.opening_cash) + cashIn + totalDeposits - totalExpenses - totalWithdrawals;

  db.prepare(
    `UPDATE shifts
     SET closing_cash = ?, expected_cash = ?, visa_total = ?, instapay_total = ?, wallet_total = ?,
         expenses_total = ?, deposits_total = ?, withdrawals_total = ?, invoices_count = ?,
         status = 'closed', notes = ?, closed_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(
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
    id
  );

  res.json(db.prepare('SELECT * FROM shifts WHERE id = ?').get(id));
});

router.post('/expenses', (req, res) => {
  const { category_ar = 'مصروفات عامة', category_en = 'General Expense', description, amount } = req.body;
  if (!description || !amount) return res.status(400).json({ error: 'Description and amount required' });
  const shift = getActiveShift();
  const info = db
    .prepare('INSERT INTO expenses (shift_id, category_ar, category_en, description, amount) VALUES (?, ?, ?, ?, ?)')
    .run(shift ? shift.id : null, category_ar, category_en, description.trim(), Number(amount));
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(info.lastInsertRowid)));
});

router.delete('/expenses/:id', (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.post('/treasury', (req, res) => {
  const { type, reason, amount } = req.body;
  if (!['in', 'out'].includes(type) || !reason || !Number(amount)) {
    return res.status(400).json({ error: 'Valid type, reason, and amount required' });
  }
  const shift = getActiveShift();
  const info = db
    .prepare('INSERT INTO treasury_movements (shift_id, type, reason, amount) VALUES (?, ?, ?, ?)')
    .run(shift ? shift.id : null, type, String(reason).trim(), Math.abs(Number(amount)));
  res.status(201).json(db.prepare('SELECT * FROM treasury_movements WHERE id = ?').get(Number(info.lastInsertRowid)));
});

router.delete('/treasury/:id', (req, res) => {
  db.prepare('DELETE FROM treasury_movements WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// --- PUBLIC ONLINE BOOKING & CLINIC APPOINTMENTS ---
function generateBookingCode() {
  const row = db.prepare('SELECT COUNT(*) as c FROM appointments').get();
  return `JB-${1001 + Number(row?.c || 0)}`;
}

router.get('/public/booking-info', (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const services = db
    .prepare(
      `SELECT id, type, category_ar, category_en, name_ar, name_en, price, sessions_count
       FROM catalog
       WHERE active = 1 AND type IN ('service', 'package')
       ORDER BY type DESC, category_ar, name_ar`
    )
    .all();
  const staff = db
    .prepare('SELECT id, name_ar, name_en, role_ar, role_en FROM staff WHERE active = 1 ORDER BY id ASC')
    .all();
  const bookedSlots = db
    .prepare(
      `SELECT appointment_time, staff_id FROM appointments
       WHERE appointment_date = ? AND status IN ('pending', 'confirmed')`
    )
    .all(date);

  const settings = db.prepare('SELECT clinic_name, tagline_ar, tagline_en, phone, address_ar, address_en, open_hour, close_hour FROM clinic_settings WHERE id = 1').get();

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
    },
    services,
    staff,
    bookedSlots,
  });
});

router.post('/public/bookings', (req, res) => {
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

  const cat = db.prepare('SELECT * FROM catalog WHERE id = ?').get(Number(catalog_id));
  if (!cat) return res.status(404).json({ error: 'Service not found' });

  const cleanPhone = String(client_phone).trim();
  const cleanName = String(client_name).trim();

  // Match existing client by phone or auto-create in CRM
  let client = db.prepare('SELECT * FROM clients WHERE phone = ?').get(cleanPhone);
  if (!client) {
    const cInfo = db
      .prepare('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)')
      .run(cleanName, cleanPhone, 'تم التسجيل عبر الحجز الأونلاين / Online Booking', '');
    client = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(cInfo.lastInsertRowid));
  }

  const bookingCode = generateBookingCode();
  const info = db
    .prepare(
      `INSERT INTO appointments
       (booking_code, client_id, client_name, client_phone, catalog_id, service_name_ar, service_name_en, price, staff_id, appointment_date, appointment_time, source, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', 'pending', ?)`
    )
    .run(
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
      String(notes || '').trim()
    );

  const created = db
    .prepare(
      `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.id = ?`
    )
    .get(Number(info.lastInsertRowid));

  res.status(201).json(created);
});

router.get('/appointments', (req, res) => {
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

  const rows = db.prepare(query).all(...params);
  res.json(rows);
});

router.post('/appointments', (req, res) => {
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

  const cat = db.prepare('SELECT * FROM catalog WHERE id = ?').get(Number(catalog_id));
  if (!cat) return res.status(404).json({ error: 'Service not found' });

  let resolvedClient = client_id ? db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(client_id)) : null;
  if (!resolvedClient && client_name && client_phone) {
    const existing = db.prepare('SELECT * FROM clients WHERE phone = ?').get(String(client_phone).trim());
    if (existing) {
      resolvedClient = existing;
    } else {
      const cInfo = db
        .prepare('INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)')
        .run(String(client_name).trim(), String(client_phone).trim(), '', '');
      resolvedClient = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(cInfo.lastInsertRowid));
    }
  }

  if (!resolvedClient) {
    return res.status(400).json({ error: 'Client is required' });
  }

  const bookingCode = generateBookingCode();
  const info = db
    .prepare(
      `INSERT INTO appointments
       (booking_code, client_id, client_name, client_phone, catalog_id, service_name_ar, service_name_en, price, staff_id, appointment_date, appointment_time, source, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'clinic', 'confirmed', ?)`
    )
    .run(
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
      String(notes || '').trim()
    );

  const created = db
    .prepare(
      `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.id = ?`
    )
    .get(Number(info.lastInsertRowid));

  res.status(201).json(created);
});

router.patch('/appointments/:id/status', (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
  const updated = db
    .prepare(
      `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.invoice_no
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       LEFT JOIN invoices i ON i.id = a.invoice_id
       WHERE a.id = ?`
    )
    .get(id);
  res.json(updated);
});

router.delete('/appointments/:id', (req, res) => {
  db.prepare('DELETE FROM appointments WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.put('/appointments/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Appointment not found' });

  const catalogId = req.body.catalog_id ? Number(req.body.catalog_id) : cur.catalog_id;
  const cat = catalogId ? db.prepare('SELECT * FROM catalog WHERE id = ?').get(catalogId) : null;

  db.prepare(
    `UPDATE appointments
     SET client_name = ?, client_phone = ?, catalog_id = ?, service_name_ar = ?, service_name_en = ?,
         price = ?, staff_id = ?, appointment_date = ?, appointment_time = ?, notes = ?
     WHERE id = ?`
  ).run(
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
    id
  );

  const updated = db
    .prepare(
      `SELECT a.*, s.name_ar as staff_name_ar, s.name_en as staff_name_en, i.invoice_no
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       LEFT JOIN invoices i ON i.id = a.invoice_id
       WHERE a.id = ?`
    )
    .get(id);
  res.json(updated);
});

router.delete('/invoices/:id', (req, res) => {
  const id = Number(req.params.id);
  db.exec('BEGIN');
  try {
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    if (inv && !inv.is_refunded) {
      const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id);
      for (const it of items) {
        if (it.catalog_id && it.item_type !== 'package') {
          const cat = db.prepare('SELECT inventory_item_id, consumable_qty FROM catalog WHERE id = ?').get(it.catalog_id);
          if (cat?.inventory_item_id && cat?.consumable_qty > 0) {
            db.prepare('UPDATE inventory_items SET stock_qty = stock_qty + ? WHERE id = ?').run(
              cat.consumable_qty * it.qty,
              cat.inventory_item_id
            );
          }
        }
      }
    }
    db.prepare('DELETE FROM client_packages WHERE invoice_id = ?').run(id);
    db.prepare('UPDATE appointments SET invoice_id = NULL WHERE invoice_id = ?').run(id);
    db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to delete invoice' });
  }
});

router.post('/admin/reset-transactions', (_req, res) => {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM session_redemptions');
    db.exec('DELETE FROM client_packages');
    db.exec('DELETE FROM invoice_payments');
    db.exec('DELETE FROM invoice_items');
    db.exec('DELETE FROM appointments');
    db.exec('DELETE FROM invoices');
    db.exec('DELETE FROM expenses');
    db.exec('DELETE FROM clients');
    db.exec('DELETE FROM shifts');
    db.prepare("INSERT INTO shifts (opened_by, opening_cash, status) VALUES ('الكاشير / Cashier', 0, 'open')").run();
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Reset failed' });
  }
});

// --- DAILY / DATE-RANGE AUDIT (Z-REPORT) ---
router.get('/reports/daily', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const fromDate = String(req.query.from || req.query.date || today);
  const toDate = String(req.query.to || req.query.date || fromDate);

  const rawInvoices = db
    .prepare(
      `SELECT i.*, c.name as client_name, c.phone as client_phone
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE date(i.created_at) BETWEEN ? AND ?
       ORDER BY i.id DESC`
    )
    .all(fromDate, toDate);

  const invoiceItemsRows = db
    .prepare(
      `SELECT ii.*
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE date(i.created_at) BETWEEN ? AND ?
       ORDER BY ii.id ASC`
    )
    .all(fromDate, toDate);

  const itemsByInvoice = new Map();
  for (const row of invoiceItemsRows) {
    if (!itemsByInvoice.has(row.invoice_id)) itemsByInvoice.set(row.invoice_id, []);
    itemsByInvoice.get(row.invoice_id).push(row);
  }

  const invoices = rawInvoices.map((inv) => ({
    ...inv,
    items: itemsByInvoice.get(inv.id) || [],
  }));

  const paymentsByMethod = db
    .prepare(
      `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
       FROM invoice_payments
       WHERE date(created_at) BETWEEN ? AND ?
       GROUP BY method`
    )
    .all(fromDate, toDate);

  const servicesSold = db
    .prepare(
      `SELECT ii.name_ar, ii.name_en, ii.item_type, SUM(ii.qty) as qty, SUM(ii.line_total) as total
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE date(i.created_at) BETWEEN ? AND ? AND COALESCE(i.is_refunded, 0) = 0
       GROUP BY ii.name_ar, ii.name_en, ii.item_type
       ORDER BY total DESC`
    )
    .all(fromDate, toDate);

  const expenses = db
    .prepare('SELECT * FROM expenses WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC')
    .all(fromDate, toDate);

  const packageSessions = db
    .prepare(
      `SELECT sr.*, c.name as client_name, cp.package_name_ar, cp.package_name_en
       FROM session_redemptions sr
       JOIN clients c ON c.id = sr.client_id
       JOIN client_packages cp ON cp.id = sr.client_package_id
       WHERE date(sr.redeemed_at) BETWEEN ? AND ?
       ORDER BY sr.id DESC`
    )
    .all(fromDate, toDate);

  const activeInvoices = invoices.filter((i) => !i.is_refunded);
  const totalBilled = activeInvoices.reduce((s, i) => s + Number(i.total || 0), 0);
  const totalDiscounts = activeInvoices.reduce((s, i) => s + Number(i.discount || 0), 0);
  const totalReceivables = activeInvoices.reduce((s, i) => s + Number(i.remaining_amount || 0), 0);
  const totalCollected = paymentsByMethod.reduce((s, p) => s + Number(p.total || 0), 0);
  const cashCollected = Number(paymentsByMethod.find((p) => p.method === 'cash')?.total || 0);
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const netTotal = totalCollected - totalExpenses;
  const netCash = cashCollected - totalExpenses;

  res.json({
    date: fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`,
    fromDate,
    toDate,
    summary: {
      invoicesCount: activeInvoices.length,
      refundedCount: invoices.length - activeInvoices.length,
      totalBilled,
      totalDiscounts,
      totalCollected,
      cashCollected,
      totalExpenses,
      netTotal,
      netCash,
      totalReceivables,
      packageSessionsCount: packageSessions.length,
    },
    paymentsByMethod,
    servicesSold,
    invoices,
    expenses,
    packageSessions,
  });
});

// --- FULL BACKUP EXPORT & RESTORE ---
router.get('/admin/backup', (_req, res) => {
  const backup = {
    version: 2,
    exported_at: new Date().toISOString(),
    clinic_settings: db.prepare('SELECT * FROM clinic_settings').all(),
    staff: db.prepare('SELECT * FROM staff').all(),
    inventory_items: db.prepare('SELECT * FROM inventory_items').all(),
    catalog: db.prepare('SELECT * FROM catalog').all(),
    clients: db.prepare('SELECT * FROM clients').all(),
    shifts: db.prepare('SELECT * FROM shifts').all(),
    invoices: db.prepare('SELECT * FROM invoices').all(),
    invoice_items: db.prepare('SELECT * FROM invoice_items').all(),
    invoice_payments: db.prepare('SELECT * FROM invoice_payments').all(),
    client_packages: db.prepare('SELECT * FROM client_packages').all(),
    session_redemptions: db.prepare('SELECT * FROM session_redemptions').all(),
    appointments: db.prepare('SELECT * FROM appointments').all(),
    expenses: db.prepare('SELECT * FROM expenses').all(),
    treasury_movements: db.prepare('SELECT * FROM treasury_movements').all(),
  };
  res.json(backup);
});

router.post('/admin/restore', (req, res) => {
  const b = req.body;
  if (!b || typeof b !== 'object' || !Array.isArray(b.catalog) || !Array.isArray(b.staff)) {
    return res.status(400).json({ error: 'Invalid backup file format' });
  }

  const tablesInDeleteOrder = [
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

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN');
  try {
    for (const tbl of tablesInDeleteOrder) {
      db.exec(`DELETE FROM ${tbl}`);
    }
    for (const tbl of tablesInInsertOrder) {
      const rows = Array.isArray(b[tbl]) ? b[tbl] : [];
      if (rows.length === 0) continue;
      const tableCols = db
        .prepare(`PRAGMA table_info(${tbl})`)
        .all()
        .map((c) => c.name);
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => tableCols.includes(k));
        if (keys.length === 0) continue;
        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map((k) => row[k]);
        db.prepare(`INSERT INTO ${tbl} (${keys.join(', ')}) VALUES (${placeholders})`).run(...values);
      }
    }
    db.exec('COMMIT');
    db.exec('PRAGMA foreign_keys = ON;');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    db.exec('PRAGMA foreign_keys = ON;');
    console.error('Restore failed:', err);
    res.status(500).json({ error: 'Failed to restore backup' });
  }
});
