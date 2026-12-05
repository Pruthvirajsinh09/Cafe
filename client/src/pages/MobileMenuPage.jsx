import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Banknote,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Clock,
  Coffee,
  CreditCard,
  ExternalLink,
  Flame,
  Heart,
  Minus,
  Phone,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  User,
  X
} from 'lucide-react';
import { apiRequest, formatMoney } from '../lib/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';

const TRACK_STEPS = [
  { key: 'pending', label: 'Received' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready!' },
  { key: 'served', label: 'Served' }
];

const QUICK_CUSTOMIZATIONS = {
  'Espresso & Coffee': ['Oat Milk', 'Extra Shot', 'Less Sugar', 'Extra Hot'],
  'Cold Brew & Iced': ['Less Ice', 'No Sugar', 'Oat Milk', 'Extra Mint'],
  'Smoothies & Tea': ['Less Ice', 'No Added Sugar', 'Extra Chia'],
  'Artisan Bakery': ['Warm It Up', 'Extra Butter', 'Cut in Half'],
  'Brunch & Bowls': ['Extra Spicy', 'No Onion/Garlic', 'Crispy Toast']
};

export default function MobileMenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTable = (searchParams.get('table') || 'T1').toUpperCase();

  const [tableCode, setTableCode] = useState(initialTable);
  const [settings, setSettings] = useState({
    cafe_name: 'Fursat Cafe',
    tagline: 'Artisanal Coffee | Fresh Brunch | Craft Coolers',
    currency_symbol: '\u20B9',
    tax_rate: '5'
  });
  const [menu, setMenu] = useState([]);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [dietaryFilter, setDietaryFilter] = useState('all');

  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartPulseKey, setCartPulseKey] = useState(0);
  const [addedToast, setAddedToast] = useState('');
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('fursat_favs') || '[]');
    } catch {
      return [];
    }
  });

  const [detailItem, setDetailItem] = useState(null);
  const [detailNotes, setDetailNotes] = useState('');
  const [detailQty, setDetailQty] = useState(1);

  const [guestName, setGuestName] = useState(() => localStorage.getItem('fursat_guest_name') || '');
  const [guestPhone, setGuestPhone] = useState(() => localStorage.getItem('fursat_guest_phone') || '');
  const [orderNotes, setOrderNotes] = useState('');
  const [placing, setPlacing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Mobile Bill & Payment Drawer
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billData, setBillData] = useState(null);
  const [billLoading, setBillLoading] = useState(false);
  const [mobilePayMethod, setMobilePayMethod] = useState('upi');
  const [payingBill, setPayingBill] = useState(false);
  const [paidReceipt, setPaidReceipt] = useState(null);

  const orderStorageKey = `cafe_last_qr_order_${tableCode}`;

  const [activeOrder, setActiveOrder] = useState(() => {
    try {
      const saved = sessionStorage.getItem(`cafe_last_qr_order_${initialTable}`);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [serviceToast, setServiceToast] = useState('');

  const loadMenu = useCallback(async () => {
    try {
      const data = await apiRequest('/public/menu', { public: true });
      setSettings(data.settings || {});
      setMenu(data.items || []);
      setTables(data.tables || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshActiveOrder = useCallback(async (orderNum) => {
    if (!orderNum) return;
    try {
      const ord = await apiRequest(`/public/orders/${orderNum}`, { public: true });
      setActiveOrder(ord);
      if (ord.status === 'paid' || ord.status === 'cancelled') {
        sessionStorage.removeItem(orderStorageKey);
      } else {
        sessionStorage.setItem(orderStorageKey, JSON.stringify(ord));
      }
    } catch {
      // ignore if missing
    }
  }, [orderStorageKey]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    if (activeOrder?.order_number) {
      refreshActiveOrder(activeOrder.order_number);
    }
  }, [activeOrder?.order_number, refreshActiveOrder]);

  useRealtimeEvents({
    'menu:updated': () => loadMenu(),
    'order:updated': (data) => {
      if (data?.order?.order_number && activeOrder?.order_number === data.order.order_number) {
        setActiveOrder(data.order);
      }
      if (billModalOpen) {
        fetchTableBill(tableCode);
      }
    }
  });

  const currency = settings.currency_symbol || '\u20B9';
  const taxRate = Number(settings.tax_rate || 5);

  const categories = useMemo(() => ['All', ...new Set(menu.map((m) => m.category))], [menu]);
  const bestsellers = useMemo(() => menu.filter((m) => m.is_bestseller === 1 && m.available), [menu]);

  const filteredMenu = useMemo(() => {
    return menu.filter((item) => {
      const matchCat = category === 'All' || item.category === category;
      const matchDiet = dietaryFilter === 'all' || item.dietary === dietaryFilter;
      const matchSearch =
        !search.trim() ||
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.description.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchDiet && matchSearch;
    });
  }, [menu, category, dietaryFilter, search]);

  function getQty(menuId) {
    return cart.find((c) => c.menu_item_id === menuId)?.quantity || 0;
  }

  function triggerCartFeedback(itemName) {
    setCartPulseKey((k) => k + 1);
    if (itemName) {
      setAddedToast(`Added ${itemName}`);
      setTimeout(() => setAddedToast(''), 1800);
    }
  }

  function updateItem(item, delta, customNote = '') {
    if (!item.available && delta > 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.menu_item_id === item.id);
      if (!existing && delta > 0) {
        return [
          ...prev,
          {
            menu_item_id: item.id,
            name: item.name,
            price: item.price,
            image_url: item.image_url,
            quantity: delta,
            notes: customNote
          }
        ];
      }
      return prev
        .map((c) =>
          c.menu_item_id === item.id
            ? {
                ...c,
                quantity: c.quantity + delta,
                notes: customNote ? (c.notes ? `${c.notes}, ${customNote}` : customNote) : c.notes
              }
            : c
        )
        .filter((c) => c.quantity > 0);
    });
    if (delta > 0) {
      triggerCartFeedback(item.name);
    }
  }

  function toggleFavorite(id, e) {
    e?.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('fursat_favs', JSON.stringify(next));
      return next;
    });
  }

  function openDetail(item) {
    setDetailItem(item);
    setDetailQty(1);
    setDetailNotes('');
  }

  function appendQuickTag(tag) {
    setDetailNotes((prev) => {
      const parts = prev
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.includes(tag)) {
        return parts.filter((p) => p !== tag).join(', ');
      }
      return [...parts, tag].join(', ');
    });
  }

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const subtotal = cart.reduce((s, c) => s + c.price * c.quantity, 0);
  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const total = Number((subtotal + taxAmount).toFixed(2));

  async function placeOrder() {
    if (cart.length === 0) return;
    const cleanName = guestName.trim();
    const digitsPhone = guestPhone.replace(/\D/g, '');
    if (cleanName.length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (digitsPhone.length < 10 || digitsPhone.length > 15) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    setPlacing(true);
    setErrorMsg('');
    try {
      localStorage.setItem('fursat_guest_name', cleanName);
      localStorage.setItem('fursat_guest_phone', guestPhone.trim());

      const created = await apiRequest('/public/orders', {
        method: 'POST',
        public: true,
        body: {
          table_code: tableCode,
          customer_name: cleanName,
          customer_phone: guestPhone.trim(),
          notes: orderNotes.trim(),
          items: cart.map((c) => ({
            menu_item_id: c.menu_item_id,
            quantity: c.quantity,
            notes: c.notes
          }))
        }
      });
      setActiveOrder(created);
      sessionStorage.setItem(orderStorageKey, JSON.stringify(created));
      setCart([]);
      setOrderNotes('');
      setCartOpen(false);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setPlacing(false);
    }
  }

  async function fetchTableBill(code = tableCode) {
    setBillLoading(true);
    try {
      const data = await apiRequest(`/public/tables/${code}/bill`, { public: true });
      setBillData(data);
    } catch {
      setBillData(null);
    } finally {
      setBillLoading(false);
    }
  }

  async function callStaff(type) {
    try {
      await apiRequest(`/public/tables/${tableCode}/call`, {
        method: 'POST',
        public: true,
        body: { type }
      });
      if (type === 'bill') {
        setPaidReceipt(null);
        setBillModalOpen(true);
        await fetchTableBill(tableCode);
        setServiceToast('Bill requested! View & pay on your mobile below.');
      } else {
        setServiceToast('Waiter called to your table!');
      }
      setTimeout(() => setServiceToast(''), 4000);
    } catch {
      // ignore
    }
  }

  async function handleMobilePay(method) {
    setPayingBill(true);
    try {
      const res = await apiRequest(`/public/tables/${tableCode}/pay`, {
        method: 'POST',
        public: true,
        body: { payment_method: method }
      });
      setPaidReceipt({
        ...res,
        items: billData?.items || [],
        subtotal: billData?.subtotal || 0,
        tax_amount: billData?.tax_amount || 0,
        paidAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      sessionStorage.removeItem(orderStorageKey);
      if (res.orders?.length) {
        setActiveOrder(res.orders[res.orders.length - 1]);
      }
    } finally {
      setPayingBill(false);
    }
  }

  function handleTableChange(nextCode) {
    setTableCode(nextCode);
    setSearchParams({ table: nextCode });
  }

  const activeStepIndex = activeOrder ? TRACK_STEPS.findIndex((s) => s.key === activeOrder.status) : -1;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#2E2E30] pb-28">
      {/* Off-White / Soft Charcoal / Purple Mobile Header */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#2E2E30] via-[#3A3A3E] to-[#7B1FA2] text-[#FAF9F6] rounded-b-[2.2rem] shadow-xl shadow-[#2E2E30]/15">
        <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-[#8E24AA]/35 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full bg-[#8E24AA]/30 blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-lg mx-auto px-4 pt-5 pb-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#AB47BC] to-[#7B1FA2] text-white flex items-center justify-center shadow-md animate-float-gentle">
                <Coffee className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-white">
                  {settings.cafe_name || 'Fursat Cafe'}
                </h1>
                <p className="text-[11px] text-[#D8D8DC]">Artisanal Coffee &bull; Fresh Brunch &bull; Craft Coolers</p>
              </div>
            </div>

            <Link
              to="/login"
              className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 text-[#FAF9F6] transition"
            >
              Staff Login
            </Link>
          </div>

          <div className="mt-4 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-xl bg-[#8E24AA] text-white font-mono-num text-xs font-extrabold shadow-xs">
                {tableCode}
              </span>
              <select
                value={tableCode}
                onChange={(e) => handleTableChange(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#FAF9F6] focus:outline-none cursor-pointer"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.code} className="text-[#2E2E30]">
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => callStaff('waiter')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FAF9F6] hover:bg-[#FCF5FD] active:scale-95 text-[#2E2E30] text-[11px] font-bold cursor-pointer transition"
              >
                <BellRing className="w-3 h-3 text-[#8E24AA]" /> Waiter
              </button>
              <button
                onClick={() => callStaff('bill')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 active:scale-95 text-white text-[11px] font-bold cursor-pointer transition"
              >
                <Receipt className="w-3 h-3" /> Bill
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 mt-4 space-y-4">
        {serviceToast && (
          <div className="rounded-2xl bg-[#2E2E30] text-[#FCF5FD] px-4 py-2.5 text-xs font-bold flex items-center gap-2 shadow-lg animate-fade-up">
            <Sparkles className="w-4 h-4 text-[#BA68C8] shrink-0" />
            {serviceToast}
          </div>
        )}

        {activeOrder && activeOrder.status !== 'cancelled' && (
          <div className="rounded-3xl bg-white border-2 border-[#8E24AA] p-4 shadow-md animate-fade-up">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8E24AA]">
                  Live Kitchen Status &bull; {activeOrder.table_code}
                </span>
                <h3 className="font-mono-num font-bold text-sm text-[#2E2E30]">
                  {activeOrder.order_number} &bull; {formatMoney(activeOrder.total, currency)}
                </h3>
              </div>
              {activeOrder.status === 'paid' ? (
                <span className="px-2.5 py-1 rounded-full bg-[#2E2E30] text-white text-[11px] font-bold">Paid</span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FCF5FD] text-[#7B1FA2] text-[11px] font-bold animate-pulse">
                  <ChefHat className="w-3.5 h-3.5" />
                  {activeOrder.status.toUpperCase()}
                </span>
              )}
            </div>

            {activeOrder.status !== 'paid' && (
              <>
                <div className="mt-3 grid grid-cols-4 gap-1.5">
                  {TRACK_STEPS.map((st, idx) => {
                    const done = activeStepIndex >= idx;
                    return (
                      <div key={st.key} className="text-center">
                        <div
                          className={`h-1.5 rounded-full mb-1 transition-all duration-500 ${
                            done ? 'bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2]' : 'bg-[#E5E5E7]'
                          }`}
                        />
                        <span className={`text-[10px] font-bold ${done ? 'text-[#8E24AA]' : 'text-[#68686E]'}`}>
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => callStaff('bill')}
                  className="mt-3 w-full py-2 rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#F3E5F5] transition"
                >
                  <Receipt className="w-3.5 h-3.5" /> Call for Bill &amp; Pay on Mobile
                </button>
              </>
            )}
          </div>
        )}

        {/* Chef's Signatures Horizontal Carousel */}
        {!loading && !search.trim() && category === 'All' && bestsellers.length > 0 && (
          <section className="animate-fade-up">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display text-base font-bold text-[#2E2E30] flex items-center gap-1.5">
                <Star className="w-4 h-4 text-[#8E24AA] fill-[#8E24AA]" />
                Chef&apos;s Signatures
              </h2>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#8E24AA]">
                Swipe <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4">
              {bestsellers.map((item) => {
                const qty = getQty(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => openDetail(item)}
                    className="group w-40 shrink-0 rounded-3xl bg-white border border-[#E5E5E7] overflow-hidden shadow-sm hover:shadow-lg hover:border-[#E1BEE7] hover:-translate-y-1 transition-all duration-300 cursor-pointer"
                  >
                    <div className="relative h-28 bg-[#F5F4F6] overflow-hidden">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-bold text-[#68686E]">
                          {item.category}
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#2E2E30]/65 via-transparent to-transparent" />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-[9px] font-extrabold uppercase tracking-wide shadow-xs">
                        Signature
                      </span>
                      <span className="absolute bottom-2 left-2.5 font-mono-num font-extrabold text-xs text-white drop-shadow">
                        {formatMoney(item.price, currency)}
                      </span>
                    </div>

                    <div className="p-2.5">
                      <p className="font-bold text-xs text-[#2E2E30] truncate">{item.name}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[10px] text-[#68686E] flex items-center gap-0.5">
                          <Clock className="w-3 h-3" /> {item.prep_minutes}m
                        </span>
                        {qty === 0 ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateItem(item, 1);
                            }}
                            className="px-2.5 py-1 rounded-xl bg-[#FCF5FD] hover:bg-[#8E24AA] text-[#7B1FA2] hover:text-white text-[10px] font-extrabold transition active:scale-90 cursor-pointer"
                          >
                            + Add
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-xl bg-[#8E24AA] text-white font-mono-num text-[10px] font-bold">
                            {qty} in bag
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Search & Dietary Filters */}
        <div className="sticky top-2 z-20 bg-[#FAF9F6]/95 backdrop-blur-md py-2 -mx-2 px-2 rounded-2xl space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#68686E] absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search espresso, matcha, croissants..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white border border-[#E5E5E7] text-sm shadow-2xs focus:outline-none focus:border-[#8E24AA] transition"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                  category === cat
                    ? 'bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white shadow-sm shadow-[#8E24AA]/25'
                    : 'bg-[#EFEFF1] text-[#48484C] hover:bg-[#E5E5E7]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {[
              { id: 'all', label: 'All Menu' },
              { id: 'veg', label: 'Veg' },
              { id: 'vegan', label: 'Vegan' }
            ].map((d) => (
              <button
                key={d.id}
                onClick={() => setDietaryFilter(d.id)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition active:scale-95 cursor-pointer ${
                  dietaryFilter === d.id
                    ? 'bg-[#FCF5FD] border-[#8E24AA] text-[#7B1FA2]'
                    : 'bg-white border-[#E5E5E7] text-[#68686E]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Rich Photo Menu List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-32 rounded-3xl bg-[#EFEFF1] animate-pulse" />
            ))}
          </div>
        ) : filteredMenu.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#E5E5E7] p-10 text-center text-sm text-[#68686E]">
            No items match your filter. Try clearing search.
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredMenu.map((item, idx) => {
              const qty = getQty(item.id);
              const isFav = favorites.includes(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => openDetail(item)}
                  style={{ animationDelay: `${Math.min(idx * 45, 360)}ms` }}
                  className={`group animate-fade-up rounded-3xl p-3 border transition-all duration-300 flex items-stretch gap-3.5 cursor-pointer ${
                    item.available
                      ? 'bg-white border-[#E5E5E7] shadow-xs hover:shadow-lg hover:border-[#E1BEE7] active:scale-[0.99]'
                      : 'bg-[#F5F4F6] border-[#D8D8DC] opacity-65 grayscale-[50%]'
                  }`}
                >
                  <div className="relative w-28 h-28 shrink-0 rounded-2xl overflow-hidden bg-[#F5F4F6]">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold text-[#68686E]">
                        {item.category}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => toggleFavorite(item.id, e)}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 backdrop-blur-xs flex items-center justify-center shadow-xs active:scale-90 transition cursor-pointer"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 transition ${
                          isFav ? 'text-[#8E24AA] fill-[#8E24AA] scale-110' : 'text-[#48484C]'
                        }`}
                      />
                    </button>

                    {item.is_bestseller === 1 && (
                      <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#2E2E30]/90 text-[#FAF9F6] text-[9px] font-extrabold shadow-xs">
                        <Flame className="w-2.5 h-2.5 text-[#BA68C8]" /> Popular
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-xs border ${
                            item.dietary === 'non-veg' ? 'border-[#8E24AA]' : 'border-[#8E24AA]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.dietary === 'non-veg' ? 'bg-[#8E24AA]' : 'bg-[#8E24AA]'
                            }`}
                          />
                        </span>
                        <span className="text-[10px] font-bold uppercase text-[#68686E]">{item.dietary}</span>
                        <span className="text-[#E1BEE7]">&bull;</span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#68686E]">
                          <Clock className="w-3 h-3" /> {item.prep_minutes}m
                        </span>
                      </div>

                      <h3 className="font-bold text-sm text-[#2E2E30] mt-1 leading-snug group-hover:text-[#8E24AA] transition">
                        {item.name}
                      </h3>
                      <p className="text-[11px] text-[#68686E] mt-0.5 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="font-mono-num font-extrabold text-sm text-[#2E2E30]">
                        {formatMoney(item.price, currency)}
                      </span>

                      <div onClick={(e) => e.stopPropagation()}>
                        {!item.available ? (
                          <span className="px-2.5 py-1 rounded-xl bg-[#EFEFF1] text-[#68686E] text-[10px] font-bold">
                            Sold Out
                          </span>
                        ) : qty === 0 ? (
                          <button
                            onClick={() => updateItem(item, 1)}
                            className="px-3.5 py-1.5 rounded-xl bg-[#FCF5FD] hover:bg-[#8E24AA] text-[#7B1FA2] hover:text-white border border-[#E1BEE7] text-xs font-extrabold cursor-pointer active:scale-90 transition"
                          >
                            + Add
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2 bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white rounded-xl px-2 py-1 shadow-sm animate-cart-pop">
                            <button
                              onClick={() => updateItem(item, -1)}
                              className="p-0.5 active:scale-75 transition cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono-num text-xs font-bold w-4 text-center">{qty}</span>
                            <button
                              onClick={() => updateItem(item, 1)}
                              className="p-0.5 active:scale-75 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {addedToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[#2E2E30] text-[#FCF5FD] text-xs font-bold shadow-xl animate-fade-up pointer-events-none inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-[#BA68C8]" /> {addedToast}
        </div>
      )}

      {cartCount > 0 && (
        <div className="fixed bottom-4 left-0 right-0 z-30 px-4">
          <div className="max-w-lg mx-auto">
            <button
              key={cartPulseKey}
              onClick={() => setCartOpen(true)}
              className="w-full rounded-2xl bg-gradient-to-r from-[#2E2E30] via-[#6A1B9A] to-[#7B1FA2] text-[#FAF9F6] p-3.5 shadow-xl shadow-[#8E24AA]/30 flex items-center justify-between cursor-pointer active:scale-[0.98] transition animate-cart-pop"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FAF9F6] text-[#8E24AA] flex items-center justify-center font-mono-num font-extrabold text-sm animate-pulse-purple">
                  {cartCount}
                </div>
                <div className="text-left">
                  <p className="text-[11px] text-[#E1BEE7] font-semibold">Table {tableCode} &bull; Fursat Cafe</p>
                  <p className="font-mono-num font-extrabold text-base text-white">{formatMoney(total, currency)}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold bg-white/15 px-3.5 py-2 rounded-xl">
                <ShoppingBag className="w-4 h-4" /> Review &amp; Order
              </span>
            </button>
          </div>
        </div>
      )}

      {detailItem && (
        <div
          className="fixed inset-0 z-50 bg-[#2E2E30]/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setDetailItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-[2rem] sm:rounded-3xl bg-[#FAF9F6] overflow-hidden shadow-2xl animate-fade-up"
          >
            <div className="relative h-56 bg-[#EFEFF1]">
              {detailItem.image_url && (
                <img src={detailItem.image_url} alt={detailItem.name} className="w-full h-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#2E2E30]/75 via-transparent to-black/20" />
              <button
                onClick={() => setDetailItem(null)}
                className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-white/95 text-[#2E2E30] flex items-center justify-center shadow-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3.5 left-4 right-4 text-white">
                <span className="px-2.5 py-0.5 rounded-full bg-[#8E24AA] text-white text-[10px] font-extrabold uppercase">
                  {detailItem.category}
                </span>
                <h2 className="font-display text-2xl font-bold mt-1 drop-shadow">{detailItem.name}</h2>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-xl font-extrabold text-[#8E24AA]">
                  {formatMoney(detailItem.price, currency)}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFEFF1] text-[#48484C] text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" /> Prep ~{detailItem.prep_minutes} mins
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#48484C] leading-relaxed">{detailItem.description}</p>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#68686E] mb-2">Quick Preferences</p>
                <div className="flex flex-wrap gap-1.5">
                  {(QUICK_CUSTOMIZATIONS[detailItem.category] || ['Less Sugar', 'Extra Spicy', 'Serve Warm']).map(
                    (tag) => {
                      const active = detailNotes.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => appendQuickTag(tag)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-[#8E24AA] border-[#8E24AA] text-white'
                              : 'bg-white border-[#E5E5E7] text-[#48484C]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <input
                type="text"
                value={detailNotes}
                onChange={(e) => setDetailNotes(e.target.value)}
                placeholder="Add custom kitchen note (optional)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5E5E7] text-xs"
              />

              <div className="flex items-center gap-3 pt-1">
                <div className="inline-flex items-center gap-3 bg-[#EFEFF1] rounded-2xl px-3 py-2.5">
                  <button
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    className="w-6 h-6 rounded-lg bg-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-num text-sm font-bold w-5 text-center">{detailQty}</span>
                  <button
                    onClick={() => setDetailQty((q) => q + 1)}
                    className="w-6 h-6 rounded-lg bg-[#8E24AA] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  disabled={!detailItem.available}
                  onClick={() => {
                    updateItem(detailItem, detailQty, detailNotes.trim());
                    setDetailItem(null);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] disabled:opacity-50 text-white font-extrabold text-sm shadow-md cursor-pointer active:scale-98 transition"
                >
                  {detailItem.available
                    ? `Add to Order - ${formatMoney(detailItem.price * detailQty, currency)}`
                    : 'Currently Sold Out'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-[#2E2E30]/60 backdrop-blur-xs flex items-end sm:items-center justify-center">
          <div className="w-full max-w-lg rounded-t-[2rem] sm:rounded-3xl bg-[#FAF9F6] border-t-2 sm:border-2 border-[#E5E5E7] p-5 max-h-[88vh] flex flex-col animate-fade-up">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E7]">
              <div>
                <h2 className="font-display text-xl font-bold text-[#2E2E30]">Your Table Order ({tableCode})</h2>
                <p className="text-xs text-[#68686E]">Goes straight to our Kitchen KDS</p>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="w-9 h-9 rounded-full bg-[#EFEFF1] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
              {cart.map((c) => (
                <div key={c.menu_item_id} className="rounded-2xl bg-white border border-[#E5E5E7] p-3 flex gap-3">
                  {c.image_url && (
                    <img
                      src={c.image_url}
                      alt={c.name}
                      className="w-14 h-14 rounded-xl object-cover shrink-0 bg-[#F5F4F6]"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#2E2E30] truncate">{c.name}</span>
                      <span className="font-mono-num font-bold text-sm text-[#8E24AA]">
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
                        placeholder="Add note (less ice, oat milk...)"
                        className="flex-1 text-xs px-2.5 py-1.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7]"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateItem({ id: c.menu_item_id, available: true }, -1)}
                          className="w-7 h-7 rounded-xl bg-[#EFEFF1] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-num text-xs font-bold w-4 text-center">{c.quantity}</span>
                        <button
                          onClick={() => updateItem({ id: c.menu_item_id, available: true }, 1)}
                          className="w-7 h-7 rounded-xl bg-[#FCF5FD] text-[#7B1FA2] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <div className="grid grid-cols-1 gap-2.5 pt-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#2E2E30] mb-1">
                    Customer Name <span className="text-[#8E24AA]">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#68686E] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="Enter your full name"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-white border border-[#E5E5E7] focus:outline-none focus:border-[#8E24AA] text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#2E2E30] mb-1">
                    Mobile Number <span className="text-[#8E24AA]">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-[#68686E] absolute left-3.5 top-3" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={15}
                      value={guestPhone}
                      onChange={(e) => {
                        setGuestPhone(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="10-digit mobile number (e.g. 9876543210)"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-white border border-[#E5E5E7] focus:outline-none focus:border-[#8E24AA] text-xs font-mono-num"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Any special allergy or serving note? (optional)"
                  className="px-3.5 py-2.5 rounded-xl bg-white border border-[#E5E5E7] text-xs"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="mb-2 rounded-xl bg-[#FCF5FD] text-[#7B1FA2] text-xs font-bold p-2.5">{errorMsg}</div>
            )}

            <div className="border-t border-[#E5E5E7] pt-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatMoney(subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST ({taxRate}%)</span>
                <span className="font-mono-num">{formatMoney(taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#2E2E30] pt-1">
                <span>Total Payable</span>
                <span className="font-mono-num text-[#8E24AA]">{formatMoney(total, currency)}</span>
              </div>
            </div>

            <button
              disabled={placing}
              onClick={placeOrder}
              className="mt-4 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white font-extrabold text-sm shadow-md inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              {placing ? 'Sending Order...' : `Confirm & Send to Kitchen (${formatMoney(total, currency)})`}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bill & Self-Payment Modal */}
      {billModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#2E2E30]/65 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setBillModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-[2rem] sm:rounded-3xl bg-[#FAF9F6] border-t-2 sm:border-2 border-[#E5E5E7] p-5 max-h-[90vh] flex flex-col animate-fade-up"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E7]">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#8E24AA]">
                  {billData?.cafe_name || 'Fursat Cafe'} &bull; Table {tableCode}
                </p>
                <h2 className="font-display text-xl font-bold text-[#2E2E30]">
                  {paidReceipt ? 'Payment Successful' : 'Your Table Bill & Payment'}
                </h2>
              </div>
              <button
                onClick={() => setBillModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#EFEFF1] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {paidReceipt ? (
                <div className="rounded-3xl bg-white border-2 border-[#8E24AA] p-5 text-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-[#F3E5F5] text-[#8E24AA] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#2E2E30]">Thank you! Bill Paid</h3>
                    <p className="text-xs text-[#68686E] mt-0.5">
                      Paid via {paidReceipt.payment_method.toUpperCase()} at {paidReceipt.paidAt}
                    </p>
                  </div>
                  <p className="font-mono-num text-2xl font-extrabold text-[#8E24AA]">
                    {formatMoney(paidReceipt.total_paid, currency)}
                  </p>
                  <div className="text-left border-t border-dashed border-[#D8D8DC] pt-3 space-y-1.5 text-xs">
                    {paidReceipt.items?.map((it, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>
                          {it.quantity}&times; {it.item_name}
                        </span>
                        <span className="font-mono-num font-semibold">
                          {formatMoney(it.unit_price * it.quantity, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => setBillModalOpen(false)}
                    className="w-full py-3 rounded-2xl bg-[#2E2E30] text-white text-xs font-bold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              ) : billLoading ? (
                <div className="py-14 text-center text-xs font-semibold text-[#68686E]">Loading your bill...</div>
              ) : !billData || billData.items?.length === 0 ? (
                <div className="rounded-3xl bg-white border border-[#E5E5E7] p-8 text-center space-y-2">
                  <Receipt className="w-8 h-8 text-[#8E24AA] mx-auto" />
                  <p className="font-bold text-sm text-[#2E2E30]">No Unpaid Orders on {tableCode}</p>
                  <p className="text-xs text-[#68686E]">
                    Staff has been notified. Add items from the menu to place an order first.
                  </p>
                </div>
              ) : (
                <>
                  {/* Customer & Order Meta */}
                  <div className="rounded-2xl bg-white border border-[#E5E5E7] p-3.5 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#68686E]">Guest</span>
                      <span className="font-bold text-[#2E2E30]">
                        {billData.orders[0]?.customer_name}
                        {billData.orders[0]?.customer_phone ? ` (${billData.orders[0].customer_phone})` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#68686E]">Orders</span>
                      <span className="font-mono-num font-bold text-[#8E24AA]">
                        {billData.orders.map((o) => o.order_number).join(', ')}
                      </span>
                    </div>
                  </div>

                  {/* Itemized Bill */}
                  <div className="rounded-2xl bg-white border border-[#E5E5E7] p-4 space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#68686E]">Itemized Bill</p>
                    <div className="divide-y divide-[#F5F4F6] text-xs">
                      {billData.items.map((it) => (
                        <div key={it.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono-num font-bold text-[#8E24AA] mr-1.5">{it.quantity}&times;</span>
                            <span className="font-semibold text-[#2E2E30]">{it.item_name}</span>
                          </div>
                          <span className="font-mono-num font-bold text-[#2E2E30]">
                            {formatMoney(it.unit_price * it.quantity, currency)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-dashed border-[#D8D8DC] pt-3 space-y-1 text-xs">
                      <div className="flex justify-between text-[#48484C]">
                        <span>Subtotal</span>
                        <span className="font-mono-num">{formatMoney(billData.subtotal, currency)}</span>
                      </div>
                      {billData.discount_amount > 0 && (
                        <div className="flex justify-between text-[#8E24AA] font-semibold">
                          <span>Discount</span>
                          <span className="font-mono-num">-{formatMoney(billData.discount_amount, currency)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#48484C]">
                        <span>GST ({billData.tax_rate}%)</span>
                        <span className="font-mono-num">{formatMoney(billData.tax_amount, currency)}</span>
                      </div>
                      <div className="flex justify-between text-base font-extrabold text-[#2E2E30] pt-1">
                        <span>Total Payable</span>
                        <span className="font-mono-num text-[#8E24AA]">{formatMoney(billData.total, currency)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Payment Options on Mobile */}
                  <div className="rounded-2xl bg-white border border-[#E5E5E7] p-4 space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#68686E]">
                      Choose Payment Option
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'upi', label: 'UPI / QR', icon: Smartphone },
                        { id: 'card', label: 'Card / Online', icon: CreditCard },
                        { id: 'cash', label: 'Cash at Table', icon: Banknote }
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const active = mobilePayMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setMobilePayMethod(opt.id)}
                            className={`py-2.5 px-2 rounded-xl border-2 flex flex-col items-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                              active
                                ? 'border-[#8E24AA] bg-[#FCF5FD] text-[#7B1FA2]'
                                : 'border-[#E5E5E7] bg-[#FAF9F6] text-[#48484C]'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {mobilePayMethod === 'upi' && (
                      <div className="rounded-2xl bg-[#FCF5FD] border border-[#E1BEE7] p-4 text-center space-y-3">
                        {billData.upi_qr_data_url && (
                          <img
                            src={billData.upi_qr_data_url}
                            alt="UPI Payment QR"
                            className="w-40 h-40 mx-auto rounded-2xl border border-[#E1BEE7] bg-white p-1"
                          />
                        )}
                        <p className="text-xs text-[#48484C]">
                          UPI ID: <span className="font-mono-num font-bold text-[#7B1FA2]">{billData.upi_id}</span>
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <a
                            href={billData.upi_uri}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-[#2E2E30] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Open UPI App
                          </a>
                          <button
                            type="button"
                            disabled={payingBill}
                            onClick={() => handleMobilePay('upi')}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-extrabold cursor-pointer"
                          >
                            {payingBill ? 'Confirming...' : 'I Have Paid via UPI'}
                          </button>
                        </div>
                      </div>
                    )}

                    {mobilePayMethod === 'card' && (
                      <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E5E7] p-4 text-center space-y-3">
                        <p className="text-xs text-[#48484C]">
                          Pay securely using your Debit/Credit Card or Digital Wallet for{' '}
                          <span className="font-mono-num font-bold text-[#8E24AA]">
                            {formatMoney(billData.total, currency)}
                          </span>
                          .
                        </p>
                        <button
                          type="button"
                          disabled={payingBill}
                          onClick={() => handleMobilePay('card')}
                          className="w-full py-3 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-extrabold cursor-pointer"
                        >
                          {payingBill ? 'Processing...' : `Pay ${formatMoney(billData.total, currency)} via Card`}
                        </button>
                      </div>
                    )}

                    {mobilePayMethod === 'cash' && (
                      <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E5E7] p-4 text-center space-y-2.5">
                        <p className="text-xs text-[#48484C]">
                          Our staff &amp; cashier have received your bill request for{' '}
                          <span className="font-mono-num font-bold text-[#2E2E30]">
                            {formatMoney(billData.total, currency)}
                          </span>
                          . Please pay cash at your table or the counter.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setBillModalOpen(false);
                            setServiceToast('Cashier notified — pay cash at your table or counter.');
                            setTimeout(() => setServiceToast(''), 4000);
                          }}
                          className="w-full py-2.5 rounded-xl bg-[#2E2E30] text-white text-xs font-bold cursor-pointer"
                        >
                          Okay, Paying Cash to Staff
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
