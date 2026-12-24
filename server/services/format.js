const { BUSINESS_TIMEZONE } = require('../catalog');
const { formatUsd } = require('../utils');

const localDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

// Exact template from the spec. Plain text, so no escaping is needed.
function formatNewOrder(order) {
  return [
    '🛒 NEW ORDER — SUPER CHLOROPHYLL POWDER',
    `🆔 Order ID: ${order.id}`,
    `👤 Customer: ${order.customer_name}`,
    `📞 Phone: ${order.phone}`,
    `📍 Address: ${order.address}, ${order.district}, ${order.province}`,
    `📦 Product: ${order.product_name}`,
    `🔢 Quantity: ${order.quantity}`,
    `💰 Total: ${formatUsd(order.total_cents)}`,
    `📅 Order Date: ${localDate.format(new Date(order.created_at))}`,
    '🔔 Status: NEW ORDER',
  ].join('\n');
}

function formatContact(row) {
  return `📩 NEW CONTACT MESSAGE\nFrom: ${row.name}${row.email ? ` (${row.email})` : ''}\n\n${row.message}`;
}

module.exports = { formatNewOrder, formatContact };
