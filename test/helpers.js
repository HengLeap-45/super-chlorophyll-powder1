const { openDatabase } = require('../server/db');
const { loadConfig } = require('../server/config');
const { DEFAULT_CATALOG } = require('../server/catalog');
const { createApp } = require('../server/app');
const { OrderNotifier } = require('../server/services/notifier');
const { TelegramError } = require('../server/services/telegram');
const { MessengerError } = require('../server/services/messenger');

const FIXED_NOW = new Date('2026-12-24T07:00:00Z'); // 14:00 in Phnom Penh
const clock = () => new Date(FIXED_NOW);

// Priced catalog for tests only. The shipped catalog has unitPriceCents: null.
const PRICED_CATALOG = {
  ...DEFAULT_CATALOG,
  khrRate: 4100,
  products: {
    'SCP-SINGLE': { ...DEFAULT_CATALOG.products['SCP-SINGLE'], unitPriceCents: 2500 },
  },
  promos: {
    SAVE10: { code: 'SAVE10', type: 'percent', value: 10, minQuantity: 1, expiresAt: '2027-12-31T23:59:59+07:00' },
  },
};

function makeHarness({
  catalog = PRICED_CATALOG,
  adminKey = 'test-admin-key-0123456789',
  deliveryFeeCents = 0,
  messengerConfigured = true,
} = {}) {
  const db = openDatabase(':memory:');
  const env = loadConfig({
    RATE_LIMIT_ORDERS_PER_MIN: '1000',
    RATE_LIMIT_TRACK_PER_15MIN: '1000',
    RATE_LIMIT_CONTACT_PER_10MIN: '1000',
    RATE_LIMIT_ADMIN_PER_MIN: '1000',
  });
  const config = { ...env, catalog, adminKey, deliveryFeeCents };
  const telegram = { mode: 'up', sent: [] };
  const messenger = { mode: 'up', sent: [] };
  const client = {
    async sendMessage(text) {
      if (telegram.mode === 'down') throw new TelegramError('Telegram HTTP 503: unavailable', { retryable: true });
      telegram.sent.push(text);
      return telegram.sent.length;
    },
  };
  const messengerClient = {
    configured: messengerConfigured,
    async sendMessage(text) {
      if (messenger.mode === 'down') throw new MessengerError('Messenger HTTP 503: unavailable', { retryable: true });
      messenger.sent.push(text);
      return `m_mid_${messenger.sent.length}`;
    },
  };
  const notifier = new OrderNotifier({ db, client, messengerClient, maxAttempts: 2, baseDelayMs: 0, sleep: async () => {} });
  const app = createApp({ config, db, notifier, clock });
  return { db, config, telegram, messenger, notifier, app };
}

async function startServer(h) {
  const server = await new Promise((resolve) => {
    const s = h.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function call(base, method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = res.headers.get('content-type') || '';
  const parsed = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, body: parsed, headers: res.headers };
}

// Body shaped exactly like app.js builds it from the checkout form.
const storefrontOrder = (over = {}) => {
  const quantity = over.quantity ?? 2;
  return {
    name: 'Sokha Chan',
    phone: '012 345 678',
    telegram: '@sokha',
    address: '#12, Street 271, Tuol Svay Prey',
    district: 'Chamkar Mon',
    province: 'Phnom Penh',
    currency: 'USD',
    message: '',
    payment: 'cod',
    quantity,
    items: [{ id: 'super-chlorophyll-powder', qty: quantity }],
    ...over,
  };
};

module.exports = { makeHarness, startServer, call, storefrontOrder, PRICED_CATALOG, FIXED_NOW };
