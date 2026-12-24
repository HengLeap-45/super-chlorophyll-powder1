// One-time import of orders.json / messages.json from the old JSON-file server.
// Usage: node scripts/import-legacy.js [path-to-data-folder]
// Safe to re-run: existing rows are skipped.
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('../server/config');
const { openDatabase } = require('../server/db');

const dataDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data'));
const readList = (name) => {
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};

const config = loadConfig();
const db = openDatabase(config.dbPath);
const orders = readList('orders.json');
const messages = readList('messages.json');

const insertOrder = db.prepare(`INSERT OR IGNORE INTO orders (
  id, customer_name, phone, telegram, address, district, province, sku, product_name,
  quantity, currency, payment_method, notes, status, telegram_status, created_at, updated_at
) VALUES (
  @id, @name, @phone, @telegram, @address, @district, @province, 'SCP-SINGLE', 'Super Chlorophyll Powder',
  @quantity, @currency, 'CASH_ON_DELIVERY', @notes, 'NEW', 'legacy', @createdAt, @createdAt
)`);
const insertMessage = db.prepare(`INSERT INTO contact_messages (name, email, message, telegram_status, created_at)
  SELECT @name, @email, @message, 'legacy', @createdAt
  WHERE NOT EXISTS (SELECT 1 FROM contact_messages WHERE created_at = @createdAt AND message = @message)`);

const run = db.transaction(() => {
  let o = 0;
  for (const r of orders) {
    const info = insertOrder.run({
      id: r.orderId,
      name: r.name || '',
      phone: r.phone || '',
      telegram: r.telegram || '',
      address: r.address || '',
      district: r.district || '',
      province: r.province || '',
      quantity: Number(r.quantity) || 1,
      currency: r.currency === 'KHR' ? 'KHR' : 'USD',
      notes: r.message || '',
      createdAt: r.createdAt || new Date().toISOString(),
    });
    o += info.changes;
  }
  let m = 0;
  for (const r of messages) {
    const info = insertMessage.run({
      name: r.name || '',
      email: r.email || '',
      message: r.message || '',
      createdAt: r.createdAt || new Date().toISOString(),
    });
    m += info.changes;
  }
  return { o, m };
});

const { o, m } = run();
console.log(`Imported ${o} of ${orders.length} orders and ${m} of ${messages.length} messages from ${dataDir}`);
db.close();
