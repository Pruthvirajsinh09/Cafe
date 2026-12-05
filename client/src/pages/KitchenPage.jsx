import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  PackageCheck,
  QrCode,
  RefreshCw,
  UtensilsCrossed
} from 'lucide-react';
import PortalShell from '../components/PortalShell';
import { apiRequest, minutesElapsed } from '../lib/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { useTabParam } from '../hooks/useTabParam';

function playBell() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  } catch {
    // ignore audio restrictions
  }
}

export default function KitchenPage() {
  const [activeTab, setActiveTab] = useTabParam('kds', ['kds', 'availability']);
  const [orders, setOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const loadData = useCallback(async () => {
    try {
      const [ordData, menuData] = await Promise.all([
        apiRequest('/orders?status=pending,preparing,ready'),
        apiRequest('/menu')
      ]);
      setOrders(ordData);
      setMenuItems(menuData);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, [loadData]);

  useRealtimeEvents({
    'order:created': () => {
      if (soundEnabled) playBell();
      loadData();
    },
    'order:updated': () => loadData(),
    'menu:updated': () => loadData()
  });

  async function updateOrderStatus(orderId, status) {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status }
    });
    await loadData();
  }

  async function toggleMenuAvailability(item) {
    await apiRequest(`/menu/${item.id}/availability`, {
      method: 'PATCH',
      body: { available: !item.available }
    });
    await loadData();
  }

  const columns = useMemo(() => {
    return {
      pending: orders.filter((o) => o.status === 'pending'),
      preparing: orders.filter((o) => o.status === 'preparing'),
      ready: orders.filter((o) => o.status === 'ready')
    };
  }, [orders, tick]);

  const tabs = [
    { id: 'kds', label: 'Live Kitchen Tickets', icon: ChefHat, badge: columns.pending.length + columns.preparing.length },
    { id: 'availability', label: '86 / Item Availability', icon: UtensilsCrossed }
  ];

  return (
    <PortalShell
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      rightExtra={
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              soundEnabled
                ? 'bg-[#FCF5FD] text-[#7B1FA2] border-[#E1BEE7]'
                : 'bg-[#EFEFF1] text-[#48484C] border-[#D8D8DC]'
            }`}
          >
            {soundEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Muted'}</span>
          </button>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-[#E5E5E7] hover:bg-[#F5F4F6] transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-20 text-center text-sm font-semibold text-[#68686E]">Loading Kitchen Queue...</div>
      ) : activeTab === 'kds' ? (
        <div className="grid lg:grid-cols-3 gap-5">
          <TicketColumn
            title="New Incoming"
            subtitle="Waiting to start"
            badgeClass="bg-[#8E24AA] text-white"
            headerBg="bg-[#FCF5FD] border-[#E1BEE7]"
            icon={AlertTriangle}
            tickets={columns.pending}
            actionLabel="Start Preparing"
            actionClass="bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 text-white"
            onAction={(o) => updateOrderStatus(o.id, 'preparing')}
            onCancel={(o) => updateOrderStatus(o.id, 'cancelled')}
          />

          <TicketColumn
            title="Preparing Now"
            subtitle="On bar & stove"
            badgeClass="bg-[#8E24AA] text-white"
            headerBg="bg-[#F3E5F5] border-[#E1BEE7]"
            icon={Flame}
            tickets={columns.preparing}
            actionLabel="Mark Ready to Serve"
            actionClass="bg-[#8E24AA] hover:bg-[#7B1FA2] text-white"
            onAction={(o) => updateOrderStatus(o.id, 'ready')}
          />

          <TicketColumn
            title="Ready for Pickup"
            subtitle="Waiting for floor staff"
            badgeClass="bg-[#2E2E30] text-white"
            headerBg="bg-[#EFEFF1] border-[#D8D8DC]"
            icon={PackageCheck}
            tickets={columns.ready}
            actionLabel="Handed to Staff (Served)"
            actionClass="bg-[#2E2E30] hover:bg-[#48484C] text-white"
            onAction={(o) => updateOrderStatus(o.id, 'served')}
          />
        </div>
      ) : (
        <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#2E2E30]">Quick Stock Toggle (86 Menu)</h2>
              <p className="text-xs text-[#68686E]">
                Instantly pause items on the Mobile QR Menu and Staff POS when ingredients run out.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {menuItems.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl p-3.5 border transition flex items-center justify-between gap-3 ${
                  item.available
                    ? 'bg-[#FAF9F6] border-[#E5E5E7]'
                    : 'bg-[#EFEFF1] border-[#D8D8DC] opacity-75'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.image_url && (
                    <img src={item.image_url} alt={item.name} className="w-10 h-10 rounded-xl object-cover shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#2E2E30] truncate">{item.name}</p>
                    <p className="text-[11px] text-[#68686E]">{item.category}</p>
                  </div>
                </div>
                <button
                  onClick={() => toggleMenuAvailability(item)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    item.available
                      ? 'bg-[#FCF5FD] text-[#7B1FA2] border border-[#E1BEE7] hover:bg-[#F3E5F5]'
                      : 'bg-[#2E2E30] text-white'
                  }`}
                >
                  {item.available ? 'In Stock' : 'Sold Out'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </PortalShell>
  );
}

