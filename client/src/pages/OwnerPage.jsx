import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Settings,
  Trash2,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wifi,
  X
} from 'lucide-react';
import PortalShell from '../components/PortalShell';
import { apiRequest, formatMoney } from '../lib/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { useTabParam } from '../hooks/useTabParam';

export default function OwnerPage() {
  const [activeTab, setActiveTab] = useTabParam('overview', [
    'overview',
    'orders',
    'qr',
    'menu',
    'inventory',
    'team',
    'settings'
  ]);
  const [analytics, setAnalytics] = useState(null);
  const [orders, setOrders] = useState([]);
  const [menu, setMenu] = useState([]);
  const [tables, setTables] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState({});
  const [networkInfo, setNetworkInfo] = useState(null);

  const [orderFilter, setOrderFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [qrBaseUrl, setQrBaseUrl] = useState('');
  const [qrCards, setQrCards] = useState({});

  const [showMenuForm, setShowMenuForm] = useState(false);
  const [menuForm, setMenuForm] = useState({
    name: '',
    category: 'Espresso & Coffee',
    description: '',
    price: '',
    prep_minutes: '5',
    dietary: 'veg',
    emoji: '',
    image_url: '',
    is_bestseller: false
  });

  const [invForm, setInvForm] = useState({
    name: '',
    category: 'Pantry',
    unit: 'kg',
    quantity: '10',
    reorder_level: '5',
    cost_per_unit: '100',
    supplier: ''
  });

  const [tableForm, setTableForm] = useState({ code: '', name: '', seats: '4', zone: 'Main Hall' });
  const [userForm, setUserForm] = useState({ name: '', username: '', role: 'staff', pin: '', password: '' });
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    const [ana, ords, mnu, tbls, inv, usrs, cfg, net] = await Promise.all([
      apiRequest('/analytics/summary'),
      apiRequest('/orders'),
      apiRequest('/menu'),
      apiRequest('/tables'),
      apiRequest('/inventory'),
      apiRequest('/users'),
      apiRequest('/settings'),
      apiRequest('/network-info', { public: true })
    ]);
    setAnalytics(ana);
    setOrders(ords);
    setMenu(mnu);
    setTables(tbls);
    setInventory(inv);
    setUsers(usrs);
    setSettings(cfg);
    setNetworkInfo(net);
    const activePort = window.location.port || net.clientPort || '4000';
    const defaultLan = net.primaryIp ? `http://${net.primaryIp}:${activePort}` : net.suggestedLanOrigin;
    setQrBaseUrl((prev) => prev || cfg.qr_base_url || defaultLan || window.location.origin);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeEvents({
    'order:created': () => loadAll(),
    'order:updated': () => loadAll(),
    'table:updated': () => loadAll(),
    'menu:updated': () => loadAll()
  });

  const generateAllQRs = useCallback(
    async (base) => {
      if (!tables.length || !base) return;
      const entries = await Promise.all(
        tables.map(async (t) => {
          const qr = await apiRequest(`/qr/${t.code}?base=${encodeURIComponent(base)}`);
          return [t.code, qr];
        })
      );
      setQrCards(Object.fromEntries(entries));
    },
    [tables]
  );

  useEffect(() => {
    if (activeTab === 'qr' && qrBaseUrl && tables.length > 0) {
      generateAllQRs(qrBaseUrl);
    }
  }, [activeTab, qrBaseUrl, tables, generateAllQRs]);

  const currency = settings.currency_symbol || '\u20B9';

  const orderStats = useMemo(() => {
    const paid = orders.filter((o) => o.payment_status === 'paid');
    const unpaid = orders.filter((o) => o.payment_status === 'unpaid' && o.status !== 'cancelled');
    return {
      paidTotal: paid.reduce((s, o) => s + o.total, 0),
      paidCount: paid.length,
      unpaidTotal: unpaid.reduce((s, o) => s + o.total, 0),
      unpaidCount: unpaid.length,
      upiTotal: paid.filter((o) => o.payment_method === 'upi').reduce((s, o) => s + o.total, 0),
      upiCount: paid.filter((o) => o.payment_method === 'upi').length,
      cashTotal: paid.filter((o) => o.payment_method === 'cash').reduce((s, o) => s + o.total, 0),
      cardTotal: paid.filter((o) => o.payment_method === 'card').reduce((s, o) => s + o.total, 0)
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter === 'paid' && o.payment_status !== 'paid') return false;
      if (orderFilter === 'unpaid' && (o.payment_status !== 'unpaid' || o.status === 'cancelled')) return false;
      if (orderFilter === 'cancelled' && o.status !== 'cancelled') return false;
      if (paymentFilter !== 'all' && o.payment_method !== paymentFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        const hit =
          o.order_number?.toLowerCase().includes(q) ||
          o.customer_name?.toLowerCase().includes(q) ||
          o.customer_phone?.toLowerCase().includes(q) ||
          o.table_code?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, orderFilter, paymentFilter, orderSearch]);

  async function handleCreateMenu(e) {
    e.preventDefault();
    await apiRequest('/menu', {
      method: 'POST',
      body: {
        ...menuForm,
        price: Number(menuForm.price),
        prep_minutes: Number(menuForm.prep_minutes)
      }
    });
    setShowMenuForm(false);
    setMenuForm({
      name: '',
      category: 'Espresso & Coffee',
      description: '',
      price: '',
      prep_minutes: '5',
      dietary: 'veg',
      emoji: '',
      image_url: '',
      is_bestseller: false
    });
    await loadAll();
  }

  async function toggleMenuStock(item) {
    await apiRequest(`/menu/${item.id}/availability`, {
      method: 'PATCH',
      body: { available: !item.available }
    });
    await loadAll();
  }

  async function deleteMenuItem(id) {
    await apiRequest(`/menu/${id}`, { method: 'DELETE' });
    await loadAll();
  }

  async function adjustInventory(id, delta) {
    await apiRequest(`/inventory/${id}`, {
      method: 'PATCH',
      body: { delta }
    });
    await loadAll();
  }

  async function handleAddInventory(e) {
    e.preventDefault();
    await apiRequest('/inventory', { method: 'POST', body: invForm });
    setInvForm({ name: '', category: 'Pantry', unit: 'kg', quantity: '10', reorder_level: '5', cost_per_unit: '100', supplier: '' });
    await loadAll();
  }

  async function handleAddTable(e) {
    e.preventDefault();
    await apiRequest('/tables', { method: 'POST', body: tableForm });
    setTableForm({ code: '', name: '', seats: '4', zone: 'Main Hall' });
    await loadAll();
  }

  async function handleAddUser(e) {
    e.preventDefault();
    await apiRequest('/users', { method: 'POST', body: userForm });
    setUserForm({ name: '', username: '', role: 'staff', pin: '', password: '' });
    setNotice('Staff account created successfully.');
    await loadAll();
  }

  async function toggleUserActive(u) {
    await apiRequest(`/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } });
    await loadAll();
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    await apiRequest('/settings', { method: 'PUT', body: settings });
    setNotice('Cafe settings saved!');
    await loadAll();
  }

  const tabs = [
    { id: 'overview', label: 'Owner Analytics', icon: BarChart3 },
    { id: 'orders', label: 'Orders & Payments', icon: Receipt, badge: orders.length },
    { id: 'qr', label: 'QR Code Studio', icon: QrCode },
    { id: 'menu', label: 'Menu Builder', icon: UtensilsCrossed },
    { id: 'inventory', label: 'Inventory', icon: Boxes, badge: analytics?.lowStock?.length || 0 },
    { id: 'team', label: '4-Role Team', icon: Users },
    { id: 'settings', label: 'Cafe Settings', icon: Settings }
  ];

  return (
    <PortalShell tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab}>
      {notice && (
        <div className="mb-4 rounded-2xl bg-[#FCF5FD] border border-[#E1BEE7] px-4 py-2.5 text-xs font-bold text-[#7B1FA2] flex justify-between items-center no-print">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTab === 'overview' && analytics && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Gross Revenue" value={formatMoney(analytics.totalRevenue, currency)} sub={`${analytics.paidCount} settled bills`} tone="primary" />
            <KpiCard title="Live Kitchen Queue" value={String(analytics.activeCount)} sub="Pending / Preparing / Ready" tone="purple" />
            <KpiCard title="Average Ticket" value={formatMoney(analytics.avgTicket, currency)} sub={`Tax collected: ${formatMoney(analytics.totalTax, currency)}`} tone="light" />
            <KpiCard
              title="Order Channels"
              value={`${analytics.sourceSplit.qr} QR / ${analytics.sourceSplit.pos} POS`}
              sub="Mobile Self-Order vs Staff"
              tone="charcoal"
            />
          </div>

          {analytics.lowStock.length > 0 && (
            <div className="rounded-2xl bg-[#F3E5F5] border border-[#E1BEE7] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-[#7B1FA2]" />
                <div>
                  <p className="text-sm font-bold text-[#6A1B9A]">Low Stock Alert ({analytics.lowStock.length} items)</p>
                  <p className="text-xs text-[#48484C]">
                    {analytics.lowStock.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(' | ')}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('inventory')}
                className="px-3.5 py-2 rounded-xl bg-[#8E24AA] text-white text-xs font-bold cursor-pointer"
              >
                Restock Now
              </button>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E5E5E7] p-5">
              <h3 className="font-display text-lg font-bold text-[#2E2E30] mb-4">Top Selling Menu Items</h3>
              <div className="space-y-3">
                {analytics.topItems.map((item, idx) => {
                  const maxRev = Math.max(...analytics.topItems.map((x) => x.revenue), 1);
                  const pct = Math.round((item.revenue / maxRev) * 100);
                  return (
                    <div key={item.item_name}>
                      <div className="flex justify-between text-xs font-semibold mb-1">
                        <span>
                          #{idx + 1} {item.item_name}{' '}
                          <span className="text-[#68686E]">({item.qty} sold)</span>
                        </span>
                        <span className="font-mono-num font-bold text-[#8E24AA]">
                          {formatMoney(item.revenue, currency)}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#EFEFF1] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5">
                <h3 className="font-display text-lg font-bold text-[#2E2E30] mb-3">Payment Mix</h3>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-2xl bg-[#FCF5FD] border border-[#E1BEE7] p-3">
                    <p className="text-[11px] font-bold text-[#7B1FA2]">UPI / QR</p>
                    <p className="font-mono-num font-extrabold text-sm mt-1">
                      {formatMoney(analytics.paymentSplit.upi, currency)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E5E7] p-3">
                    <p className="text-[11px] font-bold text-[#48484C]">CASH</p>
                    <p className="font-mono-num font-extrabold text-sm mt-1">
                      {formatMoney(analytics.paymentSplit.cash, currency)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F3E5F5] border border-[#E1BEE7] p-3">
                    <p className="text-[11px] font-bold text-[#7B1FA2]">CARD</p>
                    <p className="font-mono-num font-extrabold text-sm mt-1">
                      {formatMoney(analytics.paymentSplit.card, currency)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5">
                <h3 className="font-display text-lg font-bold text-[#2E2E30] mb-3">Category Performance</h3>
                <div className="space-y-2">
                  {analytics.categorySales.map((c) => (
                    <div key={c.category} className="flex items-center justify-between text-xs py-1.5 border-b border-[#E5E5E7] last:border-0">
                      <span className="font-semibold text-[#2E2E30]">{c.category}</span>
                      <span className="font-mono-num font-bold text-[#8E24AA]">
                        {formatMoney(c.revenue, currency)} ({c.qty})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Recent Past Orders & Payment Info Preview */}
          <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#2E2E30]">Recent Orders &amp; Payments</h3>
                <p className="text-xs text-[#68686E]">Latest settled bills and live table orders</p>
              </div>
              <button
                onClick={() => setActiveTab('orders')}
                className="px-3.5 py-2 rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-xs font-bold hover:bg-[#F3E5F5] cursor-pointer"
              >
                View All Orders ({orders.length})
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F4F6] text-[11px] uppercase text-[#48484C]">
                  <tr>
                    <th className="px-3 py-2.5">Order</th>
                    <th className="px-3 py-2.5">Table</th>
                    <th className="px-3 py-2.5">Customer &amp; Mobile</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Payment</th>
                    <th className="px-3 py-2.5">Total</th>
                    <th className="px-3 py-2.5">Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E7]">
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-3 py-2.5 font-mono-num font-bold text-[#2E2E30]">{o.order_number}</td>
                      <td className="px-3 py-2.5 font-semibold">{o.table_code}</td>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold text-[#2E2E30]">{o.customer_name}</span>
                        {o.customer_phone && (
                          <span className="block font-mono-num text-[11px] text-[#68686E]">{o.customer_phone}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <OrderStatusPill status={o.status} />
                      </td>
                      <td className="px-3 py-2.5">
                        <PaymentBadge order={o} />
                      </td>
                      <td className="px-3 py-2.5 font-mono-num font-bold text-[#8E24AA]">
                        {formatMoney(o.total, currency)}
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          onClick={() => setSelectedReceipt(o)}
                          className="px-2.5 py-1 rounded-lg bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] font-bold cursor-pointer"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 no-print">
            <KpiCard
              title="Paid Orders Revenue"
              value={formatMoney(orderStats.paidTotal, currency)}
              sub={`${orderStats.paidCount} completed payments`}
              tone="primary"
            />
            <KpiCard
              title="Pending / Unpaid"
              value={formatMoney(orderStats.unpaidTotal, currency)}
              sub={`${orderStats.unpaidCount} open bills`}
              tone="purple"
            />
            <KpiCard
              title="UPI / QR Payments"
              value={formatMoney(orderStats.upiTotal, currency)}
              sub={`${orderStats.upiCount} UPI transactions`}
              tone="light"
            />
            <KpiCard
              title="Cash &amp; Card"
              value={`${formatMoney(orderStats.cashTotal, currency)} / ${formatMoney(orderStats.cardTotal, currency)}`}
              sub="Cash drawer / Card terminal"
              tone="charcoal"
            />
          </div>

          <div className="rounded-3xl bg-white border border-[#E5E5E7] p-4 sm:p-5 space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: `All (${orders.length})` },
                  { id: 'paid', label: `Paid / Past (${orderStats.paidCount})` },
                  { id: 'unpaid', label: `Active / Unpaid (${orderStats.unpaidCount})` },
                  { id: 'cancelled', label: 'Cancelled' }
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setOrderFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                      orderFilter === f.id
                        ? 'bg-[#8E24AA] text-white'
                        : 'bg-[#F5F4F6] text-[#48484C] hover:bg-[#EFEFF1]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-bold"
                >
                  <option value="all">All Payment Methods</option>
                  <option value="upi">UPI / QR</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#68686E] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Order #, name, phone, table..."
                    className="pl-8 pr-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs w-52"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E5E7]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F5F4F6] text-[11px] uppercase text-[#48484C]">
                  <tr>
                    <th className="px-4 py-3">Order &amp; Source</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Customer &amp; Mobile</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Order Status</th>
                    <th className="px-4 py-3">Payment Info</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E7] bg-white">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-xs text-[#68686E]">
                        No orders match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#FAF9F6]">
                        <td className="px-4 py-3">
                          <span className="font-mono-num font-bold text-[#2E2E30] block">{o.order_number}</span>
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md bg-[#EFEFF1] text-[#48484C]">
                            {o.source === 'qr' ? 'QR Mobile' : 'Staff POS'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold">{o.table_code}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-[#2E2E30] block">{o.customer_name}</span>
                          <span className="font-mono-num text-[11px] text-[#68686E]">
                            {o.customer_phone || 'No mobile'}
                          </span>
                        </td>
                        <td className="px-4 py-3 max-w-[220px]">
                          <p className="text-xs text-[#48484C] line-clamp-2">
                            {o.items?.map((it) => `${it.quantity}x ${it.item_name}`).join(', ')}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusPill status={o.status} />
                        </td>
                        <td className="px-4 py-3">
                          <PaymentBadge order={o} />
                          {o.discount_amount > 0 && (
                            <span className="block text-[10px] text-[#7B1FA2] mt-0.5">
                              Disc: -{formatMoney(o.discount_amount, currency)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono-num font-bold text-[#8E24AA]">
                          {formatMoney(o.total, currency)}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[#68686E] whitespace-nowrap">
                          {o.paid_at || o.created_at}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setSelectedReceipt(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-xs font-bold hover:bg-[#F3E5F5] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" /> Bill
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'qr' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5 no-print">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#2E2E30]">Mobile QR Code Studio</h2>
                <p className="text-xs text-[#68686E] mt-0.5">
                  Customers scan a table QR code with their phone camera to open the Fursat Cafe mobile menu and send
                  orders directly to your Kitchen.
                </p>
              </div>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2E2E30] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print All Table QR Cards
              </button>
            </div>

            <div className="mt-4 grid md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6">
                <label className="block text-xs font-bold text-[#48484C] mb-1">
                  Mobile Scan Base URL (use your Wi-Fi LAN IP so phones on the same Wi-Fi can open it)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qrBaseUrl}
                    onChange={(e) => setQrBaseUrl(e.target.value)}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] font-mono-num text-xs"
                  />
                  <button
                    onClick={async () => {
                      await apiRequest('/settings', { method: 'PUT', body: { qr_base_url: qrBaseUrl } });
                      await generateAllQRs(qrBaseUrl);
                      setNotice(`QR Base URL saved & refreshed: ${qrBaseUrl}`);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#8E24AA] text-white text-xs font-bold cursor-pointer"
                  >
                    Save &amp; Refresh
                  </button>
                </div>
              </div>
              {networkInfo?.ips?.length > 0 && (
                <div className="md:col-span-6 rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] px-3.5 py-2 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 text-[#7B1FA2] font-semibold">
                    <Wifi className="w-4 h-4 shrink-0" />
                    <span>Tap your Wi-Fi IP to encode in QR codes:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {networkInfo.ips
                      .filter((ip) => !ip.virtual)
                      .concat(networkInfo.ips.filter((ip) => ip.virtual))
                      .slice(0, 4)
                      .map((ip) => {
                        const port = window.location.port || networkInfo.clientPort || '4000';
                        const candidate = `http://${ip.address}:${port}`;
                        const active = qrBaseUrl === candidate;
                        return (
                          <button
                            key={ip.address}
                            type="button"
                            onClick={async () => {
                              setQrBaseUrl(candidate);
                              await apiRequest('/settings', { method: 'PUT', body: { qr_base_url: candidate } });
                              await generateAllQRs(candidate);
                              setNotice(`QR Base URL updated to ${ip.interface}: ${candidate}`);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-mono-num text-[11px] font-bold cursor-pointer transition ${
                              active
                                ? 'bg-[#2E2E30] text-white'
                                : ip.virtual
                                ? 'bg-white/70 text-[#68686E] border border-[#E5E5E7]'
                                : 'bg-[#8E24AA] text-white'
                            }`}
                          >
                            {ip.interface}: {ip.address}:{port}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleAddTable} className="mt-4 pt-4 border-t border-[#E5E5E7] grid sm:grid-cols-5 gap-2.5">
              <input
                type="text"
                placeholder="Code (e.g. T7)"
                value={tableForm.code}
                onChange={(e) => setTableForm({ ...tableForm, code: e.target.value })}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="text"
                placeholder="Name (e.g. Table 7)"
                value={tableForm.name}
                onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="text"
                placeholder="Zone (e.g. Patio)"
                value={tableForm.zone}
                onChange={(e) => setTableForm({ ...tableForm, zone: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="number"
                placeholder="Seats"
                value={tableForm.seats}
                onChange={(e) => setTableForm({ ...tableForm, seats: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <button
                type="submit"
                className="py-2 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Table
              </button>
            </form>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {tables.map((t) => {
              const qr = qrCards[t.code];
              return (
                <div
                  key={t.id}
                  className="rounded-3xl bg-white border-2 border-[#E5E5E7] p-5 text-center shadow-xs flex flex-col justify-between break-inside-avoid"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#8E24AA] text-white text-xs font-bold">
                        {t.code}
                      </span>
                      <span className="text-[11px] font-semibold text-[#68686E]">{t.zone}</span>
                    </div>
                    <h4 className="font-display font-bold text-base text-[#2E2E30] mt-2">{t.name}</h4>
                    <p className="text-[11px] text-[#8E24AA] font-bold">Scan to View Menu &amp; Order</p>

                    {qr?.dataUrl ? (
                      <>
                        <img
                          src={qr.dataUrl}
                          alt={`QR for ${t.code}`}
                          className="w-44 h-44 mx-auto my-3 rounded-2xl border border-[#E5E5E7]"
                        />
                        <p className="text-[10px] font-mono-num text-[#68686E] break-all mb-3 px-2">
                          {qr.targetUrl}
                        </p>
                      </>
                    ) : (
                      <div className="w-44 h-44 mx-auto my-3 rounded-2xl bg-[#F5F4F6] flex items-center justify-center text-xs text-[#68686E]">
                        Generating...
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 no-print">
                    {qr?.dataUrl && (
                      <a
                        href={qr.dataUrl}
                        download={`QR-${t.code}.png`}
                        className="flex-1 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-[#EFEFF1]"
                      >
                        <Download className="w-3.5 h-3.5" /> PNG
                      </a>
                    )}
                    <Link
                      to={`/menu?table=${t.code}`}
                      target="_blank"
                      className="flex-1 py-2 rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-xs font-bold inline-flex items-center justify-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'menu' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-[#2E2E30]">Cafe Menu Catalog ({menu.length})</h2>
              <p className="text-xs text-[#68686E]">Synced immediately to Mobile QR Menu &amp; Staff POS</p>
            </div>
            <button
              onClick={() => setShowMenuForm((s) => !s)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Menu Item
            </button>
          </div>

          {showMenuForm && (
            <form
              onSubmit={handleCreateMenu}
              className="rounded-3xl bg-white border border-[#E5E5E7] p-5 grid sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                placeholder="Item Name"
                value={menuForm.name}
                onChange={(e) => setMenuForm({ ...menuForm, name: e.target.value })}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="text"
                placeholder="Category"
                value={menuForm.category}
                onChange={(e) => setMenuForm({ ...menuForm, category: e.target.value })}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="number"
                placeholder="Price"
                value={menuForm.price}
                onChange={(e) => setMenuForm({ ...menuForm, price: e.target.value })}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="text"
                placeholder="Description"
                value={menuForm.description}
                onChange={(e) => setMenuForm({ ...menuForm, description: e.target.value })}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <select
                value={menuForm.dietary}
                onChange={(e) => setMenuForm({ ...menuForm, dietary: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              >
                <option value="veg">Veg</option>
                <option value="vegan">Vegan</option>
                <option value="non-veg">Non-Veg</option>
              </select>
              <input
                type="text"
                placeholder="Image URL (optional, e.g. /images/menu/...)"
                value={menuForm.image_url}
                onChange={(e) => setMenuForm({ ...menuForm, image_url: e.target.value })}
                className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMenuForm(false)}
                  className="px-4 py-2 rounded-xl bg-[#EFEFF1] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#8E24AA] text-white text-xs font-bold cursor-pointer"
                >
                  Save Item
                </button>
              </div>
            </form>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {menu.map((item) => (
              <div key={item.id} className="rounded-2xl bg-white border border-[#E5E5E7] p-4 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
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
                    <div>
                      <h4 className="font-bold text-sm text-[#2E2E30]">{item.name}</h4>
                      <p className="text-[11px] text-[#68686E]">{item.category}</p>
                    </div>
                  </div>
                  <span className="font-mono-num font-bold text-sm text-[#8E24AA]">
                    {formatMoney(item.price, currency)}
                  </span>
                </div>
                <p className="text-xs text-[#48484C] mt-2">{item.description}</p>
                <div className="mt-3 pt-3 border-t border-[#F5F4F6] flex items-center justify-between">
                  <button
                    onClick={() => toggleMenuStock(item)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      item.available ? 'bg-[#FCF5FD] text-[#7B1FA2]' : 'bg-[#2E2E30] text-white'
                    }`}
                  >
                    {item.available ? 'Available' : 'Sold Out'}
                  </button>
                  <button
                    onClick={() => deleteMenuItem(item.id)}
                    className="p-1.5 rounded-lg text-[#68686E] hover:bg-[#EFEFF1] hover:text-[#2E2E30] cursor-pointer"
                    title="Delete item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddInventory}
            className="rounded-3xl bg-white border border-[#E5E5E7] p-5 grid sm:grid-cols-6 gap-2.5"
          >
            <input
              type="text"
              placeholder="Ingredient Name"
              value={invForm.name}
              onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
              required
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
            />
            <input
              type="text"
              placeholder="Unit (kg, liters)"
              value={invForm.unit}
              onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })}
              required
              className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
            />
            <input
              type="number"
              placeholder="Qty"
              value={invForm.quantity}
              onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
              className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
            />
            <input
              type="number"
              placeholder="Reorder Min"
              value={invForm.reorder_level}
              onChange={(e) => setInvForm({ ...invForm, reorder_level: e.target.value })}
              className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
            />
            <button
              type="submit"
              className="py-2 rounded-xl bg-[#8E24AA] text-white text-xs font-bold cursor-pointer"
            >
              + Add Stock
            </button>
          </form>

          <div className="rounded-3xl bg-white border border-[#E5E5E7] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F5F4F6] text-xs uppercase text-[#48484C]">
                  <tr>
                    <th className="px-4 py-3">Ingredient</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">In Stock</th>
                    <th className="px-4 py-3">Reorder Level</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Quick Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E7]">
                  {inventory.map((inv) => {
                    const low = inv.quantity <= inv.reorder_level;
                    return (
                      <tr key={inv.id} className={low ? 'bg-[#F3E5F5]/60' : ''}>
                        <td className="px-4 py-3 font-bold text-[#2E2E30]">{inv.name}</td>
                        <td className="px-4 py-3 text-[#68686E]">{inv.supplier || 'Local'}</td>
                        <td className="px-4 py-3 font-mono-num font-bold">
                          {inv.quantity} {inv.unit}
                        </td>
                        <td className="px-4 py-3 font-mono-num">
                          {inv.reorder_level} {inv.unit}
                        </td>
                        <td className="px-4 py-3">
                          {low ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#8E24AA] text-white text-[10px] font-bold">
                              Low Stock
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#FCF5FD] text-[#7B1FA2] text-[10px] font-bold">
                              Healthy
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 flex items-center gap-1.5">
                          <button
                            onClick={() => adjustInventory(inv.id, -1)}
                            className="px-2 py-1 rounded-lg bg-[#EFEFF1] font-mono-num font-bold cursor-pointer"
                          >
                            -1
                          </button>
                          <button
                            onClick={() => adjustInventory(inv.id, 1)}
                            className="px-2 py-1 rounded-lg bg-[#FCF5FD] text-[#7B1FA2] font-mono-num font-bold cursor-pointer"
                          >
                            +1
                          </button>
                          <button
                            onClick={() => adjustInventory(inv.id, 5)}
                            className="px-2 py-1 rounded-lg bg-[#8E24AA] text-white font-mono-num font-bold cursor-pointer"
                          >
                            +5
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'team' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-3xl bg-white border border-[#E5E5E7] p-5">
            <h3 className="font-display text-lg font-bold text-[#2E2E30] flex items-center gap-2 mb-4">
              <UserPlus className="w-5 h-5 text-[#8E24AA]" />
              Add Team Member Login
            </h3>
            <form onSubmit={handleAddUser} className="space-y-3">
              <input
                type="text"
                placeholder="Full Name"
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <input
                type="text"
                placeholder="Username"
                value={userForm.username}
                onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-bold"
                >
                  <option value="owner">Owner</option>
                  <option value="kitchen">Kitchen</option>
                  <option value="staff">Staff</option>
                  <option value="cashier">Cashier</option>
                </select>
                <input
                  type="text"
                  maxLength={4}
                  placeholder="4-digit PIN"
                  value={userForm.pin}
                  onChange={(e) => setUserForm({ ...userForm, pin: e.target.value })}
                  required
                  className="px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs font-mono-num"
                />
              </div>
              <input
                type="password"
                placeholder="Password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-bold cursor-pointer"
              >
                Create Account
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E5E5E7] overflow-hidden">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#F5F4F6] text-xs uppercase text-[#48484C]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">PIN</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E7]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-bold">{u.name}</td>
                    <td className="px-4 py-3 font-mono-num">{u.username}</td>
                    <td className="px-4 py-3 uppercase font-bold text-xs text-[#8E24AA]">{u.role}</td>
                    <td className="px-4 py-3 font-mono-num">{u.pin}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => toggleUserActive(u)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                          u.active ? 'bg-[#FCF5FD] text-[#7B1FA2]' : 'bg-[#2E2E30] text-white'
                        }`}
                      >
                        {u.active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="max-w-xl rounded-3xl bg-white border border-[#E5E5E7] p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#2E2E30]">Cafe Profile &amp; Tax Settings</h2>
          <div>
            <label className="block text-xs font-bold text-[#48484C] mb-1">Cafe Name</label>
            <input
              type="text"
              value={settings.cafe_name || ''}
              onChange={(e) => setSettings({ ...settings, cafe_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#48484C] mb-1">Tagline</label>
            <input
              type="text"
              value={settings.tagline || ''}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#48484C] mb-1">Currency Symbol</label>
              <input
                type="text"
                value={settings.currency_symbol || '\u20B9'}
                onChange={(e) => setSettings({ ...settings, currency_symbol: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#48484C] mb-1">Tax / GST (%)</label>
              <input
                type="number"
                value={settings.tax_rate || '5'}
                onChange={(e) => setSettings({ ...settings, tax_rate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#48484C] mb-1">Default QR Base URL</label>
            <input
              type="text"
              value={settings.qr_base_url || ''}
              onChange={(e) => setSettings({ ...settings, qr_base_url: e.target.value })}
              placeholder="e.g. http://192.168.1.15:4000"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] text-sm font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-bold cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Save Settings
          </button>
        </form>
      )}

      {selectedReceipt && (
        <div
          className="fixed inset-0 z-50 bg-[#2E2E30]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white border-2 border-[#E5E5E7] p-6 shadow-2xl"
          >
            <div className="text-center border-b border-dashed border-[#D8D8DC] pb-4">
              <h3 className="font-display text-xl font-bold text-[#2E2E30]">{settings.cafe_name || 'Fursat Cafe'}</h3>
              <p className="text-xs text-[#68686E]">Order &amp; Payment Summary</p>
              <p className="mt-2 font-mono-num text-xs font-bold text-[#8E24AA]">
                {selectedReceipt.order_number} &bull; Table {selectedReceipt.table_code}
              </p>
              <p className="text-xs text-[#48484C] mt-1">
                {selectedReceipt.customer_name}
                {selectedReceipt.customer_phone ? ` (${selectedReceipt.customer_phone})` : ''}
              </p>
            </div>

            <div className="my-4 space-y-2 text-xs">
              {selectedReceipt.items?.map((item) => (
                <div key={item.id} className="flex justify-between">
                  <span>
                    {item.quantity}&times; {item.item_name}
                  </span>
                  <span className="font-mono-num font-semibold">
                    {formatMoney(item.unit_price * item.quantity, currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-[#D8D8DC] pt-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatMoney(selectedReceipt.subtotal, currency)}</span>
              </div>
              {selectedReceipt.discount_amount > 0 && (
                <div className="flex justify-between text-[#8E24AA]">
                  <span>Discount</span>
                  <span className="font-mono-num">-{formatMoney(selectedReceipt.discount_amount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST ({selectedReceipt.tax_rate}%)</span>
                <span className="font-mono-num">{formatMoney(selectedReceipt.tax_amount, currency)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#2E2E30] pt-1">
                <span>
                  Total (
                  {selectedReceipt.payment_status === 'paid'
                    ? selectedReceipt.payment_method?.toUpperCase()
                    : 'UNPAID'}
                  )
                </span>
                <span className="font-mono-num text-[#8E24AA]">{formatMoney(selectedReceipt.total, currency)}</span>
              </div>
              {selectedReceipt.payment_method === 'cash' && selectedReceipt.cash_tendered > 0 && (
                <>
                  <div className="flex justify-between text-[#68686E]">
                    <span>Cash Tendered</span>
                    <span className="font-mono-num">{formatMoney(selectedReceipt.cash_tendered, currency)}</span>
                  </div>
                  <div className="flex justify-between text-[#7B1FA2] font-bold">
                    <span>Change Returned</span>
                    <span className="font-mono-num">{formatMoney(selectedReceipt.change_due, currency)}</span>
                  </div>
                </>
              )}
              <p className="text-[11px] text-[#68686E] pt-1">
                {selectedReceipt.paid_at
                  ? `Paid at: ${selectedReceipt.paid_at}`
                  : `Created at: ${selectedReceipt.created_at}`}
              </p>
            </div>

            <div className="mt-5 flex gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="flex-1 py-2.5 rounded-xl bg-[#EFEFF1] text-[#2E2E30] text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

function OrderStatusPill({ status }) {
  const map = {
    pending: 'bg-[#F3E5F5] text-[#7B1FA2]',
    preparing: 'bg-[#FCF5FD] text-[#8E24AA]',
    ready: 'bg-[#8E24AA] text-white',
    served: 'bg-[#EFEFF1] text-[#2E2E30]',
    paid: 'bg-[#2E2E30] text-white',
    cancelled: 'bg-[#D8D8DC] text-[#48484C]'
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${map[status] || 'bg-[#EFEFF1]'}`}>
      {status}
    </span>
  );
}

function PaymentBadge({ order }) {
  if (order.status === 'cancelled') {
    return <span className="text-[11px] font-semibold text-[#68686E]">Cancelled</span>;
  }
  if (order.payment_status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-[10px] font-extrabold uppercase">
        Paid &bull; {order.payment_method || 'Done'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EFEFF1] text-[#48484C] text-[10px] font-bold uppercase">
      Unpaid
    </span>
  );
}

function KpiCard({ title, value, sub, tone }) {
  const styles = {
    primary: 'bg-gradient-to-br from-[#8E24AA] to-[#7B1FA2] text-white',
    purple: 'bg-[#F3E5F5] border border-[#E1BEE7] text-[#2E2E30]',
    light: 'bg-white border border-[#E5E5E7] text-[#2E2E30]',
    charcoal: 'bg-[#2E2E30] text-[#FAF9F6]'
  };
  return (
    <div className={`rounded-3xl p-5 shadow-sm ${styles[tone]}`}>
      <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">{title}</p>
      <p className="font-mono-num text-2xl font-extrabold mt-1.5">{value}</p>
      <p className="text-xs opacity-75 mt-1">{sub}</p>
    </div>
  );
}
