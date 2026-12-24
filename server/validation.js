const { z } = require('zod');
const { MAX_QUANTITY, CURRENCIES } = require('./catalog');
const { AppError } = require('./errors');

// Accepts +855 / 855 / 0xx Cambodian numbers and generic E.164. Returns +E.164 or null.
function normalizePhone(raw) {
  const compact = String(raw).replace(/[\s\-().]/g, '');
  if (/^\+855\d{8,9}$/.test(compact)) return compact;
  if (/^855\d{8,9}$/.test(compact)) return `+${compact}`;
  if (/^0\d{8,9}$/.test(compact)) return `+855${compact.slice(1)}`;
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  return null;
}

const text = (min, max) => z.string().trim().min(min).max(max);
const phoneField = z.string().trim().min(6).max(25);

// Exactly the fields app.js sends. strictObject rejects unknown keys,
// so a client cannot inject price, total or discount values.
const storefrontSchema = z.strictObject({
  name: text(2, 100),
  phone: phoneField,
  telegram: text(3, 60),
  address: text(10, 300),
  district: text(2, 100),
  province: text(2, 100),
  currency: z.enum(CURRENCIES),
  message: z.string().trim().max(500).optional().default(''),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  payment: z.literal('cod'),
  items: z
    .array(z.strictObject({ id: text(1, 60), qty: z.number().int().min(1).max(MAX_QUANTITY) }))
    .min(1)
    .max(1),
  promoCode: z.string().trim().max(40).nullish(),
  confirmDuplicate: z.boolean().optional().default(false),
});

const contactSchema = z.strictObject({
  name: text(2, 100),
  email: z.string().trim().max(120).optional().default(''),
  message: text(10, 2000),
});

const trackSchema = z.strictObject({
  orderId: z.string().trim().regex(/^(ORD|SCP)-[A-Za-z0-9-]{4,}$/, 'Invalid order ID format.'),
  phone: phoneField,
});

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', [{ field, message }]);

function parseWith(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Please check the highlighted fields.',
      result.error.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message }))
    );
  }
  return result.data;
}

// Storefront payload to canonical order input. Totals are never read from the client.
function parseStorefrontOrder(body, catalog) {
  const d = parseWith(storefrontSchema, body);
  const phone = normalizePhone(d.phone);
  if (!phone) throw fieldError('phone', 'Enter a valid Cambodian (+855 or 0xx) or international phone number.');

  const line = d.items[0];
  if (line.qty !== d.quantity) throw fieldError('quantity', 'Quantity does not match the cart.');

  const product = Object.values(catalog.products).find((p) => p.storefrontId === line.id);
  if (!product) throw fieldError('items', 'That product is not available.');

  return {
    customerName: d.name,
    phone,
    telegram: d.telegram,
    address: d.address,
    district: d.district,
    province: d.province,
    currency: d.currency,
    notes: d.message,
    sku: product.sku,
    quantity: d.quantity,
    paymentMethod: 'CASH_ON_DELIVERY',
    promoCode: d.promoCode || null,
    confirmDuplicate: d.confirmDuplicate,
  };
}

function parseContact(body) {
  const d = parseWith(contactSchema, body);
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw fieldError('email', 'Enter a valid email address.');
  return d;
}

function parseIdempotencyKey(value) {
  if (value == null) return null;
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(value)) {
    throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8–100 letters, digits, hyphens or underscores.');
  }
  return value;
}

module.exports = {
  normalizePhone,
  parseWith,
  parseStorefrontOrder,
  parseContact,
  parseIdempotencyKey,
  trackSchema,
};
