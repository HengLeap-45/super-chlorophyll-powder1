const { truncate } = require('../utils');

const GRAPH_API = 'https://graph.facebook.com';
const MAX_TEXT_LENGTH = 2000;

class MessengerError extends Error {
  constructor(message, { retryable = false, retryAfterSec = 0 } = {}) {
    super(message);
    this.retryable = retryable;
    this.retryAfterSec = retryAfterSec;
  }
}

// Never let the Page access token appear in logs or stored error text.
const redact = (s, token) => (token ? String(s).split(token).join('[redacted]') : String(s));

function createMessengerClient({
  pageAccessToken,
  recipientId,
  apiVersion = 'v21.0',
  messageTag = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 8000,
}) {
  const configured = Boolean(pageAccessToken && recipientId);

  async function sendMessage(text) {
    if (!configured) {
      throw new MessengerError(
        'Facebook Messenger is not configured (FB_PAGE_ACCESS_TOKEN / FB_RECIPIENT_PSID missing).'
      );
    }

    const payload = {
      recipient: { id: recipientId },
      messaging_type: messageTag ? 'MESSAGE_TAG' : 'RESPONSE',
      message: { text: truncate(String(text), MAX_TEXT_LENGTH) },
      ...(messageTag ? { tag: messageTag } : {}),
    };

    const url = `${GRAPH_API}/${encodeURIComponent(apiVersion)}/me/messages`;
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pageAccessToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new MessengerError(`Network error: ${redact(err.message || 'unknown', pageAccessToken)}`, {
        retryable: true,
      });
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      const fbErr = data.error || {};
      const desc = redact(String(fbErr.message || res.statusText || 'unknown error'), pageAccessToken);
      const retryAfterSec = Number(res.headers?.get?.('retry-after')) || 0;
      throw new MessengerError(`Messenger HTTP ${res.status}: ${desc}`, {
        retryable: res.status === 429 || res.status >= 500 || Boolean(fbErr.is_transient),
        retryAfterSec,
      });
    }

    return data.message_id || null;
  }

  return { configured, sendMessage };
}

module.exports = { createMessengerClient, MessengerError, redact, MAX_TEXT_LENGTH };
