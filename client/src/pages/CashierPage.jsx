import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Printer,
  QrCode,
  Receipt,
  Smartphone,
  Wallet
} from 'lucide-react';
import PortalShell from '../components/PortalShell';
import { apiRequest, formatMoney } from '../lib/api';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents';
import { useTabParam } from '../hooks/useTabParam';

export default function CashierPage() {
  const [activeTab, setActiveTab] = useTabParam('pending', ['pending', 'history']);
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({ currency_symbol: '\u20B9', cafe_name: 'Fursat Cafe' });
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [cashTendered, setCashTendered] = useState('');
  const [processing, setProcessing] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState(null);

  const loadData = useCallback(async () => {
    const [ordData, cfg] = await Promise.all([apiRequest('/orders'), apiRequest('/settings')]);
    setOrders(ordData);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeEvents({
    'order:created': () => loadData(),
    'order:updated': () => loadData(),
    'table:updated': () => loadData()
  });

  const unpaidOrders = useMemo(
    () => orders.filter((o) => o.payment_status === 'unpaid' && o.status !== 'cancelled'),
    [orders]
  );

  const paidOrders = useMemo(() => orders.filter((o) => o.payment_status === 'paid'), [orders]);

  const selectedOrder = useMemo(
    () => unpaidOrders.find((o) => o.id === selectedOrderId) || unpaidOrders[0] || null,
    [unpaidOrders, selectedOrderId]
  );

  const currency = settings.currency_symbol || '\u20B9';

  const shiftSummary = useMemo(() => {
    const totals = { total: 0, cash: 0, upi: 0, card: 0 };
    for (const o of paidOrders) {
      totals.total += o.total;
      if (o.payment_method && totals[o.payment_method] !== undefined) {
        totals[o.payment_method] += o.total;
      }
    }
    return totals;
  }, [paidOrders]);

  const billingCalc = useMemo(() => {
    if (!selectedOrder) return { subtotal: 0, discount: 0, tax: 0, total: 0, change: 0 };
    const discount = Math.max(0, Number(discountAmount || 0));
    const netSub = Math.max(0, selectedOrder.subtotal - discount);
    const tax = Number(((netSub * selectedOrder.tax_rate) / 100).toFixed(2));
    const total = Number((netSub + tax).toFixed(2));
    const tendered = Number(cashTendered || total);
    const change = paymentMethod === 'cash' ? Math.max(0, Number((tendered - total).toFixed(2))) : 0;
    return { subtotal: selectedOrder.subtotal, discount, tax, total, change };
  }, [selectedOrder, discountAmount, cashTendered, paymentMethod]);

  async function handleSettlePayment() {
    if (!selectedOrder) return;
    setProcessing(true);
    try {
      const paid = await apiRequest(`/orders/${selectedOrder.id}/pay`, {
        method: 'POST',
        body: {
          payment_method: paymentMethod,
          discount_amount: billingCalc.discount,
          cash_tendered: paymentMethod === 'cash' ? Number(cashTendered || billingCalc.total) : billingCalc.total
        }
      });
      setReceiptOrder(paid);
      setDiscountAmount('0');
      setCashTendered('');
      setSelectedOrderId(null);
      await loadData();
    } finally {
      setProcessing(false);
    }
  }

  const tabs = [
    { id: 'pending', label: 'Billing Queue', icon: Wallet, badge: unpaidOrders.length },
    { id: 'history', label: 'Paid Receipts', icon: Receipt }
  ];

  return (
    <PortalShell tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5 no-print">
        <SummaryCard label="Total Collected" value={formatMoney(shiftSummary.total, currency)} tone="primary" icon={Wallet} />
        <SummaryCard label="UPI / QR Sales" value={formatMoney(shiftSummary.upi, currency)} tone="purple" icon={Smartphone} />
        <SummaryCard label="Cash in Drawer" value={formatMoney(shiftSummary.cash, currency)} tone="light" icon={Banknote} />
        <SummaryCard label="Card Terminal" value={formatMoney(shiftSummary.card, currency)} tone="charcoal" icon={CreditCard} />
      </div>

      {activeTab === 'pending' ? (
        <div className="grid lg:grid-cols-12 gap-5 no-print">
          <div className="lg:col-span-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#2E2E30]">Unpaid Table &amp; Counter Orders</h2>
            {unpaidOrders.length === 0 ? (
              <div className="rounded-3xl bg-white border border-[#E5E5E7] p-10 text-center text-sm text-[#68686E]">
                <CheckCircle2 className="w-8 h-8 text-[#8E24AA] mx-auto mb-2" />
                No pending bills right now.
              </div>
            ) : (
              unpaidOrders.map((order) => {
                const active = selectedOrder?.id === order.id;
                return (
                  <button
                    key={order.id}
                    onClick={() => {
                      setSelectedOrderId(order.id);
                      setDiscountAmount(String(order.discount_amount || 0));
                      setCashTendered('');
                    }}
                    className={`w-full text-left rounded-2xl p-4 border-2 transition cursor-pointer ${
                      active
                        ? 'bg-[#FCF5FD]/70 border-[#8E24AA] shadow-md shadow-[#8E24AA]/10'
                        : 'bg-white border-[#E5E5E7] hover:border-[#E1BEE7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-sm text-[#2E2E30]">{order.order_number}</span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#2E2E30] text-white text-xs font-bold">
                          {order.table_code}
                        </span>
                        <StatusBadge status={order.status} />
                      </div>
                      <span className="font-mono-num font-bold text-base text-[#8E24AA]">
                        {formatMoney(order.total, currency)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-[#68686E]">
                      <span>
                        {order.customer_name}
                        {order.customer_phone ? ` (${order.customer_phone})` : ''} &bull;{' '}
                        {order.items?.reduce((s, i) => s + i.quantity, 0)} items
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {order.source === 'qr' && <QrCode className="w-3 h-3 text-[#8E24AA]" />}
                        {order.source === 'qr' ? 'Mobile QR' : 'Staff POS'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-6">
            {selectedOrder ? (
              <div className="rounded-3xl bg-white border border-[#E5E5E7] p-5 sm:p-6 shadow-md sticky top-28">
                <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#8E24AA]">Bill Settlement</p>
                    <h3 className="font-display text-xl font-bold text-[#2E2E30]">
                      {selectedOrder.order_number} &bull; {selectedOrder.table_code}
                    </h3>
                    <p className="text-xs text-[#68686E]">
                      Guest: {selectedOrder.customer_name}
                      {selectedOrder.customer_phone ? ` (${selectedOrder.customer_phone})` : ''}
                    </p>
                  </div>
                  <StatusBadge status={selectedOrder.status} />
                </div>

                <div className="my-4 max-h-56 overflow-y-auto divide-y divide-[#F5F4F6]">
                  {selectedOrder.items?.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-mono-num font-bold text-[#8E24AA] mr-2">{item.quantity}&times;</span>
                        <span className="font-medium text-[#2E2E30]">{item.item_name}</span>
                      </div>
                      <span className="font-mono-num font-semibold text-[#48484C]">
                        {formatMoney(item.unit_price * item.quantity, currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E5E7] p-3.5 mb-4">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#48484C]">Discount ({currency})</label>
                    <div className="flex items-center gap-1.5">
                      {[0, 5, 10].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setDiscountAmount(pct === 0 ? '0' : String(Math.round((selectedOrder.subtotal * pct) / 100)))
                          }
                          className="px-2 py-1 rounded-lg bg-white border border-[#E5E5E7] text-[11px] font-bold hover:bg-[#FCF5FD] cursor-pointer"
                        >
                          {pct === 0 ? 'Clear' : `${pct}%`}
                        </button>
                      ))}
                      <input
                        type="number"
                        min="0"
                        value={discountAmount}
                        onChange={(e) => setDiscountAmount(e.target.value)}
                        className="w-20 px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] text-right font-mono-num text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-sm pb-4 border-b border-[#E5E5E7]">
                  <div className="flex justify-between text-[#48484C]">
                    <span>Subtotal</span>
                    <span className="font-mono-num">{formatMoney(billingCalc.subtotal, currency)}</span>
                  </div>
                  {billingCalc.discount > 0 && (
                    <div className="flex justify-between text-[#8E24AA] font-semibold">
                      <span>Discount</span>
                      <span className="font-mono-num">-{formatMoney(billingCalc.discount, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#48484C]">
                    <span>Tax ({selectedOrder.tax_rate}% GST)</span>
                    <span className="font-mono-num">{formatMoney(billingCalc.tax, currency)}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold text-[#2E2E30] pt-1">
                    <span>Grand Total</span>
                    <span className="font-mono-num text-[#8E24AA]">{formatMoney(billingCalc.total, currency)}</span>
                  </div>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#48484C] mb-2">Payment Method</p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: 'upi', label: 'UPI / QR', icon: Smartphone },
                      { id: 'cash', label: 'Cash', icon: Banknote },
                      { id: 'card', label: 'Card', icon: CreditCard }
                    ].map((m) => {
                      const Icon = m.icon;
                      const active = paymentMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id)}
                          className={`py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'border-[#8E24AA] bg-[#FCF5FD] text-[#7B1FA2]'
                              : 'border-[#E5E5E7] bg-[#FAF9F6] text-[#48484C]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {paymentMethod === 'cash' && (
                  <div className="mt-3 rounded-2xl bg-[#FCF5FD] border border-[#E1BEE7] p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#7B1FA2]">Cash Tendered ({currency})</label>
                      <input
                        type="number"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder={String(Math.ceil(billingCalc.total))}
                        className="mt-1 w-32 px-3 py-1.5 rounded-lg bg-white border border-[#E1BEE7] font-mono-num text-sm font-bold"
                      />
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-semibold text-[#7B1FA2]">Change Due</span>
                      <p className="font-mono-num text-xl font-bold text-[#2E2E30]">
                        {formatMoney(billingCalc.change, currency)}
                      </p>
                    </div>
                  </div>
                )}

                <button
                  onClick={handleSettlePayment}
                  disabled={processing}
                  className="mt-5 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 text-white font-extrabold text-sm shadow-md transition cursor-pointer"
                >
                  {processing ? 'Settling...' : `Collect ${formatMoney(billingCalc.total, currency)} & Mark Paid`}
                </button>
              </div>
            ) : (
              <div className="rounded-3xl bg-white border border-[#E5E5E7] p-12 text-center text-sm text-[#68686E]">
                Select an unpaid order on the left to generate its bill.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl bg-white border border-[#E5E5E7] overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F4F6] text-xs uppercase text-[#48484C]">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Paid At</th>
                  <th className="px-4 py-3">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E7] bg-white">
                {paidOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-3 font-mono-num font-bold">{o.order_number}</td>
                    <td className="px-4 py-3">{o.table_code}</td>
                    <td className="px-4 py-3">{o.customer_name}</td>
                    <td className="px-4 py-3 uppercase font-bold text-xs text-[#8E24AA]">{o.payment_method}</td>
                    <td className="px-4 py-3 font-mono-num font-bold text-[#2E2E30]">{formatMoney(o.total, currency)}</td>
                    <td className="px-4 py-3 text-xs text-[#68686E]">{o.paid_at || o.updated_at}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setReceiptOrder(o)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FCF5FD] border border-[#E1BEE7] text-[#7B1FA2] text-xs font-bold hover:bg-[#F3E5F5] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {receiptOrder && (
        <div className="fixed inset-0 z-50 bg-[#2E2E30]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white border-2 border-[#E5E5E7] p-6 shadow-2xl">
            <div className="text-center border-b border-dashed border-[#D8D8DC] pb-4">
              <h3 className="font-display text-xl font-bold text-[#2E2E30]">{settings.cafe_name}</h3>
              <p className="text-xs text-[#68686E]">Tax Invoice / Cafe Receipt</p>
              <p className="mt-2 font-mono-num text-xs font-bold text-[#8E24AA]">
                {receiptOrder.order_number} &bull; Table {receiptOrder.table_code}
              </p>
            </div>

            <div className="my-4 space-y-2 text-xs">
              {receiptOrder.items?.map((item) => (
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
                <span className="font-mono-num">{formatMoney(receiptOrder.subtotal, currency)}</span>
              </div>
              {receiptOrder.discount_amount > 0 && (
                <div className="flex justify-between text-[#8E24AA]">
                  <span>Discount</span>
                  <span className="font-mono-num">-{formatMoney(receiptOrder.discount_amount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST ({receiptOrder.tax_rate}%)</span>
                <span className="font-mono-num">{formatMoney(receiptOrder.tax_amount, currency)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#2E2E30] pt-1">
                <span>Paid ({receiptOrder.payment_method?.toUpperCase()})</span>
                <span className="font-mono-num text-[#8E24AA]">{formatMoney(receiptOrder.total, currency)}</span>
              </div>
              {receiptOrder.change_due > 0 && (
                <div className="flex justify-between text-[#8E24AA] font-bold">
                  <span>Change Returned</span>
                  <span className="font-mono-num">{formatMoney(receiptOrder.change_due, currency)}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
              <button
                onClick={() => setReceiptOrder(null)}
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

function SummaryCard({ label, value, tone, icon: Icon }) {
  const styles = {
    primary: 'bg-gradient-to-br from-[#8E24AA] to-[#7B1FA2] text-white',
    purple: 'bg-[#F3E5F5] border border-[#E1BEE7] text-[#6A1B9A]',
    light: 'bg-white border border-[#E5E5E7] text-[#2E2E30]',
    charcoal: 'bg-[#2E2E30] border border-[#2E2E30] text-[#FAF9F6]'
  };
  return (
    <div className={`rounded-2xl border p-4 flex items-center justify-between ${styles[tone]}`}>
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">{label}</p>
        <p className="font-mono-num text-xl font-extrabold mt-1">{value}</p>
      </div>
      <Icon className="w-6 h-6 opacity-80" />
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    pending: 'bg-[#F3E5F5] text-[#7B1FA2]',
    preparing: 'bg-[#FCF5FD] text-[#7B1FA2]',
    ready: 'bg-[#8E24AA] text-white',
    served: 'bg-[#EFEFF1] text-[#2E2E30]',
    paid: 'bg-[#2E2E30] text-white'
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${map[status] || 'bg-gray-100'}`}>
      {status}
    </span>
  );
}
