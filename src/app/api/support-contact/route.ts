import { NextResponse } from 'next/server';
import {
  buildSupportWhatsAppUrl,
  getSupportWhatsAppPhone,
  parseSupportTopic,
} from '@/features/legal/support-whatsapp';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const safeLocale = url.searchParams.get('locale') === 'ar' ? 'ar' : 'en';
  const topic = parseSupportTopic(url.searchParams.get('plan'));

  const phone = getSupportWhatsAppPhone();
  const whatsappUrl = phone
    ? buildSupportWhatsAppUrl({ phone, topic, locale: safeLocale })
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
