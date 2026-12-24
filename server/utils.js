const crypto = require('crypto');

// Deterministic JSON so the same logical request always hashes the same.
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// "Sokha Chan" -> "S**** C***", so tracking never shows full names.
const maskName = (name) =>
  name
    .trim()
    .split(/\s+/)
    .map((p) => p[0] + '*'.repeat(Math.max(p.length - 1, 3)))
    .join(' ');

// Null means the price is not yet confirmed (the storefront shows "Contact for price").
const formatUsd = (cents) => (cents == null ? 'Price to be confirmed' : `$${(cents / 100).toFixed(2)}`);

const truncate = (s, max = 300) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

module.exports = { stableStringify, sha256, maskName, formatUsd, truncate };
