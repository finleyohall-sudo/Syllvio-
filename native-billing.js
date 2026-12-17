let currentUser = null;

function purchases() {
  const capacitor = window.Capacitor;
  if (!capacitor?.isNativePlatform() || !capacitor.isPluginAvailable('Purchases')) {
    throw new Error('The native purchases plugin is unavailable.');
  }
  return capacitor.registerPlugin('Purchases');
}

async function identify(userId) {
  const Purchases = purchases();
  const apiKey = window.RECALL_CONFIG?.revenueCatAppleKey;
  if (!apiKey || !userId) throw new Error('Apple billing has not been configured.');
  const { isConfigured } = await Purchases.isConfigured();
  if (!isConfigured) await Purchases.configure({ apiKey, appUserID: userId });
  else if (currentUser !== userId) await Purchases.logIn({ appUserID: userId });
  currentUser = userId;
}

window.RecallNativeBilling = {
  async purchase(userId) {
    await identify(userId);
    const Purchases = purchases();
    const offerings = await Purchases.getOfferings();
    const monthly = offerings.current?.monthly;
    if (!monthly) throw new Error('The monthly Apple subscription is unavailable.');
    return await Purchases.purchasePackage({ aPackage: monthly });
  },
  async restore(userId) {
    await identify(userId);
    return await purchases().restorePurchases();
  },
  async signOut() {
    const Purchases = purchases();
    const { isConfigured } = await Purchases.isConfigured();
    if (isConfigured && currentUser) await Purchases.logOut();
    currentUser = null;
  }
};
