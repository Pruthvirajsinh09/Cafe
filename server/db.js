const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const DB_PATH = path.join(__dirname, 'cafe.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, original] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(original, 'hex');
  if (derived.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derived, originalBuf);
}

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('owner', 'kitchen', 'staff', 'cashier')),
      pin TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS cafe_tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      seats INTEGER NOT NULL DEFAULT 4,
      zone TEXT NOT NULL DEFAULT 'Main Hall',
      status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'occupied', 'bill_requested')),
      staff_call INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      prep_minutes INTEGER NOT NULL DEFAULT 8,
      dietary TEXT NOT NULL DEFAULT 'veg' CHECK(dietary IN ('veg', 'vegan', 'non-veg')),
      emoji TEXT NOT NULL DEFAULT '☕',
      image_url TEXT NOT NULL DEFAULT '',
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Pantry',
      unit TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 10,
      cost_per_unit REAL NOT NULL DEFAULT 0,
      supplier TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      table_code TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT 'Guest',
      customer_phone TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'qr' CHECK(source IN ('qr', 'pos')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'preparing', 'ready', 'served', 'paid', 'cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 5,
      tax_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      payment_method TEXT,
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid', 'paid')),
      cash_tendered REAL DEFAULT 0,
      change_due REAL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'Customer QR',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT ''
    );
  `);

  const menuCols = db.prepare('PRAGMA table_info(menu_items)').all();
  if (!menuCols.some((c) => c.name === 'image_url')) {
    db.exec(`ALTER TABLE menu_items ADD COLUMN image_url TEXT NOT NULL DEFAULT ''`);
  }

  seedInitialData();
}

function seedInitialData() {
  const existingSettings = db.prepare('SELECT COUNT(*) as cnt FROM settings').get();
  if (existingSettings.cnt === 0) {
    const secret = crypto.randomBytes(32).toString('hex');
    const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    insertSetting.run('auth_secret', secret);
    insertSetting.run('cafe_name', 'Dayro Cafe');
    insertSetting.run('tagline', 'Artisanal Coffee | Fresh Brunch | Craft Coolers');
    insertSetting.run('currency_symbol', '\u20B9');
    insertSetting.run('tax_rate', '5');
    insertSetting.run('upi_id', 'dayrocafe@upi');
    insertSetting.run('qr_base_url', '');
  } else {
    db.prepare(
      `UPDATE settings SET value = 'Dayro Cafe' WHERE key = 'cafe_name' AND value IN ('Peach & Crimson Roastery', 'Mehfil Cafe', 'Fursat Cafe')`
    ).run();
    db.prepare(
      `UPDATE settings SET value = 'dayrocafe@upi' WHERE key = 'upi_id' AND value IN ('peachcrimson@upi', 'mehfilcafe@upi', 'fursatcafe@upi')`
    ).run();
    db.prepare(`UPDATE settings SET value = 'Artisanal Coffee | Fresh Brunch | Craft Coolers' WHERE key = 'tagline'`).run();
    db.prepare(`UPDATE settings SET value = ? WHERE key = 'currency_symbol'`).run('\u20B9');
  }

  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get();
  if (existingUsers.cnt === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (name, username, role, pin, password_hash) VALUES (?, ?, ?, ?, ?)'
    );
    insertUser.run('Aarav Mehta', 'owner', 'owner', '1111', hashPassword('owner123'));
    insertUser.run('Chef Maya Rao', 'kitchen', 'kitchen', '2222', hashPassword('kitchen123'));
    insertUser.run('Rohan Verma', 'staff', 'staff', '3333', hashPassword('staff123'));
    insertUser.run('Neha Kapoor', 'cashier', 'cashier', '4444', hashPassword('cashier123'));
  }

  const existingTables = db.prepare('SELECT COUNT(*) as cnt FROM cafe_tables').get();
  if (existingTables.cnt === 0) {
    const insertTable = db.prepare(
      'INSERT INTO cafe_tables (code, name, seats, zone, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertTable.run('T1', 'Table 1 (Window)', 2, 'Window', 'occupied');
    insertTable.run('T2', 'Table 2 (Window)', 2, 'Window', 'available');
    insertTable.run('T3', 'Table 3 (Center)', 4, 'Main Hall', 'occupied');
    insertTable.run('T4', 'Table 4 (Center)', 4, 'Main Hall', 'available');
    insertTable.run('T5', 'Table 5 (Booth)', 6, 'Lounge', 'available');
    insertTable.run('T6', 'Table 6 (Booth)', 6, 'Lounge', 'available');
    insertTable.run('P1', 'Patio 1', 4, 'Garden Patio', 'available');
    insertTable.run('P2', 'Patio 2', 4, 'Garden Patio', 'available');
    insertTable.run('TAKEAWAY', 'Takeaway Counter', 1, 'Counter', 'available');
  }

  const menuImageMap = {
    'Crimson Berry Espresso Tonic': '/images/menu/crimson-espresso-tonic.jpg',
    'Velvet Peach Flat White': '/images/menu/peach-flat-white.jpg',
    'Classic Cappuccino': '/images/menu/classic-cappuccino.jpg',
    'Oat Caramel Cortado': '/images/menu/caramel-cortado.jpg',
    'Zesty Lime Matcha Fizz': '/images/menu/lime-matcha-fizz.jpg',
    'Peach Mint Cold Brew': '/images/menu/peach-cold-brew.jpg',
    'Iced Vietnamese Latte': '/images/menu/vietnamese-iced-latte.jpg',
    'Strawberry Crimson Smoothie': '/images/menu/strawberry-smoothie.jpg',
    'Spiced Peach Iced Tea': '/images/menu/peach-iced-tea.jpg',
    'Almond Butter Croissant': '/images/menu/almond-croissant.jpg',
    'Crimson Velvet Muffin': '/images/menu/crimson-muffin.jpg',
    'Cinnamon Peach Brioche': '/images/menu/peach-brioche.jpg',
    'Avocado Lime Sourdough': '/images/menu/avocado-sourdough.jpg',
    'Truffle Mushroom Panini': '/images/menu/mushroom-panini.jpg',
    'Peri-Peri Chicken Croissant Melt': '/images/menu/chicken-croissant-melt.jpg',
    'Berry Granola Acai Bowl': '/images/menu/berry-acai-bowl.jpg'
  };

  const existingMenu = db.prepare('SELECT COUNT(*) as cnt FROM menu_items').get();
  if (existingMenu.cnt === 0) {
    const insertMenu = db.prepare(
      'INSERT INTO menu_items (name, category, description, price, prep_minutes, dietary, emoji, image_url, is_bestseller, available) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const items = [
      ['Crimson Berry Espresso Tonic', 'Espresso & Coffee', 'Double shot single-origin espresso layered over sparkling hibiscus crimson tonic.', 220, 5, 'vegan', '🍒', menuImageMap['Crimson Berry Espresso Tonic'], 1, 1],
      ['Velvet Peach Flat White', 'Espresso & Coffee', 'Silky micro-foam infused with roasted white peach caramel and double ristretto.', 210, 5, 'veg', '☕', menuImageMap['Velvet Peach Flat White'], 1, 1],
      ['Classic Cappuccino', 'Espresso & Coffee', 'Rich espresso balanced with steamed milk and velvety cocoa-dusted foam.', 170, 4, 'veg', '🫖', menuImageMap['Classic Cappuccino'], 0, 1],
      ['Oat Caramel Cortado', 'Espresso & Coffee', 'Equal parts bold espresso and textured barista oat milk with sea-salt caramel.', 195, 4, 'vegan', '🥛', menuImageMap['Oat Caramel Cortado'], 0, 1],
      ['Zesty Lime Matcha Fizz', 'Cold Brew & Iced', 'Ceremonial Uji matcha shaken with fresh kaffir lime juice and sparkling water.', 240, 5, 'vegan', '🍋', menuImageMap['Zesty Lime Matcha Fizz'], 1, 1],
      ['Peach Mint Cold Brew', 'Cold Brew & Iced', '18-hour cold-steeped Ethiopian roast muddled with ripe peach nectar and mint.', 215, 3, 'vegan', '🍑', menuImageMap['Peach Mint Cold Brew'], 1, 1],
      ['Iced Vietnamese Latte', 'Cold Brew & Iced', 'Dark roast drip over sweet condensed milk and crystal ice.', 200, 4, 'veg', '🧊', menuImageMap['Iced Vietnamese Latte'], 0, 1],
      ['Strawberry Crimson Smoothie', 'Smoothies & Tea', 'Blended strawberries, pomegranate, Greek yogurt, and chia crunch.', 230, 5, 'veg', '🍓', menuImageMap['Strawberry Crimson Smoothie'], 0, 1],
      ['Spiced Peach Iced Tea', 'Smoothies & Tea', 'Assam black tea brewed cold with ginger, cinnamon, and white peach puree.', 165, 3, 'vegan', '🍹', menuImageMap['Spiced Peach Iced Tea'], 0, 1],
      ['Almond Butter Croissant', 'Artisan Bakery', 'Flaky laminated French butter croissant filled with toasted almond frangipane.', 185, 4, 'veg', '🥐', menuImageMap['Almond Butter Croissant'], 1, 1],
      ['Crimson Velvet Muffin', 'Artisan Bakery', 'Warm red cocoa crumb muffin with whipped cream cheese frosting core.', 160, 3, 'veg', '🧁', menuImageMap['Crimson Velvet Muffin'], 0, 1],
      ['Cinnamon Peach Brioche', 'Artisan Bakery', 'Caramelized brioche bun glazed with spiced peach compote.', 175, 4, 'veg', '🥯', menuImageMap['Cinnamon Peach Brioche'], 0, 1],
      ['Avocado Lime Sourdough', 'Brunch & Bowls', 'Smashed Hass avocado, lime zest, chili flakes, and microgreens on toasted sourdough.', 295, 10, 'vegan', '🥑', menuImageMap['Avocado Lime Sourdough'], 1, 1],
      ['Truffle Mushroom Panini', 'Brunch & Bowls', 'Sauteed wild mushrooms, aged cheddar, and herb pesto pressed in ciabatta.', 320, 12, 'veg', '🥪', menuImageMap['Truffle Mushroom Panini'], 0, 1],
      ['Peri-Peri Chicken Croissant Melt', 'Brunch & Bowls', 'Grilled spiced chicken, melted mozzarella, and pickled jalapenos in warm croissant.', 345, 12, 'non-veg', '🍗', menuImageMap['Peri-Peri Chicken Croissant Melt'], 1, 1],
      ['Berry Granola Acai Bowl', 'Brunch & Bowls', 'Chilled acai blend topped with house-baked oat granola, kiwi, and honey drizzle.', 310, 7, 'veg', '🥣', menuImageMap['Berry Granola Acai Bowl'], 0, 1]
    ];
    for (const item of items) {
      insertMenu.run(...item);
    }
  } else {
    const updateImg = db.prepare(`UPDATE menu_items SET image_url = ? WHERE name = ? AND (image_url IS NULL OR image_url = '')`);
    for (const [name, imgPath] of Object.entries(menuImageMap)) {
      updateImg.run(imgPath, name);
    }
  }

  const existingInventory = db.prepare('SELECT COUNT(*) as cnt FROM inventory_items').get();
  if (existingInventory.cnt === 0) {
    const insertInv = db.prepare(
      'INSERT INTO inventory_items (name, category, unit, quantity, reorder_level, cost_per_unit, supplier) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertInv.run('Single-Origin Espresso Beans', 'Coffee', 'kg', 18.5, 5, 1200, 'Blue Tokai Wholesale');
    insertInv.run('Barista Oat Milk', 'Dairy & Alt', 'liters', 9, 12, 210, 'Oatcraft Supply');
    insertInv.run('Full Cream Milk', 'Dairy & Alt', 'liters', 34, 15, 68, 'Valley Fresh Dairy');
    insertInv.run('White Peach Puree', 'Syrups & Purees', 'liters', 6.5, 4, 480, 'Monin India');
    insertInv.run('Fresh Limes', 'Produce', 'kg', 3.2, 5, 140, 'GreenBasket Farms');
    insertInv.run('Uji Matcha Powder', 'Tea & Matcha', 'kg', 2.4, 1, 3200, 'Kyoto Leaf Co.');
    insertInv.run('Hass Avocados', 'Produce', 'pcs', 14, 15, 95, 'GreenBasket Farms');
    insertInv.run('Artisan Sourdough Loaves', 'Bakery', 'loaves', 12, 6, 160, 'Crust & Crumb Bakery');
    insertInv.run('Butter Croissant Dough', 'Bakery', 'pcs', 40, 20, 55, 'Crust & Crumb Bakery');
    insertInv.run('Hibiscus Crimson Syrup', 'Syrups & Purees', 'liters', 7, 3, 420, 'Monin India');
  }

  const existingOrders = db.prepare('SELECT COUNT(*) as cnt FROM orders').get();
  if (existingOrders.cnt === 0) {
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_number, table_code, customer_name, source, status, notes,
        subtotal, tax_rate, tax_amount, discount_amount, total,
        payment_method, payment_status, cash_tendered, change_due, created_by, paid_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    // 2 completed paid orders for today's analytics
    const o1 = insertOrder.run(
      'ORD-1001', 'T2', 'Ananya', 'qr', 'paid', '',
      430, 5, 21.5, 0, 451.5, 'upi', 'paid', 0, 0, 'Customer QR',
      new Date(Date.now() - 1000 * 60 * 110).toISOString().slice(0, 19).replace('T', ' ')
    );
    insertOrderItem.run(o1.lastInsertRowid, 1, 'Crimson Berry Espresso Tonic', 220, 1, 'Less ice');
    insertOrderItem.run(o1.lastInsertRowid, 2, 'Velvet Peach Flat White', 210, 1, 'Extra hot');

    const o2 = insertOrder.run(
      'ORD-1002', 'T4', 'Kabir', 'pos', 'paid', 'Birthday pastry',
      640, 5, 32, 0, 672, 'card', 'paid', 0, 0, 'Rohan Verma',
      new Date(Date.now() - 1000 * 60 * 55).toISOString().slice(0, 19).replace('T', ' ')
    );
    insertOrderItem.run(o2.lastInsertRowid, 13, 'Avocado Lime Sourdough', 295, 1, '');
    insertOrderItem.run(o2.lastInsertRowid, 15, 'Peri-Peri Chicken Croissant Melt', 345, 1, 'Spicy');

    // 2 live active orders (T1 preparing, T3 ready to serve)
    const o3 = insertOrder.run(
      'ORD-1003', 'T1', 'Priya & Sam', 'qr', 'preparing', 'Serve coffee first',
      455, 5, 22.75, 0, 477.75, null, 'unpaid', 0, 0, 'Customer QR', null
    );
    insertOrderItem.run(o3.lastInsertRowid, 5, 'Zesty Lime Matcha Fizz', 240, 1, 'Less sugar');
    insertOrderItem.run(o3.lastInsertRowid, 6, 'Peach Mint Cold Brew', 215, 1, '');

    const o4 = insertOrder.run(
      'ORD-1004', 'T3', 'Vikram', 'pos', 'ready', '',
      505, 5, 25.25, 0, 530.25, null, 'unpaid', 0, 0, 'Rohan Verma', null
    );
    insertOrderItem.run(o4.lastInsertRowid, 14, 'Truffle Mushroom Panini', 320, 1, 'Cut in half');
    insertOrderItem.run(o4.lastInsertRowid, 10, 'Almond Butter Croissant', 185, 1, 'Warm');
  }
}

module.exports = {
  db,
  initDatabase,
  hashPassword,
  verifyPassword
};
