const express = require('express');
const os = require('node:os');
const QRCode = require('qrcode');
const { db, hashPassword, verifyPassword } = require('./db');
const { signToken, requireAuth } = require('./auth');
const { addEventClient, broadcastEvent } = require('./events');

const router = express.Router();

function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings WHERE key != ?').all('auth_secret');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function scoreInterface(name, address) {
  const lower = name.toLowerCase();
  const isVirtual =
    /(vmware|vmnet|virtualbox|vbox|vethernet|hyper-v|wsl|docker|bridge|tailscale|zerotier|tun|tap|loopback|bluetooth)/.test(
      lower
    );
  if (isVirtual) return 100;
  if (/(wi-fi|wifi|wlan|wireless)/.test(lower)) return 1;
  if (/(ethernet|eth|en0|en1|lan)/.test(lower)) return 2;
  if (address.startsWith('192.168.') || address.startsWith('10.') || address.startsWith('172.')) return 5;
  return 20;
}

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        const score = scoreInterface(name, net.address);
        ips.push({
          interface: name,
          address: net.address,
          virtual: score >= 100,
          score
        });
      }
    }
  }
  ips.sort((a, b) => a.score - b.score);
  return ips;
}

function getOrderWithItems(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(orderId);
  return { ...order, items };
}

function validateCustomerInfo(customerName, customerPhone) {
  const cleanName = String(customerName || '').trim().slice(0, 60);
  const rawPhone = String(customerPhone || '').trim();
  const digits = rawPhone.replace(/\D/g, '');
  if (cleanName.length < 2) {
    return { error: 'Customer name is required (at least 2 characters)' };
  }
  if (digits.length < 10 || digits.length > 15) {
    return { error: 'Valid mobile number (10 digits) is required' };
  }
  return { cleanName, cleanPhone: rawPhone.slice(0, 20) };
}

function getTableUnpaidBill(tableCode) {
  const orders = db
    .prepare(
      `SELECT * FROM orders WHERE table_code = ? AND payment_status = 'unpaid' AND status != 'cancelled' ORDER BY id ASC`
    )
    .all(tableCode);
  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
  const enrichedOrders = orders.map((o) => ({ ...o, items: itemsStmt.all(o.id) }));
  const items = enrichedOrders.flatMap((o) =>
    o.items.map((it) => ({ ...it, order_number: o.order_number }))
  );
  const subtotal = Number(enrichedOrders.reduce((s, o) => s + o.subtotal, 0).toFixed(2));
  const tax_amount = Number(enrichedOrders.reduce((s, o) => s + o.tax_amount, 0).toFixed(2));
  const discount_amount = Number(enrichedOrders.reduce((s, o) => s + o.discount_amount, 0).toFixed(2));
  const total = Number(enrichedOrders.reduce((s, o) => s + o.total, 0).toFixed(2));
  return { orders: enrichedOrders, items, subtotal, tax_amount, discount_amount, total };
}

function generateOrderNumber() {
  const row = db.prepare('SELECT MAX(id) as maxId FROM orders').get();
  const nextNum = 1001 + (row?.maxId || 0);
  return `ORD-${nextNum}`;
}

function maybeFreeTable(tableCode) {
  if (!tableCode || tableCode === 'TAKEAWAY') return;
  const openCount = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM orders WHERE table_code = ? AND status NOT IN ('paid', 'cancelled')`
    )
    .get(tableCode);
  if (!openCount || openCount.cnt === 0) {
    db.prepare(`UPDATE cafe_tables SET status = 'available', staff_call = 0 WHERE code = ?`).run(tableCode);
    broadcastEvent('table:updated', { code: tableCode, status: 'available' });
  }
}

// Health & Network info
router.get('/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

router.get('/network-info', (req, res) => {
  const settings = getSettingsMap();
  const ips = getLanIps();
  const primaryIp = ips[0]?.address || 'localhost';
  const port = req.app.get('port') || 4000;
  const referer = req.headers.referer || '';
  const originHeader = req.headers['x-forwarded-host'] || req.headers.host || `${primaryIp}:${port}`;
  const isLocalhost = originHeader.startsWith('localhost') || originHeader.startsWith('127.0.0.1');
  const clientPort = originHeader.includes(':5173') || referer.includes(':5173') ? '5173' : String(port);
  const suggestedLanOrigin = `http://${primaryIp}:${clientPort}`;

  res.json({
    ips,
    primaryIp,
    clientPort,
    suggestedLanOrigin,
    currentOrigin: `${req.protocol}://${originHeader}`,
    isLocalhost,
    settings
  });
});

