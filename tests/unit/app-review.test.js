// Static checks for things App Review rejects: unlocking paid features
// outside In-App Purchase, non-public URL schemes, and entitlements the app
// doesn't use.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const shippedFiles = () => {
  const out = [path.join(root, 'index.html')];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach(d => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p);
    else if (d.name.endsWith('.js')) out.push(p);
  });
  walk(path.join(root, 'js'));
  return out;
};

describe('App Review — store rules', () => {
  it('no promo-code unlock ships (guideline 3.1.1)', () => {
    assert(!fs.existsSync(path.join(root, 'js', 'promo.js')), 'js/promo.js must not exist');
    for (const f of shippedFiles()) {
      const src = fs.readFileSync(f, 'utf8');
      assert(!/promo-code|promo_code|SWGPRO/i.test(src), `promo code unlock found in ${path.relative(root, f)}`);
    }
  });

  it('no non-public settings URL schemes (guideline 2.5.1)', () => {
    for (const f of shippedFiles()) {
      const src = fs.readFileSync(f, 'utf8');
      assert(!/App-prefs:|prefs:root|itms-watchs:/i.test(src), `private URL scheme in ${path.relative(root, f)}`);
    }
  });

  it('no Apple Pay entitlement (the app takes no Apple Pay)', () => {
    const ent = fs.readFileSync(path.join(root, 'ios', 'App', 'App', 'App.entitlements'), 'utf8');
    assert(!ent.includes('com.apple.developer.in-app-payments'), 'unused Apple Pay merchant entitlement');
  });
});
