const TELEGRAM_API = 'https://api.telegram.org';

class TelegramError extends Error {
  constructor(message, { retryable = false, retryAfterSec = 0 } = {}) {
    super(message);
    this.retryable = retryable;
    this.retryAfterSec = retryAfterSec;
  }
}

// Never let the bot token appear in logs or stored error text.
const redact = (s, token) => (token ? s.split(token).join('[redacted]') : s);

function createTelegramClient({ botToken, chatId, fetchImpl = globalThis.fetch, timeoutMs = 8000 }) {
  async function sendMessage(text) {
    if (!botToken || !chatId) {
      throw new TelegramError('Telegram is not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID missing).');
    }
    let res;
    try {
      res = await fetchImpl(`${TELEGRAM_API}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new TelegramError(`Network error: ${redact(err.message || 'unknown', botToken)}`, { retryable: true });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const desc = redact(String(data.description || res.statusText || 'unknown error'), botToken);
      throw new TelegramError(`Telegram HTTP ${res.status}: ${desc}`, {
        retryable: res.status === 429 || res.status >= 500,
        retryAfterSec: data.parameters?.retry_after || 0,
      });
    }
    return data.result.message_id;
  }
  return { sendMessage };
}

module.exports = { createTelegramClient, TelegramError, redact };
