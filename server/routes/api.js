const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { MAX_QUANTITY, PAYMENT_METHODS } = require('../catalog');
const { createOrder } = require('../services/orders');
const { trackOrder } = require('../services/tracking');
const { saveContactMessage } = require('../services/contact');
const { normalizePhone, parseWith, parseStorefrontOrder, parseContact, parseIdempotencyKey, trackSchema } = require('../validation');
const { AppError } = require('../errors');

const limitMessage = (code) => ({ error: { code, message: 'Too many requests. Please wait a moment and try again.' } });

const limiter = (windowMs, limit, code) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: limitMessage(code) });

// Public shape of the catalog. Internal promo rules are never exposed.
const publicCatalog = (catalog, deliveryFeeCents) => ({
  currency: 'USD',
  khrRate: catalog.khrRate,
  maxQuantity: MAX_QUANTITY,
  deliveryFeeCents,
  paymentMethods: PAYMENT_METHODS,
  products: Object.values(catalog.products).map((p) => ({
    sku: p.sku,
    storefrontId: p.storefrontId,
    name: p.name,
    variant: p.variant,
    unitPriceCents: p.unitPriceCents,
  })),
});

const receipt = (order, replayed) => ({
  ok: true,
  orderId: order.id,
  status: order.status,
  createdAt: order.created_at,
  replayed,
  customerName: order.customer_name,
  phone: order.phone,
  address: `${order.address}, ${order.district}, ${order.province}`,
  product: { sku: order.sku, name: order.product_name },
  quantity: order.quantity,
  currency: order.currency,
  pricing: {
    unitPriceCents: order.unit_price_cents,
    subtotalCents: order.subtotal_cents,
    discountCents: order.discount_cents,
    deliveryFeeCents: order.delivery_fee_cents,
    totalCents: order.total_cents,
  },
  paymentMethod: order.payment_method,
});

// Fields the admin page needs. Idempotency keys and request hashes are never returned.
const adminOrderView = (r) => ({
  orderId: r.id,
  createdAt: r.created_at,
  name: r.customer_name,
  phone: r.phone,
  telegram: r.telegram,
  province: r.province,
  district: r.district,
  address: r.address,
  quantity: r.quantity,
  currency: r.currency,
  message: r.notes,
  status: r.status,
  totalCents: r.total_cents,
  telegramStatus: r.telegram_status,
  telegramError: r.telegram_error,
  telegramAttempts: r.telegram_attempts,
  messengerStatus: r.messenger_status,
  messengerError: r.messenger_error,
  messengerAttempts: r.messenger_attempts,
});

// Constant-time key check. Key goes in a header, never in the URL (URLs end up in logs).
function requireAdmin(config) {
  return (req, res, next) => {
    if (!config.adminKey) {
      return res.status(503).json({ ok: false, error: 'ADMIN_KEY is not set on the server.' });
    }
    const given = Buffer.from(String(req.get('X-Admin-Key') || ''));
    const expected = Buffer.from(config.adminKey);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return res.status(401).json({ ok: false, error: 'Wrong key.' });
    }
    next();
  };
}

function buildApiRouter({ config, db, notifier, clock = () => new Date() }) {
  const router = express.Router();
  const rl = config.rateLimit;
  const orderLimiter = limiter(60 * 1000, rl.ordersPerMinute, 'RATE_LIMITED');
  const trackLimiter = limiter(15 * 60 * 1000, rl.trackPer15Min, 'RATE_LIMITED');
  const contactLimiter = limiter(10 * 60 * 1000, rl.contactPer10Min, 'RATE_LIMITED');
  const adminLimiter = limiter(60 * 1000, rl.adminPerMinute, 'RATE_LIMITED');
  const admin = requireAdmin(config);

  router.get('/health', (req, res) => res.json({ ok: true }));

  router.get('/catalog', (req, res) => res.json(publicCatalog(config.catalog, config.deliveryFeeCents)));

  // Storefront order. The request body matches what app.js already sends.
  router.post('/order', orderLimiter, async (req, res, next) => {
    try {
      const input = parseStorefrontOrder(req.body, config.catalog);
      const idempotencyKey = parseIdempotencyKey(req.get('Idempotency-Key'));

      // Commits synchronously. Telegram and Facebook Messenger alerts are queued only after this returns.
      const { order, replayed } = createOrder({ db, config, clock, input, idempotencyKey });
      if (!replayed) {
        const send = notifier.notifyOrder(order.id);
        if (config.isServerless) await send;
      }

      res.status(replayed ? 200 : 201).json(receipt(order, replayed));
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/track', trackLimiter, (req, res) => {
    const body = parseWith(trackSchema, req.body);
    const phone = normalizePhone(body.phone);
    if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', [{ field: 'phone', message: 'Enter a valid phone number.' }]);
    res.json(trackOrder({ db, orderId: body.orderId, phone }));
  });

  router.post('/contact', contactLimiter, async (req, res, next) => {
    try {
      const input = parseContact(req.body);
      const id = saveContactMessage({ db, clock, input });
      const send = notifier.notifyContact(id);
      if (config.isServerless) await send;
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ----- admin (header key required) -----
  router.get('/orders', adminLimiter, admin, (req, res) => {
    const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 200').all();
    res.json({ ok: true, orders: rows.map(adminOrderView) });
  });

  router.get('/messages', adminLimiter, admin, (req, res) => {
    const rows = db
      .prepare(
        'SELECT id, name, email, message, telegram_status, messenger_status, created_at FROM contact_messages ORDER BY id DESC LIMIT 200'
      )
      .all();
    res.json({ ok: true, messages: rows });
  });

  router.post('/orders/:id/retry-telegram', adminLimiter, admin, async (req, res, next) => {
    try {
      const row = db.prepare('SELECT telegram_status FROM orders WHERE id = ?').get(req.params.id);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Order not found.');
      if (row.telegram_status !== 'failed') throw new AppError(409, 'NOT_RETRYABLE', 'Only failed alerts can be retried.');
      const send = notifier.retry(req.params.id, 'telegram');
      if (config.isServerless) await send;
      res.status(202).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/retry-messenger', adminLimiter, admin, async (req, res, next) => {
    try {
      const row = db.prepare('SELECT messenger_status FROM orders WHERE id = ?').get(req.params.id);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Order not found.');
      if (row.messenger_status !== 'failed') throw new AppError(409, 'NOT_RETRYABLE', 'Only failed alerts can be retried.');
      const send = notifier.retry(req.params.id, 'messenger');
      if (config.isServerless) await send;
      res.status(202).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { buildApiRouter };