// SSE real-time stream
router.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  addEventClient(res);
});

// Auth
router.post('/auth/login', (req, res) => {
  const { username, password, role, pin } = req.body || {};

  let user = null;
  if (username && password) {
    user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim().toLowerCase());
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
  } else if (role && pin) {
    user = db
      .prepare('SELECT * FROM users WHERE role = ? AND pin = ? AND active = 1')
      .get(String(role), String(pin).trim());
    if (!user) {
      return res.status(401).json({ error: 'Invalid role PIN' });
    }
  } else {
    return res.status(400).json({ error: 'Provide username & password or role & PIN' });
  }

  if (!user.active) {
    return res.status(403).json({ error: 'This account is disabled' });
  }

  const token = signToken({ id: user.id, username: user.username, role: user.role, name: user.name });
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role
    }
  });
});

router.get('/auth/me', requireAuth(), (req, res) => {
  res.json({ user: req.user });
});

// Public Mobile QR Menu & Ordering
router.get('/public/menu', (req, res) => {
  const settings = getSettingsMap();
  const items = db.prepare('SELECT * FROM menu_items ORDER BY is_bestseller DESC, category ASC, name ASC').all();
  const tables = db.prepare('SELECT id, code, name, seats, zone, status FROM cafe_tables ORDER BY id ASC').all();
  res.json({ settings, items, tables });
});

router.get('/public/orders/:orderNumber', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(req.params.orderNumber);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.json({ ...order, items });
});

router.post('/public/orders', (req, res) => {
  const { table_code, customer_name, customer_phone, notes, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Cart is empty' });
  }

  const customer = validateCustomerInfo(customer_name, customer_phone);
  if (customer.error) {
    return res.status(400).json({ error: customer.error });
  }

  const resolvedTable = String(table_code || 'TAKEAWAY').trim().toUpperCase();
  const tableRow = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(resolvedTable);
  if (!tableRow) {
    return res.status(400).json({ error: `Unknown table "${resolvedTable}"` });
  }

  const settings = getSettingsMap();
  const taxRate = Number(settings.tax_rate || 5);

  let subtotal = 0;
  const resolvedItems = [];
  for (const entry of items) {
    const qty = Math.max(1, Math.min(50, Number(entry.quantity || 1)));
    const menuRow = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(entry.menu_item_id));
    if (!menuRow) {
      return res.status(400).json({ error: 'Menu item not found' });
    }
    if (!menuRow.available) {
      return res.status(400).json({ error: `${menuRow.name} is currently sold out` });
    }
    subtotal += menuRow.price * qty;
    resolvedItems.push({
      menu_item_id: menuRow.id,
      item_name: menuRow.name,
      unit_price: menuRow.price,
      quantity: qty,
      notes: String(entry.notes || '').slice(0, 140)
    });
  }

  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const total = Number((subtotal + taxAmount).toFixed(2));
  const orderNumber = generateOrderNumber();

  const result = db
    .prepare(
      `INSERT INTO orders (
        order_number, table_code, customer_name, customer_phone, source, status, notes,
        subtotal, tax_rate, tax_amount, discount_amount, total, created_by
      ) VALUES (?, ?, ?, ?, 'qr', 'pending', ?, ?, ?, ?, 0, ?, 'Customer QR')`
    )
    .run(
      orderNumber,
      resolvedTable,
      customer.cleanName,
      customer.cleanPhone,
      String(notes || '').trim().slice(0, 200),
      subtotal,
      taxRate,
      taxAmount,
      total
    );

  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const item of resolvedItems) {
    insertItem.run(result.lastInsertRowid, item.menu_item_id, item.item_name, item.unit_price, item.quantity, item.notes);
  }

  if (resolvedTable !== 'TAKEAWAY') {
    db.prepare(`UPDATE cafe_tables SET status = 'occupied' WHERE code = ?`).run(resolvedTable);
    broadcastEvent('table:updated', { code: resolvedTable, status: 'occupied' });
  }

  const createdOrder = getOrderWithItems(result.lastInsertRowid);
  broadcastEvent('order:created', { order: createdOrder });
  res.status(201).json(createdOrder);
});

