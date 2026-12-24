const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const TG = `CHECK (telegram_status IN ('pending','sent','failed','legacy'))`;
const MSG = `CHECK (messenger_status IN ('pending','sent','failed','skipped','legacy'))`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE,
  request_hash TEXT,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  telegram TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  district TEXT NOT NULL,
  province TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','KHR')),
  unit_price_cents INTEGER,
  subtotal_cents INTEGER,
  discount_cents INTEGER,
  delivery_fee_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER,
  promo_code TEXT,
  payment_method TEXT NOT NULL DEFAULT 'CASH_ON_DELIVERY',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW','CONFIRMED','PACKED','SHIPPED','DELIVERED','CANCELLED')),
  telegram_status TEXT NOT NULL DEFAULT 'pending' ${TG},
  telegram_error TEXT,
  telegram_attempts INTEGER NOT NULL DEFAULT 0,
  telegram_message_id INTEGER,
  telegram_sent_at TEXT,
  messenger_status TEXT NOT NULL DEFAULT 'skipped' ${MSG},
  messenger_error TEXT,
  messenger_attempts INTEGER NOT NULL DEFAULT 0,
  messenger_message_id TEXT,
  messenger_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_phone_sku_created ON orders(phone, sku, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);

CREATE TABLE IF NOT EXISTS order_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  public_note TEXT NOT NULL DEFAULT '',
  internal_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id);

CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  telegram_status TEXT NOT NULL DEFAULT 'pending' ${TG},
  telegram_error TEXT,
  telegram_attempts INTEGER NOT NULL DEFAULT 0,
  telegram_message_id INTEGER,
  telegram_sent_at TEXT,
  messenger_status TEXT NOT NULL DEFAULT 'skipped' ${MSG},
  messenger_error TEXT,
  messenger_attempts INTEGER NOT NULL DEFAULT 0,
  messenger_message_id TEXT,
  messenger_sent_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_counters (
  day TEXT PRIMARY KEY,
  seq INTEGER NOT NULL
);
`;

const MESSENGER_COLUMNS = [
  ['messenger_status', `TEXT NOT NULL DEFAULT 'skipped' ${MSG}`],
  ['messenger_error', 'TEXT'],
  ['messenger_attempts', 'INTEGER NOT NULL DEFAULT 0'],
  ['messenger_message_id', 'TEXT'],
  ['messenger_sent_at', 'TEXT'],
];

function ensureMessengerColumns(db, table) {
  const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
  for (const [col, def] of MESSENGER_COLUMNS) {
    if (!existing.has(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  }
}

function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(SCHEMA);
  ensureMessengerColumns(db, 'orders');
  ensureMessengerColumns(db, 'contact_messages');
  return db;
}

module.exports = { openDatabase };
