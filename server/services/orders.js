const { computeQuote } = require('../pricing');
const { AppError } = require('../errors');
const { BUSINESS_TIMEZONE } = require('../catalog');
const { stableStringify, sha256 } = require('../utils');

const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

const TRANSITIONS = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PACKED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

// Business-day key in local time, e.g. 20261224.
function dayKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date)
    .replace(/-/g, '');
}

// Must run inside a transaction. The upsert is atomic, so IDs cannot collide.
function nextOrderId(db, date) {
  const day = dayKey(date);
  const { seq } = db
    .prepare(
      `INSERT INTO daily_counters (day, seq) VALUES (?, 1)
       ON CONFLICT(day) DO UPDATE SET seq = seq + 1 RETURNING seq`
    )
    .get(day);
  return `ORD-${day}-${String(seq).padStart(4, '0')}`;
}

// One transaction: idempotency check, duplicate check, quote, ID, insert, history.
// If anything throws, nothing is saved and the ID counter rolls back.
function createOrder({ db, config, clock = () => new Date(), input, idempotencyKey = null }) {
  const now = clock();
  const createdAt = now.toISOString();
  const requestHash = sha256(stableStringify(input));

  const run = db.transaction(() => {
    if (idempotencyKey) {
      const existing = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempotencyKey);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This order was already submitted with different details.');
        }
        return { order: existing, replayed: true };
      }
    }

    if (!input.confirmDuplicate) {
      const cutoff = new Date(now.getTime() - DUPLICATE_WINDOW_MS).toISOString();
      const dup = db
        .prepare(
          `SELECT id FROM orders WHERE phone = ? AND sku = ? AND status != 'CANCELLED' AND created_at >= ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(input.phone, input.sku, cutoff);
      if (dup) {
        throw new AppError(
          409,
          'DUPLICATE_SUSPECTED',
          'A similar order was placed a few minutes ago. Place another one?',
          { existingOrderId: dup.id }
        );
      }
    }

    const quote = computeQuote({
      catalog: config.catalog,
      sku: input.sku,
      quantity: input.quantity,
      promoCode: input.promoCode,
      deliveryFeeCents: config.deliveryFeeCents,
      now,
    });

    const id = nextOrderId(db, now);
    db.prepare(
      `INSERT INTO orders (
        id, idempotency_key, request_hash, customer_name, phone, telegram,
        address, district, province, sku, product_name, quantity, currency,
        unit_price_cents, subtotal_cents, discount_cents, delivery_fee_cents, total_cents,
        promo_code, payment_method, notes, status, telegram_status, created_at, updated_at
      ) VALUES (
        @id, @idempotency_key, @request_hash, @customer_name, @phone, @telegram,
        @address, @district, @province, @sku, @product_name, @quantity, @currency,
        @unit_price_cents, @subtotal_cents, @discount_cents, @delivery_fee_cents, @total_cents,
        @promo_code, @payment_method, @notes, 'NEW', 'pending', @created_at, @created_at
      )`
    ).run({
      id,
      idempotency_key: idempotencyKey,
      request_hash: requestHash,
      customer_name: input.customerName,
      phone: input.phone,
      telegram: input.telegram,
      address: input.address,
      district: input.district,
      province: input.province,
      sku: quote.sku,
      product_name: quote.productName,
      quantity: quote.quantity,
      currency: input.currency,
      unit_price_cents: quote.unitPriceCents,
      subtotal_cents: quote.subtotalCents,
      discount_cents: quote.discountCents,
      delivery_fee_cents: quote.deliveryFeeCents,
      total_cents: quote.totalCents,
      promo_code: quote.promoCode,
      payment_method: input.paymentMethod,
      notes: input.notes || '',
      created_at: createdAt,
    });

    db.prepare(
      `INSERT INTO order_status_history (order_id, status, public_note, created_at) VALUES (?, 'NEW', 'Order received', ?)`
    ).run(id, createdAt);

    return { order: db.prepare('SELECT * FROM orders WHERE id = ?').get(id), replayed: false };
  });

  return run();
}

function updateStatus({ db, clock = () => new Date(), orderId, status, publicNote = '', internalNote = '' }) {
  const run = db.transaction(() => {
    const order = db.prepare('SELECT id, status FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found.');
    if (!TRANSITIONS[order.status].includes(status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `Cannot move an order from ${order.status} to ${status}.`);
    }
    const at = clock().toISOString();
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, at, orderId);
    db.prepare(
      `INSERT INTO order_status_history (order_id, status, public_note, internal_note, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(orderId, status, publicNote, internalNote, at);
  });
  run();
}

module.exports = { createOrder, updateStatus, nextOrderId, DUPLICATE_WINDOW_MS };
