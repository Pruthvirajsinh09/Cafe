import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  ClipboardList,
  LayoutGrid,
  Minus,
  Plus,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils
} from 'lucide-react';
import PortalShell from '../components/PortalShell';
import { apiRequest, formatMoney } from '../lib/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { useTabParam } from '../hooks/useTabParam';

export default function StaffPage() {
  const [activeTab, setActiveTab] = useTabParam('floor', ['floor', 'pos', 'ready']);
  const [tables, setTables] = useState([]);
  const [orders, setOrders] = useState([]);
  const [menu, setMenu] = useState([]);
  const [settings, setSettings] = useState({ currency_symbol: '\u20B9', tax_rate: '5' });

  const [selectedTable, setSelectedTable] = useState('T1');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [posError, setPosError] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState('');
  const [qrModal, setQrModal] = useState(null);

  const loadData = useCallback(async () => {
    const [tbls, ords, mnu, cfg] = await Promise.all([
      apiRequest('/tables'),
      apiRequest('/orders?status=pending,preparing,ready,served'),
      apiRequest('/menu'),
      apiRequest('/settings')
    ]);
    setTables(tbls);
    setOrders(ords);
    setMenu(mnu);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeEvents({
    'order:created': () => loadData(),
    'order:updated': () => loadData(),
    'table:updated': () => loadData(),
    'menu:updated': () => loadData(),
    'call:staff': (data) => {
      setToast(`Table ${data.code} requested ${data.type === 'bill' ? 'the Bill' : 'a Waiter'}!`);
      loadData();
    }
  });

  const currency = settings.currency_symbol || '\u20B9';
  const readyOrders = useMemo(() => orders.filter((o) => o.status === 'ready'), [orders]);
  const callAlerts = useMemo(() => tables.filter((t) => t.staff_call === 1).length, [tables]);
  const categories = useMemo(() => ['All', ...new Set(menu.map((m) => m.category))], [menu]);

  const filteredMenu = useMemo(() => {
    return menu.filter((item) => {
      const matchCat = category === 'All' || item.category === category;
      const matchSearch =
        !search.trim() ||
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.category.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [menu, category, search]);

  function addToCart(item) {
    if (!item.available) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menu_item_id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { menu_item_id: item.id, name: item.name, price: item.price, quantity: 1, notes: '' }];
    });
  }

  function updateQty(menuId, delta) {
    setCart((prev) =>
      prev
        .map((c) => (c.menu_item_id === menuId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }

  const cartSubtotal = cart.reduce((s, c) => s + c.price * c.quantity, 0);
  const taxRate = Number(settings.tax_rate || 5);
  const cartTotal = cartSubtotal + (cartSubtotal * taxRate) / 100;

  async function submitPosOrder() {
    if (cart.length === 0) return;
    const cleanName = customerName.trim();
    const digitsPhone = customerPhone.replace(/\D/g, '');
    if (cleanName.length < 2) {
      setPosError('Guest name is required (at least 2 characters).');
      return;
    }
    if (digitsPhone.length < 10 || digitsPhone.length > 15) {
      setPosError('Valid 10-digit mobile number is required.');
      return;
    }

    setSubmitting(true);
    setPosError('');
    try {
      await apiRequest('/orders', {
        method: 'POST',
        body: {
          table_code: selectedTable,
          customer_name: cleanName,
          customer_phone: customerPhone.trim(),
          notes: orderNotes,
          items: cart.map((c) => ({
            menu_item_id: c.menu_item_id,
            quantity: c.quantity,
            notes: c.notes
          }))
        }
      });
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setOrderNotes('');
      setToast(`Order sent to Kitchen for ${selectedTable}!`);
      setActiveTab('floor');
      await loadData();
    } catch (err) {
      setPosError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function markOrderServed(orderId) {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status: 'served' }
    });
    await loadData();
  }

  async function acknowledgeTableCall(code) {
    await apiRequest(`/tables/${code}`, {
      method: 'PATCH',
      body: { staff_call: false }
    });
    await loadData();
  }

  async function openTableQr(code) {
    const net = await apiRequest('/network-info', { public: true });
    const port = window.location.port || net.clientPort || '4000';
    const fallback = net.primaryIp ? `http://${net.primaryIp}:${port}` : net.suggestedLanOrigin;
    const base = net.settings?.qr_base_url || fallback;
    const qr = await apiRequest(`/qr/${code}?base=${encodeURIComponent(base)}`);
    setQrModal(qr);
  }

  const tabs = [
    { id: 'floor', label: 'Floor & Tables', icon: LayoutGrid, badge: callAlerts },
    { id: 'pos', label: 'Take POS Order', icon: ShoppingBag, badge: cart.reduce((s, c) => s + c.quantity, 0) },
    { id: 'ready', label: 'Ready to Serve', icon: Utensils, badge: readyOrders.length }
  ];

  return (
    <PortalShell tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab}>
      {toast && (
        <div className="mb-4 rounded-2xl bg-[#2E2E30] text-[#FAF9F6] px-4 py-3 flex items-center justify-between text-xs font-semibold shadow-md">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#BA68C8]" />
            {toast}
          </span>
          <button onClick={() => setToast('')} className="text-[#E1BEE7] hover:text-white cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'floor' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tables.map((table) => {
            const tableOrders = orders.filter((o) => o.table_code === table.code && o.status !== 'paid');
            const hasReady = tableOrders.some((o) => o.status === 'ready');
            const isCalling = table.staff_call === 1;

            return (
              <div
                key={table.id}
                className={`rounded-3xl p-5 border-2 transition flex flex-col justify-between ${
                  isCalling
                    ? 'bg-[#F3E5F5] border-[#8E24AA] shadow-lg shadow-[#8E24AA]/15'
                    : table.status === 'occupied'
                    ? 'bg-[#FCF5FD]/70 border-[#CE93D8]'
                    : 'bg-white border-[#E5E5E7]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-extrabold text-base px-2.5 py-0.5 rounded-lg bg-[#2E2E30] text-white">
                          {table.code}
                        </span>
                        <span className="text-xs font-semibold text-[#68686E]">{table.zone}</span>
                      </div>
                      <h3 className="font-bold text-base text-[#2E2E30] mt-1.5">{table.name}</h3>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          table.status === 'bill_requested'
                            ? 'bg-[#8E24AA] text-white'
                            : table.status === 'occupied'
                            ? 'bg-[#8E24AA] text-white'
                            : 'bg-[#EFEFF1] text-[#48484C]'
                        }`}
                      >
                        {table.status.replace('_', ' ')}
                      </span>
                      {isCalling && (
                        <button
                          onClick={() => acknowledgeTableCall(table.code)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#8E24AA] text-white text-[10px] font-bold animate-bounce cursor-pointer"
                        >
                          <BellRing className="w-3 h-3" /> Clear Call
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    {tableOrders.length === 0 ? (
                      <p className="text-xs text-[#68686E] font-medium">Ready for guests ({table.seats} seats)</p>
                    ) : (
                      tableOrders.map((ord) => (
                        <div key={ord.id} className="rounded-xl bg-white border border-[#E5E5E7] p-3 text-xs">
                          <div className="flex items-center justify-between font-bold">
                            <span className="font-mono-num">{ord.order_number}</span>
                            <span className="text-[#8E24AA] font-mono-num">{formatMoney(ord.total, currency)}</span>
                          </div>
                          <p className="text-[#68686E] mt-0.5">
                            {ord.customer_name} &bull; Status:{' '}
                            <span className="font-bold uppercase text-[#2E2E30]">{ord.status}</span>
                          </p>
                          {ord.status === 'ready' && (
                            <button
                              onClick={() => markOrderServed(ord.id)}
                              className="mt-2 w-full py-1.5 rounded-lg bg-[#8E24AA] text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" /> Mark Served to Table
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#E5E5E7] flex gap-2">
                  <button
                    onClick={() => {
                      setSelectedTable(table.code);
                      setActiveTab('pos');
                    }}
                    className="flex-1 py-2 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 text-white text-xs font-bold cursor-pointer transition"
                  >
                    + Take Order
                  </button>
                  <button
                    onClick={() => openTableQr(table.code)}
                    className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-[#2E2E30] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#FCF5FD] cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" /> QR
                  </button>
                </div>

                {hasReady && (
                  <div className="mt-2 text-[11px] font-bold text-[#8E24AA] flex items-center gap-1">
                    <Utensils className="w-3.5 h-3.5" /> Dish ready in Kitchen!
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'pos' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#68686E] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search coffee, pastries, brunch..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white border border-[#E5E5E7] text-sm focus:outline-none focus:border-[#8E24AA]"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                      category === cat
                        ? 'bg-[#8E24AA] text-white'
                        : 'bg-white border border-[#E5E5E7] text-[#48484C]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredMenu.map((item) => (
                <button
                  key={item.id}
                  disabled={!item.available}
                  onClick={() => addToCart(item)}
                  className={`text-left rounded-2xl p-4 border transition flex flex-col justify-between ${
                    item.available
                      ? 'bg-white border-[#E5E5E7] hover:border-[#8E24AA] hover:shadow-sm cursor-pointer'
                      : 'bg-[#F5F4F6] border-[#D8D8DC] opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#E5E5E7]"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FCF5FD] flex items-center justify-center text-xs font-bold text-[#8E24AA]">
                          Item
                        </div>
                      )}
                      <span className="font-mono-num font-bold text-sm text-[#8E24AA]">
                        {formatMoney(item.price, currency)}
                      </span>
                    </div>
                    <h4 className="font-bold text-sm text-[#2E2E30] mt-2">{item.name}</h4>
                    <p className="text-[11px] text-[#68686E] line-clamp-2 mt-0.5">{item.description}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#FCF5FD] text-[#7B1FA2]">
                      {item.dietary}
                    </span>
                    <span className="text-xs font-bold text-[#8E24AA]">
                      {item.available ? '+ Add' : 'Sold Out'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5 sticky top-28 shadow-md">
              <h3 className="font-display text-lg font-bold text-[#2E2E30] flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-[#8E24AA]" />
                Current POS Ticket
              </h3>

              <div className="mt-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[#48484C] mb-1">Table</label>
                    <select
                      value={selectedTable}
                      onChange={(e) => setSelectedTable(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-bold"
                    >
                      {tables.map((t) => (
                        <option key={t.id} value={t.code}>
                          {t.code} ({t.name})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#48484C] mb-1">
                      Guest Name <span className="text-[#8E24AA]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (posError) setPosError('');
                      }}
                      placeholder="Full name"
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#48484C] mb-1">
                    Mobile Number <span className="text-[#8E24AA]">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={15}
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (posError) setPosError('');
                    }}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-mono-num"
                  />
                </div>
                {posError && (
                  <div className="rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] px-3 py-2 text-[11px] font-bold text-[#7B1FA2]">
                    {posError}
                  </div>
                )}
              </div>

              <div className="my-4 max-h-60 overflow-y-auto space-y-2.5">
                {cart.length === 0 ? (
                  <p className="text-xs text-center text-[#68686E] py-8 border border-dashed border-[#E5E5E7] rounded-2xl">
                    Tap menu items to add to ticket
                  </p>
                ) : (
                  cart.map((c) => (
                    <div key={c.menu_item_id} className="rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-[#2E2E30]">{c.name}</span>
                        <span className="font-mono-num text-xs font-bold text-[#8E24AA]">
                          {formatMoney(c.price * c.quantity, currency)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={c.notes}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((x) => (x.menu_item_id === c.menu_item_id ? { ...x, notes: e.target.value } : x))
                            )
                          }
                          placeholder="Note (e.g. oat milk)"
                          className="flex-1 text-[11px] px-2 py-1 rounded-lg bg-white border border-[#E5E5E7]"
                        />
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => updateQty(c.menu_item_id, -1)}
                            className="w-6 h-6 rounded-lg bg-[#EFEFF1] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-num text-xs font-bold w-5 text-center">{c.quantity}</span>
                          <button
                            onClick={() => updateQty(c.menu_item_id, 1)}
                            className="w-6 h-6 rounded-lg bg-[#FCF5FD] text-[#8E24AA] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Kitchen instructions (optional)"
                className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs mb-3"
              />

              <div className="border-t border-[#E5E5E7] pt-3 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatMoney(cartSubtotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>GST ({taxRate}%)</span>
                  <span className="font-mono-num">{formatMoney((cartSubtotal * taxRate) / 100, currency)}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-[#2E2E30] pt-1">
                  <span>Total</span>
                  <span className="font-mono-num text-[#8E24AA]">{formatMoney(cartTotal, currency)}</span>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                {cart.length > 0 && (
                  <button
                    onClick={() => setCart([])}
                    className="p-3 rounded-xl bg-[#EFEFF1] text-[#2E2E30] cursor-pointer"
                    title="Clear cart"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  disabled={cart.length === 0 || submitting}
                  onClick={submitPosOrder}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Sending...' : 'Send to Kitchen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'ready' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {readyOrders.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 rounded-3xl bg-white border border-[#E5E5E7] p-12 text-center text-sm text-[#68686E]">
              No dishes waiting for pickup right now.
            </div>
          ) : (
            readyOrders.map((o) => (
              <div key={o.id} className="rounded-3xl bg-[#FCF5FD] border-2 border-[#8E24AA] p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num font-bold text-base">{o.order_number}</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#2E2E30] text-white text-xs font-bold">
                    {o.table_code}
                  </span>
                </div>
                <p className="text-xs text-[#7B1FA2] font-semibold mt-1">Guest: {o.customer_name}</p>
                <ul className="my-3 space-y-1 text-sm">
                  {o.items?.map((it) => (
                    <li key={it.id}>
                      <span className="font-mono-num font-bold text-[#8E24AA] mr-1.5">{it.quantity}&times;</span>
                      {it.item_name}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => markOrderServed(o.id)}
                  className="w-full py-2.5 rounded-xl bg-[#2E2E30] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4 text-[#BA68C8]" /> Delivered to Table
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {qrModal && (
        <div className="fixed inset-0 z-50 bg-[#2E2E30]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#FAF9F6] border-2 border-[#E5E5E7] p-6 text-center shadow-2xl">
            <span className="px-3 py-1 rounded-full bg-[#8E24AA] text-white text-xs font-bold">
              Table {qrModal.code}
            </span>
            <h3 className="font-display text-lg font-bold text-[#2E2E30] mt-2">Scan to Order on Mobile</h3>
            <img src={qrModal.dataUrl} alt="Table QR" className="w-56 h-56 mx-auto my-4 rounded-2xl border border-[#E5E5E7]" />
            <p className="text-[11px] break-all text-[#68686E] bg-white p-2 rounded-xl border border-[#E5E5E7]">
              {qrModal.targetUrl}
            </p>
            <button
              onClick={() => setQrModal(null)}
              className="mt-4 w-full py-2.5 rounded-xl bg-[#2E2E30] text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