router.post('/public/tables/:code/call', (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const { type } = req.body || {}; // 'waiter' | 'bill'
  const table = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(code);
  if (!table) return res.status(404).json({ error: 'Table not found' });

  if (type === 'bill') {
    db.prepare(`UPDATE cafe_tables SET status = 'bill_requested', staff_call = 1 WHERE code = ?`).run(code);
  } else {
    db.prepare(`UPDATE cafe_tables SET staff_call = 1 WHERE code = ?`).run(code);
  }

  broadcastEvent('call:staff', { code, type: type || 'waiter', tableName: table.name });
  broadcastEvent('table:updated', { code });
  res.json({ ok: true, code, type: type || 'waiter' });
});

// Public Mobile Bill Preview & Mobile Payment
router.get('/public/tables/:code/bill', async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const table = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(code);
  if (!table) return res.status(404).json({ error: 'Table not found' });

  const settings = getSettingsMap();
  const bill = getTableUnpaidBill(code);
  const cafeName = settings.cafe_name || 'Fursat Cafe';
  const upiId = settings.upi_id || 'fursatcafe@upi';
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(cafeName)}&am=${bill.total.toFixed(
    2
  )}&cu=INR&tn=${encodeURIComponent(`${cafeName} ${code}`)}`;

  let upi_qr_data_url = '';
  if (bill.total > 0) {
    try {
      upi_qr_data_url = await QRCode.toDataURL(upiUri, {
        width: 320,
        margin: 2,
        color: { dark: '#2E2E30', light: '#FAF9F6' }
      });
    } catch {
      upi_qr_data_url = '';
    }
  }

  res.json({
    table,
    ...bill,
    cafe_name: cafeName,
    currency_symbol: settings.currency_symbol || '\u20B9',
    tax_rate: Number(settings.tax_rate || 5),
    upi_id: upiId,
    upi_uri: upiUri,
    upi_qr_data_url
  });
});

router.post('/public/tables/:code/pay', (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const { payment_method } = req.body || {};
  if (!['upi', 'card'].includes(payment_method)) {
    return res.status(400).json({ error: 'Mobile payment method must be upi or card' });
  }

  const table = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(code);
  if (!table) return res.status(404).json({ error: 'Table not found' });

  const unpaid = db
    .prepare(
      `SELECT * FROM orders WHERE table_code = ? AND payment_status = 'unpaid' AND status != 'cancelled' ORDER BY id ASC`
    )
    .all(code);
  if (unpaid.length === 0) {
    return res.status(400).json({ error: 'No unpaid bill found for this table' });
  }

  const payStmt = db.prepare(
    `UPDATE orders SET
      payment_method = ?,
      payment_status = 'paid',
      status = 'paid',
      cash_tendered = total,
      change_due = 0,
      paid_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?`
  );

  const settledOrders = [];
  for (const ord of unpaid) {
    payStmt.run(payment_method, ord.id);
    const updated = getOrderWithItems(ord.id);
    settledOrders.push(updated);
    broadcastEvent('order:updated', { order: updated });
  }

  maybeFreeTable(code);

  const totalPaid = Number(settledOrders.reduce((s, o) => s + o.total, 0).toFixed(2));
  res.json({
    ok: true,
    table_code: code,
    payment_method,
    total_paid: totalPaid,
    orders: settledOrders
  });
});

// QR Code generator endpoint
router.get('/qr/:tableCode', async (req, res) => {
  const code = String(req.params.tableCode).trim().toUpperCase();
  const baseOverride = req.query.base ? String(req.query.base).trim().replace(/\/+$/, '') : '';
  const settings = getSettingsMap();
  const ips = getLanIps();
  const primaryIp = ips[0]?.address || 'localhost';
  const port = req.app.get('port') || 4000;
  const fallbackBase = settings.qr_base_url || `http://${primaryIp}:${port}`;
  const baseUrl = baseOverride || fallbackBase;
  const targetUrl = `${baseUrl}/menu?table=${encodeURIComponent(code)}`;

  try {
    const dataUrl = await QRCode.toDataURL(targetUrl, {
      width: 420,
      margin: 2,
      color: {
        dark: '#2E2E30',
        light: '#FAF9F6'
      }
    });
    res.json({ code, targetUrl, dataUrl });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Orders (Authenticated ERP roles)
router.get('/orders', requireAuth(['owner', 'kitchen', 'staff', 'cashier']), (req, res) => {
  const { status, table_code, payment_status } = req.query;
  let query = 'SELECT * FROM orders WHERE 1=1';
  const params = [];

  if (status && status !== 'all') {
    const statuses = String(status).split(',').map((s) => s.trim());
    query += ` AND status IN (${statuses.map(() => '?').join(',')})`;
    params.push(...statuses);
  }
  if (table_code) {
    query += ' AND table_code = ?';
    params.push(String(table_code).toUpperCase());
  }
  if (payment_status) {
    query += ' AND payment_status = ?';
    params.push(String(payment_status));
  }

  query += ' ORDER BY id DESC LIMIT 150';
  const orders = db.prepare(query).all(...params);
  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
  const enriched = orders.map((o) => ({ ...o, items: itemsStmt.all(o.id) }));
  res.json(enriched);
});

router.post('/orders', requireAuth(['owner', 'staff', 'cashier']), (req, res) => {
  const { table_code, customer_name, customer_phone, notes, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Order must contain at least one item' });
  }

  const customer = validateCustomerInfo(customer_name, customer_phone);
  if (customer.error) {
    return res.status(400).json({ error: customer.error });
  }

  const resolvedTable = String(table_code || 'TAKEAWAY').trim().toUpperCase();
  const tableRow = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(resolvedTable);
  if (!tableRow) {
    return res.status(400).json({ error: `Unknown table ${resolvedTable}` });
  }

  const settings = getSettingsMap();
  const taxRate = Number(settings.tax_rate || 5);
  let subtotal = 0;
  const resolvedItems = [];

  for (const entry of items) {
    const qty = Math.max(1, Math.min(50, Number(entry.quantity || 1)));
    const menuRow = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(entry.menu_item_id));
    if (!menuRow) return res.status(400).json({ error: 'Menu item not found' });
    subtotal += menuRow.price * qty;
    resolvedItems.push({
      menu_item_id: menuRow.id,
      item_name: menuRow.name,
      unit_price: menuRow.price,
      quantity: qty,
      notes: String(entry.notes || '').slice(0, 140)
    });
  }

  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const total = Number((subtotal + taxAmount).toFixed(2));
  const orderNumber = generateOrderNumber();

  const result = db
    .prepare(
      `INSERT INTO orders (
        order_number, table_code, customer_name, customer_phone, source, status, notes,
        subtotal, tax_rate, tax_amount, discount_amount, total, created_by
      ) VALUES (?, ?, ?, ?, 'pos', 'pending', ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      orderNumber,
      resolvedTable,
      customer.cleanName,
      customer.cleanPhone,
      String(notes || '').trim().slice(0, 200),
      subtotal,
      taxRate,
      taxAmount,
      total,
      req.user.name
    );

  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const item of resolvedItems) {
    insertItem.run(result.lastInsertRowid, item.menu_item_id, item.item_name, item.unit_price, item.quantity, item.notes);
  }

  if (resolvedTable !== 'TAKEAWAY') {
    db.prepare(`UPDATE cafe_tables SET status = 'occupied' WHERE code = ?`).run(resolvedTable);
    broadcastEvent('table:updated', { code: resolvedTable, status: 'occupied' });
  }

  const createdOrder = getOrderWithItems(result.lastInsertRowid);
  broadcastEvent('order:created', { order: createdOrder });
  res.status(201).json(createdOrder);
});

router.patch('/orders/:id/status', requireAuth(['owner', 'kitchen', 'staff', 'cashier']), (req, res) => {
  const orderId = Number(req.params.id);
  const { status } = req.body || {};
  const validStatuses = ['pending', 'preparing', 'ready', 'served', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!existing) return res.status(404).json({ error: 'Order not found' });

  db.prepare(`UPDATE orders SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
    status,
    orderId
  );

  if (status === 'cancelled') {
    maybeFreeTable(existing.table_code);
  }

  const updated = getOrderWithItems(orderId);
  broadcastEvent('order:updated', { order: updated });
  res.json(updated);
});

