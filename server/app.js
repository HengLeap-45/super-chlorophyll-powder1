const express = require('express');
const helmet = require('helmet');
const { buildApiRouter } = require('./routes/api');
const { AppError } = require('./errors');

// Allows the pages as they are: Tailwind CDN, Google Fonts, inline scripts and styles.
// 'unsafe-inline' is a known weakness; moving inline code into files removes the need for it.
const CSP = {
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
  },
};

function createApp({ config, db, notifier, clock = () => new Date() }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(helmet({ contentSecurityPolicy: CSP }));
  app.use(express.json({ limit: '10kb', strict: true }));

  app.use('/api', buildApiRouter({ config, db, notifier, clock }));
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }));

  // Only the public folder is served. server/, data/ and .env are never reachable.
  app.use(express.static(config.publicDir, { index: 'index.html', dotfiles: 'ignore' }));
  app.use((req, res) => res.status(404).type('text/plain').send('Not found'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
      });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large.' } });
    }
    console.error(`[error] ${req.method} ${req.path}: ${err.message}`);
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
  });

  return app;
}

module.exports = { createApp };
