const { formatNewOrder, formatContact } = require('./format');
const { TelegramError, redact } = require('./telegram');
const { MessengerError } = require('./messenger');
const { truncate } = require('../utils');

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries only transient failures (network, 429, 5xx), with exponential backoff.
async function sendWithRetry(client, text, { maxAttempts, baseDelayMs, sleep, onAttempt }) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    onAttempt?.(attempt);
    try {
      return await client.sendMessage(text);
    } catch (err) {
      lastErr = err;
      const isKnown = err instanceof TelegramError || err instanceof MessengerError;
      if (!isKnown || !err.retryable || attempt === maxAttempts) break;
      const backoff = baseDelayMs * 2 ** (attempt - 1);
      await sleep(Math.max(backoff, (err.retryAfterSec || 0) * 1000));
    }
  }
  throw lastErr;
}

// Runs only after the DB commit. Customers never wait on Telegram or Facebook Messenger.
class OrderNotifier {
  constructor({
    db,
    client,
    messengerClient = null,
    maxAttempts = 4,
    baseDelayMs = 1000,
    messengerMaxAttempts = maxAttempts,
    messengerBaseDelayMs = baseDelayMs,
    sleep = defaultSleep,
  }) {
    this.db = db;
    this.client = client;
    this.messengerClient = messengerClient;
    this.maxAttempts = maxAttempts;
    this.baseDelayMs = baseDelayMs;
    this.messengerMaxAttempts = messengerMaxAttempts;
    this.messengerBaseDelayMs = messengerBaseDelayMs;
    this.sleep = sleep;
    this.pending = new Set();
  }

  notifyOrder(orderId) {
    const order = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return Promise.resolve();
    return this._dispatch('orders', orderId, formatNewOrder(order));
  }

  notifyContact(contactId) {
    const row = this.db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(contactId);
    if (!row) return Promise.resolve();
    return this._dispatch('contact_messages', contactId, formatContact(row));
  }

  // Admin retry targets a single channel ('telegram' by default for compatibility).
  retry(orderId, channel = 'telegram') {
    const order = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return Promise.resolve();
    const text = formatNewOrder(order);
    if (channel === 'messenger') {
      if (!this.messengerClient) return Promise.resolve();
      return this._track(this.messengerClient, text, this._hooks('orders', orderId, 'messenger'), {
        maxAttempts: this.messengerMaxAttempts,
        baseDelayMs: this.messengerBaseDelayMs,
        label: 'Facebook Messenger',
      });
    }
    return this._track(this.client, text, this._hooks('orders', orderId, 'telegram'), {
      maxAttempts: this.maxAttempts,
      baseDelayMs: this.baseDelayMs,
      label: 'Telegram',
    });
  }

  async drain() {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  _dispatch(table, id, text) {
    const jobs = [
      this._track(this.client, text, this._hooks(table, id, 'telegram'), {
        maxAttempts: this.maxAttempts,
        baseDelayMs: this.baseDelayMs,
        label: 'Telegram',
      }),
    ];

    if (this.messengerClient && this.messengerClient.configured !== false) {
      jobs.push(
        this._track(this.messengerClient, text, this._hooks(table, id, 'messenger'), {
          maxAttempts: this.messengerMaxAttempts,
          baseDelayMs: this.messengerBaseDelayMs,
          label: 'Facebook Messenger',
        })
      );
    } else {
      this.db
        .prepare(`UPDATE ${table} SET messenger_status = 'skipped', messenger_error = NULL WHERE id = ?`)
        .run(id);
    }

    return Promise.allSettled(jobs);
  }

  // table and prefix are always our fixed constants, never user input.
  _hooks(table, id, prefix) {
    const db = this.db;
    const statusCol = `${prefix}_status`;
    const errorCol = `${prefix}_error`;
    const attemptsCol = `${prefix}_attempts`;
    const msgIdCol = `${prefix}_message_id`;
    const sentAtCol = `${prefix}_sent_at`;
    return {
      setPending: () =>
        db.prepare(`UPDATE ${table} SET ${statusCol} = 'pending', ${errorCol} = NULL WHERE id = ?`).run(id),
      onAttempt: (n) => db.prepare(`UPDATE ${table} SET ${attemptsCol} = ? WHERE id = ?`).run(n, id),
      onSuccess: (messageId) =>
        db
          .prepare(
            `UPDATE ${table} SET ${statusCol} = 'sent', ${errorCol} = NULL,
             ${msgIdCol} = ?, ${sentAtCol} = ? WHERE id = ?`
          )
          .run(messageId, new Date().toISOString(), id),
      onFailure: (msg) =>
        db.prepare(`UPDATE ${table} SET ${statusCol} = 'failed', ${errorCol} = ? WHERE id = ?`).run(msg, id),
    };
  }

  _track(client, text, hooks, { maxAttempts, baseDelayMs, label }) {
    hooks.setPending();
    const job = (async () => {
      try {
        const messageId = await sendWithRetry(client, text, {
          maxAttempts,
          baseDelayMs,
          sleep: this.sleep,
          onAttempt: hooks.onAttempt,
        });
        hooks.onSuccess(messageId);
      } catch (err) {
        hooks.onFailure(truncate(err.message || `Unknown ${label} error`));
      }
    })()
      .catch((err) => console.error(`[notifier:${label}] unexpected failure:`, redact(err.message, '')))
      .finally(() => this.pending.delete(job));
    this.pending.add(job);
    return job;
  }
}

module.exports = { OrderNotifier, sendWithRetry };
