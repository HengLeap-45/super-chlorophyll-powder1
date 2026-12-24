/* Shared behaviour: header, footer, language switch, cart, pricing, forms, 3D effects. */
(function () {
  'use strict';

  const LANG_KEY = 'scp-lang';
  const CART_KEY = 'scp-cart';
  const ORDERS_KEY = 'scp-orders';

  /* ===== PRODUCT SETTINGS: placeholders until the seller supplies them ===== */
  const PRODUCT = {
    name: 'Unicity Super Chlorophyll Powder',
    price: null,   // PLACEHOLDER: USD number, e.g. 25. null shows "Contact for Price".
    khrRate: null, // PLACEHOLDER: e.g. 4100. null hides the Riel price.
  };

  const CONTACT = {
    phone: '076 640 9906',
    telegram: 'https://t.me/+855766409906',
    facebook: [
      { label: 'Facebook 1', url: 'https://web.facebook.com/profile.php?id=61597384874517' },
      { label: 'Facebook 2', url: 'https://web.facebook.com/profile.php?id=61584658867110' },
      { label: 'Facebook 3', url: 'https://web.facebook.com/heng.leap.366116/' },
    ],
  };

  const PROVINCES = [
    ['Banteay Meanchey', 'បន្ទាយមានជ័យ'], ['Battambang', 'បាត់ដំបង'], ['Kampong Cham', 'កំពង់ចាម'],
    ['Kampong Chhnang', 'កំពង់ឆ្នាំង'], ['Kampong Speu', 'កំពង់ស្ពឺ'], ['Kampong Thom', 'កំពង់ធំ'],
    ['Kampot', 'កំពត'], ['Kandal', 'កណ្តាល'], ['Kep', 'កែប'], ['Koh Kong', 'កោះកុង'], ['Kratie', 'ក្រចេះ'],
    ['Mondulkiri', 'មណ្ឌលគិរី'], ['Oddar Meanchey', 'ឧត្តរមានជ័យ'], ['Pailin', 'ប៉ៃលិន'], ['Phnom Penh', 'ភ្នំពេញ'],
    ['Preah Sihanouk', 'ព្រះសីហនុ'], ['Preah Vihear', 'ព្រះវិហារ'], ['Prey Veng', 'ព្រៃវែង'], ['Pursat', 'ពោធិ៍សាត់'],
    ['Ratanakiri', 'រតនគិរី'], ['Siem Reap', 'សៀមរាប'], ['Stung Treng', 'ស្ទឹងត្រែង'], ['Svay Rieng', 'ស្វាយរៀង'],
    ['Takeo', 'តាកែវ'], ['Tbong Khmum', 'ត្បូងឃ្មុំ'],
  ];

  const NAV = [
    ['index.html', 'Home', 'ទំព័រដើម'],
    ['chlorophyll.html', 'Chlorophyll', 'ក្លរ៉ូហ្វីល'],
    ['benefits.html', 'Benefits', 'អត្ថប្រយោជន៍'],
    ['product.html', 'Product', 'ផលិតផល'],
    ['pricing.html', 'Pricing & Order', 'តម្លៃ និងបញ្ជាទិញ'],
    ['seller.html', 'Seller', 'អ្នកចែកចាយ'],
    ['contact.html', 'Contact', 'ទំនាក់ទំនង'],
  ];

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  let lang = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'km';
  const page = location.pathname.split('/').pop() || 'index.html';

  /* ---------- storage helpers ---------- */
  function getCart() {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || { qty: 0 }; } catch { return { qty: 0 }; }
  }
  function setCart(c) {
    localStorage.setItem(CART_KEY, JSON.stringify(c));
    updateCartCount();
  }
  function updateCartCount() {
    const n = getCart().qty;
    const badge = $('#cart-count');
    if (badge) { badge.textContent = n; badge.classList.toggle('hidden', n === 0); }
  }

  /* ---------- money ---------- */
  function money(amount) {
    if (amount === null || amount === undefined) {
      return '<span data-en="Contact for Price" data-km="ទំនាក់ទំនងសម្រាប់តម្លៃ"></span>';
    }
    let html = `$${Number(amount).toFixed(2)}`;
    if (PRODUCT.khrRate) {
      html += `<span class="block text-sm font-medium opacity-70">${Math.round(amount * PRODUCT.khrRate).toLocaleString('en-US')} ៛</span>`;
    }
    return html;
  }

  /* ---------- header / footer / background ---------- */
  const icon = {
    bag: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/></svg>',
    menu: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor"><path d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16zm0 0 8-8"/></svg>',
  };

  const langBtn = (v, label) => `<button type="button" data-lang-btn="${v}" class="rounded-full px-3 py-1.5 text-sm font-semibold transition">${label}</button>`;

  function renderHeader() {
    const el = document.getElementById('site-header');
    if (!el) return;
    el.innerHTML = `
      <header class="fixed inset-x-0 top-0 z-50 px-3 py-3 sm:px-5">
        <nav class="mx-auto flex max-w-7xl items-center justify-between gap-3 rounded-full border border-gold-500/30 bg-white/85 px-4 py-2.5 backdrop-blur-xl shadow-[0_18px_40px_-14px_rgba(6,59,43,0.35),0_2px_0_rgba(255,255,255,0.9)_inset]">
          <a href="index.html" class="flex items-center gap-2 font-display text-sm font-extrabold text-emerald-900">
            <span class="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-emerald-500 to-emerald-800 text-white shadow-[0_4px_0_#063B2B]">${icon.leaf}</span>
            <span class="hidden sm:inline">Unicity</span>
          </a>
          <div class="hidden items-center gap-1 lg:flex">
            ${NAV.map(([href, en, km]) => `<a href="${href}" class="rounded-full px-3 py-2 text-sm font-medium transition hover:bg-emerald-50 ${page === href ? 'bg-emerald-100 text-emerald-800' : 'text-emerald-900/70'}" data-en="${en}" data-km="${km}"></a>`).join('')}
          </div>
          <div class="flex items-center gap-2">
            <div class="hidden items-center rounded-full border border-gold-500/60 bg-white p-0.5 md:flex">${langBtn('km', 'ខ្មែរ')}${langBtn('en', 'EN')}</div>
            <a href="pricing.html#cart" aria-label="Cart" class="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-b from-emerald-600 to-emerald-800 text-white shadow-[0_4px_0_#063B2B,0_10px_18px_-6px_rgba(6,59,43,0.5)]">
              ${icon.bag}
              <span id="cart-count" class="absolute -right-1 -top-1 hidden min-w-5 rounded-full bg-gold-500 px-1 text-center text-xs font-bold text-emerald-950">0</span>
            </a>
            <button id="menu-btn" type="button" aria-label="Menu" class="flex h-11 w-11 items-center justify-center rounded-full text-emerald-900 lg:hidden">${icon.menu}</button>
          </div>
        </nav>
        <div id="mobile-menu" class="mx-1 mt-2 hidden space-y-1 rounded-3xl border border-gold-500/30 bg-white/95 p-3 shadow-xl backdrop-blur lg:hidden">
          ${NAV.map(([href, en, km]) => `<a href="${href}" class="block rounded-2xl px-4 py-3 font-medium ${page === href ? 'bg-emerald-100 text-emerald-800' : 'text-emerald-900 hover:bg-emerald-50'}" data-en="${en}" data-km="${km}"></a>`).join('')}
          <div class="flex justify-center gap-2 pt-2">${langBtn('km', 'ខ្មែរ')}${langBtn('en', 'EN')}</div>
        </div>
      </header>`;
  }

  function renderFooter() {
    const el = document.getElementById('site-footer');
    if (!el) return;
    el.innerHTML = `
      <footer class="relative mt-24 overflow-hidden bg-gradient-to-b from-emerald-900 to-emerald-950 text-emerald-100 shadow-[0_-10px_30px_-10px_rgba(6,59,43,0.4)]">
        <div class="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-3">
          <div>
            <p class="font-display text-lg font-bold text-white">Unicity Super Chlorophyll Powder</p>
            <p class="mt-3 max-w-xs text-sm text-emerald-200/70" data-en="A dietary supplement. It is not a medicine and is not intended to diagnose, treat, cure, or prevent any disease." data-km="ផលិតផលបំប៉នអាហារ។ វាមិនមែនជាថ្នាំទេ ហើយមិនមានបំណងធ្វើរោគវិនិច្ឆ័យ ព្យាបាល ឬការពារជំងឺណាមួយឡើយ។"></p>
          </div>
          <div>
            <p class="mb-3 font-semibold text-white" data-en="Explore" data-km="ស្វែងយល់"></p>
            <ul class="space-y-2 text-sm">
              ${NAV.map(([href, en, km]) => `<li><a href="${href}" class="hover:text-gold-300" data-en="${en}" data-km="${km}"></a></li>`).join('')}
            </ul>
          </div>
          <div>
            <p class="mb-3 font-semibold text-white" data-en="Contact" data-km="ទំនាក់ទំនង"></p>
            <ul class="space-y-2 text-sm">
              <li>${CONTACT.phone}</li>
              <li><a href="${CONTACT.telegram}" target="_blank" rel="noopener" class="hover:text-gold-300">Telegram</a></li>
              ${CONTACT.facebook.map((f) => `<li><a href="${f.url}" target="_blank" rel="noopener" class="hover:text-gold-300">${f.label}</a></li>`).join('')}
            </ul>
          </div>
        </div>
        <div class="border-t border-white/10 px-5 py-6 text-center text-xs text-emerald-300/60">© ${new Date().getFullYear()} Unicity Super Chlorophyll Powder</div>
      </footer>`;
  }

  function buildBackground() {
    const bg = document.createElement('div');
    bg.className = 'pointer-events-none fixed inset-0 -z-10 overflow-hidden';
    bg.innerHTML = `
      <div class="absolute -left-24 top-16 h-80 w-80 rounded-full bg-lime-200/60 blur-3xl animate-float"></div>
      <div class="absolute right-0 top-1/3 h-96 w-96 rounded-full bg-emerald-100/80 blur-3xl animate-float2"></div>
      <div class="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-gold-300/25 blur-3xl animate-float"></div>`;
    document.body.prepend(bg);
  }

  /* ---------- language ---------- */
  function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    $$('[data-en]').forEach((el) => { el.innerHTML = lang === 'km' ? el.dataset.km : el.dataset.en; });
    $$('[data-ph-en]').forEach((el) => { el.placeholder = lang === 'km' ? el.dataset.phKm : el.dataset.phEn; });
    $$('[data-lang-btn]').forEach((b) => {
      const on = b.dataset.langBtn === lang;
      b.classList.toggle('bg-gold-500', on);
      b.classList.toggle('text-emerald-950', on);
      b.classList.toggle('shadow-md', on);
      b.classList.toggle('text-emerald-900/70', !on);
    });
  }

  function setLang(v) {
    lang = v;
    localStorage.setItem(LANG_KEY, v);
    applyLang();
    renderPricing();
  }

  /* ---------- pricing, cart and checkout (pricing.html) ---------- */
  function renderPricing() {
    const qtyInput = $('#qty');
    if (!qtyInput) return;
    const qty = Math.max(1, Math.min(99, parseInt(qtyInput.value, 10) || 1));
    qtyInput.value = qty;
    $('#unit').innerHTML = money(PRODUCT.price);
    $('#subtotal').innerHTML = money(PRODUCT.price === null ? null : PRODUCT.price * qty);

    const cart = getCart();
    const list = $('#cart-list');
    list.innerHTML = cart.qty
      ? `<div class="flex items-center justify-between gap-4 rounded-2xl border border-emerald-100 bg-white p-4 shadow-[0_8px_0_-2px_rgba(6,59,43,0.08),0_16px_30px_-12px_rgba(6,59,43,0.25)]">
           <span class="font-semibold text-emerald-950">${PRODUCT.name}</span>
           <span class="font-semibold">× ${cart.qty}</span>
           <button type="button" data-clear-cart class="text-sm font-semibold text-red-600 hover:underline" data-en="Remove" data-km="លុប"></button>
         </div>`
      : '<p class="text-emerald-900/70" data-en="Your cart is empty." data-km="កន្ត្រករបស់អ្នកទទេ។"></p>';
    $('#cart-total').innerHTML = money(PRODUCT.price === null ? null : PRODUCT.price * cart.qty);
    applyLang();
  }

  function addToCart(qty) {
    const cart = getCart();
    cart.qty = Math.min(99, cart.qty + qty);
    setCart(cart);
    renderPricing();
  }

  const RULES = {
    name: (v) => v.trim().length >= 2,
    phone: (v) => /^\+?[0-9\s()-]{8,20}$/.test(v.trim()) && v.replace(/\D/g, '').length >= 8,
    telegram: (v) => v.trim().length >= 3,
    address: (v) => v.trim().length >= 10,
    province: (v) => v.trim() !== '',
    district: (v) => v.trim().length >= 2,
  };

  function checkFields(form) {
    let ok = true;
    Object.keys(RULES).forEach((name) => {
      const field = form.elements[name];
      const valid = field && RULES[name](field.value);
      const err = form.querySelector(`[data-err-for="${name}"]`);
      if (err) err.classList.toggle('hidden', valid);
      if (!valid) ok = false;
    });
    return ok;
  }

  function initCheckout() {
    const form = $('#checkout-form');
    if (!form) return;

    const sel = form.elements.province;
    sel.innerHTML = '<option value="" data-en="Choose a province" data-km="ជ្រើសរើសខេត្ត"></option>' +
      PROVINCES.map(([en, km]) => `<option value="${en}">${en} / ${km}</option>`).join('');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const cartEmpty = getCart().qty === 0;
      $('#cart-error').classList.toggle('hidden', !cartEmpty);
      const valid = checkFields(form);
      if (!valid || cartEmpty) return;

      const data = Object.fromEntries(new FormData(form));
      const orderId = 'SCP-' + Date.now().toString(36).toUpperCase();
      const orders = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      orders.push({ orderId, qty: getCart().qty, currency: data.currency, payment: 'cod', createdAt: new Date().toISOString(), customer: data });
      localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
      setCart({ qty: 0 });

      $('#order-id').textContent = orderId;
      $('#order-name').textContent = data.name;
      $('#order-confirm').classList.remove('hidden');
      form.classList.add('hidden');
      renderPricing();
      $('#order-confirm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ---------- contact form ---------- */
  function initContact() {
    const form = $('#contact-form');
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameOk = form.elements.name.value.trim().length >= 2;
      const msgOk = form.elements.message.value.trim().length >= 10;
      $('[data-err-for="name"]').classList.toggle('hidden', nameOk);
      $('[data-err-for="message"]').classList.toggle('hidden', msgOk);
      if (!nameOk || !msgOk) return;
      form.classList.add('hidden');
      $('#contact-thanks').classList.remove('hidden');
    });
  }

  /* ---------- 3D tilt and scroll reveal ---------- */
  function initTilt() {
    $$('[data-tilt]').forEach((el) => {
      el.classList.add('transition-transform', 'duration-300', 'ease-out', '[transform-style:preserve-3d]');
      el.addEventListener('mousemove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 18).toFixed(2)}deg) translateZ(24px)`;
      });
      el.addEventListener('mouseleave', () => { el.style.transform = 'rotateX(0) rotateY(0)'; });
    });
  }

  function initReveal() {
    const items = $$('[data-reveal]');
    items.forEach((el) => el.classList.add('opacity-0', 'translate-y-10', 'transition', 'duration-700', 'ease-out'));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.remove('opacity-0', 'translate-y-10');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12 });
    items.forEach((el) => io.observe(el));
  }

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const langEl = e.target.closest('[data-lang-btn]');
    if (langEl) return setLang(langEl.dataset.langBtn);

    if (e.target.closest('#menu-btn')) return $('#mobile-menu').classList.toggle('hidden');

    if (e.target.closest('#qty-plus')) { $('#qty').value = (parseInt($('#qty').value, 10) || 1) + 1; return renderPricing(); }
    if (e.target.closest('#qty-minus')) { $('#qty').value = Math.max(1, (parseInt($('#qty').value, 10) || 1) - 1); return renderPricing(); }
    if (e.target.closest('#add-cart')) return addToCart(parseInt($('#qty').value, 10) || 1);
    if (e.target.closest('#buy-now')) {
      addToCart(parseInt($('#qty').value, 10) || 1);
      const target = $('#checkout');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (e.target.closest('[data-clear-cart]')) { setCart({ qty: 0 }); return renderPricing(); }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'qty') renderPricing();
  });

  /* ---------- init ---------- */
  renderHeader();
  renderFooter();
  buildBackground();
  updateCartCount();
  applyLang();
  renderPricing();
  initCheckout();
  initContact();
  initTilt();
  initReveal();
  applyLang();
})();
