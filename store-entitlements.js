(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShelfSignalBilling = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LIFETIME_SKU = 'com.swiftappgen.shelvesignal.plus.lifetime';
  const LIFETIME_PRICE_FALLBACK = 'Price shown by the store.';
  const PLAY_REDEEM_URL = 'https://play.google.com/redeem';
  const REDEEM_LABEL = 'Redeem Code';
  const SUPPORT_EMAIL = 'support@swiftappgensolutions.com';
  const PUBLISHER_LINE = 'Neural4 Solutions, L.L.C., a Swift AppGen Solutions company';

  const SKUS = {
    plusMonthly: 'com.swiftappgen.shelvesignal.plus.monthly',
    plusAnnual: 'com.swiftappgen.shelvesignal.plus.annual',
    plusLifetime: LIFETIME_SKU,
    premiumMonthly: 'com.swiftappgen.shelvesignal.premium.monthly',
    premiumAnnual: 'com.swiftappgen.shelvesignal.premium.annual',
  };

  const REDEEM_COPY = {
    unavailable: 'Codes are redeemed in the iPhone and Android apps, through the App Store or Google Play.',
    error: "Couldn't open the store's redeem screen. Try again, or redeem the code in the App Store or Google Play app.",
    openedIos: 'Finish redeeming your code in the App Store. Your plan updates automatically when you return.',
    openedAndroid: 'Finish redeeming your code in Google Play. Your plan updates when you come back to the app.',
    unlocked: 'Code redeemed and plan unlocked.',
  };

  const TIER_RANK = { free: 0, plus: 1, premium: 2 };

  function isLifetimeSku(id) {
    return !!id && (id === LIFETIME_SKU || /^com\.swiftappgen\.shelvesignal\.(plus|premium|pro)\.lifetime$/i.test(id));
  }

  function isRevoked(purchase) {
    const rev = purchase && purchase.revocationDateIOS;
    return rev !== null && rev !== undefined && rev !== 0 && rev !== '';
  }

  function tierForSku(id) {
    if (!id) return 'free';
    if (id === SKUS.premiumMonthly || id === SKUS.premiumAnnual) return 'premium';
    if (id === SKUS.plusMonthly || id === SKUS.plusAnnual || isLifetimeSku(id)) return 'plus';
    return 'free';
  }

  function resolveActiveEntitlement(purchases, now) {
    const ref = typeof now === 'number' ? now : Date.now();
    const list = Array.isArray(purchases) ? purchases : [];
    const active = list
      .filter((p) => p && tierForSku(p.productId) !== 'free')
      .filter((p) => p.purchaseState !== 'pending' && !p.isSuspendedAndroid && !isRevoked(p))
      .filter((p) => isLifetimeSku(p.productId) || !p.expirationDateIOS || p.expirationDateIOS > ref)
      .sort((a, b) => TIER_RANK[tierForSku(b.productId)] - TIER_RANK[tierForSku(a.productId)]);
    const top = active[0];
    if (!top) return { tier: 'free', productId: null, familyShared: false };
    return {
      tier: tierForSku(top.productId),
      productId: top.productId,
      familyShared: top.ownershipTypeIOS === 'FAMILY_SHARED',
    };
  }

  async function openRedeem(platform, bridge) {
    const os = platform === 'ios' || platform === 'android' ? platform : 'web';
    if (os === 'web') return { kind: 'unavailable', message: REDEEM_COPY.unavailable };
    if (bridge && typeof bridge.openRedeemOfferCode === 'function') {
      try {
        const res = await bridge.openRedeemOfferCode();
        if (res && res.productId && res.purchaseState !== 'pending') {
          return { kind: 'redeemed', productId: res.productId, message: REDEEM_COPY.unlocked };
        }
        return { kind: 'opened', message: os === 'ios' ? REDEEM_COPY.openedIos : REDEEM_COPY.openedAndroid };
      } catch {
        // Android may fall back to Google Play's redeem URL.
      }
    }
    if (os === 'android' && bridge && typeof bridge.openURL === 'function') {
      try {
        await bridge.openURL(PLAY_REDEEM_URL);
        return { kind: 'opened', message: REDEEM_COPY.openedAndroid };
      } catch {
        return { kind: 'error', message: REDEEM_COPY.error };
      }
    }
    return bridge ? { kind: 'error', message: REDEEM_COPY.error } : { kind: 'unavailable', message: REDEEM_COPY.unavailable };
  }

  function subscribeForegroundRefresh(onRefresh, bridge, env) {
    const cleanups = [];
    const targetDoc = (env && env.document) || (typeof document !== 'undefined' ? document : null);
    const targetWin = (env && env.window) || (typeof window !== 'undefined' ? window : null);
    if (targetDoc && typeof targetDoc.addEventListener === 'function') {
      const onVis = () => { if (targetDoc.visibilityState === 'visible') onRefresh(); };
      targetDoc.addEventListener('visibilitychange', onVis);
      cleanups.push(() => targetDoc.removeEventListener('visibilitychange', onVis));
    }
    if (targetWin && typeof targetWin.addEventListener === 'function') {
      const onFocus = () => onRefresh();
      targetWin.addEventListener('focus', onFocus);
      cleanups.push(() => targetWin.removeEventListener('focus', onFocus));
    }
    if (bridge && typeof bridge.purchaseUpdatedListener === 'function') {
      const sub = bridge.purchaseUpdatedListener((p) => {
        if (p && p.purchaseState === 'pending') return;
        onRefresh(p);
      });
      if (sub && typeof sub.remove === 'function') cleanups.push(() => sub.remove());
    }
    return () => { cleanups.forEach((fn) => fn()); };
  }

  return {
    LIFETIME_SKU,
    LIFETIME_PRICE_FALLBACK,
    PLAY_REDEEM_URL,
    REDEEM_LABEL,
    SUPPORT_EMAIL,
    PUBLISHER_LINE,
    SKUS,
    REDEEM_COPY,
    isLifetimeSku,
    isRevoked,
    tierForSku,
    resolveActiveEntitlement,
    openRedeem,
    subscribeForegroundRefresh,
  };
});