router.post('/orders/:id/items', requireAuth(['owner', 'staff', 'cashier']), (req, res) => {
  const orderId = Number(req.params.id);
  const { items } = req.body || {};
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  if (existing.payment_status === 'paid') {
    return res.status(400).json({ error: 'Cannot add items to a paid order' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No items provided' });
  }

  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const entry of items) {
    const qty = Math.max(1, Math.min(50, Number(entry.quantity || 1)));
    const menuRow = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(entry.menu_item_id));
    if (!menuRow) return res.status(400).json({ error: 'Menu item not found' });
    insertItem.run(orderId, menuRow.id, menuRow.name, menuRow.price, qty, String(entry.notes || '').slice(0, 140));
  }

  const allItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
  const subtotal = allItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const taxAmount = Number(((subtotal * existing.tax_rate) / 100).toFixed(2));
  const total = Math.max(0, Number((subtotal + taxAmount - existing.discount_amount).toFixed(2)));
  const nextStatus = existing.status === 'served' ? 'preparing' : existing.status;

  db.prepare(
    `UPDATE orders SET subtotal = ?, tax_amount = ?, total = ?, status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(subtotal, taxAmount, total, nextStatus, orderId);

  const updated = getOrderWithItems(orderId);
  broadcastEvent('order:updated', { order: updated });
  res.json(updated);
});

router.post('/orders/:id/pay', requireAuth(['owner', 'cashier']), (req, res) => {
  const orderId = Number(req.params.id);
  const { payment_method, discount_amount, cash_tendered } = req.body || {};
  if (!['cash', 'upi', 'card'].includes(payment_method)) {
    return res.status(400).json({ error: 'Payment method must be cash, upi, or card' });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  if (existing.payment_status === 'paid') {
    return res.status(400).json({ error: 'Order is already paid' });
  }

  const discount = Math.max(0, Number(discount_amount || 0));
  const netSubtotal = Math.max(0, existing.subtotal - discount);
  const taxAmount = Number(((netSubtotal * existing.tax_rate) / 100).toFixed(2));
  const total = Number((netSubtotal + taxAmount).toFixed(2));
  const tendered = payment_method === 'cash' ? Math.max(total, Number(cash_tendered || total)) : total;
  const changeDue = payment_method === 'cash' ? Number((tendered - total).toFixed(2)) : 0;

  db.prepare(
    `UPDATE orders SET
      discount_amount = ?,
      tax_amount = ?,
      total = ?,
      payment_method = ?,
      payment_status = 'paid',
      status = 'paid',
      cash_tendered = ?,
      change_due = ?,
      paid_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?`
  ).run(discount, taxAmount, total, payment_method, tendered, changeDue, orderId);

  maybeFreeTable(existing.table_code);

  const updated = getOrderWithItems(orderId);
  broadcastEvent('order:updated', { order: updated });
  res.json(updated);
});

// Menu Management
router.get('/menu', requireAuth(), (req, res) => {
  const items = db.prepare('SELECT * FROM menu_items ORDER BY category ASC, name ASC').all();
  res.json(items);
});

router.post('/menu', requireAuth(['owner']), (req, res) => {
  const { name, category, description, price, prep_minutes, dietary, emoji, image_url, is_bestseller, available } = req.body || {};
  if (!name || !category || price === undefined) {
    return res.status(400).json({ error: 'Name, category, and price are required' });
  }
  const result = db
    .prepare(
      `INSERT INTO menu_items (name, category, description, price, prep_minutes, dietary, emoji, image_url, is_bestseller, available)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(name).trim(),
      String(category).trim(),
      String(description || '').trim(),
      Number(price),
      Number(prep_minutes || 8),
      ['veg', 'vegan', 'non-veg'].includes(dietary) ? dietary : 'veg',
      String(emoji || '☕'),
      String(image_url || '').trim(),
      is_bestseller ? 1 : 0,
      available === false ? 0 : 1
    );
  const created = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(result.lastInsertRowid);
  broadcastEvent('menu:updated', { item: created });
  res.status(201).json(created);
});

