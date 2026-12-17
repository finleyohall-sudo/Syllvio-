import { serviceClient } from '../_shared/http.ts';
import { syncAppleSubscription } from '../_shared/revenuecat.ts';

function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('REVENUECAT_WEBHOOK_AUTH');
  if (!secret || !equal(request.headers.get('Authorization') || '', 'Bearer ' + secret)) {
    return new Response('Unauthorized', { status: 401 });
  }
  let body;
  try { body = await request.json(); } catch { return new Response('Invalid JSON', { status: 400 }); }
  const event = body.event || {};
  const ids = [event.app_user_id, ...(event.transferred_from || []), ...(event.transferred_to || [])];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const users = [...new Set(ids.filter((id) => typeof id === 'string' && uuid.test(id)))];
  const admin = serviceClient();
  try {
    for (const userId of users) {
      const { data } = await admin.auth.admin.getUserById(userId as string);
      if (data.user) await syncAppleSubscription(admin, userId as string);
    }
    return new Response('ok');
  } catch {
    return new Response('Could not sync subscription', { status: 502 });
  }
});
