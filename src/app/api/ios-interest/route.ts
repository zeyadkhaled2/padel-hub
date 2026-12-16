import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serviceClient } from '@/server/supabase/clients';
import { verifiedUserClient } from '@/server/supabase/server';
import {
  browserCookieName, choiceSchema, cookieLifetime, createBrowserClaim, readBrowserClaim, scopeSchema, surveyConfig,
} from '@/features/ios-interest/server';

const payloadSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('claim') }).strict(),
  z.object({ action: z.literal('vote'), choice: choiceSchema, scope: scopeSchema }).strict(),
]);

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const config = surveyConfig();
  if (!config) return json({ ok: false }, 404);
  if (request.headers.get('origin') !== config.origin ||
      !request.headers.get('content-type')?.startsWith('application/json') ||
      Number(request.headers.get('content-length') ?? 0) > 256) return json({ ok: false }, 400);

  const raw = await request.text().catch(() => '');
  if (raw.length > 256) return json({ ok: false }, 400);
  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  const parsed = payloadSchema.safeParse(decoded);
  if (!parsed.success) return json({ ok: false }, 400);

  const client = serviceClient(3500);
  if (!client) return json({ ok: false }, 503);
  const cachedBrowser = readBrowserClaim(request.cookies.get(browserCookieName)?.value, config.signingKey);
  const payload = parsed.data;

  if (payload.action === 'claim') {
    const hasSession = request.cookies.getAll().some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
    if (hasSession) {
      const verified = await verifiedUserClient();
      if (!verified) return json({ scope: null });
      const { data, error } = await client.rpc('claim_ios_interest_prompt', { p_user_id: verified.user.id });
      if (error || typeof data !== 'boolean') return json({ ok: false }, 503);
      return json({ scope: data ? 'account' : null });
    }
    if (cachedBrowser) return json({ scope: null });
    const response = json({ scope: 'browser' });
    response.cookies.set(browserCookieName, createBrowserClaim(config.signingKey), {
      httpOnly: true, secure: config.secure, sameSite: 'strict', path: '/api/ios-interest', maxAge: cookieLifetime,
    });
    return response;
  }

  // Never accept a user or browser identifier from the request body.
  const verified = payload.scope === 'account' ? await verifiedUserClient() : null;
  if (payload.scope === 'account' && !verified) return json({ ok: false }, 401);
  if (payload.scope === 'browser' && (!cachedBrowser || cachedBrowser.ageMs > 86_400_000)) {
    return json({ ok: false }, 403);
  }
  const { data, error } = await client.rpc('record_ios_interest_response', {
    p_user_id: verified?.user.id ?? null,
    p_browser_id: payload.scope === 'browser' ? cachedBrowser?.id : null,
    p_choice: payload.choice,
  });
  return error || data !== true ? json({ ok: false }, 503) : json({ ok: true });
}
