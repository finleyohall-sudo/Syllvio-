import { createClient, type User } from 'npm:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

export function fail(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export function handleOptions(request: Request): Response | null {
  return request.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null;
}

export function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) {
    try {
      key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
    } catch {
      throw new Error('Supabase server key settings are invalid.');
    }
  }
  if (!url || !key) throw new Error('Supabase server settings are missing.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function requireUser(request: Request): Promise<{ user: User; admin: ReturnType<typeof serviceClient> } | Response> {
  const authorization = request.headers.get('Authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return fail('Sign in to continue.', 401);
  const admin = serviceClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return fail('Your session has expired. Sign in again.', 401);
  return { user: data.user, admin };
}

export async function requireSubscriber(request: Request): Promise<{ user: User; admin: ReturnType<typeof serviceClient> } | Response> {
  const access = await requireUser(request);
  if (access instanceof Response) return access;
  const [web, apple] = await Promise.all([
    access.admin.from('subscriptions').select('status,current_period_end').eq('user_id', access.user.id).maybeSingle(),
    access.admin.from('apple_subscriptions').select('status,current_period_end').eq('user_id', access.user.id).maybeSingle(),
  ]);
  if (web.error || apple.error) return fail('Could not check your plan. Try again shortly.', 503);
  const active = [web.data, apple.data].some((data) => data?.status === 'active' &&
    data.current_period_end && new Date(data.current_period_end).getTime() > Date.now());
  if (!active) return fail('An active Syllivio Plus subscription is needed for this feature.', 403);
  return access;
}

export function outputText(response: Record<string, unknown>): string {
  if (typeof response.output_text === 'string') return response.output_text;
  const output = Array.isArray(response.output) ? response.output : [];
  for (const item of output) {
    if (!item || typeof item !== 'object' || !Array.isArray((item as Record<string, unknown>).content)) continue;
    for (const part of (item as Record<string, unknown>).content as unknown[]) {
      if (part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string') return (part as Record<string, string>).text;
    }
  }
  throw new Error('The AI service returned no usable answer.');
}

export const subjectSources: Record<string, { name: string; url: string }> = {
  biology: { name: 'Biology', url: 'https://www.aqa.org.uk/subjects/biology/gcse/biology-8461/specification/subject-content' },
  chemistry: { name: 'Chemistry', url: 'https://www.aqa.org.uk/subjects/chemistry/gcse/chemistry-8462/specification/subject-content' },
  physics: { name: 'Physics', url: 'https://www.aqa.org.uk/subjects/physics/gcse/physics-8463/specification/subject-content' },
  maths: { name: 'Maths', url: 'https://www.aqa.org.uk/subjects/mathematics/gcse/mathematics-8300/specification/subject-content' },
  'english-language': { name: 'English Language', url: 'https://www.aqa.org.uk/subjects/english/gcse/english-8700/specification/subject-content' },
  'english-lit': { name: 'English Literature', url: 'https://www.aqa.org.uk/subjects/english/gcse/english-8702/specification/subject-content/skills' },
  geography: { name: 'Geography', url: 'https://www.aqa.org.uk/subjects/geography/gcse/geography-8035/specification/specification-at-a-glance' },
  history: { name: 'History', url: 'https://www.aqa.org.uk/subjects/history/gcse/history-8145/specification/specification-at-a-glance' },
  'computer-science': { name: 'Computer Science', url: 'https://www.aqa.org.uk/subjects/computer-science/gcse/computer-science-8525/specification/subject-content' },
  french: { name: 'French', url: 'https://www.aqa.org.uk/subjects/french/gcse/french-8652/specification' },
  music: { name: 'Music', url: 'https://www.aqa.org.uk/subjects/music/gcse/music-8271/specification/specification-at-a-glance' },
  'music-technology': { name: 'Music Technology', url: 'https://www.ocr.org.uk/administration/general-qualifications/assessment/gcse-music-performing-composing/' },
  'food-technology': { name: 'Food Technology', url: 'https://www.aqa.org.uk/subjects/food-preparation-and-nutrition/gcse/food-preparation-and-nutrition-8585/specification/subject-content' },
  german: { name: 'German', url: 'https://www.aqa.org.uk/subjects/german/gcse/german-8662/specification' },
};
