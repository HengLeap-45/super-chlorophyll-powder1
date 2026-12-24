const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createMessengerClient, MessengerError, MAX_TEXT_LENGTH } = require('../server/services/messenger');

test('messenger client sends Bearer auth header and truncates long messages', async () => {
  let captured = null;
  const client = createMessengerClient({
    pageAccessToken: 'secret-fb-token',
    recipientId: '1234567890',
    apiVersion: 'v21.0',
    fetchImpl: async (url, init) => {
      captured = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ message_id: 'm_mid_abc' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(client.configured, true);
  const longText = 'A'.repeat(MAX_TEXT_LENGTH + 250);
  const id = await client.sendMessage(longText);
  assert.equal(id, 'm_mid_abc');
  assert.equal(captured.url, 'https://graph.facebook.com/v21.0/me/messages');
  assert.equal(captured.init.headers.Authorization, 'Bearer secret-fb-token');
  assert.equal(captured.body.recipient.id, '1234567890');
  assert.equal(captured.body.messaging_type, 'RESPONSE');
  assert.equal(captured.body.message.text.length, MAX_TEXT_LENGTH);
});

test('messenger client includes message tag when configured', async () => {
  let captured = null;
  const client = createMessengerClient({
    pageAccessToken: 'tok',
    recipientId: '999',
    messageTag: 'CONFIRMED_EVENT_UPDATE',
    fetchImpl: async (_url, init) => {
      captured = JSON.parse(init.body);
      return new Response(JSON.stringify({ message_id: 'm_1' }), { status: 200 });
    },
  });

  await client.sendMessage('New order');
  assert.equal(captured.messaging_type, 'MESSAGE_TAG');
  assert.equal(captured.tag, 'CONFIRMED_EVENT_UPDATE');
});

test('messenger client redacts page access token in error messages and marks 5xx retryable', async () => {
  const secret = 'EAAG-very-secret-token';
  const client = createMessengerClient({
    pageAccessToken: secret,
    recipientId: '123',
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { message: `bad token ${secret}` } }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
  });

  await assert.rejects(
    () => client.sendMessage('hello'),
    (err) => {
      assert.ok(err instanceof MessengerError);
      assert.equal(err.retryable, true);
      assert.doesNotMatch(err.message, /EAAG-very-secret-token/);
      assert.match(err.message, /\[redacted\]/);
      return true;
    }
  );
});

test('messenger client reports unconfigured when credentials are missing', async () => {
  const client = createMessengerClient({ pageAccessToken: '', recipientId: '' });
  assert.equal(client.configured, false);
  await assert.rejects(() => client.sendMessage('hi'), MessengerError);
});

test('openDatabase migrates legacy orders and contact_messages tables without messenger columns', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const Database = require('better-sqlite3');
  const { openDatabase } = require('../server/db');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scp-db-'));
  const file = path.join(tmpDir, 'orders.db');
  try {
    const oldDb = new Database(file);
    oldDb.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT NOT NULL,
        district TEXT NOT NULL,
        province TEXT NOT NULL,
        sku TEXT NOT NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE contact_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO orders (id, customer_name, phone, address, district, province, sku, product_name, quantity, created_at, updated_at)
      VALUES ('ORD-OLD-1', 'Sokha', '+85512345678', 'St 1', 'D', 'PP', 'SCP-SINGLE', 'Chlorophyll', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);
    oldDb.close();

    const migrated = openDatabase(file);
    const row = migrated.prepare('SELECT id, messenger_status FROM orders WHERE id = ?').get('ORD-OLD-1');
    assert.equal(row.messenger_status, 'skipped');
    const contactCols = migrated.prepare('PRAGMA table_info(contact_messages)').all().map((c) => c.name);
    assert.ok(contactCols.includes('messenger_status'));
    assert.ok(contactCols.includes('messenger_message_id'));
    migrated.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
