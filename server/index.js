require('dotenv').config();
const { loadConfig } = require('./config');
const { openDatabase } = require('./db');
const { createTelegramClient } = require('./services/telegram');
const { createMessengerClient } = require('./services/messenger');
const { OrderNotifier } = require('./services/notifier');
const { createApp } = require('./app');

const config = loadConfig();
const db = openDatabase(config.dbPath);
const messengerClient = createMessengerClient(config.messenger);
const notifier = new OrderNotifier({
  db,
  client: createTelegramClient(config.telegram),
  messengerClient,
  maxAttempts: config.telegram.maxAttempts,
  baseDelayMs: config.telegram.baseDelayMs,
  messengerMaxAttempts: config.messenger.maxAttempts,
  messengerBaseDelayMs: config.messenger.baseDelayMs,
});

if (!config.telegram.botToken || !config.telegram.chatId) {
  console.warn('[config] Telegram is not configured. Orders are saved with telegram_status = failed.');
}
if (!messengerClient.configured) {
  console.warn('[config] Facebook Messenger is not configured (set FB_PAGE_ACCESS_TOKEN and FB_RECIPIENT_PSID to enable).');
}
if (!config.adminKey) {
  console.warn('[config] ADMIN_KEY is not set. The admin page will not load orders.');
} else if (config.adminKey.length < 16) {
  console.warn('[config] ADMIN_KEY is short. Use at least 16 random characters.');
}

const app = createApp({ config, db, notifier });
const server = app.listen(config.port, () => console.log(`[server] http://localhost:${config.port}`));

function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  server.close(() => notifier.drain().then(() => { db.close(); process.exit(0); }));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
