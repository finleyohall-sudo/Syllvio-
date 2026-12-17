import { fail, handleOptions, json, requireUser } from '../_shared/http.ts';

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const access = await requireUser(request);
  if (access instanceof Response) return access;
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const appUrl = Deno.env.get('APP_URL');
  if (!stripeKey || !appUrl) return fail('Billing has not been configured yet.', 503);
  const { data } = await access.admin.from('subscriptions').select('stripe_customer_id').eq('user_id', access.user.id).maybeSingle();
  if (!data?.stripe_customer_id) return fail('No billing profile was found yet. If you just paid, wait a minute and refresh.', 404);
  const body = new URLSearchParams({ customer: data.stripe_customer_id, return_url: appUrl });
  const response = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + stripeKey, 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  const portal = await response.json();
  if (!response.ok || typeof portal.url !== 'string') return fail('The billing page could not be opened.', 502);
  return json({ url: portal.url });
});
