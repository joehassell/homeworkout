// Purchases: product ids agree everywhere, the paywall shows the App
// Store's real terms (guideline 3.1.2), and entitlement survives a billing
// grace period and the plugin's change events.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

// The harness doesn't load the purchase scripts; load them here and remove
// them again at the end so other test files see the harness as before.
const vm = require('vm');
['js/entitlement.js', 'js/iap.js', 'js/paywall.js'].forEach(f =>
  vm.runInThisContext(read(f), { filename: f }));

const monthly = { id: 'com.nomaen.homeworkout.pro.monthly', period: 'monthly', price: 5.99, priceString: '$5.99' };
const yearly = { id: 'com.nomaen.homeworkout.pro.yearly', period: 'yearly', price: 29, priceString: '$29.00' };

describe('Purchases — product ids', () => {
  it('Swift, JS and the StoreKit config list the same four products', () => {
    const swift = [...read('ios', 'App', 'App', 'Plugins', 'IAPPlugin.swift').matchAll(/static let \w+ID = "([^"]+)"/g)].map(m => m[1]).sort();
    const js = Object.values(window.IAP.PRODUCTS).sort();
    const kit = JSON.parse(read('ios', 'App', 'Products.storekit'));
    const kitIds = [...kit.products, ...kit.subscriptionGroups.flatMap(g => g.subscriptions)].map(p => p.productID).sort();
    assertEqual(swift.join(','), js.join(','), 'Swift and JS product ids differ');
    assertEqual(kitIds.join(','), js.join(','), 'Products.storekit ids differ');
  });
});

describe('Purchases — paywall wording', () => {
  it('no hardcoded trial or saving text', () => {
    const src = read('js', 'paywall.js');
    assert(!/7-DAY FREE TRIAL|Save 60%|of 1,000 left/.test(src), 'hardcoded offer text in paywall.js');
  });

  it('shows a trial only when StoreKit reports an eligible offer', () => {
    assertEqual(Paywall._trialText(yearly), '', 'trial shown without an offer');
    const withTrial = { ...yearly, introOffer: { paymentMode: 'freeTrial', periodUnit: 'day', periodValue: 7, periodCount: 1, priceString: '$0.00' } };
    assertEqual(Paywall._trialText(withTrial), '1 week free, then $29.00/year');
    const twoWeeks = { ...yearly, introOffer: { paymentMode: 'freeTrial', periodUnit: 'week', periodValue: 2, periodCount: 1 } };
    assertEqual(Paywall._trialText(twoWeeks), '2 weeks free, then $29.00/year');
  });

  it('computes the yearly saving from real prices', () => {
    assertEqual(Paywall._savingText(monthly, yearly), 'Save 60% vs monthly');
    assertEqual(Paywall._savingText(monthly, { ...yearly, price: 70 }), '', 'tiny saving should not be advertised');
    assertEqual(Paywall._savingText(null, yearly), '');
  });

  it('subscription terms include price, period and auto-renewal', () => {
    const t = Paywall._termsText(monthly);
    assert(t.includes('$5.99/month'), 'price per period missing: ' + t);
    assert(/renews automatically/.test(t) && /cancel/i.test(t), 'auto-renew disclosure missing');
    assert(/one-time/.test(Paywall._termsText({ id: 'x', period: 'lifetime', priceString: '$59.00' })), 'lifetime terms');
  });
});

describe('Purchases — entitlement', () => {
  it('a subscription in its billing grace period stays Pro', () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 864e5).toISOString();
    Entitlement.set({ tier: 'pro', source: 'yearly', expiresAt: fiveDaysAgo });
    assert(Entitlement.isPro(), 'grace-period subscriber lost Pro');
    const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
    Entitlement.set({ tier: 'pro', source: 'monthly', expiresAt: monthAgo });
    assert(!Entitlement.isPro(), 'long-expired cached subscription still Pro');
  });

  it('a local trial expires on its own date', () => {
    Entitlement.set({ tier: 'pro', source: 'milestone_trial', expiresAt: new Date(Date.now() - 1000).toISOString() });
    assert(!Entitlement.isPro(), 'expired milestone trial still Pro');
  });

  it('StoreKit "free" does not wipe a running local grant', () => {
    Entitlement.set({ tier: 'pro', source: 'milestone_trial', expiresAt: new Date(Date.now() + 864e5).toISOString() });
    window.IAP.applyStoreEntitlement({ tier: 'free', isFounder: false });
    assertEqual(Entitlement.get().source, 'milestone_trial', 'local grant wiped');
    window.IAP.applyStoreEntitlement({ tier: 'pro', source: 'lifetime', isFounder: false });
    assertEqual(Entitlement.get().source, 'lifetime', 'a real purchase must replace the grant');
    Entitlement.set({ tier: 'free' });
  });

  it('the plugin no longer uses a client-side founders counter', () => {
    const src = read('ios', 'App', 'App', 'Plugins', 'IAPPlugin.swift');
    assert(!/CloudKit|foundersCounter|getFoundersStatus/.test(src), 'client-side founders counter still present');
    assert(/AppStore\.sync\(\)/.test(src), 'Restore should call AppStore.sync()');
    assert(/isEligibleForIntroOffer/.test(src), 'intro offer eligibility not checked');
  });
});

delete window.Entitlement;
delete window.IAP;
delete window.Paywall;
