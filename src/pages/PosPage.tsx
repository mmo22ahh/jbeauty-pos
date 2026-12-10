import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  UserPlus,
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
  Receipt,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
import { Appointment, CatalogItem, Client, ClinicSettings, Invoice, Lang, PaymentMethod, StaffMember } from '../types';
import { formatMoney, translations } from '../i18n';
import { api } from '../api';

interface CartLine {
  key: string;
  catalog: CatalogItem | null;
  name_ar: string;
  name_en: string;
  item_type: 'service' | 'package' | 'product';
  unit_price: number;
  qty: number;
  staff_id: number | null;
}

interface HeldInvoice {
  id: string;
  label: string;
  createdAt: string;
  selectedClientId: string;
  quickClientName: string;
  quickClientPhone: string;
  cart: CartLine[];
  discount: string;
  discountMode: 'egp' | 'pct';
  notes: string;
}

interface PosPageProps {
  lang: Lang;
  settings: ClinicSettings | null;
  catalog: CatalogItem[];
  staff: StaffMember[];
  clients: Client[];
  prefillAppointment: Appointment | null;
  onClearPrefill: () => void;
  onRefreshBootstrap: () => Promise<void>;
  onInvoiceCreated: (invoice: Invoice) => void;
}

export function PosPage({
  lang,
  settings,
  catalog,
  staff,
  clients,
  prefillAppointment,
  onClearPrefill,
  onRefreshBootstrap,
  onInvoiceCreated,
}: PosPageProps) {
  const t = translations[lang];
  const [filterType, setFilterType] = useState<'all' | 'service' | 'package' | 'product'>('all');
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [quickClientName, setQuickClientName] = useState<string>('');
  const [quickClientPhone, setQuickClientPhone] = useState<string>('');
  const [clientQuery, setClientQuery] = useState<string>('');
  const [heldInvoices, setHeldInvoices] = useState<HeldInvoice[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('jbeauty_held_invoices') || '[]');
    } catch {
      return [];
    }
  });
  const [cart, setCart] = useState<CartLine[]>([]);

  useEffect(() => {
    localStorage.setItem('jbeauty_held_invoices', JSON.stringify(heldInvoices));
  }, [heldInvoices]);
  const [discount, setDiscount] = useState<string>('0');
  const [discountMode, setDiscountMode] = useState<'egp' | 'pct'>('egp');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paidInput, setPaidInput] = useState<string>('');
  const [splitMode, setSplitMode] = useState(false);
  const [splitLines, setSplitLines] = useState<{ method: PaymentMethod; amount: string }[]>([
    { method: 'cash', amount: '' },
    { method: 'visa', amount: '' },
  ]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [linkedAppt, setLinkedAppt] = useState<Appointment | null>(null);

  useEffect(() => {
    if (!prefillAppointment) return;
    setLinkedAppt(prefillAppointment);
    if (prefillAppointment.client_id) {
      setSelectedClientId(String(prefillAppointment.client_id));
    }
    const catItem = catalog.find((c) => c.id === prefillAppointment.catalog_id);
    if (catItem) {
      setCart([
        {
          key: `${catItem.id}-${Date.now()}`,
          catalog: catItem,
          name_ar: catItem.name_ar,
          name_en: catItem.name_en,
          item_type: catItem.type,
          unit_price: catItem.price,
          qty: 1,
          staff_id: prefillAppointment.staff_id ?? staff[0]?.id ?? null,
        },
      ]);
    }
    if (prefillAppointment.notes) {
      setNotes(prefillAppointment.notes);
    }
    onClearPrefill();
  }, [prefillAppointment, catalog, staff]);

  // Quick client modal
  const [showNewClient, setShowNewClient] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAllergies, setNewAllergies] = useState('');

  // Quick custom item modal
  const [showCustomItem, setShowCustomItem] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (!q) return true;
      return (
        item.name_ar.toLowerCase().includes(q) ||
        item.name_en.toLowerCase().includes(q) ||
        item.category_ar.toLowerCase().includes(q) ||
        item.category_en.toLowerCase().includes(q)
      );
    });
  }, [catalog, filterType, search]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.unit_price * line.qty, 0),
    [cart]
  );
  const rawDiscount = Math.max(0, Number(discount) || 0);
  const discountNum =
    discountMode === 'pct' ? Math.round((subtotal * Math.min(100, rawDiscount)) / 100) : rawDiscount;
  const taxableBase = Math.max(0, subtotal - discountNum);
  const taxRate = Number(settings?.tax_rate || 0);
  const taxAmount = Math.round((taxableBase * taxRate) / 100);
  const total = taxableBase + taxAmount;
  const paidNum = splitMode
    ? splitLines.reduce((sum, l) => sum + Math.max(0, Number(l.amount) || 0), 0)
    : paidInput === ''
    ? total
    : Math.max(0, Number(paidInput) || 0);
  const changeDue = !splitMode && paymentMethod === 'cash' && paidNum > total ? paidNum - total : 0;
  const effectivePaid = Math.min(paidNum, total);
  const remaining = Math.max(0, total - effectivePaid);

  const matchingClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    if (!q) return [];
    return clients
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 5);
  }, [clients, clientQuery]);

  const holdCurrentInvoice = () => {
    if (cart.length === 0) return;
    const selectedCl = clients.find((c) => String(c.id) === selectedClientId);
    const label =
      selectedCl?.name ||
      quickClientName.trim() ||
      quickClientPhone.trim() ||
      (lang === 'ar' ? `فاتورة معلقة #${heldInvoices.length + 1}` : `Held #${heldInvoices.length + 1}`);
    const entry: HeldInvoice = {
      id: String(Date.now()),
      label,
      createdAt: new Date().toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      selectedClientId,
      quickClientName,
      quickClientPhone,
      cart,
      discount,
      discountMode,
      notes,
    };
    setHeldInvoices((prev) => [entry, ...prev]);
    setCart([]);
    setSelectedClientId('');
    setQuickClientName('');
    setQuickClientPhone('');
    setClientQuery('');
    setDiscount('0');
    setPaidInput('');
    setNotes('');
  };

  const resumeHeldInvoice = (held: HeldInvoice) => {
    setSelectedClientId(held.selectedClientId);
    setQuickClientName(held.quickClientName);
    setQuickClientPhone(held.quickClientPhone);
    setCart(held.cart);
    setDiscount(held.discount);
    setDiscountMode(held.discountMode);
    setNotes(held.notes);
    setPaidInput('');
    setHeldInvoices((prev) => prev.filter((h) => h.id !== held.id));
  };

  const addToCart = (item: CatalogItem) => {
    setError('');
    setCart((prev) => {
      const existing = prev.find((l) => l.catalog?.id === item.id);
      if (existing) {
        return prev.map((l) => (l.catalog?.id === item.id ? { ...l, qty: l.qty + 1 } : l));
      }
      const defaultStaff = item.type === 'product' ? null : staff[0]?.id ?? null;
      return [
        ...prev,
        {
          key: `${item.id}-${Date.now()}`,
          catalog: item,
          name_ar: item.name_ar,
          name_en: item.name_en,
          item_type: item.type,
          unit_price: item.price,
          qty: 1,
          staff_id: defaultStaff,
        },
      ];
    });
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customPrice) return;
    setCart((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        catalog: null,
        name_ar: customName.trim(),
        name_en: customName.trim(),
        item_type: 'service',
        unit_price: Math.max(0, Number(customPrice) || 0),
        qty: 1,
        staff_id: staff[0]?.id ?? null,
      },
    ]);
    setCustomName('');
    setCustomPrice('');
    setShowCustomItem(false);
  };

  const updatePrice = (key: string, newPrice: number) => {
    setCart((prev) =>
      prev.map((l) => (l.key === key ? { ...l, unit_price: Math.max(0, newPrice) } : l))
    );
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0)
    );
  };

  const updateStaff = (key: string, staffId: string) => {
    setCart((prev) =>
      prev.map((l) => (l.key === key ? { ...l, staff_id: staffId ? Number(staffId) : null } : l))
    );
  };

  const handleQuickClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    const created = await api.createClient({
      name: newName,
      phone: newPhone,
      allergies: newAllergies,
    });
    await onRefreshBootstrap();
    setSelectedClientId(String(created.id));
    setShowNewClient(false);
    setNewName('');
    setNewPhone('');
    setNewAllergies('');
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    const hasPackage = cart.some((l) => l.item_type === 'package');
    if (hasPackage && !selectedClientId && !quickClientPhone.trim() && !quickClientName.trim()) {
      setError(t.packageNeedsClient);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const paymentsPayload = splitMode
        ? splitLines
            .filter((l) => Number(l.amount) > 0)
            .map((l) => ({ amount: Number(l.amount), method: l.method }))
        : effectivePaid > 0
        ? [{ amount: effectivePaid, method: paymentMethod }]
        : [];

      const invoice = await api.createInvoice({
        client_id: selectedClientId ? Number(selectedClientId) : null,
        client_name: selectedClientId ? '' : quickClientName,
        client_phone: selectedClientId ? '' : quickClientPhone,
        discount: discountNum,
        notes,
        appointment_id: linkedAppt ? linkedAppt.id : null,
        items: cart.map((l) => ({
          catalog_id: l.catalog?.id || null,
          item_type: l.item_type,
          name_ar: l.name_ar,
          name_en: l.name_en,
          qty: l.qty,
          unit_price: l.unit_price,
          staff_id: l.staff_id,
        })),
        payments: paymentsPayload,
      });

      setCart([]);
      setDiscount('0');
      setPaidInput('');
      setQuickClientName('');
      setQuickClientPhone('');
      setSelectedClientId('');
      setSplitMode(false);
      setSplitLines([
        { method: 'cash', amount: '' },
        { method: 'visa', amount: '' },
      ]);
      setNotes('');
      setLinkedAppt(null);
      await onRefreshBootstrap();
      onInvoiceCreated(invoice);
    } catch (err: any) {
      setError(err.message || 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.nav.pos}</h2>
          <p>{t.brandSub}</p>
        </div>
        {heldInvoices.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {lang === 'ar' ? `فواتير معلّقة (${heldInvoices.length}):` : `Held (${heldInvoices.length}):`}
            </span>
            {heldInvoices.map((h) => (
              <button
                key={h.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => resumeHeldInvoice(h)}
              >
                <PlayCircle size={14} color="var(--brand)" />
                <span>{h.label}</span>
                <span className="tabular" style={{ opacity: 0.7 }}>({h.cart.length})</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="pos-layout">
        {/* Left: Catalog */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={17}
                style={{
                  position: 'absolute',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  insetInlineStart: 12,
                  color: 'var(--text-muted)',
                }}
              />
              <input
                className="input"
                style={{ paddingInlineStart: 38 }}
                placeholder={t.searchCatalog}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="pills">
                {(
                  [
                    ['all', t.all],
                    ['service', t.services],
                    ['package', t.packages],
                    ['product', t.products],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    className={`pill ${filterType === key ? 'active' : ''}`}
                    onClick={() => setFilterType(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCustomItem(true)}>
                {lang === 'ar' ? '+ بند مخصص' : '+ Custom Item'}
              </button>
            </div>
          </div>

          <div className="catalog-grid">
            {filteredCatalog.map((item) => (
              <button key={item.id} className="catalog-card" onClick={() => addToCart(item)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <span className={`catalog-tag tag-${item.type}`}>
                    {lang === 'ar' ? item.category_ar : item.category_en}
                  </span>
                  {item.type === 'package' && (
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--brand)' }} className="tabular">
                      {item.sessions_count} {t.sessions}
                    </span>
                  )}
                </div>

                <div className="catalog-name">{lang === 'ar' ? item.name_ar : item.name_en}</div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', width: '100%' }}>
                  <span className="catalog-price tabular">{formatMoney(item.price, lang)}</span>
                  {item.type === 'product' && item.linked_stock_qty != null && (
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: item.linked_stock_qty <= (item.linked_min_stock || 5) ? 'var(--rose)' : 'var(--text-muted)',
                      }}
                      className="tabular"
                    >
                      {t.stock}: {item.linked_stock_qty}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Invoice Cart */}
        <div className="card cart-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Receipt size={18} color="var(--accent)" />
              {t.cartTitle}
            </h3>
            <div style={{ display: 'flex', gap: 6 }}>
              {cart.length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={holdCurrentInvoice} title={lang === 'ar' ? 'تعليق الفاتورة مؤقتاً' : 'Hold invoice'}>
                  <PauseCircle size={14} />
                  {lang === 'ar' ? 'تعليق' : 'Hold'}
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setShowNewClient(true)}>
                <UserPlus size={14} />
                {t.addQuickClient}
              </button>
            </div>
          </div>

          {linkedAppt && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#f0ecf9',
                color: '#6941c6',
                padding: '7px 10px',
                borderRadius: 8,
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            >
              <span>
                {t.linkedAppointment}: {linkedAppt.booking_code}
              </span>
              <button
                type="button"
                className="qty-btn"
                style={{ color: '#6941c6' }}
                onClick={() => setLinkedAppt(null)}
              >
                ×
              </button>
            </div>
          )}

          <div>
            <label className="form-label">{t.selectClient}</label>
            {selectedClientId ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 11px',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--brand-soft)',
                  fontSize: '0.86rem',
                }}
              >
                <div>
                  <strong>{clients.find((c) => String(c.id) === selectedClientId)?.name}</strong>{' '}
                  <span className="tabular" style={{ color: 'var(--text-muted)' }}>
                    ({clients.find((c) => String(c.id) === selectedClientId)?.phone})
                  </span>
                </div>
                <button
                  type="button"
                  className="qty-btn"
                  onClick={() => {
                    setSelectedClientId('');
                    setClientQuery('');
                  }}
                >
                  ×
                </button>
              </div>
            ) : (
              <div style={{ position: 'relative' }}>
                <input
                  className="input"
                  placeholder={lang === 'ar' ? 'ابحث عن عميل بالاسم أو الموبايل...' : 'Search client by name or phone...'}
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                />
                {matchingClients.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      background: '#fff',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-sm)',
                      zIndex: 20,
                      marginTop: 4,
                      boxShadow: '0 8px 20px rgba(0,0,0,0.08)',
                    }}
                  >
                    {matchingClients.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(String(c.id));
                          setClientQuery('');
                          setQuickClientName('');
                          setQuickClientPhone('');
                          setError('');
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'start',
                          padding: '8px 11px',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          background: 'transparent',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          fontSize: '0.84rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <strong>{c.name}</strong>
                        <span className="tabular" style={{ color: 'var(--text-muted)' }}>{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                  <input
                    className="input"
                    placeholder={lang === 'ar' ? 'أو اسم عميل جديد' : 'Or new client name'}
                    value={quickClientName}
                    onChange={(e) => setQuickClientName(e.target.value)}
                  />
                  <input
                    className="input tabular"
                    placeholder={lang === 'ar' ? 'رقم الموبايل (يُحفظ تلقائياً)' : 'Phone (auto-saved)'}
                    value={quickClientPhone}
                    onChange={(e) => setQuickClientPhone(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {cart.length === 0 ? (
            <div
              style={{
                padding: '32px 16px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.86rem',
                border: '1px dashed var(--border)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {t.emptyCart}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
              {cart.map((line) => (
                <div key={line.key} className="cart-item">
                  <div className="cart-item-top">
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                      {lang === 'ar' ? line.name_ar : line.name_en}
                    </div>
                    <button
                      className="qty-btn"
                      style={{ color: 'var(--rose)' }}
                      onClick={() => updateQty(line.key, -line.qty)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div className="qty-controls">
                      <button className="qty-btn" onClick={() => updateQty(line.key, -1)}>
                        -
                      </button>
                      <span className="tabular" style={{ minWidth: 20, textAlign: 'center', fontWeight: 700, fontSize: '0.84rem' }}>
                        {line.qty}
                      </span>
                      <button className="qty-btn" onClick={() => updateQty(line.key, 1)}>
                        +
                      </button>
                    </div>

                    {line.item_type !== 'product' && staff.length > 1 && (
                      <select
                        className="select"
                        style={{ padding: '4px 8px', fontSize: '0.78rem', flex: 1 }}
                        value={line.staff_id ?? ''}
                        onChange={(e) => updateStaff(line.key, e.target.value)}
                      >
                        <option value="">{t.noStaff}</option>
                        {staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {lang === 'ar' ? s.name_ar : s.name_en}
                          </option>
                        ))}
                      </select>
                    )}

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="number"
                        min={0}
                        className="input tabular"
                        style={{ width: 82, padding: '3px 7px', textAlign: 'end', fontWeight: 700, fontSize: '0.84rem' }}
                        value={line.unit_price}
                        onChange={(e) => updatePrice(line.key, Number(e.target.value))}
                        title={lang === 'ar' ? 'تعديل السعر' : 'Edit price'}
                      />
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t.currency}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Totals & Payment */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>{t.subtotal}</span>
              <strong className="tabular">{formatMoney(subtotal, lang)}</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <label style={{ fontSize: '0.84rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {t.discount}
              </label>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${discountMode === 'egp' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setDiscountMode('egp')}
                >
                  {t.currency}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${discountMode === 'pct' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setDiscountMode('pct')}
                >
                  %
                </button>
                <input
                  type="number"
                  min={0}
                  className="input tabular"
                  style={{ width: 92, textAlign: 'end', padding: '6px 10px' }}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </div>
            </div>

            {taxAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                <span>
                  {t.tax} ({taxRate}%)
                </span>
                <span className="tabular">+ {formatMoney(taxAmount, lang)}</span>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 0 4px',
                borderTop: '1.5px solid #4A182B',
              }}
            >
              <span style={{ fontWeight: 800, fontSize: '0.96rem' }}>{t.total}</span>
              <span className="tabular" style={{ fontWeight: 800, fontSize: '1.22rem', color: '#4A182B' }}>
                {formatMoney(total, lang)}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" style={{ margin: 0 }}>{t.paymentMethod}</label>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="checkbox"
                  checked={splitMode}
                  onChange={(e) => setSplitMode(e.target.checked)}
                />
                {t.splitPayment}
              </label>
            </div>

            {!splitMode ? (
              <>
                <div className="pay-methods">
                  {(
                    [
                      ['cash', t.cash, Banknote],
                      ['visa', t.visa, CreditCard],
                      ['instapay', t.instapay, Smartphone],
                      ['wallet', t.wallet, Wallet],
                    ] as const
                  ).map(([method, label, Icon]) => (
                    <button
                      key={method}
                      type="button"
                      className={`pay-btn ${paymentMethod === method ? 'active' : ''}`}
                      onClick={() => setPaymentMethod(method)}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label className="form-label">
                      {paymentMethod === 'cash'
                        ? lang === 'ar'
                          ? 'المبلغ المستلم (كاش)'
                          : 'Cash Received'
                        : t.paidAmount}
                    </label>
                    <input
                      type="number"
                      min={0}
                      className="input tabular"
                      placeholder={String(total)}
                      value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: 39 }}
                    onClick={() => setPaidInput(String(total))}
                  >
                    {t.payFull}
                  </button>
                </div>

                {paymentMethod === 'cash' && total > 0 && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {[100, 200, 500, 1000, 2000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="btn btn-secondary btn-sm tabular"
                        style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                        onClick={() => setPaidInput(String((Number(paidInput) || 0) + amt))}
                      >
                        +{amt}
                      </button>
                    ))}
                  </div>
                )}

                {changeDue > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.86rem',
                      fontWeight: 800,
                      color: 'var(--emerald)',
                      background: 'var(--emerald-soft)',
                      padding: '8px 11px',
                      borderRadius: 7,
                    }}
                  >
                    <span>{lang === 'ar' ? 'الباقي للعميل (Change)' : 'Change Due'}</span>
                    <span className="tabular">{formatMoney(changeDue, lang)}</span>
                  </div>
                )}
              </>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {splitLines.map((sl, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <select
                      className="select"
                      value={sl.method}
                      onChange={(e) =>
                        setSplitLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, method: e.target.value as PaymentMethod } : row))
                        )
                      }
                    >
                      <option value="cash">{t.cash}</option>
                      <option value="visa">{t.visa}</option>
                      <option value="instapay">{t.instapay}</option>
                      <option value="wallet">{t.wallet}</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="input tabular"
                      placeholder="0"
                      value={sl.amount}
                      onChange={(e) =>
                        setSplitLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row))
                        )
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSplitLines((prev) => [...prev, { method: 'instapay', amount: '' }])}
                >
                  {t.addPaymentLine}
                </button>
              </div>
            )}

            {remaining > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color: 'var(--rose)',
                  background: 'var(--rose-soft)',
                  padding: '7px 10px',
                  borderRadius: 8,
                }}
              >
                <span>{t.remaining}</span>
                <span className="tabular">{formatMoney(remaining, lang)}</span>
              </div>
            )}

            <input
              className="input"
              placeholder={t.notesPlaceholder}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            {error && (
              <div style={{ color: 'var(--rose)', fontSize: '0.82rem', fontWeight: 700 }}>{error}</div>
            )}

            <button
              className="btn btn-emerald"
              style={{ width: '100%', padding: '12px', fontSize: '0.94rem' }}
              disabled={cart.length === 0 || submitting}
              onClick={handleCheckout}
            >
              <Receipt size={17} />
              {submitting ? t.processing : t.checkoutBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Client Modal */}
      {showNewClient && (
        <div className="modal-backdrop" onClick={() => setShowNewClient(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>{t.addClient}</h3>
            <form className="form-grid" onSubmit={handleQuickClient}>
              <div>
                <label className="form-label">{t.clientName}</label>
                <input className="input" required value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.phone}</label>
                <input className="input" required value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t.allergies}</label>
                <input className="input" value={newAllergies} onChange={(e) => setNewAllergies(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewClient(false)}>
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
      {/* Quick Custom Item Modal */}
      {showCustomItem && (
        <div className="modal-backdrop" onClick={() => setShowCustomItem(false)}>
          <div className="modal-card" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {lang === 'ar' ? 'إضافة بند مخصص للفاتورة' : 'Add Custom Item'}
            </h3>
            <form className="form-grid" onSubmit={handleAddCustomItem}>
              <div>
                <label className="form-label">{lang === 'ar' ? 'اسم الخدمة / البند' : 'Item Name'}</label>
                <input
                  className="input"
                  required
                  autoFocus
                  placeholder={lang === 'ar' ? 'مثلاً: كشف استشارة، جلسة إضافية...' : 'e.g. Consultation...'}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{t.price} ({t.currency})</label>
                <input
                  type="number"
                  min={0}
                  className="input tabular"
                  required
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCustomItem(false)}>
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
