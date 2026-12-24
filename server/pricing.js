const { MAX_QUANTITY, normalizeCode } = require('./catalog');
const { AppError } = require('./errors');

// The only place totals are computed. Client-supplied prices are never read.
function computeQuote({ catalog, sku, quantity, promoCode, deliveryFeeCents = 0, now = new Date() }) {
  const product = catalog.products[sku];
  if (!product) throw new AppError(400, 'UNKNOWN_SKU', 'That product is not available.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new AppError(400, 'INVALID_QUANTITY', `Quantity must be between 1 and ${MAX_QUANTITY}.`);
  }

  let promo = null;
  if (promoCode && String(promoCode).trim()) {
    const code = normalizeCode(promoCode);
    promo = catalog.promos[code] || null;
    if (!promo) throw new AppError(422, 'INVALID_PROMO', 'That promo code is not valid.');
    if (promo.expiresAt && now > new Date(promo.expiresAt)) {
      throw new AppError(422, 'PROMO_EXPIRED', 'That promo code has expired.');
    }
    if (quantity < promo.minQuantity) {
      throw new AppError(422, 'PROMO_MIN_QUANTITY', `That promo needs at least ${promo.minQuantity} item(s).`);
    }
  }

  if (product.unitPriceCents == null) {
    if (promo) throw new AppError(422, 'PROMO_NEEDS_PRICE', 'Promo codes apply once the price is confirmed.');
    return {
      sku,
      productName: product.name,
      quantity,
      unitPriceCents: null,
      subtotalCents: null,
      discountCents: null,
      deliveryFeeCents,
      totalCents: null,
      promoCode: null,
    };
  }

  const subtotalCents = product.unitPriceCents * quantity;
  const discountCents = promo ? Math.round((subtotalCents * promo.value) / 100) : 0;
  return {
    sku,
    productName: product.name,
    quantity,
    unitPriceCents: product.unitPriceCents,
    subtotalCents,
    discountCents,
    deliveryFeeCents,
    totalCents: subtotalCents - discountCents + deliveryFeeCents,
    promoCode: promo ? promo.code : null,
  };
}

module.exports = { computeQuote };
