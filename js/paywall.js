/**
 * Paywall — modal rendering and purchase flow.
 *
 * Shows a full-screen modal with 3 product cards (monthly, yearly, lifetime).
 * The Founders price replaces lifetime while that product is on sale (it is
 * taken off sale in App Store Connect; the app shows it whenever the App
 * Store returns it). Prices, trial terms and savings all come from StoreKit.
 *
 * Paywall surfaces (6):
 *   1. Equipment selector — locked equipment tapped
 *   2. Apple Watch settings — watch toggle tapped
 *   3. History view — heatmap/stats tapped when limited
 *   4. Theme picker — locked theme tapped
 *   5. After 5th workout — soft prompt (capped weekly)
 *   6. Settings → Upgrade — always visible
 */
(function () {
  'use strict';

  var _products = null;          // cached products from store (non-empty only)
  var _selectedProductId = null; // currently highlighted card
  var _isOpen = false;
  var _lastSurface = 'settings';

  // ── Paywall surface contexts ───────────────────────────
  var SURFACE_MESSAGES = {
    equipment:  'Unlock kettlebell workouts and 7 more equipment types with Pro',
    watch:      'The Watch companion is part of Pro',
    history:    'See your full history, heatmap, and stats with Pro',
    theme:      'Unlock all 5 themes with Pro',
    completion: 'Enjoying your workouts? Go Pro for the full experience',
    programs:   'Unlock all 12 training programs with Pro',
    settings:   'Upgrade to Pro',
  };

  // ── Render ─────────────────────────────────────────────
  function _buildModal(surface) {
    var msg = SURFACE_MESSAGES[surface] || SURFACE_MESSAGES.settings;
    var products = _products || [];

    var monthly  = products.find(function (p) { return p.period === 'monthly'; });
    var yearly   = products.find(function (p) { return p.period === 'yearly' && p.id.indexOf('lifetime') === -1; });
    // Founders replaces lifetime while the App Store still sells it.
    var founders = products.find(function (p) { return p.id === window.IAP.PRODUCTS.FOUNDERS; }) || null;
    var lifetime = products.find(function (p) { return p.id === window.IAP.PRODUCTS.LIFETIME; }) || null;

    // Default selection: yearly (hero product)
    var firstChoice = yearly || founders || lifetime || monthly;
    _selectedProductId = firstChoice ? firstChoice.id : null;

    var html = '<div class="paywall-overlay" id="paywall-overlay" onclick="Paywall.closeIfBg(event)">';
    html += '<div class="paywall-modal">';

    // Close button
    html += '<button class="paywall-close" onclick="Paywall.close()" aria-label="Close">&times;</button>';

    // Header
    html += '<div class="paywall-header">';
    html += '<div class="paywall-icon">&#x2B50;</div>';
    html += '<h2 class="paywall-title">SimpleWorkoutGen Pro</h2>';
    html += '<p class="paywall-subtitle">' + _esc(msg) + '</p>';
    html += '</div>';

    // Feature list
    html += '<ul class="paywall-features">';
    html += '<li>All 9 equipment types</li>';
    html += '<li>Apple Watch companion</li>';
    html += '<li>Full workout history &amp; heatmap</li>';
    html += '<li>All 5 themes &amp; font scaling</li>';
    html += '<li>Smart warm-up &amp; cooldown</li>';
    html += '<li>Weight tracking &amp; PR detection</li>';
    html += '<li>JSON export &amp; import</li>';
    html += '</ul>';

    // Product cards
    html += '<div class="paywall-cards">';

    if (monthly) {
      html += _cardHtml(monthly, 'monthly', false, null);
    }
    if (yearly) {
      var trial = trialText(yearly);
      var save = savingText(monthly, yearly);
      var yearlyTag = [trial, save ? '<span class="paywall-card-save">' + _esc(save) + '</span>' : '']
        .filter(Boolean).join('<br>');
      html += _cardHtml(yearly, 'yearly', true, yearlyTag || null);
    }
    if (founders) {
      var foundersTag = isStreakDiscountActive()
        ? 'STREAK REWARD — Founders price, 72 hours only'
        : 'FOUNDERS PRICE — pay once, own forever';
      html += _cardHtml(founders, 'lifetime', false, foundersTag);
    } else if (lifetime) {
      html += _cardHtml(lifetime, 'lifetime', false, 'Pay once, own forever');
    }

    if (!monthly && !yearly && !founders && !lifetime) {
      html += '<div class="paywall-error" role="alert">Couldn\u2019t reach the App Store. Check your connection and try again.' +
        '<br><button class="btn paywall-retry" onclick="Paywall.retry()">Try again</button></div>';
    }

    html += '</div>'; // .paywall-cards

    // CTA button
    var selected = products.find(function (p) { return p.id === _selectedProductId; });
    html += '<button class="btn btn-primary btn-full paywall-cta" id="paywall-cta" onclick="Paywall.purchaseSelected()"' +
      (selected ? '' : ' disabled') + '>' + _esc(ctaText(selected)) + '</button>';
    html += '<p class="paywall-terms" id="paywall-terms">' + _esc(termsText(selected)) + '</p>';

    // Restore + legal
    html += '<div class="paywall-footer">';
    html += '<button class="paywall-restore" onclick="Paywall.restorePurchases()">Restore Purchases</button>';
    html += '<div class="paywall-legal">';
    // In the iOS app a plain link leaves the web view and Capacitor opens it
    // in Safari; target=_blank is only for the web build.
    var linkAttrs = _isNative() ? '' : ' target="_blank" rel="noopener"';
    html += '<a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"' + linkAttrs + '>Terms of Use</a>';
    html += ' · ';
    html += '<a href="https://joehassell.com/privacy"' + linkAttrs + '>Privacy Policy</a>';
    html += '</div>';
    html += '</div>';

    html += '</div>'; // .paywall-modal
    html += '</div>'; // .paywall-overlay

    return html;
  }

  // ── Offer wording (all from StoreKit data) ─────────────
  var UNIT_WORDS = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] };

  function _duration(value, unit, count) {
    var n = (value || 1) * (count || 1);
    var words = UNIT_WORDS[unit] || [unit, unit + 's'];
    if (unit === 'day' && n % 7 === 0) { n = n / 7; words = UNIT_WORDS.week; }
    return n + ' ' + (n === 1 ? words[0] : words[1]);
  }

  function _perPeriod(product) {
    if (product.period === 'monthly') return product.priceString + '/month';
    if (product.period === 'yearly') return product.priceString + '/year';
    return product.priceString;
  }

  // "7 days free, then $29.00/year" — only when the App Store says this
  // Apple ID can still get the offer.
  function trialText(product) {
    var o = product && product.introOffer;
    if (!o) return '';
    var len = _duration(o.periodValue, o.periodUnit, o.paymentMode === 'payAsYouGo' ? o.periodCount : 1);
    if (o.paymentMode === 'freeTrial') return len + ' free, then ' + _perPeriod(product);
    if (o.paymentMode === 'payUpFront') return o.priceString + ' for ' + len + ', then ' + _perPeriod(product);
    if (o.paymentMode === 'payAsYouGo') return o.priceString + ' per ' + _duration(o.periodValue, o.periodUnit, 1) + ' for ' + len + ', then ' + _perPeriod(product);
    return '';
  }

  function savingText(monthly, yearly) {
    if (!monthly || !yearly || !(monthly.price > 0) || !(yearly.price > 0)) return '';
    var pct = Math.round((1 - yearly.price / (monthly.price * 12)) * 100);
    return pct >= 5 ? 'Save ' + pct + '% vs monthly' : '';
  }

  function ctaText(product) {
    if (!product) return 'Continue';
    if (product.introOffer && product.introOffer.paymentMode === 'freeTrial') return 'Start Free Trial';
    return 'Continue';
  }

  // Apple's required disclosure for auto-renewing subscriptions (3.1.2).
  function termsText(product) {
    if (!product) return '';
    if (product.period === 'monthly' || product.period === 'yearly') {
      var trial = trialText(product);
      return (trial ? trial + '. ' : _perPeriod(product) + '. ') +
        'Payment is charged to your Apple Account. The subscription renews automatically unless cancelled at least 24 hours before the end of the current period. ' +
        'Manage or cancel any time in Settings > [your name] > Subscriptions.';
    }
    return product.priceString + ', one-time purchase. No subscription.';
  }

  function _isNative() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }

  function _cardHtml(product, period, isHero, tagline) {
    var selected = product.id === _selectedProductId;
    var cls = 'paywall-card';
    if (selected) cls += ' selected';
    if (isHero) cls += ' hero';

    var html = '<div class="' + cls + '" data-product-id="' + product.id + '" onclick="Paywall.selectCard(\'' + product.id + '\')">';

    if (isHero) {
      html += '<div class="paywall-card-badge">BEST VALUE</div>';
    }

    var periodLabel = period === 'monthly' ? '/month' : (period === 'yearly' ? '/year' : '');
    html += '<div class="paywall-card-price">' + _esc(product.priceString) + '</div>';
    if (periodLabel && product.priceString.indexOf('/') === -1) {
      html += '<div class="paywall-card-period">' + periodLabel + '</div>';
    }

    if (tagline) {
      html += '<div class="paywall-card-tagline">' + tagline + '</div>';
    }

    html += '</div>';
    return html;
  }

  // ── Open / Close ───────────────────────────────────────
  async function open(surface) {
    if (_isOpen) return;
    if (window.Entitlement && window.Entitlement.isPro()) return; // already pro

    // Load products; an empty result is not cached, so the next open (or
    // Try again) asks the App Store again.
    if (!_products) {
      var loaded = await window.IAP.getProducts();
      if (loaded && loaded.length) _products = loaded;
    }

    surface = surface || 'settings';
    _lastSurface = surface;
    _trackPaywallShown(surface);

    var html = _buildModal(surface);
    var container = document.getElementById('paywall-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'paywall-container';
      document.body.appendChild(container);
    }
    container.innerHTML = html;
    _isOpen = true;

    // Animate in
    requestAnimationFrame(function () {
      var overlay = document.getElementById('paywall-overlay');
      if (overlay) overlay.classList.add('visible');
    });
  }

  function close() {
    _isOpen = false;
    var overlay = document.getElementById('paywall-overlay');
    if (overlay) {
      overlay.classList.remove('visible');
      setTimeout(function () {
        var container = document.getElementById('paywall-container');
        if (container) container.innerHTML = '';
      }, 300);
    }
  }

  function closeIfBg(event) {
    if (event.target.classList.contains('paywall-overlay')) {
      close();
    }
  }

  // ── Card selection ─────────────────────────────────────
  function selectCard(productId) {
    _selectedProductId = productId;
    document.querySelectorAll('.paywall-card').forEach(function (card) {
      card.classList.toggle('selected', card.dataset.productId === productId);
    });
    // Update CTA text
    var product = (_products || []).find(function (p) { return p.id === productId; });
    var cta = document.getElementById('paywall-cta');
    if (cta) {
      cta.textContent = ctaText(product);
      cta.disabled = !product;
    }
    var terms = document.getElementById('paywall-terms');
    if (terms) terms.textContent = termsText(product);
  }

  // ── Purchase ───────────────────────────────────────────
  async function purchaseSelected() {
    if (!_selectedProductId) return;

    var cta = document.getElementById('paywall-cta');
    if (cta) {
      cta.textContent = 'Processing...';
      cta.disabled = true;
    }

    var result = await window.IAP.purchase(_selectedProductId);

    if (result.success) {
      close();
      _showToast('Welcome to Pro!');
      _applyProUI();
    } else {
      if (cta) {
        cta.textContent = ctaText((_products || []).find(function (p) { return p.id === _selectedProductId; }));
        cta.disabled = false;
      }
      if (result.error && result.error !== 'cancelled' && result.error !== 'User cancelled') {
        _showToast('Purchase failed: ' + result.error);
      }
    }
  }

  // Re-asks the App Store after a failed load.
  async function retry() {
    var surface = _lastSurface;
    close();
    await new Promise(function (r) { setTimeout(r, 320); });
    open(surface);
  }

  async function restorePurchases() {
    var restoreBtn = document.querySelector('.paywall-restore');
    if (restoreBtn) restoreBtn.textContent = 'Restoring...';

    var transactions = await window.IAP.restore();

    if (window.Entitlement && window.Entitlement.isPro()) {
      close();
      _showToast('Pro restored \u2014 welcome back.');
      _applyProUI();
    } else {
      if (restoreBtn) restoreBtn.textContent = 'Restore Purchases';
      if (transactions.length === 0) {
        _showToast('No previous purchases found.');
      }
    }
  }

  // ── Post-workout soft prompt (surface 5) ───────────────
  var COMPLETION_PAYWALL_INTERVAL = 5; // every 5th workout
  var COMPLETION_PAYWALL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // weekly cap

  function maybeShowCompletionPaywall() {
    // Increment workout count (used by milestone trial)
    var count = 0;
    try { count = parseInt(localStorage.getItem('swg.workout_count') || '0'); } catch (e) {}
    count++;
    try { localStorage.setItem('swg.workout_count', String(count)); } catch (e) {}

    // Check milestone trial (fires at workout 30)
    checkMilestoneTrial();

    // Check streak discount (fires at 30-day streak)
    checkStreakDiscount();

    if (window.Entitlement && window.Entitlement.isPro()) return;

    if (count % COMPLETION_PAYWALL_INTERVAL !== 0) return;

    // Weekly cooldown
    var lastShown = 0;
    try { lastShown = parseInt(localStorage.getItem('swg.paywall.completion.last') || '0'); } catch (e) {}
    if (Date.now() - lastShown < COMPLETION_PAYWALL_COOLDOWN_MS) return;

    // Delay slightly so done screen renders first
    setTimeout(function () { open('completion'); }, 1500);
  }

  // ── Tasting mechanics (feature-flagged) ─────────────────
  // Enable these post-launch via localStorage flags:
  //   localStorage.setItem('swg.flag.pro_mondays', '1')
  //   localStorage.setItem('swg.flag.milestone_trial', '1')
  //   localStorage.setItem('swg.flag.streak_discount', '1')

  function _flagEnabled(name) {
    try { return localStorage.getItem('swg.flag.' + name) === '1'; } catch (e) { return false; }
  }

  // ── Pro Mondays: weekly Pro sample on Mondays ──────────
  function checkProMonday() {
    if (!_flagEnabled('pro_mondays')) return;

    var now = new Date();
    if (now.getDay() !== 1) {
      // Not Monday — revoke promo if it was active
      _revokePromo('promo_monday');
      return;
    }

    // Already Pro via real purchase? Don't grant promo.
    if (window.Entitlement && window.Entitlement.isPro()) return;

    // Already granted this week?
    var lastGranted = 0;
    try { lastGranted = parseInt(localStorage.getItem('swg.promo.pro_monday.last') || '0'); } catch (e) {}
    var daysSince = (Date.now() - lastGranted) / 86400000;
    if (daysSince < 1) return; // already active today

    // Grant Pro for this session
    try { localStorage.setItem('swg.promo.pro_monday.last', String(Date.now())); } catch (e) {}
    window.Entitlement.set({
      tier: 'pro',
      source: 'promo_monday',
      expiresAt: _endOfDay(now).toISOString(),
      isFounder: false,
    });
    _showToast('It\u2019s Pro Monday! Full Pro access today.');
  }

  function _endOfDay(date) {
    var d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d;
  }

  function _revokePromo(promoSource) {
    if (!window.Entitlement) return;
    var ent = window.Entitlement.get();
    if (ent.tier === 'pro' && ent.source === promoSource) {
      window.Entitlement.set({ tier: 'free', source: null, expiresAt: null, isFounder: false });
    }
  }

  // ── Milestone trial: 7-day Pro after 30th workout ──────
  function checkMilestoneTrial() {
    if (!_flagEnabled('milestone_trial')) return;
    if (window.Entitlement && window.Entitlement.isPro()) return;

    // Already granted?
    try {
      if (localStorage.getItem('swg.promo.milestone_granted') === '1') return;
    } catch (e) {}

    var count = 0;
    try { count = parseInt(localStorage.getItem('swg.workout_count') || '0'); } catch (e) {}
    if (count < 30) return;

    // Grant 7-day Pro
    var expires = new Date();
    expires.setDate(expires.getDate() + 7);
    window.Entitlement.set({
      tier: 'pro',
      source: 'milestone_trial',
      expiresAt: expires.toISOString(),
      isFounder: false,
    });
    try { localStorage.setItem('swg.promo.milestone_granted', '1'); } catch (e) {}
    _showToast('You\u2019ve earned 7 days of Pro! We\u2019ll remind you before it ends.');
  }

  // ── Streak discount: founders price at 30-day streak ───
  var STREAK_DISCOUNT_EXPIRY_MS = 72 * 60 * 60 * 1000; // 72 hours

  function checkStreakDiscount() {
    if (!_flagEnabled('streak_discount')) return;
    if (window.Entitlement && window.Entitlement.isPro()) return;

    // Already offered and expired?
    try {
      var offered = parseInt(localStorage.getItem('swg.promo.streak_discount.at') || '0');
      if (offered > 0 && Date.now() - offered > STREAK_DISCOUNT_EXPIRY_MS) return; // expired, don't re-show
      if (offered > 0) return; // still active, don't re-trigger (paywall will show the discount)
    } catch (e) {}

    // Check streak
    if (!window.history_view || !window.storage) return;
    var sessions = window.storage.loadSessions();
    var stats = window.history_view.computeStats(sessions);
    if (stats.streak < 30) return;

    // Mark as offered
    try { localStorage.setItem('swg.promo.streak_discount.at', String(Date.now())); } catch (e) {}
    _showToast('30-day streak! You\u2019ve unlocked founders pricing \u2014 72 hours only.');
  }

  function isStreakDiscountActive() {
    try {
      var offered = parseInt(localStorage.getItem('swg.promo.streak_discount.at') || '0');
      return offered > 0 && (Date.now() - offered) < STREAK_DISCOUNT_EXPIRY_MS;
    } catch (e) { return false; }
  }

  // ── Run tasting checks on app load ─────────────────────
  function runTastingChecks() {
    checkProMonday();
    // Milestone and streak checks run after workout completion (see maybeShowCompletionPaywall)
  }

  // ── Helpers ────────────────────────────────────────────
  function _esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _trackPaywallShown(surface) {
    try {
      localStorage.setItem('swg.paywall.' + surface + '.last', String(Date.now()));
    } catch (e) {}
  }

  function _showToast(msg) {
    var existing = document.querySelector('.paywall-toast');
    if (existing) existing.remove();
    var toast = document.createElement('div');
    toast.className = 'paywall-toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    requestAnimationFrame(function () { toast.classList.add('visible'); });
    setTimeout(function () {
      toast.classList.remove('visible');
      setTimeout(function () { toast.remove(); }, 400);
    }, 3000);
  }

  function _applyProUI() {
    // Remove all lock badges and re-enable locked features
    document.querySelectorAll('.pro-lock').forEach(function (el) {
      el.classList.remove('pro-lock');
    });
    document.querySelectorAll('.pro-badge').forEach(function (el) {
      el.style.display = 'none';
    });
    // Refresh equipment pills
    if (typeof window.App?.setupUi?.syncEquipmentPillUI === 'function') App.setupUi.syncEquipmentPillUI();
    // Refresh theme swatches
    if (typeof window.App?.settings?.applyTheme === 'function') App.settings.applyTheme(App.state.currentTheme);
    // Refresh history
    if (window.history_view) window.history_view.refresh();
    // Hide upgrade row in settings
    var upgradeRow = document.getElementById('settings-upgrade-row');
    if (upgradeRow) upgradeRow.style.display = 'none';
  }

  // ── Expose ─────────────────────────────────────────────
  window.Paywall = {
    open: open,
    close: close,
    closeIfBg: closeIfBg,
    selectCard: selectCard,
    purchaseSelected: purchaseSelected,
    restorePurchases: restorePurchases,
    retry: retry,
    // Exposed for tests
    _trialText: trialText,
    _savingText: savingText,
    _termsText: termsText,
    maybeShowCompletionPaywall: maybeShowCompletionPaywall,
    runTastingChecks: runTastingChecks,
    isStreakDiscountActive: isStreakDiscountActive,
  };
})();
