export type ModerationEmailDecision = 'approve' | 'reject';

export type ModerationEmailConfig = {
  apiKey: string;
  from: string;
  replyTo: string;
};

export type ModerationEmailInput = {
  decision: ModerationEmailDecision;
  appOrigin: string;
  listingId: string;
  listingVersion: number;
  listingTitle: string | null;
  sellerDisplayName: string;
  reason?: string;
};

export type ModerationEmailPayload = {
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type SendEmailResult = {
  ok: boolean;
  httpStatus: number | null;
};

const DEFAULT_EMAIL_FROM = 'Raketna <notifications@raketna.com>';
const DEFAULT_EMAIL_REPLY_TO = 'support@raketna.com';

function hasControlChars(value: string): boolean {
  return /[\r\n]/.test(value);
}

export function parseModerationEmailConfig(
  env: Record<string, string | undefined>,
): ModerationEmailConfig | null {
  const rawKey = (env.PADELHUB_RESEND_API_KEY ?? env.RESEND_API_KEY)?.trim();
  if (!rawKey || /\s/.test(rawKey)) {
    return null;
  }

  const rawFrom = (env.PADELHUB_EMAIL_FROM ?? env.RESEND_FROM_EMAIL)?.trim() || DEFAULT_EMAIL_FROM;
  const rawReplyTo = env.PADELHUB_EMAIL_REPLY_TO?.trim() || DEFAULT_EMAIL_REPLY_TO;
  if (hasControlChars(rawFrom) || hasControlChars(rawReplyTo)) {
    return null;
  }

  return {
    apiKey: rawKey,
    from: rawFrom,
    replyTo: rawReplyTo,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildModerationDecisionEmail(
  input: ModerationEmailInput,
): ModerationEmailPayload {
  const origin = input.appOrigin.replace(/\/+$/, '');
  const idempotencyKey = `moderation-${input.listingId}-v${input.listingVersion}-${input.decision}`;
  const rawTitleEn = input.listingTitle?.trim() || 'your equipment listing';
  const rawTitleAr = input.listingTitle?.trim() || 'إعلان المعدات الخاص بك';
  const rawSeller = input.sellerDisplayName.trim() || 'Player';

  const safeTitleEn = escapeHtml(rawTitleEn);
  const safeTitleAr = escapeHtml(rawTitleAr);
  const safeSeller = escapeHtml(rawSeller);

  if (input.decision === 'approve') {
    const enPublicUrl = `${origin}/en/equipment/${input.listingId}`;
    const arPublicUrl = `${origin}/ar/equipment/${input.listingId}`;
    const enDashboardUrl = `${origin}/en/account/listings`;
    const arDashboardUrl = `${origin}/ar/account/listings`;

    return {
      idempotencyKey,
      subject: 'Your listing is live on Raketna — إعلانك منشور الآن على راكتنا',
      text: [
        `Hi ${rawSeller},`,
        '',
        `Your listing "${rawTitleEn}" has been approved and is now live on Raketna:`,
        enPublicUrl,
        '',
        `Manage or mark it sold/traded anytime: ${enDashboardUrl}`,
        '',
        '---',
        '',
        `أهلاً ${rawSeller}،`,
        '',
        `تمت الموافقة على إعلانك "${rawTitleAr}" وهو منشور الآن على راكتنا:`,
        arPublicUrl,
        '',
        `يمكنك إدارة الإعلان أو تحديث حالته في أي وقت: ${arDashboardUrl}`,
      ].join('\n'),
      html: `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#0f172a;background:#ffffff;">
  <p style="margin:0 0 12px;font-size:15px;">Hi ${safeSeller},</p>
  <h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;">Your listing is live on Raketna</h1>
  <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
    <strong>${safeTitleEn}</strong> has been approved and is now visible in marketplace search.
  </p>
  <p style="margin:0 0 18px;">
    <a href="${escapeHtml(enPublicUrl)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;">View listing</a>
    <a href="${escapeHtml(enDashboardUrl)}" style="display:inline-block;margin-left:12px;color:#2563eb;text-decoration:underline;font-size:14px;">Manage my listings</a>
  </p>
  <hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0;" />
  <div dir="rtl" lang="ar" style="text-align:right;">
    <p style="margin:0 0 12px;font-size:15px;">أهلاً ${safeSeller}،</p>
    <h2 style="margin:0 0 12px;font-size:19px;line-height:1.45;">إعلانك منشور الآن على راكتنا</h2>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">
      تمت الموافقة على <strong>${safeTitleAr}</strong> وأصبح ظاهرًا للمشترين في نتائج البحث.
    </p>
    <p style="margin:0;">
      <a href="${escapeHtml(arPublicUrl)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;">عرض الإعلان</a>
      <a href="${escapeHtml(arDashboardUrl)}" style="display:inline-block;margin-right:12px;color:#2563eb;text-decoration:underline;font-size:14px;">إدارة إعلاناتي</a>
    </p>
  </div>
</div>`.trim(),
    };
  }

  const rawReason = (input.reason ?? '').trim();
  const safeReason = escapeHtml(rawReason);
  const enEditUrl = `${origin}/en/account/listings/${input.listingId}`;
  const arEditUrl = `${origin}/ar/account/listings/${input.listingId}`;

  return {
    idempotencyKey,
    subject: 'Changes requested on your Raketna listing — مطلوب تعديل على إعلانك في راكتنا',
    text: [
      `Hi ${rawSeller},`,
      '',
      `Your listing "${rawTitleEn}" needs a quick update before it can be published on Raketna.`,
      ...(rawReason ? ['', `Reviewer note: ${rawReason}`] : []),
      '',
      `Edit and resubmit your draft here: ${enEditUrl}`,
      '',
      '---',
      '',
      `أهلاً ${rawSeller}،`,
      '',
      `إعلانك "${rawTitleAr}" يحتاج إلى تعديل بسيط قبل نشره على راكتنا.`,
      ...(rawReason ? ['', `ملاحظة المراجعة: ${rawReason}`] : []),
      '',
      `عدّل المسودة وأعد الإرسال من هنا: ${arEditUrl}`,
    ].join('\n'),
    html: `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:580px;margin:0 auto;padding:24px;color:#0f172a;background:#ffffff;">
  <p style="margin:0 0 12px;font-size:15px;">Hi ${safeSeller},</p>
  <h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;">Changes requested on your listing</h1>
  <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
    <strong>${safeTitleEn}</strong> needs an update before it can go live on Raketna.
  </p>
  ${
    safeReason
      ? `<div style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#fef2f2;border-left:4px solid #dc2626;color:#7f1d1d;font-size:14.5px;line-height:1.6;">${safeReason}</div>`
      : ''
  }
  <p style="margin:0 0 18px;">
    <a href="${escapeHtml(enEditUrl)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;">Edit &amp; resubmit</a>
  </p>
  <hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0;" />
  <div dir="rtl" lang="ar" style="text-align:right;">
    <p style="margin:0 0 12px;font-size:15px;">أهلاً ${safeSeller}،</p>
    <h2 style="margin:0 0 12px;font-size:19px;line-height:1.45;">مطلوب تعديل على إعلانك</h2>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">
      إعلانك <strong>${safeTitleAr}</strong> يحتاج إلى تحديث بسيط قبل النشر على راكتنا.
    </p>
    ${
      safeReason
        ? `<div style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#fef2f2;border-right:4px solid #dc2626;color:#7f1d1d;font-size:14.5px;line-height:1.7;">${safeReason}</div>`
        : ''
    }
    <p style="margin:0;">
      <a href="${escapeHtml(arEditUrl)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;">تعديل وإعادة الإرسال</a>
    </p>
  </div>
</div>`.trim(),
  };
}

export async function sendResendEmail(
  config: ModerationEmailConfig,
  to: string,
  payload: ModerationEmailPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<SendEmailResult> {
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey,
      },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        reply_to: config.replyTo,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    return { ok: response.ok, httpStatus: response.status };
  } catch {
    return { ok: false, httpStatus: null };
  }
}
