const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeHarness, startServer, call, storefrontOrder } = require('./helpers');

const KEY = 'test-admin-key-0123456789';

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

test('admin list rejects a missing or wrong key', async () => {
  await withServer({}, async ({ base }) => {
    assert.equal((await call(base, 'GET', '/api/orders')).status, 401);
    assert.equal((await call(base, 'GET', '/api/orders', undefined, { 'X-Admin-Key': 'wrong' })).status, 401);
  });
});

test('key in the URL is not accepted', async () => {
  await withServer({}, async ({ base }) => {
    assert.equal((await call(base, 'GET', `/api/orders?key=${KEY}`)).status, 401);
  });
});

test('admin returns 503 when ADMIN_KEY is not configured', async () => {
  await withServer({ adminKey: '' }, async ({ base }) => {
    assert.equal((await call(base, 'GET', '/api/orders', undefined, { 'X-Admin-Key': 'anything' })).status, 503);
  });
});

test('admin list returns the fields admin.html reads and never internal fields', async () => {
  await withServer({}, async ({ base }) => {
    await call(base, 'POST', '/api/order', storefrontOrder(), { 'Idempotency-Key': 'admin-view-key-1' });
    const res = await call(base, 'GET', '/api/orders', undefined, { 'X-Admin-Key': KEY });
    assert.equal(res.status, 200);
    const o = res.body.orders[0];
    for (const k of ['orderId', 'createdAt', 'name', 'phone', 'telegram', 'province', 'district', 'address', 'quantity', 'currency', 'message', 'telegramStatus', 'messengerStatus', 'totalCents']) {
      assert.ok(k in o, `missing ${k}`);
    }
    assert.doesNotMatch(JSON.stringify(res.body), /idempotency|request_hash|requestHash/i);
  });
});

test('admin retry is refused for an alert that is not failed', async () => {
  await withServer({}, async ({ base, h }) => {
    const created = await call(base, 'POST', '/api/order', storefrontOrder());
    await h.notifier.drain();
    const res = await call(base, 'POST', `/api/orders/${created.body.orderId}/retry-telegram`, undefined, { 'X-Admin-Key': KEY });
    assert.equal(res.status, 409);
    const resMsg = await call(base, 'POST', `/api/orders/${created.body.orderId}/retry-messenger`, undefined, { 'X-Admin-Key': KEY });
    assert.equal(resMsg.status, 409);
  });
});

test('security headers: CSP is set and the framework signature is removed', async () => {
  await withServer({}, async ({ base }) => {
    const res = await call(base, 'GET', '/api/health');
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(res.headers.get('content-security-policy'), /cdn\.tailwindcss\.com/);
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

test('public pages and assets are served', async () => {
  await withServer({}, async ({ base }) => {
    const home = await call(base, 'GET', '/');
    assert.equal(home.status, 200);
    assert.match(home.body, /<html/);
    assert.equal((await call(base, 'GET', '/pricing.html')).status, 200);
    assert.equal((await call(base, 'GET', '/js/app.js')).status, 200);
    assert.equal((await call(base, 'GET', '/images/product-poster.png')).status, 200);
    assert.equal((await call(base, 'GET', '/admin.html')).status, 200);
  });
});

test('server code, data folder and env files are not reachable', async () => {
  await withServer({}, async ({ base }) => {
    for (const p of ['/server/index.js', '/server/db.js', '/data/orders.db', '/.env', '/package.json', '/scripts/import-legacy.js']) {
      assert.equal((await call(base, 'GET', p)).status, 404, p);
    }
  });
});

test('unknown API route returns JSON 404 and oversized bodies return 413', async () => {
  await withServer({}, async ({ base }) => {
    assert.equal((await call(base, 'GET', '/api/nope')).status, 404);
    const big = await call(base, 'POST', '/api/order', { name: 'x'.repeat(20000) });
    assert.equal(big.status, 413);
  });
});