router.put('/menu/:id', requireAuth(['owner']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Menu item not found' });

  const { name, category, description, price, prep_minutes, dietary, emoji, image_url, is_bestseller, available } = req.body || {};
  db.prepare(
    `UPDATE menu_items SET name=?, category=?, description=?, price=?, prep_minutes=?, dietary=?, emoji=?, image_url=?, is_bestseller=?, available=? WHERE id=?`
  ).run(
    name !== undefined ? String(name).trim() : existing.name,
    category !== undefined ? String(category).trim() : existing.category,
    description !== undefined ? String(description).trim() : existing.description,
    price !== undefined ? Number(price) : existing.price,
    prep_minutes !== undefined ? Number(prep_minutes) : existing.prep_minutes,
    dietary !== undefined ? dietary : existing.dietary,
    emoji !== undefined ? emoji : existing.emoji,
    image_url !== undefined ? String(image_url).trim() : existing.image_url,
    is_bestseller !== undefined ? (is_bestseller ? 1 : 0) : existing.is_bestseller,
    available !== undefined ? (available ? 1 : 0) : existing.available,
    id
  );
  const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  broadcastEvent('menu:updated', { item: updated });
  res.json(updated);
});

router.patch('/menu/:id/availability', requireAuth(['owner', 'kitchen']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Menu item not found' });

  const nextAvailable = req.body?.available !== undefined ? (req.body.available ? 1 : 0) : existing.available ? 0 : 1;
  db.prepare('UPDATE menu_items SET available = ? WHERE id = ?').run(nextAvailable, id);
  const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  broadcastEvent('menu:updated', { item: updated });
  res.json(updated);
});

