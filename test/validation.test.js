const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizePhone, parseStorefrontOrder, parseContact } = require('../server/validation');
const { DEFAULT_CATALOG } = require('../server/catalog');
const { PRICED_CATALOG, storefrontOrder } = require('./helpers');

test('normalizes Cambodian and international phone formats to E.164', () => {
  assert.equal(normalizePhone('012 345 678'), '+85512345678');
  assert.equal(normalizePhone('012-345-6789'), '+855123456789');
  assert.equal(normalizePhone('076 640 9906'), '+855766409906');
  assert.equal(normalizePhone('+855 12 345 678'), '+85512345678');
  assert.equal(normalizePhone('855012345678'), '+855012345678');
  assert.equal(normalizePhone('+14155550123'), '+14155550123');
});

test('rejects malformed phone numbers', () => {
  for (const bad of ['12345', 'abc', '+0123456789', '+855 1']) assert.equal(normalizePhone(bad), null, bad);
});

test('rejects any client-sent price, total or discount field', () => {
  for (const extra of [{ price: 1 }, { total: 1 }, { totalCents: 1 }, { unitPriceCents: 1 }, { discount: 99 }]) {
    assert.throws(() => parseStorefrontOrder({ ...storefrontOrder(), ...extra }, PRICED_CATALOG), (e) => e.status === 400);
  }
});

test('rejects payment methods other than cash on delivery', () => {
  assert.throws(() => parseStorefrontOrder(storefrontOrder({ payment: 'bank' }), PRICED_CATALOG), (e) => e.status === 400);
});

test('rejects a cart quantity that does not match the form quantity', () => {
  const bad = storefrontOrder({ quantity: 2, items: [{ id: 'super-chlorophyll-powder', qty: 5 }] });
  assert.throws(() => parseStorefrontOrder(bad, PRICED_CATALOG), (e) => e.details[0].field === 'quantity');
});

test('rejects an unknown product id', () => {
  const bad = storefrontOrder({ items: [{ id: 'not-a-product', qty: 2 }] });
  assert.throws(() => parseStorefrontOrder(bad, PRICED_CATALOG), (e) => e.details[0].field === 'items');
});

test('maps the storefront payload to the internal SKU and normalized phone', () => {
  const input = parseStorefrontOrder(storefrontOrder(), DEFAULT_CATALOG);
  assert.equal(input.sku, 'SCP-SINGLE');
  assert.equal(input.phone, '+85512345678');
  assert.equal(input.paymentMethod, 'CASH_ON_DELIVERY');
});

test('contact form validates email and message length', () => {
  assert.throws(() => parseContact({ name: 'Ab', message: 'short' }), (e) => e.status === 400);
  assert.throws(() => parseContact({ name: 'Ab', email: 'not-an-email', message: 'long enough message' }), (e) => e.status === 400);
  assert.equal(parseContact({ name: 'Ab', message: 'long enough message' }).email, '');
});
