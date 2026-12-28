import { createClient } from '@libsql/client';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const tursoUrl = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim();
const useTurso = Boolean(tursoUrl);

export const storageMode = useTurso ? 'turso' : process.env.VERCEL ? 'ephemeral' : 'local';
export let activeDbPath = useTurso ? tursoUrl : '';

let libsqlClient = null;
let localDb = null;

if (useTurso) {
  libsqlClient = createClient({
    url: tursoUrl,
    authToken: tursoToken || undefined,
  });
} else {
  const customDbPath = (process.env.JBEAUTY_DB_PATH || '').trim();
  let dbPath;
  if (customDbPath) {
    const dir = path.dirname(customDbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    dbPath = customDbPath;
  } else {
    const dataDir = process.env.VERCEL ? '/tmp/jbeauty-data' : path.join(__dirname, '..', 'data');
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    dbPath = path.join(dataDir, 'lumina-clinic.db');
  }
  activeDbPath = dbPath;
  localDb = new DatabaseSync(dbPath);
  localDb.exec('PRAGMA foreign_keys = ON;');
  localDb.exec('PRAGMA journal_mode = WAL;');
}

function normalizeRow(row) {
  if (!row) return null;
  const out = {};
  for (const key of Object.keys(row)) {
    const val = row[key];
    out[key] = typeof val === 'bigint' ? Number(val) : val;
  }
  return out;
}

export async function dbAll(sql, params = []) {
  if (useTurso) {
    const res = await libsqlClient.execute({ sql, args: params });
    return res.rows.map((r) => normalizeRow(r));
  }
  return localDb.prepare(sql).all(...params).map((r) => normalizeRow(r));
}

export async function dbGet(sql, params = []) {
  if (useTurso) {
    const res = await libsqlClient.execute({ sql, args: params });
    return res.rows.length > 0 ? normalizeRow(res.rows[0]) : null;
  }
  const row = localDb.prepare(sql).get(...params);
  return row ? normalizeRow(row) : null;
}

export async function dbRun(sql, params = []) {
  if (useTurso) {
    const res = await libsqlClient.execute({ sql, args: params });
    return {
      lastInsertRowid: res.lastInsertRowid != null ? Number(res.lastInsertRowid) : 0,
      changes: Number(res.rowsAffected || 0),
    };
  }
  const info = localDb.prepare(sql).run(...params);
  return {
    lastInsertRowid: Number(info.lastInsertRowid || 0),
    changes: Number(info.changes || 0),
  };
}

export async function dbExec(sql) {
  if (useTurso) {
    await libsqlClient.executeMultiple(sql);
    return;
  }
  localDb.exec(sql);
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS clinic_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    clinic_name TEXT NOT NULL DEFAULT 'jBeauty',
    tagline_ar TEXT NOT NULL DEFAULT 'عيادة التجميل اللا جراحي والعناية بالبشرة',
    tagline_en TEXT NOT NULL DEFAULT 'Non-Surgical Aesthetics & Skincare Clinic',
    phone TEXT NOT NULL DEFAULT '01000000000',
    address_ar TEXT NOT NULL DEFAULT 'القاهرة - مدينة نصر',
    address_en TEXT NOT NULL DEFAULT 'Nasr City, Cairo',
    receipt_footer_ar TEXT NOT NULL DEFAULT 'شكراً لزيارتكم عيادة jBeauty للتجميل اللا جراحي',
    receipt_footer_en TEXT NOT NULL DEFAULT 'Thank you for visiting jBeauty Aesthetics Clinic',
    tax_rate REAL NOT NULL DEFAULT 0,
    open_hour INTEGER NOT NULL DEFAULT 12,
    close_hour INTEGER NOT NULL DEFAULT 21,
    closed_days TEXT NOT NULL DEFAULT '5',
    admin_pin TEXT NOT NULL DEFAULT '1234',
    cashier_pin TEXT NOT NULL DEFAULT '0000'
  );

  INSERT OR IGNORE INTO clinic_settings (id) VALUES (1);

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    skin_type TEXT DEFAULT '',
    medical_alerts TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    allergies TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS staff (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    role_ar TEXT NOT NULL,
    role_en TEXT NOT NULL,
    commission_rate REAL NOT NULL DEFAULT 15,
    phone TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_type TEXT NOT NULL CHECK(item_type IN ('consumable', 'retail')),
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    sku TEXT DEFAULT '',
    lot_number TEXT DEFAULT '',
    unit_ar TEXT NOT NULL DEFAULT 'قطعة',
    unit_en TEXT NOT NULL DEFAULT 'pcs',
    stock_qty REAL NOT NULL DEFAULT 0,
    min_stock REAL NOT NULL DEFAULT 5,
    cost_price REAL NOT NULL DEFAULT 0,
    sell_price REAL NOT NULL DEFAULT 0,
    expiry_date TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS catalog (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('service', 'package', 'product')),
    category_ar TEXT NOT NULL,
    category_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    price REAL NOT NULL,
    duration_min INTEGER NOT NULL DEFAULT 45,
    sessions_count INTEGER NOT NULL DEFAULT 1,
    inventory_item_id INTEGER REFERENCES inventory_items(id) ON DELETE SET NULL,
    consumable_qty REAL NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    opened_by TEXT NOT NULL,
    opening_cash REAL NOT NULL DEFAULT 0,
    closing_cash REAL,
    expected_cash REAL,
    visa_total REAL NOT NULL DEFAULT 0,
    instapay_total REAL NOT NULL DEFAULT 0,
    wallet_total REAL NOT NULL DEFAULT 0,
    expenses_total REAL NOT NULL DEFAULT 0,
    deposits_total REAL NOT NULL DEFAULT 0,
    withdrawals_total REAL NOT NULL DEFAULT 0,
    invoices_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    notes TEXT DEFAULT '',
    opened_at TEXT DEFAULT (datetime('now', 'localtime')),
    closed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_no TEXT NOT NULL UNIQUE,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
    subtotal REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    tax_amount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    remaining_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('paid', 'partial', 'unpaid', 'refunded')),
    is_refunded INTEGER NOT NULL DEFAULT 0,
    refund_reason TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS invoice_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    catalog_id INTEGER REFERENCES catalog(id) ON DELETE SET NULL,
    item_type TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL,
    line_total REAL NOT NULL,
    commission_rate REAL NOT NULL DEFAULT 0,
    commission_amount REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS invoice_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL CHECK(method IN ('cash', 'visa', 'instapay', 'wallet')),
    note TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS client_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
    catalog_id INTEGER REFERENCES catalog(id) ON DELETE SET NULL,
    package_name_ar TEXT NOT NULL,
    package_name_en TEXT NOT NULL,
    total_sessions INTEGER NOT NULL,
    used_sessions INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed')),
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS session_redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_package_id INTEGER NOT NULL REFERENCES client_packages(id) ON DELETE CASCADE,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
    session_number INTEGER NOT NULL,
    notes TEXT DEFAULT '',
    lot_number TEXT DEFAULT '',
    consent_signed INTEGER NOT NULL DEFAULT 1,
    redeemed_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
    category_ar TEXT NOT NULL,
    category_en TEXT NOT NULL,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS treasury_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK(type IN ('in', 'out')),
    reason TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_code TEXT NOT NULL UNIQUE,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    client_phone TEXT NOT NULL,
    catalog_id INTEGER REFERENCES catalog(id) ON DELETE SET NULL,
    service_name_ar TEXT NOT NULL,
    service_name_en TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
    appointment_date TEXT NOT NULL,
    appointment_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'online' CHECK(source IN ('online', 'clinic')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    notes TEXT DEFAULT '',
    invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS clinical_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
    procedure_name TEXT NOT NULL,
    treated_area TEXT DEFAULT '',
    dosage_settings TEXT DEFAULT '',
    lot_number TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    followup_date TEXT DEFAULT '',
    followup_done INTEGER NOT NULL DEFAULT 0,
    visit_date TEXT DEFAULT (date('now', 'localtime')),
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS inventory_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    delta REAL NOT NULL,
    balance_after REAL NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS accounting_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    reference_no TEXT DEFAULT '',
    action TEXT NOT NULL,
    summary_ar TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    old_snapshot TEXT DEFAULT '',
    new_snapshot TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS service_materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id INTEGER NOT NULL REFERENCES catalog(id) ON DELETE CASCADE,
    inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    qty REAL NOT NULL DEFAULT 1
  );
`;

async function safeAlter(sql) {
  try {
    await dbRun(sql);
  } catch {
    // Column already exists
  }
}

let readyPromise = null;

export function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await dbExec(SCHEMA_SQL);
      await safeAlter("ALTER TABLE inventory_items ADD COLUMN lot_number TEXT DEFAULT ''");
      await safeAlter('ALTER TABLE invoices ADD COLUMN tax_amount REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE invoices ADD COLUMN is_refunded INTEGER NOT NULL DEFAULT 0');
      await safeAlter("ALTER TABLE invoices ADD COLUMN refund_reason TEXT DEFAULT ''");
      await safeAlter("ALTER TABLE session_redemptions ADD COLUMN lot_number TEXT DEFAULT ''");
      await safeAlter('ALTER TABLE session_redemptions ADD COLUMN consent_signed INTEGER NOT NULL DEFAULT 1');
      await safeAlter('ALTER TABLE shifts ADD COLUMN visa_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN instapay_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN wallet_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN expenses_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN deposits_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN withdrawals_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE shifts ADD COLUMN invoices_count INTEGER NOT NULL DEFAULT 0');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN closed_days TEXT NOT NULL DEFAULT '5'");
      await safeAlter("ALTER TABLE clients ADD COLUMN skin_type TEXT DEFAULT ''");
      await safeAlter("ALTER TABLE clients ADD COLUMN medical_alerts TEXT DEFAULT ''");
      await safeAlter('ALTER TABLE catalog ADD COLUMN duration_min INTEGER NOT NULL DEFAULT 45');
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN github_backup_enabled INTEGER NOT NULL DEFAULT 1');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN github_repo_url TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN github_branch TEXT NOT NULL DEFAULT 'data-backups'");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN github_token TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN last_backup_at TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN last_backup_status TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE expenses ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cash'");
      await safeAlter("ALTER TABLE treasury_movements ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cash'");
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN booking_enabled INTEGER NOT NULL DEFAULT 1');
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN booking_show_hero INTEGER NOT NULL DEFAULT 1');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN booking_hero_image TEXT NOT NULL DEFAULT ''");
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN booking_show_prices INTEGER NOT NULL DEFAULT 1');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN booking_notice_ar TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN booking_notice_en TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN booking_confirm_msg_ar TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN booking_confirm_msg_en TEXT NOT NULL DEFAULT ''");
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN promo_enabled INTEGER NOT NULL DEFAULT 0');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN promo_name_ar TEXT NOT NULL DEFAULT 'عرض أسبوع الافتتاح'");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN promo_name_en TEXT NOT NULL DEFAULT 'Opening Week Offer'");
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN promo_percent REAL NOT NULL DEFAULT 0');
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN promo_end_date TEXT NOT NULL DEFAULT ''");
      await safeAlter("ALTER TABLE clinic_settings ADD COLUMN promo_footer_ar TEXT NOT NULL DEFAULT 'تم تطبيق خصم بمناسبة أسبوع الافتتاح — أهلاً بكِ في jBeauty'");
      await safeAlter('ALTER TABLE clinic_settings ADD COLUMN promo_show_in_booking INTEGER NOT NULL DEFAULT 0');
      await safeAlter("ALTER TABLE invoices ADD COLUMN promo_name TEXT NOT NULL DEFAULT ''");
      await safeAlter('ALTER TABLE invoices ADD COLUMN promo_percent REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE catalog ADD COLUMN fixed_material_cost REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE invoice_items ADD COLUMN unit_cost REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE invoice_items ADD COLUMN cost_total REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE session_redemptions ADD COLUMN material_cost REAL NOT NULL DEFAULT 0');
      await safeAlter('ALTER TABLE expenses ADD COLUMN is_inventory_purchase INTEGER NOT NULL DEFAULT 0');
      await dbRun(
        `INSERT INTO service_materials (catalog_id, inventory_item_id, qty)
         SELECT c.id, c.inventory_item_id, c.consumable_qty
         FROM catalog c
         WHERE c.inventory_item_id IS NOT NULL
           AND c.consumable_qty > 0
           AND NOT EXISTS (SELECT 1 FROM service_materials sm WHERE sm.catalog_id = c.id)`
      );
      await dbRun(
        `UPDATE invoice_items
         SET commission_rate = 0, commission_amount = 0
         WHERE staff_id IN (SELECT id FROM staff WHERE commission_rate = 0)
           AND commission_rate = 100`
      );
      await seedIfEmpty();
    })();
  }
  return readyPromise;
}

async function seedIfEmpty() {
  const row = await dbGet('SELECT COUNT(*) as c FROM staff');
  if (Number(row?.c || 0) > 0) return;

  // Atomic lock via explicit primary key id=1 prevents duplicate seeding under parallel cold starts
  const doctorInsert = await dbRun(
    'INSERT OR IGNORE INTO staff (id, name_ar, name_en, role_ar, role_en, commission_rate, phone) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [1, 'د. جومانه', 'Dr. Jomana', 'طبيبة التجميل اللا جراحي والجلدية', 'Aesthetics & Dermatology Physician', 0, '01000000000']
  );
  if (doctorInsert.changes === 0) return;

  await dbRun('INSERT OR IGNORE INTO shifts (id, opened_by, opening_cash, status) VALUES (?, ?, ?, ?)', [
    1,
    'الكاشير / Cashier',
    0,
    'open',
  ]);

  const invDermapen = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['consumable', 'سنون ديرمابن 36 إبرة (معقمة)', 'Dermapen 36-Pin Cartridge', 'CON-DP36', 'قطعة', 'pcs', 42, 15, 65, 0, '2027-08-01']
  )).lastInsertRowid;
  const invMeso = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['consumable', 'أمبول ميزوثيرابي نضارة 5مل', 'Mesotherapy Glow Ampoule 5ml', 'CON-MESO', 'أمبول', 'ampoule', 18, 10, 280, 0, '2027-03-15']
  )).lastInsertRowid;
  const invFiller = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['consumable', 'سرنجة فيلر هيالورونيك 1مل', 'Hyaluronic Filler Syringe 1ml', 'CON-FIL1', 'مل', 'ml', 9, 6, 2600, 0, '2027-05-20']
  )).lastInsertRowid;
  const invBotox = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['consumable', 'وحدات بوتوكس (Allergan)', 'Botox Units (Allergan)', 'CON-BTX', 'وحدة', 'unit', 180, 50, 55, 0, '2027-01-30']
  )).lastInsertRowid;
  const invHydra = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['consumable', 'طقم رؤوس ومحاليل هيدرافيشال', 'HydraFacial Tip & Serum Kit', 'CON-HYD', 'طقم', 'kit', 4, 6, 220, 0, '2027-09-01']
  )).lastInsertRowid;
  const invSunscreen = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['retail', 'واقي شمس لاروش بوزيه SPF50+', 'La Roche-Posay Anthelios SPF50+', 'RET-LRP50', 'عبوة', 'bottle', 14, 5, 580, 890, '2027-11-01']
  )).lastInsertRowid;
  const invVitC = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['retail', 'سيروم فيتامين سي 15% للنضارة', 'Vitamin C 15% Radiance Serum', 'RET-VITC', 'عبوة', 'bottle', 3, 5, 420, 750, '2027-06-15']
  )).lastInsertRowid;
  const invCleanser = (await dbRun(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['retail', 'غسول سيرافي للبشرة الحساسة', 'CeraVe Hydrating Cleanser', 'RET-CRV', 'عبوة', 'bottle', 11, 4, 390, 620, '2028-01-01']
  )).lastInsertRowid;

  const catalogSeed = [
    ['service', 'العناية بالبشرة', 'Skin Rejuvenation', 'جلسة ديرمابن + ميزوثيرابي نضارة', 'Dermapen + Glow Mesotherapy', 1200, 1, invDermapen, 1],
    ['service', 'العناية بالبشرة', 'Skin Rejuvenation', 'جلسة هيدرافيشال عميق (7 خطوات)', 'Deep HydraFacial (7-Step)', 1500, 1, invHydra, 1],
    ['service', 'العناية بالبشرة', 'Skin Rejuvenation', 'تقشير بارد للوجه', 'Cold Facial Peeling', 1800, 1, null, 0],
    ['service', 'الليزر', 'Laser Hair Removal', 'جلسة ليزر جسم كامل (Candela)', 'Full Body Laser (Candela)', 2200, 1, null, 0],
    ['service', 'الليزر', 'Laser Hair Removal', 'جلسة ليزر وجه + رقبة', 'Face & Neck Laser Session', 650, 1, null, 0],
    ['service', 'الحقن التجميلي', 'Injectables', 'حقن فيلر شفايف / خدود (1 مل)', 'Lip / Cheek Filler (1 ml)', 5500, 1, invFiller, 1],
    ['service', 'الحقن التجميلي', 'Injectables', 'حقن بوتوكس جبهة وحول العين', "Forehead & Crow's Feet Botox", 3800, 1, invBotox, 30],
    ['service', 'الشعر والبشرة', 'Hair & PRP', 'جلسة بلازما للشعر (PRP)', 'Hair PRP Session', 950, 1, invMeso, 1],
    ['package', 'باقات البشرة', 'Skin Packages', 'باقة 4 جلسات ديرمابن + ميزو', '4-Session Dermapen + Meso Package', 4000, 4, invDermapen, 1],
    ['package', 'باقات الليزر', 'Laser Packages', 'باقة 6 جلسات ليزر جسم كامل', '6-Session Full Body Laser Package', 11000, 6, null, 0],
    ['package', 'باقات الشعر', 'Hair Packages', 'باقة 4 جلسات ميزوثيرابي للشعر', '4-Session Hair Mesotherapy Package', 3200, 4, invMeso, 1],
    ['product', 'منتجات العناية', 'Skincare Retail', 'واقي شمس لاروش بوزيه SPF50+', 'La Roche-Posay Anthelios SPF50+', 890, 1, invSunscreen, 1],
    ['product', 'منتجات العناية', 'Skincare Retail', 'سيروم فيتامين سي 15%', 'Vitamin C 15% Radiance Serum', 750, 1, invVitC, 1],
    ['product', 'منتجات العناية', 'Skincare Retail', 'غسول سيرافي للبشرة الحساسة', 'CeraVe Hydrating Cleanser', 620, 1, invCleanser, 1],
  ];

  for (const row of catalogSeed) {
    await dbRun(
      'INSERT INTO catalog (type, category_ar, category_en, name_ar, name_en, price, sessions_count, inventory_item_id, consumable_qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      row
    );
  }
}