router.delete('/menu/:id', requireAuth(['owner']), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
  broadcastEvent('menu:updated', { deletedId: id });
  res.json({ ok: true });
});

// Tables
router.get('/tables', requireAuth(), (req, res) => {
  const tables = db.prepare('SELECT * FROM cafe_tables ORDER BY id ASC').all();
  res.json(tables);
});

router.post('/tables', requireAuth(['owner']), (req, res) => {
  const { code, name, seats, zone } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code and name are required' });
  try {
    const result = db
      .prepare('INSERT INTO cafe_tables (code, name, seats, zone) VALUES (?, ?, ?, ?)')
      .run(String(code).trim().toUpperCase(), String(name).trim(), Number(seats || 4), String(zone || 'Main Hall'));
    const created = db.prepare('SELECT * FROM cafe_tables WHERE id = ?').get(result.lastInsertRowid);
    broadcastEvent('table:updated', { code: created.code });
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: 'Table code already exists' });
  }
});

router.patch('/tables/:code', requireAuth(['owner', 'staff', 'cashier']), (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const table = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(code);
  if (!table) return res.status(404).json({ error: 'Table not found' });

  const { status, staff_call } = req.body || {};
  const nextStatus = ['available', 'occupied', 'bill_requested'].includes(status) ? status : table.status;
  const nextCall = staff_call !== undefined ? (staff_call ? 1 : 0) : table.staff_call;

  db.prepare('UPDATE cafe_tables SET status = ?, staff_call = ? WHERE code = ?').run(nextStatus, nextCall, code);
  const updated = db.prepare('SELECT * FROM cafe_tables WHERE code = ?').get(code);
  broadcastEvent('table:updated', { code, status: nextStatus });
  res.json(updated);
});

