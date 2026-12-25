const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeHarness, startServer, call, storefrontOrder, PRICED_CATALOG } = require('./helpers');
const { DEFAULT_CATALOG } = require('../server/catalog');

async function withServer(opts, fn) {
  const h = makeHarness(opts);
  const srv = await startServer(h);
  try {
    await fn({ h, base: srv.base });
  } finally {
    await h.notifier.drain();
    await srv.close();
    h.db.close();
  }
}

test('storefront order is saved with server-computed totals and the ORD ID format', async () => {
  await withServer({ deliveryFeeCents: 100 }, async ({ h, base }) => {
    const res = await call(base, 'POST', '/api/order', storefrontOrder({ promoCode: 'SAVE10' }));
    assert.equal(res.status, 201);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.orderId, 'ORD-20261224-0001');
    assert.equal(res.body.pricing.subtotalCents, 5000);
    assert.equal(res.body.pricing.discountCents, 500);
    assert.equal(res.body.pricing.totalCents, 4600);
    assert.equal(res.body.phone, '+85512345678');
    const row = h.db.prepare('SELECT * FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(row.telegram, '@sokha');
    assert.equal(row.total_cents, 4600);
  });
});

test('unpriced product is saved as a request with total to be confirmed', async () => {
  const unpricedCatalog = {
    ...DEFAULT_CATALOG,
    products: {
      'SCP-SINGLE': { ...DEFAULT_CATALOG.products['SCP-SINGLE'], unitPriceCents: null },
    },
  };
  await withServer({ catalog: unpricedCatalog }, async ({ h, base }) => {
    const res = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(res.status, 201);
    assert.equal(res.body.pricing.totalCents, null);
    await h.notifier.drain();
    assert.match(h.telegram.sent[0], /^💰 Total: Price to be confirmed$/m);
  });
});

test('client-injected price is rejected and nothing is saved', async () => {
  await withServer({}, async ({ base, h }) => {
    const res = await call(base, 'POST', '/api/order', { ...storefrontOrder(), totalCents: 1 });
    assert.equal(res.status, 400);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 0);
  });
});

test('sequential IDs increment within a day', async () => {
  await withServer({}, async ({ base }) => {
    const a = await call(base, 'POST', '/api/order', storefrontOrder({ phone: '015 111 222' }));
    const b = await call(base, 'POST', '/api/order', storefrontOrder({ phone: '016 333 444' }));
    assert.equal(a.body.orderId, 'ORD-20261224-0001');
    assert.equal(b.body.orderId, 'ORD-20261224-0002');
  });
});

test('Idempotency-Key replay returns the same order and does not notify twice', async () => {
  await withServer({}, async ({ base, h }) => {
    const headers = { 'Idempotency-Key': 'client-abc-12345' };
    const first = await call(base, 'POST', '/api/order', storefrontOrder(), headers);
    const second = await call(base, 'POST', '/api/order', storefrontOrder(), headers);
    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.body.orderId, first.body.orderId);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1);
    await h.notifier.drain();
    assert.equal(h.telegram.sent.length, 1);
  });
});

test('reusing an Idempotency-Key with different details is a conflict', async () => {
  await withServer({}, async ({ base }) => {
    const headers = { 'Idempotency-Key': 'client-xyz-98765' };
    await call(base, 'POST', '/api/order', storefrontOrder(), headers);
    const res = await call(base, 'POST', '/api/order', storefrontOrder({ quantity: 5 }), headers);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'IDEMPOTENCY_CONFLICT');
  });
});

test('a similar order within the window asks for confirmation; confirming saves it', async () => {
  await withServer({}, async ({ base, h }) => {
    const first = await call(base, 'POST', '/api/order', storefrontOrder());
    const dup = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'DUPLICATE_SUSPECTED');
    assert.equal(dup.body.error.details.existingOrderId, first.body.orderId);
    const confirmed = await call(base, 'POST', '/api/order', storefrontOrder({ confirmDuplicate: true }));
    assert.equal(confirmed.status, 201);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 2);
  });
});

test('a rejected duplicate does not consume an order number', async () => {
  await withServer({}, async ({ base }) => {
    await call(base, 'POST', '/api/order', storefrontOrder());
    const dup = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(dup.status, 409);
    const next = await call(base, 'POST', '/api/order', storefrontOrder({ phone: '097 000 111' }));
    assert.equal(next.body.orderId, 'ORD-20261224-0002');
  });
});

