import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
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
  onNotify: (msg: string) => void;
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
  onNotify,
}: PosPageProps) {
  const t = translations[lang];
  const searchRef = useRef<HTMLInputElement>(null);
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [selectedClientDetails, setSelectedClientDetails] = useState<any>(null);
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
  const [showDiscountBox, setShowDiscountBox] = useState(false);
  const [customPaidMode, setCustomPaidMode] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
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
    setMobileSheetOpen(true);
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

  // Quick collect previous balance modal inside POS
  const [collectInv, setCollectInv] = useState<Invoice | null>(null);
  const [collectAmt, setCollectAmt] = useState('');
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('cash');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!selectedClientId) {
      setSelectedClientDetails(null);
      return;
    }
    api.getClientDetails(Number(selectedClientId)).then(setSelectedClientDetails).catch(() => {});
  }, [selectedClientId]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (filterCategory !== 'all' && item.type !== filterCategory) return false;
      if (!q) return true;
      return (
        item.name_ar.toLowerCase().includes(q) ||
        item.name_en.toLowerCase().includes(q) ||
        item.category_ar.toLowerCase().includes(q) ||
        item.category_en.toLowerCase().includes(q)
      );
    });
  }, [catalog, filterCategory, search]);

  const handleQuickRedeemInPos = async (pkgId: number, pkgName: string) => {
    await api.redeemSession(pkgId, { staff_id: staff[0]?.id ?? null, notes: '' });
    if (selectedClientId) {
      setSelectedClientDetails(await api.getClientDetails(Number(selectedClientId)));
    }
    await onRefreshBootstrap();
    onNotify(lang === 'ar' ? `تم تسجيل جلسة من ${pkgName}` : `Session logged for ${pkgName}`);
  };

  const handleQuickCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectInv || !Number(collectAmt)) return;
    const updated = await api.addInvoicePayment(collectInv.id, {
      amount: Number(collectAmt),
      method: collectMethod,
      note: 'تحصيل متبقي من الكاشير',
    });
    setCollectInv(null);
    setCollectAmt('');
    if (selectedClientId) {
      setSelectedClientDetails(await api.getClientDetails(Number(selectedClientId)));
    }
    await onRefreshBootstrap();
    onNotify(lang === 'ar' ? 'تم تحصيل الدفعة بنجاح' : 'Payment collected');
    onInvoiceCreated(updated);
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const isPromoActive =
    Number(settings?.promo_enabled || 0) === 1 &&
    (!settings?.promo_end_date || String(settings.promo_end_date) >= todayIso);
  const activePromoName = (settings?.promo_name_ar || 'عرض أسبوع الافتتاح').trim();
  const defaultPromoPct = Math.max(0, Math.min(100, Number(settings?.promo_percent || 0)));

  const [promoOverridden, setPromoOverridden] = useState(false);

  // Auto-apply default promo % when cart becomes non-empty and cashier hasn't manually overridden it
  useEffect(() => {
    if (cart.length === 0) {
      setPromoOverridden(false);
      return;
    }
    if (isPromoActive && defaultPromoPct > 0 && !promoOverridden) {
      setDiscountMode('pct');
      setDiscount(String(defaultPromoPct));
    }
  }, [cart.length, isPromoActive, defaultPromoPct, promoOverridden]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.unit_price * line.qty, 0),
    [cart]
  );
  const rawDiscount = Math.max(0, Number(discount) || 0);
  const discountNum =
    discountMode === 'pct' ? Math.round((subtotal * Math.min(100, rawDiscount)) / 100) : rawDiscount;
  const effectivePromoPct = discountMode === 'pct' ? Math.min(100, rawDiscount) : subtotal > 0 ? Math.round((discountNum / subtotal) * 100) : 0;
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
        promo_name: isPromoActive && discountNum > 0 ? activePromoName : '',
        promo_percent: isPromoActive && discountNum > 0 ? effectivePromoPct : 0,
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
      setPromoOverridden(false);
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
    <div className="pos-shell">
      {/* Left: Catalog Pane */}
      <div className="pos-catalog-pane">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                top: '50%',
                transform: 'translateY(-50%)',
                insetInlineStart: 11,
                color: 'var(--text-muted)',
              }}
            />
            <input
              ref={searchRef}
              className="input"
              style={{ paddingInlineStart: 36 }}
              placeholder={lang === 'ar' ? 'ابحث عن جلسة أو باقة أو منتج... (F2)' : 'Search treatments, packages, or products... (F2)'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCustomItem(true)}>
            {lang === 'ar' ? '+ بند مخصص' : '+ Custom Item'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="pills">
            {(
              [
                ['all', lang === 'ar' ? 'الكل' : 'All'],
                ['service', lang === 'ar' ? 'الجلسات' : 'Treatments'],
                ['package', lang === 'ar' ? 'الباقات' : 'Packages'],
                ['product', lang === 'ar' ? 'المنتجات' : 'Products'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`pill ${filterCategory === key ? 'active' : ''}`}
                onClick={() => setFilterCategory(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {heldInvoices.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {heldInvoices.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => resumeHeldInvoice(h)}
                >
                  <span>{h.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="catalog-grid">
          {filteredCatalog.map((item) => {
            const inCartLine = cart.find((l) => l.catalog?.id === item.id);
            const typeClass =
              item.type === 'package'
                ? 'type-package'
                : item.type === 'product'
                  ? 'type-product'
                  : 'type-service';
            const typeLabel =
              item.type === 'package'
                ? item.sessions_count > 1
                  ? lang === 'ar'
                    ? `باقة ${item.sessions_count} جلسات`
                    : `${item.sessions_count} Sessions`
                  : lang === 'ar'
                    ? 'باقة'
                    : 'Package'
                : item.type === 'product'
                  ? lang === 'ar'
                    ? 'منتج'
                    : 'Product'
                  : (lang === 'ar' ? item.category_ar : item.category_en) || (lang === 'ar' ? 'جلسة' : 'Session');

            return (
              <button
                key={item.id}
                className={`catalog-card ${typeClass} ${inCartLine ? 'in-cart' : ''}`}
                onClick={() => addToCart(item)}
              >
                <div className="catalog-card-top">
                  <span className="catalog-type-pill">{typeLabel}</span>
                  {inCartLine ? (
                    <span className="catalog-qty-badge tabular">{inCartLine.qty}</span>
                  ) : item.duration_min && item.type !== 'product' ? (
                    <span className="catalog-meta tabular">
                      {item.duration_min} {lang === 'ar' ? 'د' : 'm'}
                    </span>
                  ) : null}
                </div>
                <div className="catalog-name">{lang === 'ar' ? item.name_ar : item.name_en}</div>
                <div className="catalog-bottom">
                  <div className="catalog-price tabular">{formatMoney(item.price, lang)}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Docked Full-Height Register Panel (Full-Screen Sheet on Mobile) */}
      <div className={`pos-register-pane ${mobileSheetOpen ? 'mobile-sheet-open' : ''}`}>
        <div className="pos-register-head">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm mobile-sheet-back"
                onClick={() => setMobileSheetOpen(false)}
              >
                {lang === 'ar' ? '→ الخدمات' : '← Services'}
              </button>
              <h3 style={{ fontSize: '1.02rem', fontWeight: 800, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 7 }}>
                <span>{t.cartTitle}</span>
                {cart.length > 0 && (
                  <span className="catalog-qty-badge tabular" style={{ minWidth: 22, height: 22, fontSize: '0.74rem' }}>
                    {cart.reduce((s, l) => s + l.qty, 0)}
                  </span>
                )}
              </h3>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {cart.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    holdCurrentInvoice();
                    setMobileSheetOpen(false);
                  }}
                >
                  {lang === 'ar' ? 'تعليق' : 'Hold'}
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setShowNewClient(true)}>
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
                background: 'var(--brand-soft)',
                color: 'var(--brand)',
                padding: '6px 10px',
                borderRadius: 6,
                fontSize: '0.78rem',
                fontWeight: 700,
              }}
            >
              <span>
                {t.linkedAppointment}: {linkedAppt.booking_code}
              </span>
              <button type="button" className="qty-btn" onClick={() => setLinkedAppt(null)}>
                ×
              </button>
            </div>
          )}

          <div>
            {selectedClientId ? (
              <div style={{ display: 'grid', gap: 6 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '7px 10px',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--peony-soft)',
                    fontSize: '0.84rem',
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

                {/* Live Client Context: Allergies, Balance Due, Active Packages */}
                {selectedClientDetails?.client?.allergies &&
                  selectedClientDetails.client.allergies !== 'لا يوجد' && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--amber)', background: 'var(--amber-soft)', padding: '5px 9px', borderRadius: 6, fontWeight: 600 }}>
                      {lang === 'ar' ? 'تنبيه حساسية:' : 'Allergy:'} {selectedClientDetails.client.allergies}
                    </div>
                  )}

                {Number(clients.find((c) => String(c.id) === selectedClientId)?.balance_due || 0) > 0 && (() => {
                  const dueInv = (selectedClientDetails?.invoices || []).find(
                    (i: Invoice) => !i.is_refunded && Number(i.remaining_amount) > 0
                  );
                  return (
                    <div style={{ fontSize: '0.76rem', color: 'var(--rose)', background: 'var(--rose-soft)', padding: '6px 9px', borderRadius: 6, fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>
                        {lang === 'ar' ? 'متبقي سابق:' : 'Due:'}{' '}
                        <span className="tabular">
                          {formatMoney(Number(clients.find((c) => String(c.id) === selectedClientId)?.balance_due || 0), lang)}
                        </span>
                      </span>
                      {dueInv && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                          onClick={() => {
                            setCollectInv(dueInv);
                            setCollectAmt(String(dueInv.remaining_amount));
                          }}
                        >
                          {lang === 'ar' ? 'تحصيل' : 'Collect'}
                        </button>
                      )}
                    </div>
                  );
                })()}

                {(selectedClientDetails?.packages || [])
                  .filter((p: any) => p.status === 'active')
                  .map((p: any) => (
                    <div
                      key={p.id}
                      style={{
                        fontSize: '0.76rem',
                        background: 'var(--surface-soft)',
                        border: '1px solid var(--border)',
                        padding: '6px 9px',
                        borderRadius: 6,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700 }}>{lang === 'ar' ? p.package_name_ar : p.package_name_en}</div>
                        <div className="tabular" style={{ color: 'var(--text-muted)' }}>
                          {lang === 'ar'
                            ? `متبقي ${p.total_sessions - p.used_sessions} من ${p.total_sessions} جلسات`
                            : `${p.total_sessions - p.used_sessions} of ${p.total_sessions} sessions left`}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => handleQuickRedeemInPos(p.id, lang === 'ar' ? p.package_name_ar : p.package_name_en)}
                      >
                        {lang === 'ar' ? 'تسجيل جلسة' : 'Log Visit'}
                      </button>
                    </div>
                  ))}
              </div>
            ) : (
              <div style={{ position: 'relative' }}>
                <input
                  className="input"
                  placeholder={lang === 'ar' ? 'ابحث عن عميل بالاسم أو الموبايل...' : 'Search client by name or phone...'}
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                />
                {(matchingClients.length > 0 || clientQuery.trim().length >= 2) && (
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
                          padding: '10px 12px',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          background: 'transparent',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          fontSize: '0.88rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <strong>{c.name}</strong>
                        <span className="tabular" style={{ color: 'var(--text-muted)' }}>{c.phone}</span>
                      </button>
                    ))}
                    {matchingClients.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const q = clientQuery.trim();
                          if (/^\d{3,}$/.test(q.replace(/\s+/g, ''))) {
                            setNewPhone(q.replace(/\s+/g, ''));
                            setNewName('');
                          } else {
                            setNewName(q);
                            setNewPhone('');
                          }
                          setClientQuery('');
                          setShowNewClient(true);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'start',
                          padding: '10px 12px',
                          border: 'none',
                          background: 'var(--peony-soft)',
                          color: 'var(--accent)',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          fontSize: '0.86rem',
                          fontWeight: 800,
                        }}
                      >
                        {lang === 'ar'
                          ? `+ إضافة "${clientQuery.trim()}" كعميلة جديدة`
                          : `+ Add "${clientQuery.trim()}" as new client`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Cart Items */}
        <div className="pos-register-body">
          {cart.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem', padding: '24px 12px' }}>
              {t.emptyCart}
            </div>
          ) : (
            cart.map((line) => (
              <div key={line.key} className="cart-item">
                <div className="cart-item-top">
                  <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                    {lang === 'ar' ? line.name_ar : line.name_en}
                  </div>
                  <button
                    className="qty-btn"
                    style={{ color: 'var(--text-muted)', fontSize: '1rem' }}
                    onClick={() => updateQty(line.key, -line.qty)}
                    title={t.delete}
                  >
                    ×
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div className="qty-controls">
                    <button className="qty-btn" onClick={() => updateQty(line.key, -1)}>
                      -
                    </button>
                    <span className="tabular" style={{ minWidth: 20, textAlign: 'center', fontWeight: 700, fontSize: '0.82rem' }}>
                      {line.qty}
                    </span>
                    <button className="qty-btn" onClick={() => updateQty(line.key, 1)}>
                      +
                    </button>
                  </div>

                  {line.item_type !== 'product' && staff.length > 1 && (
                    <select
                      className="select"
                      style={{ padding: '4px 8px', fontSize: '0.76rem', flex: 1 }}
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
                      style={{ width: 80, padding: '3px 7px', textAlign: 'end', fontWeight: 700, fontSize: '0.83rem' }}
                      value={line.unit_price}
                      onChange={(e) => updatePrice(line.key, Number(e.target.value))}
                    />
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{t.currency}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Calm, Airy Minimal Checkout Footer */}
        <div className="pos-register-foot">
          {/* Clean 1-line Total + Subtle Discount Trigger */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {lang === 'ar' ? 'الإجمالي' : 'Total'}
              </span>
              <button
                type="button"
                onClick={() => setShowDiscountBox((v) => !v)}
                style={{ background: 'none', border: 'none', color: discountNum > 0 ? 'var(--emerald)' : 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}
              >
                {discountNum > 0
                  ? `${isPromoActive ? activePromoName : lang === 'ar' ? 'خصم' : 'Disc'} -${discountNum}`
                  : lang === 'ar'
                    ? '+ خصم'
                    : '+ Discount'}
              </button>
            </div>
            <span className="tabular" style={{ fontWeight: 800, fontSize: '1.55rem', color: '#4A182B' }}>
              {formatMoney(total, lang)}
            </span>
          </div>

          {/* 1-Tap Quick Discount % Strip (always visible when Promo is active or Discount box is open) */}
          {(isPromoActive || showDiscountBox) && (
            <div style={{ display: 'grid', gap: 6, background: '#fff', padding: '7px 9px', borderRadius: 9, border: `1px solid ${isPromoActive ? '#F4C9D6' : 'var(--border)'}` }}>
              {isPromoActive && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', fontWeight: 800, color: '#4A182B' }}>
                  <span>{activePromoName}</span>
                  {discountNum > 0 && <span className="tabular" style={{ color: 'var(--emerald)' }}>- {formatMoney(discountNum, lang)}</span>}
                </div>
              )}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {[0, 10, 15, 20, 25, 30].map((pct) => {
                  const active = discountMode === 'pct' && Number(discount) === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setPromoOverridden(true);
                        setDiscountMode('pct');
                        setDiscount(String(pct));
                      }}
                      style={{
                        flex: 1,
                        minWidth: 42,
                        padding: '5px 4px',
                        borderRadius: 7,
                        border: `1px solid ${active ? '#4A182B' : 'var(--border)'}`,
                        background: active ? '#4A182B' : 'var(--surface-soft)',
                        color: active ? '#fff' : 'var(--text)',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {pct === 0 ? (lang === 'ar' ? 'بدون' : '0%') : `${pct}%`}
                    </button>
                  );
                })}
              </div>
              {showDiscountBox && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 2 }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {lang === 'ar' ? 'خصم مخصص' : 'Custom'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="number"
                      min={0}
                      className="input tabular"
                      style={{ width: 88, minHeight: 32, padding: '3px 7px', textAlign: 'end', fontWeight: 800 }}
                      value={discount}
                      onChange={(e) => {
                        setPromoOverridden(true);
                        setDiscount(e.target.value);
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setPromoOverridden(true);
                        setDiscountMode((m) => (m === 'egp' ? 'pct' : 'egp'));
                      }}
                    >
                      {discountMode === 'egp' ? t.currency : '%'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {!splitMode ? (
            <>
              {/* Sleek Single-Row 4-Method Capsule */}
              <div className="pay-segment">
                {(
                  [
                    ['cash', lang === 'ar' ? 'كاش' : 'Cash'],
                    ['visa', lang === 'ar' ? 'فيزا' : 'Visa'],
                    ['instapay', lang === 'ar' ? 'إنستا باي' : 'InstaPay'],
                    ['wallet', lang === 'ar' ? 'فودافون' : 'VF Cash'],
                  ] as const
                ).map(([method, label]) => (
                  <button
                    key={method}
                    type="button"
                    className={`pay-seg-btn ${paymentMethod === method ? 'active' : ''}`}
                    onClick={() => setPaymentMethod(method)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Two Quiet Secondary Options (Expand Only When Needed) */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' }}>
                <button
                  type="button"
                  onClick={() => {
                    const half = Math.floor(total / 2);
                    const rest = Math.max(0, total - half);
                    setSplitLines([
                      { method: 'cash', amount: total > 0 ? String(half) : '' },
                      { method: 'visa', amount: total > 0 ? String(rest) : '' },
                    ]);
                    setCustomPaidMode(false);
                    setPaidInput('');
                    setSplitMode(true);
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  {lang === 'ar' ? 'تقسيم الدفع (مثلاً كاش + فيزا)' : 'Split Payment'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (customPaidMode) {
                      setCustomPaidMode(false);
                      setPaidInput('');
                    } else {
                      setCustomPaidMode(true);
                    }
                  }}
                  style={{ background: 'none', border: 'none', color: customPaidMode ? 'var(--accent)' : 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  {customPaidMode
                    ? lang === 'ar'
                      ? 'دفع المبلغ كامل'
                      : 'Pay Full'
                    : lang === 'ar'
                      ? 'دفع جزئي / باقي'
                      : 'Partial / Change'}
                </button>
              </div>

              {customPaidMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: '#fff', padding: '7px 10px', borderRadius: 9, border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {lang === 'ar' ? 'المبلغ المستلم' : 'Received'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    className="input tabular"
                    style={{ width: 120, minHeight: 36, padding: '4px 10px', textAlign: 'end', fontWeight: 800 }}
                    placeholder={String(total)}
                    value={paidInput}
                    onChange={(e) => setPaidInput(e.target.value)}
                    autoFocus
                  />
                </div>
              )}

              {changeDue > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 11px', borderRadius: 8, background: 'var(--emerald-soft)', fontSize: '0.88rem', fontWeight: 800, color: 'var(--emerald)' }}>
                  <span>{lang === 'ar' ? 'الباقي للعميل' : 'Change Due'}</span>
                  <span className="tabular">{formatMoney(changeDue, lang)}</span>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'grid', gap: 8, background: '#fff', padding: 12, borderRadius: 10, border: '1.5px solid var(--peony)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.86rem', fontWeight: 800, color: '#4A182B' }}>{t.splitPayment}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSplitMode(false)}
                >
                  {lang === 'ar' ? 'وسيلة واحدة' : 'Single Method'}
                </button>
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {(
                  [
                    ['cash', 'visa', lang === 'ar' ? 'نص كاش + فيزا' : '50/50 Cash+Visa'],
                    ['cash', 'instapay', lang === 'ar' ? 'نص كاش + إنستا باي' : '50/50 Cash+InstaPay'],
                    ['cash', 'wallet', lang === 'ar' ? 'نص كاش + فودافون كاش' : '50/50 Cash+VF Cash'],
                  ] as const
                ).map(([m1, m2, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ fontSize: '0.76rem', minHeight: 34, padding: '4px 9px' }}
                    onClick={() => {
                      const half = Math.floor(total / 2);
                      setSplitLines([
                        { method: m1, amount: String(half) },
                        { method: m2, amount: String(Math.max(0, total - half)) },
                      ]);
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {splitLines.map((sl, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: splitLines.length > 2 ? '1fr 1fr auto' : '1fr 1fr', gap: 7 }}>
                  <select
                    className="select"
                    value={sl.method}
                    onChange={(e) =>
                      setSplitLines((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, method: e.target.value as PaymentMethod } : row))
                      )
                    }
                  >
                    <option value="cash">{lang === 'ar' ? 'كاش' : 'Cash'}</option>
                    <option value="visa">{lang === 'ar' ? 'فيزا' : 'Visa'}</option>
                    <option value="instapay">{lang === 'ar' ? 'إنستا باي' : 'InstaPay'}</option>
                    <option value="wallet">{lang === 'ar' ? 'فودافون كاش' : 'Vodafone Cash'}</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    className="input tabular"
                    style={{ textAlign: 'end', fontWeight: 800 }}
                    placeholder="0"
                    value={sl.amount}
                    onChange={(e) =>
                      setSplitLines((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row))
                      )
                    }
                  />
                  {splitLines.length > 2 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSplitLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setSplitLines((prev) => [...prev, { method: 'instapay', amount: String(remaining > 0 ? remaining : '') }])}
                >
                  {t.addPaymentLine}
                </button>
                {remaining > 0 && splitLines.length >= 2 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setSplitLines((prev) =>
                        prev.map((row, i) =>
                          i === prev.length - 1
                            ? { ...row, amount: String((Number(row.amount) || 0) + remaining) }
                            : row
                        )
                      )
                    }
                  >
                    {lang === 'ar' ? `أكمل الباقي (${remaining})` : `Fill (${remaining})`}
                  </button>
                )}
              </div>
              {remaining === 0 && total > 0 && (
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--emerald)', textAlign: 'center' }}>
                  ✓ {lang === 'ar' ? 'المبلغ المقسّم مطابق للإجمالي بالكامل' : 'Split matches total'}
                </div>
              )}
            </div>
          )}

          {remaining > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 8, background: 'var(--rose-soft)', fontSize: '0.88rem', fontWeight: 800, color: 'var(--rose)' }}>
              <span>{t.remaining}</span>
              <span className="tabular">{formatMoney(remaining, lang)}</span>
            </div>
          )}

          {error && <div style={{ color: 'var(--rose)', fontSize: '0.84rem', fontWeight: 800 }}>{error}</div>}

          <button
            className="btn btn-checkout-luxury"
            style={{ width: '100%', minHeight: 52, fontSize: '1.02rem', borderRadius: 13 }}
            disabled={cart.length === 0 || submitting}
            onClick={async () => {
              await handleCheckout();
              setMobileSheetOpen(false);
              setCustomPaidMode(false);
              setShowDiscountBox(false);
            }}
          >
            {submitting
              ? t.processing
              : cart.length > 0
                ? `${lang === 'ar' ? 'إصدار الفاتورة' : 'Issue Invoice'} — ${formatMoney(total, lang)}`
                : lang === 'ar'
                  ? 'اختر خدمة لإصدار الفاتورة'
                  : 'Select a service'}
          </button>
        </div>
      </div>

      {/* Mobile Floating Checkout Bar (visible <= 768px when sheet is closed) */}
      {!mobileSheetOpen && (
        <div className="mobile-cart-bar" onClick={() => setMobileSheetOpen(true)}>
          <div>
            <div style={{ fontSize: '0.78rem', opacity: 0.88 }}>
              {cart.length === 0
                ? lang === 'ar'
                  ? 'اضغط على أي خدمة لإضافتها'
                  : 'Tap any service to add'
                : lang === 'ar'
                  ? `${cart.reduce((s, l) => s + l.qty, 0)} بند في الفاتورة`
                  : `${cart.reduce((s, l) => s + l.qty, 0)} items in bill`}
            </div>
            <div className="tabular" style={{ fontSize: '1.15rem', fontWeight: 800 }}>
              {formatMoney(total, lang)}
            </div>
          </div>
          <button
            type="button"
            className="btn"
            style={{ background: '#F4C9D6', color: '#4A182B', minHeight: 42, padding: '8px 16px', fontSize: '0.92rem' }}
          >
            {lang === 'ar' ? 'مراجعة والدفع ←' : 'Checkout →'}
          </button>
        </div>
      )}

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
      {/* Quick Collect Previous Balance Modal */}
      {collectInv && (
        <div className="modal-backdrop" onClick={() => setCollectInv(null)}>
          <div className="modal-card" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 6, fontWeight: 800 }}>{t.collectTitle}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 14 }}>
              {collectInv.invoice_no} — {t.remaining}: {formatMoney(collectInv.remaining_amount, lang)}
            </p>
            <form className="form-grid" onSubmit={handleQuickCollect}>
              <div>
                <label className="form-label">{t.paidAmount}</label>
                <input
                  type="number"
                  min={1}
                  max={collectInv.remaining_amount}
                  className="input tabular"
                  required
                  autoFocus
                  value={collectAmt}
                  onChange={(e) => setCollectAmt(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{t.paymentMethod}</label>
                <select className="select" value={collectMethod} onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}>
                  <option value="cash">{t.cash}</option>
                  <option value="visa">{t.visa}</option>
                  <option value="instapay">{t.instapay}</option>
                  <option value="wallet">{t.wallet}</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCollectInv(null)}>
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