router.delete('/tables/:id', requireAuth(['owner']), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM cafe_tables WHERE id = ?').run(id);
  broadcastEvent('table:updated', {});
  res.json({ ok: true });
});

// Inventory
router.get('/inventory', requireAuth(['owner', 'kitchen']), (req, res) => {
  const items = db.prepare('SELECT * FROM inventory_items ORDER BY (quantity <= reorder_level) DESC, name ASC').all();
  res.json(items);
});

router.post('/inventory', requireAuth(['owner']), (req, res) => {
  const { name, category, unit, quantity, reorder_level, cost_per_unit, supplier } = req.body || {};
  if (!name || !unit) return res.status(400).json({ error: 'Name and unit required' });
  const result = db
    .prepare(
      `INSERT INTO inventory_items (name, category, unit, quantity, reorder_level, cost_per_unit, supplier)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(name).trim(),
      String(category || 'Pantry'),
      String(unit).trim(),
      Number(quantity || 0),
      Number(reorder_level || 10),
      Number(cost_per_unit || 0),
      String(supplier || '')
    );
  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(created);
});

router.patch('/inventory/:id', requireAuth(['owner', 'kitchen']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Inventory item not found' });

  const { quantity, delta, reorder_level, cost_per_unit, supplier } = req.body || {};
  let nextQty = existing.quantity;
  if (delta !== undefined) {
    nextQty = Math.max(0, Number((existing.quantity + Number(delta)).toFixed(2)));
  } else if (quantity !== undefined) {
    nextQty = Math.max(0, Number(quantity));
  }

  db.prepare(
    `UPDATE inventory_items SET quantity=?, reorder_level=?, cost_per_unit=?, supplier=?, updated_at=datetime('now', 'localtime') WHERE id=?`
  ).run(
    nextQty,
    reorder_level !== undefined ? Number(reorder_level) : existing.reorder_level,
    cost_per_unit !== undefined ? Number(cost_per_unit) : existing.cost_per_unit,
    supplier !== undefined ? String(supplier) : existing.supplier,
    id
  );
  const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.json(updated);
});

router.delete('/inventory/:id', requireAuth(['owner']), (req, res) => {
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Users (Owner)
router.get('/users', requireAuth(['owner']), (req, res) => {
  const users = db
    .prepare('SELECT id, name, username, role, pin, active, created_at FROM users ORDER BY id ASC')
    .all();
  res.json(users);
});

router.post('/users', requireAuth(['owner']), (req, res) => {
  const { name, username, role, pin, password } = req.body || {};
  if (!name || !username || !role || !pin || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (!['owner', 'kitchen', 'staff', 'cashier'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  try {
    const result = db
      .prepare('INSERT INTO users (name, username, role, pin, password_hash) VALUES (?, ?, ?, ?, ?)')
      .run(
        String(name).trim(),
        String(username).trim().toLowerCase(),
        role,
        String(pin).trim(),
        hashPassword(String(password))
      );
    const created = db
      .prepare('SELECT id, name, username, role, pin, active, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch {
    res.status(400).json({ error: 'Username already exists' });
  }
});

router.patch('/users/:id', requireAuth(['owner']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'User not found' });

  const { active, pin, password, name } = req.body || {};
  db.prepare('UPDATE users SET name=?, pin=?, active=?, password_hash=? WHERE id=?').run(
    name !== undefined ? String(name).trim() : existing.name,
    pin !== undefined ? String(pin).trim() : existing.pin,
    active !== undefined ? (active ? 1 : 0) : existing.active,
    password ? hashPassword(String(password)) : existing.password_hash,
    id
  );
  const updated = db
    .prepare('SELECT id, name, username, role, pin, active, created_at FROM users WHERE id = ?')
    .get(id);
  res.json(updated);
});

// Settings (Owner)
router.get('/settings', requireAuth(['owner', 'cashier', 'staff']), (req, res) => {
  res.json(getSettingsMap());
});

router.put('/settings', requireAuth(['owner']), (req, res) => {
  const allowedKeys = ['cafe_name', 'tagline', 'currency_symbol', 'tax_rate', 'upi_id', 'qr_base_url'];
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      upsert.run(key, String(req.body[key]).trim());
    }
  }
  res.json(getSettingsMap());
});

// Analytics Summary (Owner / Cashier)
router.get('/analytics/summary', requireAuth(['owner', 'cashier']), (req, res) => {
  const paidOrders = db
    .prepare(`SELECT * FROM orders WHERE payment_status = 'paid' ORDER BY id DESC`)
    .all();
  const activeOrders = db
    .prepare(`SELECT * FROM orders WHERE status IN ('pending', 'preparing', 'ready', 'served')`)
    .all();

  const totalRevenue = paidOrders.reduce((s, o) => s + o.total, 0);
  const totalTax = paidOrders.reduce((s, o) => s + o.tax_amount, 0);
  const avgTicket = paidOrders.length ? totalRevenue / paidOrders.length : 0;

  const paymentSplit = { cash: 0, upi: 0, card: 0 };
  for (const o of paidOrders) {
    if (o.payment_method && paymentSplit[o.payment_method] !== undefined) {
      paymentSplit[o.payment_method] += o.total;
    }
  }

  const topItems = db
    .prepare(
      `SELECT oi.item_name, SUM(oi.quantity) as qty, SUM(oi.unit_price * oi.quantity) as revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY oi.item_name
       ORDER BY qty DESC
       LIMIT 6`
    )
    .all();

  const categorySales = db
    .prepare(
      `SELECT COALESCE(m.category, 'Other') as category, SUM(oi.unit_price * oi.quantity) as revenue, SUM(oi.quantity) as qty
       FROM order_items oi
       LEFT JOIN menu_items m ON m.id = oi.menu_item_id
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY category
       ORDER BY revenue DESC`
    )
    .all();

  const lowStock = db.prepare('SELECT * FROM inventory_items WHERE quantity <= reorder_level').all();
  const qrOrdersCount = db.prepare(`SELECT COUNT(*) as cnt FROM orders WHERE source = 'qr'`).get().cnt;
  const posOrdersCount = db.prepare(`SELECT COUNT(*) as cnt FROM orders WHERE source = 'pos'`).get().cnt;

  res.json({
    totalRevenue: Number(totalRevenue.toFixed(2)),
    totalTax: Number(totalTax.toFixed(2)),
    paidCount: paidOrders.length,
    activeCount: activeOrders.length,
    avgTicket: Number(avgTicket.toFixed(2)),
    paymentSplit,
    topItems,
    categorySales,
    lowStock,
    sourceSplit: { qr: qrOrdersCount, pos: posOrdersCount }
  });
});

module.exports = router;
