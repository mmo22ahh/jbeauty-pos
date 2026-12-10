import { useEffect, useState } from 'react';
import { Plus, Minus, PackagePlus, Pencil, Trash2 } from 'lucide-react';
import { InventoryItem, Lang } from '../types';
import { translations } from '../i18n';
import { api } from '../api';

interface InventoryPageProps {
  lang: Lang;
  onRefreshBootstrap: () => Promise<void>;
}

export function InventoryPage({ lang, onRefreshBootstrap }: InventoryPageProps) {
  const t = translations[lang];
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'consumable' | 'retail'>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

  const [itemType, setItemType] = useState<'consumable' | 'retail'>('consumable');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [sku, setSku] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [unitAr, setUnitAr] = useState('قطعة');
  const [unitEn, setUnitEn] = useState('pcs');
  const [stockQty, setStockQty] = useState('20');
  const [minStock, setMinStock] = useState('5');
  const [costPrice, setCostPrice] = useState('0');
  const [sellPrice, setSellPrice] = useState('0');
  const [expiry, setExpiry] = useState('');

  const load = async () => {
    setItems(await api.getInventory());
  };

  useEffect(() => {
    load();
  }, []);

  const adjust = async (id: number, delta: number) => {
    await api.adjustInventory(id, delta);
    await load();
    await onRefreshBootstrap();
  };

  const handleDeleteInv = async (id: number) => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف هذا الصنف من المخزون؟' : 'Delete this inventory item?')) return;
    await api.deleteInventoryItem(id);
    await load();
    await onRefreshBootstrap();
  };

  const openAddModal = () => {
    setEditingItem(null);
    setItemType('consumable');
    setNameAr('');
    setNameEn('');
    setSku('');
    setLotNumber('');
    setUnitAr('قطعة');
    setUnitEn('pcs');
    setStockQty('20');
    setMinStock('5');
    setCostPrice('0');
    setSellPrice('0');
    setExpiry('');
    setShowAdd(true);
  };

  const openEditModal = (it: InventoryItem) => {
    setEditingItem(it);
    setItemType(it.item_type);
    setNameAr(it.name_ar);
    setNameEn(it.name_en);
    setSku(it.sku || '');
    setLotNumber(it.lot_number || '');
    setUnitAr(it.unit_ar || 'قطعة');
    setUnitEn(it.unit_en || 'pcs');
    setStockQty(String(it.stock_qty));
    setMinStock(String(it.min_stock));
    setCostPrice(String(it.cost_price || 0));
    setSellPrice(String(it.sell_price || 0));
    setExpiry(it.expiry_date || '');
    setShowAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      item_type: itemType,
      name_ar: nameAr,
      name_en: nameEn,
      sku,
      lot_number: lotNumber,
      unit_ar: unitAr,
      unit_en: unitEn,
      stock_qty: Number(stockQty),
      min_stock: Number(minStock),
      cost_price: Number(costPrice),
      sell_price: Number(sellPrice),
      expiry_date: expiry,
    };
    if (editingItem) {
      await api.updateInventoryItem(editingItem.id, payload);
    } else {
      await api.createInventoryItem(payload);
    }
    setEditingItem(null);
    setShowAdd(false);
    await load();
    await onRefreshBootstrap();
  };

  const visible = items.filter((i) => filter === 'all' || i.item_type === filter);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{t.inventoryTitle}</h2>
          <p>{t.inventorySub}</p>
        </div>
        <button className="btn btn-primary" onClick={openAddModal}>
          <PackagePlus size={16} />
          {t.addInventory}
        </button>
      </div>

      <div className="card">
        <div className="pills" style={{ marginBottom: 14 }}>
          <button className={`pill ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            {t.all}
          </button>
          <button className={`pill ${filter === 'consumable' ? 'active' : ''}`} onClick={() => setFilter('consumable')}>
            {t.consumables}
          </button>
          <button className={`pill ${filter === 'retail' ? 'active' : ''}`} onClick={() => setFilter('retail')}>
            {t.retail}
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.item}</th>
                <th>{t.sku}</th>
                <th>{t.stock}</th>
                <th>{t.minStock}</th>
                <th>{t.expiry}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const isLow = item.stock_qty <= item.min_stock;
                return (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{lang === 'ar' ? item.name_ar : item.name_en}</div>
                      <span className={`catalog-tag ${item.item_type === 'consumable' ? 'tag-service' : 'tag-product'}`} style={{ marginTop: 4 }}>
                        {item.item_type === 'consumable' ? t.consumables : t.retail}
                      </span>
                    </td>
                    <td className="tabular" style={{ color: 'var(--text-muted)' }}>
                      <div>{item.sku || '—'}</div>
                      {item.lot_number ? <div style={{ fontSize: '0.72rem' }}>Lot: {item.lot_number}</div> : null}
                    </td>
                    <td>
                      <span className={`badge ${isLow ? 'badge-unpaid' : 'badge-paid'} tabular`}>
                        {item.stock_qty} {lang === 'ar' ? item.unit_ar : item.unit_en} •{' '}
                        {isLow ? t.lowStockBadge : t.inStockBadge}
                      </span>
                    </td>
                    <td className="tabular">{item.min_stock}</td>
                    <td className="tabular">{item.expiry_date || '—'}</td>
                    <td style={{ textAlign: 'end' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => adjust(item.id, -1)}>
                          <Minus size={14} />
                        </button>
                        <button className="btn btn-emerald btn-sm" onClick={() => adjust(item.id, 5)}>
                          <Plus size={14} /> 5
                        </button>
                        <button className="btn btn-secondary btn-sm" title={t.edit} onClick={() => openEditModal(item)}>
                          <Pencil size={14} />
                        </button>
                        <button className="btn btn-danger btn-sm" title={t.delete} onClick={() => handleDeleteInv(item.id)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 14, fontWeight: 800 }}>
              {editingItem ? t.edit : t.addInventory}
            </h3>
            <form className="form-grid" onSubmit={handleSave}>
              <div>
                <label className="form-label">{lang === 'ar' ? 'النوع' : 'Type'}</label>
                <select className="select" value={itemType} onChange={(e) => setItemType(e.target.value as any)}>
                  <option value="consumable">{t.consumables}</option>
                  <option value="retail">{t.retail}</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.nameAr}</label>
                  <input className="input" required value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.nameEn}</label>
                  <input className="input" required value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.sku}</label>
                  <input className="input" value={sku} onChange={(e) => setSku(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.lotNumber}</label>
                  <input className="input" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{t.stock}</label>
                  <input type="number" className="input tabular" value={stockQty} onChange={(e) => setStockQty(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{t.minStock}</label>
                  <input type="number" className="input tabular" value={minStock} onChange={(e) => setMinStock(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="form-label">{lang === 'ar' ? 'سعر التكلفة' : 'Cost Price'}</label>
                  <input type="number" className="input tabular" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
                </div>
                <div>
                  <label className="form-label">{lang === 'ar' ? 'سعر البيع' : 'Sell Price'}</label>
                  <input type="number" className="input tabular" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="form-label">{t.expiry}</label>
                <input type="date" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>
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
