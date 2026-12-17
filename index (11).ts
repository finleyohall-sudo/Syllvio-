import { fail, handleOptions, json, requireUser } from '../_shared/http.ts';

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const access = await requireUser(request);
  if (access instanceof Response) return access;
  let input;
  try { input = await request.json(); } catch { return fail('Invalid request.'); }
  if (input.confirm !== 'DELETE') return fail('Confirm account deletion first.');
  const { data: plan, error: planError } = await access.admin.from('subscriptions')
    .select('stripe_subscription_id,status').eq('user_id', access.user.id).maybeSingle();
  if (planError) return fail('Could not check billing. Please try again.', 503);
  if (plan?.stripe_subscription_id && !['canceled', 'incomplete_expired'].includes(plan.status)) {
    const key = Deno.env.get('STRIPE_SECRET_KEY');
    if (!key) return fail('Billing could not be cancelled. Please try again later.', 503);
    const response = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(plan.stripe_subscription_id), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + key },
    });
    if (!response.ok && response.status !== 404) return fail('Web billing could not be cancelled. Please try again.', 502);
  }
  const revenueCatKey = Deno.env.get('REVENUECAT_SECRET_API_KEY');
  if (revenueCatKey) {
    const response = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(access.user.id), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + revenueCatKey },
    });
    if (!response.ok && response.status !== 404) return fail('The purchase profile could not be removed. Please try again.', 502);
  }
  const { error } = await access.admin.auth.admin.deleteUser(access.user.id);
  if (error) return fail('The account could not be deleted. Please try again.', 503);
  return json({ deleted: true });
});
