import { serviceClient } from '../_shared/http.ts';

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function validSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const fields = header.split(',').map((part) => part.split('='));
  const timestamp = fields.find(([key]) => key === 't')?.[1];
  const signatures = fields.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || !signatures.length || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + payload));
  const expected = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return signatures.some((signature) => constantTimeEqual(signature, expected));
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secret || !stripeKey) return new Response('Webhook is not configured', { status: 503 });
  const raw = await request.text();
  const signature = request.headers.get('Stripe-Signature') || '';
  if (!await validSignature(raw, signature, secret)) return new Response('Invalid signature', { status: 400 });

  let event: Record<string, unknown>;
  try { event = JSON.parse(raw); } catch { return new Response('Invalid JSON', { status: 400 }); }
  const admin = serviceClient();
  const eventId = String(event.id || '');
  if (!eventId) return new Response('Missing event ID', { status: 400 });
  const { data: seen } = await admin.from('stripe_webhook_events').select('event_id').eq('event_id', eventId).maybeSingle();
  if (seen) return new Response('Already received', { status: 200 });

  const type = String(event.type || '');
  const data = event.data && typeof event.data === 'object' ? (event.data as Record<string, unknown>).object as Record<string, unknown> : null;
  let subscription: Record<string, unknown> | null = null;
  if (type.startsWith('customer.subscription.') && data && typeof data.id === 'string') {
    const response = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(data.id), {
      headers: { Authorization: 'Bearer ' + stripeKey },
    });
    if (!response.ok) return new Response('Could not verify Stripe subscription', { status: 502 });
    subscription = await response.json();
  }
  if (type === 'checkout.session.completed' && data && typeof data.subscription === 'string') {
    const response = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(data.subscription), { headers: { Authorization: 'Bearer ' + stripeKey } });
    if (!response.ok) return new Response('Could not verify Stripe subscription', { status: 502 });
    subscription = await response.json();
  }

  if (subscription) {
    const metadata = subscription.metadata && typeof subscription.metadata === 'object' ? subscription.metadata as Record<string, unknown> : {};
    let userId = String(metadata.supabase_user_id || '');
    const customerId = typeof subscription.customer === 'string' ? subscription.customer : '';
    if (!userId && customerId) {
      const { data: existing } = await admin.from('subscriptions').select('user_id').eq('stripe_customer_id', customerId).maybeSingle();
      userId = existing?.user_id || '';
    }
    if (userId && customerId) {
      const items = subscription.items as { data?: Array<{ current_period_end?: number }> } | undefined;
      const end = Number(subscription.current_period_end || items?.data?.[0]?.current_period_end || 0);
      if (subscription.status === 'active' && !end) return new Response('Missing subscription period', { status: 502 });
      const { data: account } = await admin.auth.admin.getUserById(userId);
      if (!account.user) return new Response('Account no longer exists', { status: 200 });
      const { error } = await admin.from('subscriptions').upsert({
        user_id: userId,
        stripe_customer_id: customerId,
        stripe_subscription_id: String(subscription.id || ''),
        status: String(subscription.status || 'inactive'),
        current_period_end: end ? new Date(end * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
      if (error) return new Response('Could not update subscription access', { status: 500 });
    }
  }

  const { error: eventError } = await admin.from('stripe_webhook_events').insert({ event_id: eventId });
  if (eventError && eventError.code !== '23505') return new Response('Could not record event', { status: 500 });
  return new Response('ok', { status: 200 });
});
