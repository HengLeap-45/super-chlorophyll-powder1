const { AppError } = require('../errors');
const { maskName } = require('../utils');

// Same error for "no such order" and "phone mismatch", so IDs cannot be probed.
function trackOrder({ db, orderId, phone }) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.phone !== phone) {
    throw new AppError(404, 'NOT_FOUND', 'We could not find an order matching those details.');
  }
  const timeline = db
    .prepare('SELECT status, public_note AS note, created_at AS at FROM order_status_history WHERE order_id = ? ORDER BY id')
    .all(orderId);
  return {
    orderId: order.id,
    status: order.status,
    customerName: maskName(order.customer_name),
    items: [{ product: order.product_name, quantity: order.quantity }],
    totalCents: order.total_cents,
    currency: order.currency,
    placedAt: order.created_at,
    updatedAt: order.updated_at,
    timeline,
  };
}

module.exports = { trackOrder };
