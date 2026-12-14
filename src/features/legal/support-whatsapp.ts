import { buildWhatsAppDestination } from '@/features/marketplace/search';
import { usernameSchema, whatsappE164Schema } from '@/lib/validation/shared';

export type SupportContactTopic = 'starter' | 'pro' | 'general' | 'request';

export function normalizeOptionalUsername(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^@/, '');
  const parsed = usernameSchema.safeParse(trimmed);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

export function parseSupportTopic(
  raw: string | null | undefined,
): SupportContactTopic {
  if (raw === 'starter' || raw === 'pro' || raw === 'request') return raw;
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
  username?: string | null,
  query?: string | null,
): string {
  const cleanHandle = normalizeOptionalUsername(username);
  const cleanQuery = query?.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) || '';

  if (locale === 'ar') {
    const accountLine = cleanHandle
      ? `الحساب: @${cleanHandle}`
      : 'الحساب: @ (أو "لسه مسجلتش")';
    switch (topic) {
      case 'starter':
        return [
          'أهلاً فريق راكتنا، حابب أفعّل تجربة باقة Starter المجانية (١٤ يوم — حتى ٤٠ إعلان).',
          accountLine,
          'اسم المدرب أو المتجر:',
          'عدد المنتجات التقريبي:',
        ].join('\n');
      case 'pro':
        return [
          'أهلاً فريق راكتنا، حابب أفعّل تجربة باقة Pro المجانية (١٤ يوم — حتى ١٠٠ إعلان).',
          accountLine,
          'اسم المتجر أو النادي:',
          'عدد المنتجات التقريبي:',
        ].join('\n');
      case 'request':
        return cleanQuery
          ? `أهلاً راكتنا، بدوّر على: ${cleanQuery}. يا ريت تبلغوني أول ما ينزل على الموقع!`
          : 'أهلاً راكتنا، بدوّر على معدة بادل معينة مش لاقيها حالياً على الموقع.';
      case 'general':
      default:
        return cleanHandle
          ? `أهلاً فريق راكتنا، عندي استفسار بخصوص الباقات وتفعيل الحساب (الحساب: @${cleanHandle}).`
          : 'أهلاً فريق راكتنا، عندي استفسار بخصوص باقات راكتنا وتفعيل الحساب.';
    }
  }

  const accountLine = cleanHandle
    ? `Account: @${cleanHandle}`
    : 'Account: @ (or "not signed up yet")';
  switch (topic) {
    case 'starter':
      return [
        "Hi Raketna, I'd like to activate the 14-day free Starter trial (up to 40 ads).",
        accountLine,
        'Coach / shop name:',
        'Approx. items to list:',
      ].join('\n');
    case 'pro':
      return [
        "Hi Raketna, I'd like to activate the 14-day free Pro trial (up to 100 ads).",
        accountLine,
        'Shop / club name:',
        'Approx. items to list:',
      ].join('\n');
    case 'request':
      return cleanQuery
        ? `Hi Raketna, I'm looking for: ${cleanQuery}. Please let me know when one gets listed!`
        : "Hi Raketna, I'm looking for specific padel gear that isn't listed yet.";
    case 'general':
    default:
      return cleanHandle
        ? `Hi Raketna, I have a question about plans & seller onboarding (Account: @${cleanHandle}).`
        : 'Hi Raketna, I have a question about Raketna plans & seller onboarding.';
  }
}

export function buildSupportWhatsAppUrl(input: {
  phone: string;
  topic: SupportContactTopic;
  locale: 'en' | 'ar';
  username?: string | null;
  query?: string | null;
}): string | null {
  return buildWhatsAppDestination(
    input.phone,
    buildSupportWhatsAppMessage(input.topic, input.locale, input.username, input.query),
  );
}

export function buildSupportContactApiHref(
  topic: SupportContactTopic,
  locale: 'en' | 'ar',
): string {
  const params = new URLSearchParams({ plan: topic, locale });
  return `/api/support-contact?${params.toString()}`;
}
