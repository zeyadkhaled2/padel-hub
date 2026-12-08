import { buildWhatsAppDestination } from '@/features/marketplace/search';
import { whatsappE164Schema } from '@/lib/validation/shared';

export type SupportContactTopic = 'starter' | 'pro' | 'general';

export function parseSupportTopic(
  raw: string | null | undefined,
): SupportContactTopic {
  if (raw === 'starter' || raw === 'pro') return raw;
  return 'general';
}

export function getSupportWhatsAppPhone(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env.PADELHUB_SUPPORT_WHATSAPP_E164?.trim();
  if (!raw) return null;
  const parsed = whatsappE164Schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function isSupportWhatsAppConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return getSupportWhatsAppPhone(env) !== null;
}

export function buildSupportWhatsAppMessage(
  topic: SupportContactTopic,
  locale: 'en' | 'ar',
): string {
  if (locale === 'ar') {
    switch (topic) {
      case 'starter':
        return 'مرحبًا فريق راكتنا، مهتم بباقة Starter (التجربة المجانية ١٤ يومًا) لإدارة إعلاناتي.';
      case 'pro':
        return 'مرحبًا فريق راكتنا، مهتم بباقة Pro (التجربة المجانية ١٤ يومًا) لمتجر البادل.';
      case 'general':
      default:
        return 'مرحبًا فريق راكتنا، لدي استفسار بخصوص باقات راكتنا والانضمام.';
    }
  }

  switch (topic) {
    case 'starter':
      return "Hi Raketna team, I'm interested in the Starter plan (14-day free trial) for my padel inventory.";
    case 'pro':
      return "Hi Raketna team, I'm interested in the Pro plan (14-day free trial) for our padel shop.";
    case 'general':
    default:
      return 'Hi Raketna team, I have a question about Raketna plans & onboarding.';
  }
}

export function buildSupportWhatsAppUrl(input: {
  phone: string;
  topic: SupportContactTopic;
  locale: 'en' | 'ar';
}): string | null {
  return buildWhatsAppDestination(
    input.phone,
    buildSupportWhatsAppMessage(input.topic, input.locale),
  );
}

export function buildSupportContactApiHref(
  topic: SupportContactTopic,
  locale: 'en' | 'ar',
): string {
  const params = new URLSearchParams({ plan: topic, locale });
  return `/api/support-contact?${params.toString()}`;
}
