import 'server-only';

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { serviceClient } from '@/server/supabase/clients';
import { serviceConfig } from '@/server/supabase/config';

export const choiceSchema = z.enum(['yes', 'web', 'no_iphone']);
export const scopeSchema = z.enum(['account', 'browser']);
export type Choice = z.infer<typeof choiceSchema>;
export type Scope = z.infer<typeof scopeSchema>;
export const browserCookieName = 'raketna_ios_interest';
export const cookieLifetime = 60 * 60 * 24 * 365;

export function surveyConfig() {
  const signingKey = process.env.PADELHUB_IOS_POLL_SIGNING_SECRET?.trim();
  const config = serviceConfig();
  if (process.env.IOS_INTEREST_POLL_ENABLED !== '1' || !signingKey || signingKey.length < 32 || !config) {
    return null;
  }
  return { signingKey, origin: config.origin, secure: config.origin.startsWith('https:') };
}

function sign(value: string, key: string) {
  return createHmac('sha256', key).update(`ios-interest:v1:${value}`).digest('base64url');
}

export function createBrowserClaim(key: string) {
  const payload = `${randomUUID()}.${Date.now()}`;
  return `${payload}.${sign(payload, key)}`;
}

export function readBrowserClaim(raw: string | undefined, key: string) {
  if (!raw || raw.length > 110) return null;
  const [id, epoch, mac, extra] = raw.split('.');
  if (extra !== undefined || !z.uuid().safeParse(id).success || !/^\d{13}$/.test(epoch ?? '') || !mac) return null;
  const payload = `${id}.${epoch}`;
  const actual = Buffer.from(mac);
  const expected = Buffer.from(sign(payload, key));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const ageMs = Date.now() - Number(epoch);
  if (ageMs < 0 || ageMs > cookieLifetime * 1000) return null;
  return { id, ageMs };
}

const totalsSchema = z.object({
  yes: z.number().int().nonnegative(),
  web: z.number().int().nonnegative(),
  no_iphone: z.number().int().nonnegative(),
  account_responses: z.number().int().nonnegative(),
  browser_responses: z.number().int().nonnegative(),
});

export async function fetchSurveyTotals() {
  const client = surveyConfig() && serviceClient(3500);
  if (!client) return null;
  const { data, error } = await client.rpc('get_ios_interest_totals');
  const parsed = totalsSchema.safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}
