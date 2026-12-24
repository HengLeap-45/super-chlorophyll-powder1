require('dotenv').config();
require('express'); // Keeps Vercel's Express framework detector aligned with the root entrypoint.
const { loadConfig } = require('./server/config');
const { openDatabase } = require('./server/db');
const { createTelegramClient } = require('./server/services/telegram');
const { createMessengerClient } = require('./server/services/messenger');
const { OrderNotifier } = require('./server/services/notifier');
const { createApp } = require('./server/app');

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

module.exports = createApp({ config, db, notifier });
