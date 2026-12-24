# Super Chlorophyll Powder: site, orders and admin

One Node.js server serves the storefront pages, takes orders and contact messages, stores them in SQLite, and sends Telegram alerts. The admin page reads orders with a key.

## Setup

Requires Node.js 20 or newer.

```bash
npm install
cp .env.example .env          # set ADMIN_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (and optional FB_* for Messenger)
npm test
npm start                     # http://localhost:3000
```

Admin page: `/admin.html`. Enter the `ADMIN_KEY` value and press Connect.

### Moving existing orders from the old server

If `data/orders.json` and `data/messages.json` exist from the old JSON-file server, copy them into `data/` and run:

```bash
npm run import:legacy
```

Imported orders are marked `legacy` for Telegram status. Re-running the command does not duplicate them.

## Layout

```
public/                    everything visitors load (served as-is)
  index.html, pricing.html, product.html, benefits.html, chlorophyll.html,
  contact.html, seller.html, admin.html
  js/app.js                header, language, cart, checkout, contact (calls the API)
  js/config.js             Tailwind theme
  images/                  product poster, seller photo, Telegram QR
server/
  index.js                 entry point
  app.js                   Express app, security headers, static files, errors
  config.js                reads .env
  catalog.js               products, prices, promo codes (source of truth)
  pricing.js               computes totals on the server
  validation.js            Zod schemas; the storefront payload is strict
  db.js                    SQLite schema (WAL mode)
  routes/api.js            all /api routes and admin auth
  services/                orders, tracking, contact, notifier, Telegram client, message format
scripts/import-legacy.js   one-time import from the old JSON files
test/                      node:test suites
```

## API

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | liveness |
| GET | `/api/catalog` | public | product, price (null = not yet set), Riel rate |
| POST | `/api/order` | public | place an order (`Idempotency-Key` header optional) |
| POST | `/api/orders/track` | public | `{orderId, phone}` lookup |
| POST | `/api/contact` | public | contact form |
| GET | `/api/orders` | admin | latest 200 orders, header `X-Admin-Key` |
| GET | `/api/messages` | admin | latest 200 contact messages |
| POST | `/api/orders/:id/retry-telegram` | admin | resend a failed Telegram alert |
| POST | `/api/orders/:id/retry-messenger` | admin | resend a failed Facebook Messenger alert |

The storefront sends the same fields it always did. The server rejects any unknown field, so prices and totals cannot be set from the browser.

## Behaviour to know about

- **Prices.** `unitPriceCents` is `null` in `server/catalog.js`, so the site shows "Contact for price". Orders are saved as requests with the total pending. Enter the real price there (in cents), and the site picks it up on the next page load.
- **Duplicates.** A second order from the same phone within 5 minutes triggers a "place another one?" prompt in the browser. Double taps send the same `Idempotency-Key`, so they cannot create two orders.
- **Telegram.** The order is saved first, then the alert is sent in the background with retries. If Telegram is down, the order still succeeds and shows as `failed` on the admin page, where it can be retried.
- **Facebook Messenger.** Set `FB_PAGE_ACCESS_TOKEN` and `FB_RECIPIENT_PSID` (your Page-Scoped User ID after messaging your Facebook Page) in `.env` to receive the same order and contact alerts on Messenger. If left blank, Messenger alerts are marked `skipped` and do not affect orders or Telegram. Note that Meta enforces a 24-hour standard messaging window unless you configure a qualifying `FB_MESSAGE_TAG`.
- **Admin key.** Sent in a header, never in the URL, and compared in constant time. Use at least 16 random characters.

## Deployment

- Set the variables from `.env.example` in your host's dashboard.
- Serve over HTTPS. Set `TRUST_PROXY=1` behind one reverse proxy.
- Keep `data/` on a persistent disk. Back up `data/orders.db`, which uses WAL mode.
- `.env` and `data/` are excluded by `.gitignore`.

## Known limits

- The Content-Security-Policy allows `'unsafe-inline'` scripts and styles, because the pages and the Tailwind CDN need them. Moving inline code into files would let this be removed.
- The checkout and admin flows were tested against the live server with HTTP requests. They have not been run in a real browser yet.