test('Telegram receives the exact order template after commit', async () => {
  await withServer({}, async ({ base, h }) => {
    await call(base, 'POST', '/api/order', storefrontOrder());
    await h.notifier.drain();
    const msg = h.telegram.sent[0];
    assert.match(msg, /^🛒 NEW ORDER — SUPER CHLOROPHYLL POWDER$/m);
    assert.match(msg, /^🆔 Order ID: ORD-20261224-0001$/m);
    assert.match(msg, /^👤 Customer: Sokha Chan$/m);
    assert.match(msg, /^📞 Phone: \+85512345678$/m);
    assert.match(msg, /^📍 Address: #12, Street 271, Tuol Svay Prey, Chamkar Mon, Phnom Penh$/m);
    assert.match(msg, /^📦 Product: Super Chlorophyll Powder$/m);
    assert.match(msg, /^🔢 Quantity: 2$/m);
    assert.match(msg, /^💰 Total: \$50\.00$/m);
    assert.match(msg, /^📅 Order Date: .+$/m);
    assert.match(msg, /^🔔 Status: NEW ORDER$/m);
    assert.equal(h.db.prepare('SELECT telegram_status FROM orders').get().telegram_status, 'sent');
  });
});

test('Telegram outage: order still saved and returned as 201, alert marked failed, admin can retry', async () => {
  await withServer({}, async ({ base, h }) => {
    h.telegram.mode = 'down';
    const res = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(res.status, 201);
    await h.notifier.drain();
    const row = h.db.prepare('SELECT * FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(row.telegram_status, 'failed');
    assert.match(row.telegram_error, /503/);
    assert.equal(row.telegram_attempts, 2);
    assert.equal(res.body.telegramStatus, undefined, 'customer receipt must not show alert state');

    h.telegram.mode = 'up';
    const key = 'test-admin-key-0123456789';
    const retry = await call(base, 'POST', `/api/orders/${res.body.orderId}/retry-telegram`, undefined, { 'X-Admin-Key': key });
    assert.equal(retry.status, 202);
    await h.notifier.drain();
    const after = h.db.prepare('SELECT telegram_status FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(after.telegram_status, 'sent');
    assert.equal(h.telegram.sent.length, 1);
  });
});

test('tracking needs the matching phone and reveals only public fields', async () => {
  await withServer({}, async ({ base, h }) => {
    const created = await call(base, 'POST', '/api/order', storefrontOrder());
    h.db.prepare(`UPDATE orders SET status = 'CONFIRMED' WHERE id = ?`).run(created.body.orderId);
    h.db.prepare(
      `INSERT INTO order_status_history (order_id, status, public_note, internal_note, created_at)
       VALUES (?, 'CONFIRMED', 'Confirmed', 'Call about gate code', ?)`
    ).run(created.body.orderId, new Date().toISOString());
    const ok = await call(base, 'POST', '/api/orders/track', { orderId: created.body.orderId, phone: '012 345 678' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'CONFIRMED');
    assert.equal(ok.body.customerName, 'S**** C***');
    assert.doesNotMatch(JSON.stringify(ok.body), /internal|gate code|telegram|phone/i);
  });
});

test('tracking returns the same 404 for a wrong phone and an unknown order', async () => {
  await withServer({}, async ({ base }) => {
    const created = await call(base, 'POST', '/api/order', storefrontOrder());
    const wrong = await call(base, 'POST', '/api/orders/track', { orderId: created.body.orderId, phone: '099 999 999' });
    const unknown = await call(base, 'POST', '/api/orders/track', { orderId: 'ORD-20261224-9999', phone: '012 345 678' });
    assert.equal(wrong.status, 404);
    assert.deepEqual(wrong.body, unknown.body);
  });
});

test('contact form saves the message and sends it to Telegram and Facebook Messenger', async () => {
  await withServer({}, async ({ base, h }) => {
    const res = await call(base, 'POST', '/api/contact', { name: 'Dara', email: 'dara@example.com', message: 'Is this product in stock?' });
    assert.equal(res.status, 201);
    await h.notifier.drain();
    assert.match(h.telegram.sent[0], /^📩 NEW CONTACT MESSAGE\nFrom: Dara \(dara@example\.com\)/);
    assert.equal(h.db.prepare('SELECT telegram_status FROM contact_messages').get().telegram_status, 'sent');
    assert.match(h.messenger.sent[0], /^📩 NEW CONTACT MESSAGE\nFrom: Dara \(dara@example\.com\)/);
    assert.equal(h.db.prepare('SELECT messenger_status FROM contact_messages').get().messenger_status, 'sent');
  });
});

test('Facebook Messenger outage does not block order or Telegram, and admin can retry Messenger', async () => {
  await withServer({}, async ({ base, h }) => {
    h.messenger.mode = 'down';
    const res = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(res.status, 201);
    await h.notifier.drain();

    const row = h.db.prepare('SELECT * FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(row.telegram_status, 'sent');
    assert.equal(row.messenger_status, 'failed');
    assert.match(row.messenger_error, /503/);
    assert.equal(row.messenger_attempts, 2);

    h.messenger.mode = 'up';
    const key = 'test-admin-key-0123456789';
    const retry = await call(base, 'POST', `/api/orders/${res.body.orderId}/retry-messenger`, undefined, { 'X-Admin-Key': key });
    assert.equal(retry.status, 202);
    await h.notifier.drain();

    const after = h.db.prepare('SELECT messenger_status, messenger_message_id FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(after.messenger_status, 'sent');
    assert.equal(after.messenger_message_id, 'm_mid_1');
    assert.equal(h.messenger.sent.length, 1);
  });
});

test('unconfigured Facebook Messenger is marked skipped while Telegram still sends', async () => {
  await withServer({ messengerConfigured: false }, async ({ base, h }) => {
    const res = await call(base, 'POST', '/api/order', storefrontOrder());
    assert.equal(res.status, 201);
    await h.notifier.drain();
    const row = h.db.prepare('SELECT telegram_status, messenger_status FROM orders WHERE id = ?').get(res.body.orderId);
    assert.equal(row.telegram_status, 'sent');
    assert.equal(row.messenger_status, 'skipped');
    assert.equal(h.messenger.sent.length, 0);
  });
});

test('catalog is public and contains no promo rules', async () => {
  await withServer({}, async ({ base }) => {
    const cat = await call(base, 'GET', '/api/catalog');
    assert.equal(cat.status, 200);
    assert.equal(cat.body.products[0].storefrontId, 'super-chlorophyll-powder');
    assert.equal(cat.body.products[0].unitPriceCents, 2500);
    assert.doesNotMatch(JSON.stringify(cat.body), /promos|SAVE10|expiresAt/);
  });
});
