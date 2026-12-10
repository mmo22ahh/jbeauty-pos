import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.VERCEL ? '/tmp/jbeauty-data' : path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'lumina-clinic.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initSchema() {
  db.exec(`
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
      admin_pin TEXT NOT NULL DEFAULT '1234',
      cashier_pin TEXT NOT NULL DEFAULT '0000'
    );

    INSERT OR IGNORE INTO clinic_settings (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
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
      total REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      remaining_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('paid', 'partial', 'unpaid', 'refunded')),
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
  `);

  // Safe column migrations for existing databases
  const safeAlter = (sql) => {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  };
  safeAlter("ALTER TABLE inventory_items ADD COLUMN lot_number TEXT DEFAULT ''");
  safeAlter('ALTER TABLE invoices ADD COLUMN tax_amount REAL NOT NULL DEFAULT 0');
  safeAlter('ALTER TABLE invoices ADD COLUMN is_refunded INTEGER NOT NULL DEFAULT 0');
  safeAlter("ALTER TABLE invoices ADD COLUMN refund_reason TEXT DEFAULT ''");
  safeAlter("ALTER TABLE session_redemptions ADD COLUMN lot_number TEXT DEFAULT ''");
  safeAlter('ALTER TABLE session_redemptions ADD COLUMN consent_signed INTEGER NOT NULL DEFAULT 1');
}

