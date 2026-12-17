import { serviceClient } from './http.ts';

export async function syncAppleSubscription(admin: ReturnType<typeof serviceClient>, userId: string) {
  const key = Deno.env.get('REVENUECAT_SECRET_API_KEY');
  const entitlementId = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') || 'recall_plus';
  if (!key) throw new Error('Apple subscription service is not configured.');
  const response = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(userId), {
    headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Could not verify the Apple subscription.');
  const result = await response.json();
  const entitlement = result.subscriber?.entitlements?.[entitlementId];
  const purchase = entitlement && result.subscriber?.subscriptions?.[entitlement.product_identifier];
  const dates = [entitlement?.expires_date, entitlement?.grace_period_expires_date]
    .filter((date) => typeof date === 'string').map((date) => Date.parse(date));
  const expiry = dates.length ? Math.max(...dates) : 0;
  const allowSandbox = Deno.env.get('REVENUECAT_ALLOW_SANDBOX') === 'true';
  const active = Boolean(purchase && purchase.store === 'app_store' &&
    (allowSandbox || purchase.is_sandbox === false) && expiry > Date.now());
  const { error } = await admin.from('apple_subscriptions').upsert({
    user_id: userId,
    status: active ? 'active' : 'inactive',
    current_period_end: active ? new Date(expiry).toISOString() : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw new Error('Could not save the Apple subscription.');
  return { active, current_period_end: active ? new Date(expiry).toISOString() : null };
}
