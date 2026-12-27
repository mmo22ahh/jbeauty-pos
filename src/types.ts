export type Lang = 'ar' | 'en';

export type UserRole = 'admin' | 'cashier';

export interface ClinicSettings {
  clinic_name: string;
  tagline_ar: string;
  tagline_en: string;
  phone: string;
  address_ar: string;
  address_en: string;
  receipt_footer_ar: string;
  receipt_footer_en: string;
  tax_rate: number;
  open_hour: number;
  close_hour: number;
  closed_days?: string;
  admin_pin: string;
  cashier_pin: string;
  github_backup_enabled?: number;
  github_repo_url?: string;
  github_branch?: string;
  last_backup_at?: string;
  last_backup_status?: string;
  booking_enabled?: number;
  booking_show_hero?: number;
  booking_hero_image?: string;
  booking_show_prices?: number;
  booking_notice_ar?: string;
  booking_notice_en?: string;
  booking_confirm_msg_ar?: string;
  booking_confirm_msg_en?: string;
  promo_enabled?: number;
  promo_name_ar?: string;
  promo_name_en?: string;
  promo_percent?: number;
  promo_end_date?: string;
  promo_footer_ar?: string;
  promo_show_in_booking?: number;
}

export type PaymentMethod = 'cash' | 'visa' | 'instapay' | 'wallet';

export interface Client {
  id: number;
  name: string;
  phone: string;
  skin_type?: string;
  medical_alerts?: string;
  notes: string;
  allergies: string;
  created_at: string;
  balance_due?: number;
  total_spent?: number;
  active_packages?: number;
}

export interface ClinicalRecord {
  id: number;
  client_id: number;
  staff_id: number | null;
  staff_name_ar?: string | null;
  staff_name_en?: string | null;
  client_name?: string;
  client_phone?: string;
  procedure_name: string;
  treated_area: string;
  dosage_settings: string;
  lot_number: string;
  notes: string;
  followup_date: string;
  followup_done: number;
  visit_date: string;
  created_at: string;
}

export interface StaffMember {
  id: number;
  name_ar: string;
  name_en: string;
  role_ar: string;
  role_en: string;
  commission_rate: number;
  phone: string;
  active: number;
  sessions_billed?: number;
  total_revenue?: number;
  total_commission?: number;
  package_sessions_done?: number;
}

export interface ServiceMaterial {
  id?: number;
  inventory_item_id: number;
  name_ar?: string;
  name_en?: string;
  unit_ar?: string;
  unit_en?: string;
  cost_price?: number;
  stock_qty?: number;
  qty: number;
  line_cost?: number;
}

export interface CatalogItem {
  id: number;
  type: 'service' | 'package' | 'product';
  category_ar: string;
  category_en: string;
  name_ar: string;
  name_en: string;
  price: number;
  duration_min?: number;
  sessions_count: number;
  fixed_material_cost?: number;
  recipe_cost?: number;
  per_session_material_cost?: number;
  material_cost?: number;
  estimated_profit?: number;
  margin_pct?: number;
  materials?: ServiceMaterial[];
  inventory_item_id: number | null;
  consumable_qty: number;
  linked_stock_qty?: number | null;
  linked_min_stock?: number | null;
  linked_unit_ar?: string | null;
  linked_unit_en?: string | null;
}

export interface InventoryItem {
  id: number;
  item_type: 'consumable' | 'retail';
  name_ar: string;
  name_en: string;
  sku: string;
  lot_number?: string;
  unit_ar: string;
  unit_en: string;
  stock_qty: number;
  min_stock: number;
  cost_price: number;
  sell_price: number;
  expiry_date: string;
}

export interface Shift {
  id: number;
  opened_by: string;
  opening_cash: number;
  closing_cash: number | null;
  expected_cash: number | null;
  status: 'open' | 'closed';
  notes: string;
  opened_at: string;
  closed_at: string | null;
}

export interface Expense {
  id: number;
  shift_id: number | null;
  category_ar: string;
  category_en: string;
  description: string;
  amount: number;
  payment_method?: string;
  is_inventory_purchase?: number;
  created_at: string;
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  catalog_id: number | null;
  item_type: string;
  name_ar: string;
  name_en: string;
  staff_id: number | null;
  staff_name_ar?: string | null;
  staff_name_en?: string | null;
  qty: number;
  unit_price: number;
  line_total: number;
  unit_cost?: number;
  cost_total?: number;
  commission_rate: number;
  commission_amount: number;
}

export interface InvoicePayment {
  id: number;
  invoice_id: number;
  shift_id: number | null;
  amount: number;
  method: PaymentMethod;
  note: string;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_no: string;
  client_id: number | null;
  client_name?: string | null;
  client_phone?: string | null;
  shift_id: number | null;
  subtotal: number;
  discount: number;
  promo_name?: string;
  promo_percent?: number;
  tax_amount?: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: string;
  status: 'paid' | 'partial' | 'unpaid';
  is_refunded?: number;
  refund_reason?: string;
  notes: string;
  created_at: string;
  items?: InvoiceItem[];
  payments?: InvoicePayment[];
}

export interface SessionRedemption {
  id: number;
  client_package_id: number;
  client_id: number;
  staff_id: number | null;
  staff_name_ar?: string | null;
  staff_name_en?: string | null;
  session_number: number;
  notes: string;
  redeemed_at: string;
  package_name_ar?: string;
  package_name_en?: string;
}

export interface ClientPackage {
  id: number;
  client_id: number;
  client_name?: string;
  client_phone?: string;
  invoice_id: number | null;
  invoice_no?: string | null;
  remaining_amount?: number | null;
  catalog_id: number | null;
  package_name_ar: string;
  package_name_en: string;
  total_sessions: number;
  used_sessions: number;
  status: 'active' | 'completed';
  created_at: string;
  redemptions?: SessionRedemption[];
}

export interface Appointment {
  id: number;
  booking_code: string;
  client_id: number | null;
  client_name: string;
  client_phone: string;
  catalog_id: number | null;
  service_name_ar: string;
  service_name_en: string;
  price: number;
  staff_id: number | null;
  staff_name_ar?: string | null;
  staff_name_en?: string | null;
  appointment_date: string;
  appointment_time: string;
  source: 'online' | 'clinic';
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  notes: string;
  invoice_id: number | null;
  invoice_no?: string | null;
  created_at: string;
}