export function seedIfEmpty() {
  const staffCount = db.prepare('SELECT COUNT(*) as c FROM staff').get().c;
  if (staffCount > 0) return;

  // 1. Open initial shift
  const shiftRes = db
    .prepare('INSERT INTO shifts (opened_by, opening_cash, status) VALUES (?, ?, ?)')
    .run('سارة أحمد / Sara Ahmed', 2000, 'open');
  const shiftId = Number(shiftRes.lastInsertRowid);

  // 2. Staff (Sole Doctor: Dr. Jomana)
  const insertStaff = db.prepare(
    'INSERT INTO staff (name_ar, name_en, role_ar, role_en, commission_rate, phone) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const s1 = Number(insertStaff.run('د. جومانه', 'Dr. Jomana', 'طبيبة التجميل اللا جراحي والجلدية', 'Aesthetics & Dermatology Physician', 100, '01000000000').lastInsertRowid);
  const s2 = s1;
  const s3 = s1;

  // 3. Inventory (Consumables + Skincare Retail)
  const insertInv = db.prepare(
    'INSERT INTO inventory_items (item_type, name_ar, name_en, sku, unit_ar, unit_en, stock_qty, min_stock, cost_price, sell_price, expiry_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const invDermapen = Number(insertInv.run('consumable', 'سنون ديرمابن 36 إبرة (معقمة)', 'Dermapen 36-Pin Cartridge', 'CON-DP36', 'قطعة', 'pcs', 42, 15, 65, 0, '2027-08-01').lastInsertRowid);
  const invMeso = Number(insertInv.run('consumable', 'أمبول ميزوثيرابي نضارة 5مل', 'Mesotherapy Glow Ampoule 5ml', 'CON-MESO', 'أمبول', 'ampoule', 18, 10, 280, 0, '2027-03-15').lastInsertRowid);
  const invFiller = Number(insertInv.run('consumable', 'سرنجة فيلر هيالورونيك 1مل', 'Hyaluronic Filler Syringe 1ml', 'CON-FIL1', 'مل', 'ml', 9, 6, 2600, 0, '2027-05-20').lastInsertRowid);
  const invBotox = Number(insertInv.run('consumable', 'وحدات بوتوكس (Allergan)', 'Botox Units (Allergan)', 'CON-BTX', 'وحدة', 'unit', 180, 50, 55, 0, '2027-01-30').lastInsertRowid);
  const invHydra = Number(insertInv.run('consumable', 'طقم رؤوس ومحاليل هيدرافيشال', 'HydraFacial Tip & Serum Kit', 'CON-HYD', 'طقم', 'kit', 4, 6, 220, 0, '2027-09-01').lastInsertRowid);
  const invSunscreen = Number(insertInv.run('retail', 'واقي شمس لاروش بوزيه SPF50+', 'La Roche-Posay Anthelios SPF50+', 'RET-LRP50', 'عبوة', 'bottle', 14, 5, 580, 890, '2027-11-01').lastInsertRowid);
  const invVitC = Number(insertInv.run('retail', 'سيروم فيتامين سي 15% للنضارة', 'Vitamin C 15% Radiance Serum', 'RET-VITC', 'عبوة', 'bottle', 3, 5, 420, 750, '2027-06-15').lastInsertRowid);
  const invCleanser = Number(insertInv.run('retail', 'غسول سيرافي للبشرة الحساسة', 'CeraVe Hydrating Cleanser', 'RET-CRV', 'عبوة', 'bottle', 11, 4, 390, 620, '2028-01-01').lastInsertRowid);

  // 4. Catalog (Services, Packages, Retail Products)
  const insertCat = db.prepare(
    'INSERT INTO catalog (type, category_ar, category_en, name_ar, name_en, price, sessions_count, inventory_item_id, consumable_qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  // Services
  const cDermapen = Number(insertCat.run('service', 'العناية بالبشرة', 'Skin Rejuvenation', 'جلسة ديرمابن + ميزوثيرابي نضارة', 'Dermapen + Glow Mesotherapy', 1200, 1, invDermapen, 1).lastInsertRowid);
  const cHydra = Number(insertCat.run('service', 'العناية بالبشرة', 'Skin Rejuvenation', 'جلسة هيدرافيشال عميق (7 خطوات)', 'Deep HydraFacial (7-Step)', 1500, 1, invHydra, 1).lastInsertRowid);
  const cPeeling = Number(insertCat.run('service', 'العناية بالبشرة', 'Skin Rejuvenation', 'تقشير بارد للوجه (Cosmelan/Cold Peel)', 'Cold Facial Peeling', 1800, 1, null, 0).lastInsertRowid);
  const cLaserFull = Number(insertCat.run('service', 'الليزر', 'Laser Hair Removal', 'جلسة ليزر جسم كامل (Candela)', 'Full Body Laser (Candela)', 2200, 1, null, 0).lastInsertRowid);
  const cLaserFace = Number(insertCat.run('service', 'الليزر', 'Laser Hair Removal', 'جلسة ليزر وجه + رقبة', 'Face & Neck Laser Session', 650, 1, null, 0).lastInsertRowid);
  const cFiller = Number(insertCat.run('service', 'الحقن التجميلي', 'Injectables', 'حقن فيلر شفايف / خدود (1 مل)', 'Lip / Cheek Filler (1 ml)', 5500, 1, invFiller, 1).lastInsertRowid);
  const cBotox = Number(insertCat.run('service', 'الحقن التجميلي', 'Injectables', 'حقن بوتوكس جبهة وحول العين', 'Forehead & Crow\'s Feet Botox', 3800, 1, invBotox, 30).lastInsertRowid);
  const cPrp = Number(insertCat.run('service', 'الشعر والبشرة', 'Hair & PRP', 'جلسة بلازما للشعر (PRP)', 'Hair PRP Session', 950, 1, invMeso, 1).lastInsertRowid);

  // Packages
  const pDermapen4 = Number(insertCat.run('package', 'باقات البشرة', 'Skin Packages', 'باقة 4 جلسات ديرمابن + ميزو', '4-Session Dermapen + Meso Package', 4000, 4, invDermapen, 1).lastInsertRowid);
  const pLaser6 = Number(insertCat.run('package', 'باقات الليزر', 'Laser Packages', 'باقة 6 جلسات ليزر جسم كامل', '6-Session Full Body Laser Package', 11000, 6, null, 0).lastInsertRowid);
  const pHair4 = Number(insertCat.run('package', 'باقات الشعر', 'Hair Packages', 'باقة 4 جلسات ميزوثيرابي للشعر', '4-Session Hair Mesotherapy Package', 3200, 4, invMeso, 1).lastInsertRowid);

  // Skincare Retail Products
  const rSun = Number(insertCat.run('product', 'منتجات Skincare', 'Skincare Retail', 'واقي شمس لاروش بوزيه SPF50+', 'La Roche-Posay Anthelios SPF50+', 890, 1, invSunscreen, 1).lastInsertRowid);
  const rVitC = Number(insertCat.run('product', 'منتجات Skincare', 'Skincare Retail', 'سيروم فيتامين سي 15%', 'Vitamin C 15% Radiance Serum', 750, 1, invVitC, 1).lastInsertRowid);
  const rCleanser = Number(insertCat.run('product', 'منتجات Skincare', 'Skincare Retail', 'غسول سيرافي للبشرة الحساسة', 'CeraVe Hydrating Cleanser', 620, 1, invCleanser, 1).lastInsertRowid);

  // 5. Clients
  const insertClient = db.prepare(
    'INSERT INTO clients (name, phone, notes, allergies) VALUES (?, ?, ?, ?)'
  );
  const cl1 = Number(insertClient.run('نورهان محمود', '01011223344', 'تفضل جلسات المساء - بشرة مختلطة', 'لا يوجد').lastInsertRowid);
  const cl2 = Number(insertClient.run('سلمى حسام', '01144556677', 'متابعة باقة ليزر جسم كامل', 'حساسية خفيفة من الليدوكايين الموضعي').lastInsertRowid);
  const cl3 = Number(insertClient.run('رنا إبراهيم', '01277889900', 'عميلة VIP - حقن تجميلي وبشرة', 'لا يوجد').lastInsertRowid);
  const cl4 = Number(insertClient.run('ميادة أشرف', '01555667788', 'علاج آثار حبوب بالديرمابن', 'حساسية من الريتينول العالي').lastInsertRowid);

  // 6. Demo Invoices + Payments + Client Packages
  // Invoice 1: Paid in full (Dermapen + Sunscreen)
  const inv1 = Number(
    db
      .prepare(
        `INSERT INTO invoices (invoice_no, client_id, shift_id, subtotal, discount, total, paid_amount, remaining_amount, payment_method, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('INV-2026-0001', cl1, shiftId, 2090, 90, 2000, 2000, 0, 'instapay', 'paid', 'خصم عميلة دائمة').lastInsertRowid
  );
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(inv1, cDermapen, 'service', 'جلسة ديرمابن + ميزوثيرابي نضارة', 'Dermapen + Glow Mesotherapy', s1, 1, 1200, 1200, 25, 300);
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(inv1, rSun, 'product', 'واقي شمس لاروش بوزيه SPF50+', 'La Roche-Posay Anthelios SPF50+', null, 1, 890, 890, 0, 0);
  db.prepare('INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)').run(inv1, shiftId, 2000, 'instapay', 'تحويل إنستا باي');

  // Invoice 2: Partial payment on 6-Session Laser Package (Deposit 6000, Remaining 5000)
  const inv2 = Number(
    db
      .prepare(
        `INSERT INTO invoices (invoice_no, client_id, shift_id, subtotal, discount, total, paid_amount, remaining_amount, payment_method, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('INV-2026-0002', cl2, shiftId, 11000, 0, 11000, 6000, 5000, 'visa', 'partial', 'دفعة أولى والباقي على جلستين').lastInsertRowid
  );
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(inv2, pLaser6, 'package', 'باقة 6 جلسات ليزر جسم كامل', '6-Session Full Body Laser Package', s3, 1, 11000, 11000, 15, 1650);
  db.prepare('INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)').run(inv2, shiftId, 6000, 'visa', 'عربون الباقة');

  const pkgLaser = Number(
    db
      .prepare(
        `INSERT INTO client_packages (client_id, invoice_id, catalog_id, package_name_ar, package_name_en, total_sessions, used_sessions, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cl2, inv2, pLaser6, 'باقة 6 جلسات ليزر جسم كامل', '6-Session Full Body Laser Package', 6, 2, 'active').lastInsertRowid
  );
  db.prepare('INSERT INTO session_redemptions (client_package_id, client_id, staff_id, session_number, notes) VALUES (?, ?, ?, ?, ?)').run(pkgLaser, cl2, s3, 1, 'الجلسة الأولى - باور متوسط');
  db.prepare('INSERT INTO session_redemptions (client_package_id, client_id, staff_id, session_number, notes) VALUES (?, ?, ?, ?, ?)').run(pkgLaser, cl2, s3, 2, 'الجلسة الثانية - استجابة ممتازة');

  // Invoice 3: Filler + Dermapen Package for VIP client
  const inv3 = Number(
    db
      .prepare(
        `INSERT INTO invoices (invoice_no, client_id, shift_id, subtotal, discount, total, paid_amount, remaining_amount, payment_method, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('INV-2026-0003', cl3, shiftId, 9500, 500, 9000, 9000, 0, 'cash', 'paid', 'باقة ديرمابن + فيلر').lastInsertRowid
  );
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(inv3, cFiller, 'service', 'حقن فيلر شفايف / خدود (1 مل)', 'Lip / Cheek Filler (1 ml)', s2, 1, 5500, 5500, 30, 1650);
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, catalog_id, item_type, name_ar, name_en, staff_id, qty, unit_price, line_total, commission_rate, commission_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(inv3, pDermapen4, 'package', 'باقة 4 جلسات ديرمابن + ميزو', '4-Session Dermapen + Meso Package', s1, 1, 4000, 4000, 25, 1000);
  db.prepare('INSERT INTO invoice_payments (invoice_id, shift_id, amount, method, note) VALUES (?, ?, ?, ?, ?)').run(inv3, shiftId, 9000, 'cash', 'دفع كاش كامل');

  const pkgDerma = Number(
    db
      .prepare(
        `INSERT INTO client_packages (client_id, invoice_id, catalog_id, package_name_ar, package_name_en, total_sessions, used_sessions, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cl3, inv3, pDermapen4, 'باقة 4 جلسات ديرمابن + ميزو', '4-Session Dermapen + Meso Package', 4, 1, 'active').lastInsertRowid
  );
  db.prepare('INSERT INTO session_redemptions (client_package_id, client_id, staff_id, session_number, notes) VALUES (?, ?, ?, ?, ?)').run(pkgDerma, cl3, s1, 1, 'جلسة ديرمابن عمق 1.0 مم');

  // 7. Sample daily expense
  db.prepare('INSERT INTO expenses (shift_id, category_ar, category_en, description, amount) VALUES (?, ?, ?, ?, ?)').run(
    shiftId,
    'مستلزمات تعقيم',
    'Sterilization Supplies',
    'كحول طبي + جوانتيات + قطن معقم',
    450
  );
}

export function seedAppointmentsIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) as c FROM appointments').get().c;
  if (count > 0) return;

  const today = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const client1 = db.prepare('SELECT id, name, phone FROM clients ORDER BY id ASC LIMIT 1').get();
  const client4 = db.prepare('SELECT id, name, phone FROM clients ORDER BY id DESC LIMIT 1').get();
  const dermapen = db.prepare("SELECT id, name_ar, name_en, price FROM catalog WHERE name_en LIKE '%Dermapen%' AND type = 'service' LIMIT 1").get();
  const hydra = db.prepare("SELECT id, name_ar, name_en, price FROM catalog WHERE name_en LIKE '%HydraFacial%' LIMIT 1").get();
  const staff1 = db.prepare('SELECT id FROM staff ORDER BY id ASC LIMIT 1').get();

  const insertAppt = db.prepare(
    `INSERT INTO appointments
     (booking_code, client_id, client_name, client_phone, catalog_id, service_name_ar, service_name_en, price, staff_id, appointment_date, appointment_time, source, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  if (dermapen) {
    insertAppt.run(
      'JB-1001',
      client4?.id || null,
      client4?.name || 'ميادة أشرف',
      client4?.phone || '01555667788',
      dermapen.id,
      dermapen.name_ar,
      dermapen.name_en,
      dermapen.price,
      staff1?.id || null,
      today,
      '16:00',
      'online',
      'pending',
      'حجز أونلاين - أول جلسة ديرمابن'
    );
  }
  if (hydra) {
    insertAppt.run(
      'JB-1002',
      client1?.id || null,
      client1?.name || 'نورهان محمود',
      client1?.phone || '01011223344',
      hydra.id,
      hydra.name_ar,
      hydra.name_en,
      hydra.price,
      staff1?.id || null,
      tomorrowDate,
      '18:00',
      'clinic',
      'confirmed',
      'متابعة نضارة قبل مناسبة'
    );
  }
}