function TicketColumn({
  title,
  subtitle,
  badgeClass,
  headerBg,
  icon: Icon,
  tickets,
  actionLabel,
  actionClass,
  onAction,
  onCancel
}) {
  return (
    <div className="flex flex-col rounded-3xl bg-[#FAF9F6] border border-[#E5E5E7] overflow-hidden shadow-sm">
      <div className={`px-4 py-3.5 border-b flex items-center justify-between ${headerBg}`}>
        <div className="flex items-center gap-2.5">
          <Icon className="w-5 h-5 text-[#2E2E30]" />
          <div>
            <h3 className="font-bold text-sm text-[#2E2E30]">{title}</h3>
            <p className="text-[11px] text-[#68686E]">{subtitle}</p>
          </div>
        </div>
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono-num font-bold ${badgeClass}`}>
          {tickets.length}
        </span>
      </div>

      <div className="p-3.5 space-y-3.5 flex-1 min-h-[380px]">
        {tickets.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center text-xs text-[#68686E] border-2 border-dashed border-[#E5E5E7] rounded-2xl">
            <CheckCircle2 className="w-6 h-6 text-[#8E24AA] mb-1.5" />
            All caught up here
          </div>
        ) : (
          tickets.map((order) => {
            const mins = minutesElapsed(order.created_at);
            const urgent = mins >= 10;
            return (
              <div
                key={order.id}
                className={`rounded-2xl bg-white border-2 p-4 shadow-xs transition ${
                  urgent ? 'border-[#8E24AA]' : 'border-[#E5E5E7]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#F5F4F6]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-sm text-[#2E2E30]">{order.order_number}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-[#2E2E30] text-white text-xs font-bold">
                        {order.table_code}
                      </span>
                      {order.source === 'qr' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FCF5FD] text-[#7B1FA2] text-[10px] font-bold">
                          <QrCode className="w-3 h-3" /> QR
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#EFEFF1] text-[#48484C] text-[10px] font-bold">
                          POS
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#68686E] mt-1">Guest: {order.customer_name}</p>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-mono-num font-bold ${
                      urgent ? 'bg-[#F3E5F5] text-[#7B1FA2]' : 'bg-[#F5F4F6] text-[#48484C]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {mins}m
                  </div>
                </div>

                <ul className="my-3 space-y-2">
                  {order.items?.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-2 text-sm">
                      <div>
                        <span className="font-mono-num font-bold text-[#8E24AA] mr-2">{item.quantity}&times;</span>
                        <span className="font-semibold text-[#2E2E30]">{item.item_name}</span>
                        {item.notes && (
                          <p className="text-[11px] font-medium text-[#7B1FA2] bg-[#F3E5F5] px-2 py-0.5 rounded-md mt-1 inline-block">
                            Note: {item.notes}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                {order.notes && (
                  <div className="mb-3 rounded-xl bg-[#FCF5FD] border border-[#E1BEE7] px-3 py-2 text-xs text-[#48484C]">
                    <span className="font-bold text-[#7B1FA2]">Order Note:</span> {order.notes}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={() => onAction(order)}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs ${actionClass}`}
                  >
                    {actionLabel}
                  </button>
                  {onCancel && (
                    <button
                      onClick={() => onCancel(order)}
                      className="px-3 py-2.5 rounded-xl text-xs font-bold bg-[#EFEFF1] text-[#48484C] hover:bg-[#D8D8DC] transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
