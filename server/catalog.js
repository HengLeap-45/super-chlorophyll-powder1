// Single source of truth for products, prices and promo codes.
// Prices are integer cents (USD).
//
//   khrRate: null         -> Riel prices hidden.
//   promos: {}            -> the site says no offers are shown unless the seller supplies them.
const BUSINESS_TIMEZONE = 'Asia/Phnom_Penh';
const MAX_QUANTITY = 20;
const CURRENCIES = ['USD', 'KHR'];
const PAYMENT_METHODS = ['CASH_ON_DELIVERY'];

const DEFAULT_CATALOG = Object.freeze({
  khrRate: null,
  promos: Object.freeze({}),
  products: Object.freeze({
    'SCP-SINGLE': Object.freeze({
      sku: 'SCP-SINGLE',
      storefrontId: 'super-chlorophyll-powder', // id used by app.js in the cart
      name: 'Super Chlorophyll Powder',
      variant: '92 g jar',
      unitPriceCents: 3200,
    }),
  }),
});

const normalizeCode = (code) => String(code).trim().toUpperCase();

module.exports = {
  BUSINESS_TIMEZONE,
  MAX_QUANTITY,
  CURRENCIES,
  PAYMENT_METHODS,
  DEFAULT_CATALOG,
  normalizeCode,
};
