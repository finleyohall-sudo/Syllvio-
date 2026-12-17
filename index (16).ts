import { fail, handleOptions, json, requireUser } from '../_shared/http.ts';
import { syncAppleSubscription } from '../_shared/revenuecat.ts';

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const access = await requireUser(request);
  if (access instanceof Response) return access;
  try {
    return json(await syncAppleSubscription(access.admin, access.user.id));
  } catch {
    return fail('Apple subscription verification could not finish. Try again later.', 502);
  }
});
