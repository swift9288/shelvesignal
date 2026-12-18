import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const B = require(join(__dirname, '..', 'store-entitlements.js'));

test('defines Lifetime SKU, store-price fallback, support email and publisher line', () => {
  assert.equal(B.LIFETIME_SKU, 'com.swiftappgen.shelvesignal.plus.lifetime');
  assert.equal(B.isLifetimeSku(B.LIFETIME_SKU), true);
  assert.equal(B.LIFETIME_PRICE_FALLBACK, 'Price shown by the store.');
  assert.equal(B.PLAY_REDEEM_URL, 'https://play.google.com/redeem');
  assert.equal(B.REDEEM_LABEL, 'Redeem Code');
  assert.equal(B.SUPPORT_EMAIL, 'support@swiftappgensolutions.com');
  assert.equal(B.PUBLISHER_LINE, 'Neural4 Solutions, L.L.C., a Swift AppGen Solutions company');
});

test('handles Lifetime non-expiry, Apple Family Sharing, and revocationDateIOS', () => {
  const shared = { productId: B.LIFETIME_SKU, ownershipTypeIOS: 'FAMILY_SHARED', expirationDateIOS: 1 };
  assert.equal(B.isRevoked(shared), false);
  assert.deepEqual(B.resolveActiveEntitlement([shared], 999999999999), {
    tier: 'plus',
    productId: B.LIFETIME_SKU,
    familyShared: true,
  });

  const revoked = { ...shared, revocationDateIOS: 5000 };
  assert.equal(B.isRevoked(revoked), true);
  assert.deepEqual(B.resolveActiveEntitlement([revoked], 999999999999), {
    tier: 'free',
    productId: null,
    familyShared: false,
  });
});

test('handles native iOS, Android Play fallback, and Web redeem flows', async () => {
  let iosCalls = 0;
  const ios = await B.openRedeem('ios', {
    openRedeemOfferCode: async () => { iosCalls++; return { productId: B.LIFETIME_SKU, purchaseState: 'purchased' }; },
  });
  assert.equal(iosCalls, 1);
  assert.equal(ios.kind, 'redeemed');

  const opened = [];
  const android = await B.openRedeem('android', {
    openRedeemOfferCode: async () => { throw new Error('unsupported'); },
    openURL: async (u) => { opened.push(u); },
  });
  assert.equal(android.kind, 'opened');
  assert.deepEqual(opened, [B.PLAY_REDEEM_URL]);

  const web = await B.openRedeem('web', null);
  assert.equal(web.kind, 'unavailable');
  assert.equal(web.message, B.REDEEM_COPY.unavailable);
});

test('refreshes entitlements on foreground resume and purchaseUpdatedListener', () => {
  let count = 0;
  const listeners = {};
  let purchaseCb = null;
  const unsub = B.subscribeForegroundRefresh(
    () => { count++; },
    { purchaseUpdatedListener: (cb) => { purchaseCb = cb; return { remove: () => { purchaseCb = null; } }; } },
    {
      document: {
        visibilityState: 'visible',
        addEventListener: (e, fn) => { listeners[e] = fn; },
        removeEventListener: (e) => { delete listeners[e]; },
      },
      window: {
        addEventListener: (e, fn) => { listeners[e] = fn; },
        removeEventListener: (e) => { delete listeners[e]; },
      },
    },
  );
  listeners.visibilitychange();
  listeners.focus();
  purchaseCb({ productId: B.LIFETIME_SKU, purchaseState: 'purchased' });
  assert.equal(count, 3);
  unsub();
});

test('Plans modal has Redeem Code beside Restore Purchases, ✕ Close, no promo input, and clean branding', () => {
  const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /✕ Close/);
  assert.match(html, /Restore Purchases/);
  assert.match(html, /Redeem Code/);
  assert.match(html, /Price shown by the store./);
  assert.match(html, /support@swiftappgensolutions.com/);
  assert.match(html, /Neural4 Solutions, L.L.C., a Swift AppGen Solutions company/);
  assert.doesNotMatch(html, /thomas.swift@/i);
  assert.doesNotMatch(html, /informxiq/i);
  const modalSlice = html.slice(html.indexOf('id="plansBack"'), html.indexOf('id="toast"'));
  assert.doesNotMatch(modalSlice, /<input/i);
});
