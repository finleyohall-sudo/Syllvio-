import { fail, handleOptions, json, requireUser } from '../_shared/http.ts';

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const access = await requireUser(request);
  if (access instanceof Response) return access;
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return fail('Invalid request.'); }
  if (input.platform === 'ios') return fail('iPhone purchases must use Apple In-App Purchase. This checkout is for the website.', 409);

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const priceId = Deno.env.get('STRIPE_PRICE_ID');
  const appUrl = Deno.env.get('APP_URL');
  if (!stripeKey || !priceId || !appUrl) return fail('Billing has not been configured yet.', 503);

  const [web, apple] = await Promise.all([
    access.admin.from('subscriptions').select('status,current_period_end').eq('user_id', access.user.id).maybeSingle(),
    access.admin.from('apple_subscriptions').select('status,current_period_end').eq('user_id', access.user.id).maybeSingle(),
  ]);
  if (web.error || apple.error) return fail('Your plan could not be checked.', 503);
  if ([web.data, apple.data].some((plan) => plan?.status === 'active' &&
    (!plan.current_period_end || Date.parse(plan.current_period_end) > Date.now()))) {
    return fail('Your subscription is already active. Use Manage subscription instead.', 409);
  }

  const priceResponse = await fetch('https://api.stripe.com/v1/prices/' + encodeURIComponent(priceId), {
    headers: { Authorization: 'Bearer ' + stripeKey },
  });
  const price = await priceResponse.json();
  if (!priceResponse.ok || price.active !== true || price.currency !== 'gbp' || price.unit_amount !== 200 || price.recurring?.interval !== 'month') {
    return fail('The configured Stripe price must be £2 per month. Check the Stripe dashboard settings.', 503);
  }

  const body = new URLSearchParams();
  body.set('mode', 'subscription');
  body.set('line_items[0][price]', priceId);
  body.set('line_items[0][quantity]', '1');
  body.set('client_reference_id', access.user.id);
  body.set('metadata[supabase_user_id]', access.user.id);
  body.set('subscription_data[metadata][supabase_user_id]', access.user.id);
  body.set('success_url', appUrl.replace(/\/$/, '') + '/?billing=success');
  body.set('cancel_url', appUrl.replace(/\/$/, '') + '/?billing=cancelled');
  body.set('allow_promotion_codes', 'false');
  body.set('customer_email', access.user.email || '');
  const checkout = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + stripeKey, 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  const session = await checkout.json();
  if (!checkout.ok || typeof session.url !== 'string') return fail('Checkout could not be started. Please try again.', 502);
  return json({ url: session.url });
});
