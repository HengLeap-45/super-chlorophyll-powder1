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

// Exact template from the spec, plus buyer contact/note fields when present. Plain text, so no escaping is needed.
function formatNewOrder(order) {
  const lines = [
    '🛒 NEW ORDER — SUPER CHLOROPHYLL POWDER',
    `🆔 Order ID: ${order.id}`,
    `👤 Customer: ${order.customer_name}`,
    `📞 Phone: ${order.phone}`,
  ];
  if (order.telegram) lines.push(`✈️ Customer Telegram: ${order.telegram}`);
  lines.push(
    `📍 Address: ${order.address}, ${order.district}, ${order.province}`,
    `📦 Product: ${order.product_name}`,
    `🔢 Quantity: ${order.quantity}`,
    `💵 Currency: ${order.currency || 'USD'}`,
    `💰 Total: ${formatUsd(order.total_cents)}`
  );
  if (order.notes) lines.push(`📝 Note: ${order.notes}`);
  lines.push(
    `📅 Order Date: ${localDate.format(new Date(order.created_at))}`,
    '🔔 Status: NEW ORDER'
  );
  return lines.join('\n');
}

function formatContact(row) {
  return `📩 NEW CONTACT MESSAGE\nFrom: ${row.name}${row.email ? ` (${row.email})` : ''}\n\n${row.message}`;
}

module.exports = { formatNewOrder, formatContact };
