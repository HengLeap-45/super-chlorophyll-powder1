const path = require('path');
const { DEFAULT_CATALOG } = require('./catalog');

const int = (v, fallback) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

// Pure function: pass process.env in production, or a plain object in tests.
function loadConfig(env = process.env) {
  const defaultDbPath = env.VERCEL ? '/tmp/orders.db' : path.join(__dirname, '..', 'data', 'orders.db');
  return {
    port: int(env.PORT, 3000),
    dbPath: env.DB_PATH || defaultDbPath,
    publicDir: path.join(__dirname, '..', 'public'),
    trustProxy: int(env.TRUST_PROXY, env.VERCEL ? 1 : 0),
    isServerless: Boolean(env.VERCEL),
    deliveryFeeCents: int(env.DELIVERY_FEE_CENTS, 0),
    adminKey: env.ADMIN_KEY || '',
    catalog: DEFAULT_CATALOG,
    rateLimit: {
      ordersPerMinute: int(env.RATE_LIMIT_ORDERS_PER_MIN, 10),
      trackPer15Min: int(env.RATE_LIMIT_TRACK_PER_15MIN, 30),
      contactPer10Min: int(env.RATE_LIMIT_CONTACT_PER_10MIN, 5),
      adminPerMinute: int(env.RATE_LIMIT_ADMIN_PER_MIN, 60),
    },
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN || '',
      chatId: env.TELEGRAM_CHAT_ID || '',
      maxAttempts: int(env.TELEGRAM_MAX_ATTEMPTS, 4),
      baseDelayMs: int(env.TELEGRAM_BASE_DELAY_MS, 1000),
      timeoutMs: int(env.TELEGRAM_TIMEOUT_MS, 8000),
    },
    messenger: {
      pageAccessToken: env.FB_PAGE_ACCESS_TOKEN || '',
      recipientId: env.FB_RECIPIENT_PSID || '',
      apiVersion: env.FB_GRAPH_VERSION || 'v21.0',
      messageTag: env.FB_MESSAGE_TAG || '',
      maxAttempts: int(env.FB_MAX_ATTEMPTS, 4),
      baseDelayMs: int(env.FB_BASE_DELAY_MS, 1000),
      timeoutMs: int(env.FB_TIMEOUT_MS, 8000),
    },
  };
}

module.exports = { loadConfig };
