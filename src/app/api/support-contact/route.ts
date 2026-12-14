import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { hasSupabaseAuthCookie } from '@/features/auth/validation';
import {
  buildSupportWhatsAppUrl,
  getSupportWhatsAppPhone,
  parseSupportTopic,
} from '@/features/legal/support-whatsapp';
import { fetchMyProfileBundle } from '@/features/profile/server';
import { verifiedClient } from '@/server/supabase/server';

export const dynamic = 'force-dynamic';

async function resolveSignedInUsername(): Promise<string | null> {
  const store = await cookies();
  if (!hasSupabaseAuthCookie(store.getAll())) return null;

  try {
    const client = await verifiedClient();
    if (!client) return null;
    const { profile, error } = await fetchMyProfileBundle(client);
    return !error && profile?.username ? profile.username : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const safeLocale = url.searchParams.get('locale') === 'ar' ? 'ar' : 'en';
  const topic = parseSupportTopic(url.searchParams.get('plan'));
  const query = url.searchParams.get('q');

  const phone = getSupportWhatsAppPhone();
  const username = phone ? await resolveSignedInUsername() : null;
  const whatsappUrl = phone
    ? buildSupportWhatsAppUrl({ phone, topic, locale: safeLocale, username, query })
    : null;

  const destination =
    whatsappUrl ?? new URL(`/${safeLocale}/about#support`, request.url);

  return NextResponse.redirect(destination, {
    status: 307,
    headers: {
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
