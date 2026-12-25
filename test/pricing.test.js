const { test } = require('node:test');
const assert = require('node:assert/strict');
const { computeQuote } = require('../server/pricing');
const { DEFAULT_CATALOG } = require('../server/catalog');
const { PRICED_CATALOG, FIXED_NOW } = require('./helpers');

const q = (catalog, over = {}) =>
  computeQuote({ catalog, sku: 'SCP-SINGLE', quantity: 2, now: FIXED_NOW, ...over });

test('computes subtotal from catalog price in integer cents', () => {
  const r = q(PRICED_CATALOG, { quantity: 3 });
  assert.equal(r.unitPriceCents, 2500);
  assert.equal(r.subtotalCents, 7500);
  assert.equal(r.totalCents, 7500);
});

test('applies a valid percentage promo, case-insensitively', () => {
  const r = q(PRICED_CATALOG, { promoCode: ' save10 ' });
  assert.equal(r.discountCents, 500);
  assert.equal(r.totalCents, 4500);
  assert.equal(r.promoCode, 'SAVE10');
});

test('adds delivery fee to total', () => {
  assert.equal(q(PRICED_CATALOG, { deliveryFeeCents: 100 }).totalCents, 5100);
});

const UNPRICED_CATALOG = {
  ...DEFAULT_CATALOG,
  products: {
    'SCP-SINGLE': { ...DEFAULT_CATALOG.products['SCP-SINGLE'], unitPriceCents: null },
  },
};

test('unpriced product returns a null total instead of NaN or 0', () => {
  const r = q(UNPRICED_CATALOG);
  assert.equal(r.unitPriceCents, null);
  assert.equal(r.totalCents, null);
});

test('promo cannot be applied before a price is set', () => {
  const withPromo = { ...UNPRICED_CATALOG, promos: PRICED_CATALOG.promos };
  assert.throws(() => q(withPromo, { promoCode: 'SAVE10' }), (e) => e.code === 'PROMO_NEEDS_PRICE');
});

test('rejects unknown promo, expired promo and unknown SKU', () => {
  assert.throws(() => q(PRICED_CATALOG, { promoCode: 'NOPE' }), (e) => e.code === 'INVALID_PROMO');
  assert.throws(() => q(PRICED_CATALOG, { promoCode: 'SAVE10', now: new Date('2028-01-01T00:00:00Z') }), (e) => e.code === 'PROMO_EXPIRED');
  assert.throws(() => q(PRICED_CATALOG, { sku: 'FREE-STUFF' }), (e) => e.code === 'UNKNOWN_SKU');
});

test('rejects quantity out of range and non-integers', () => {
  for (const quantity of [0, -1, 21, 1.5, NaN]) {
    assert.throws(() => q(PRICED_CATALOG, { quantity }), (e) => e.code === 'INVALID_QUANTITY', `quantity ${quantity}`);
  }
});
