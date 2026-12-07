import 'server-only';
import {
  buildModerationDecisionEmail,
  parseModerationEmailConfig,
  sendResendEmail,
  type ModerationEmailDecision,
} from '@/lib/notifications/moderation-email';
import { serviceClient } from '@/server/supabase/clients';
import { serviceConfig } from '@/server/supabase/config';

export async function notifySellerModerationDecision(input: {
  decision: ModerationEmailDecision;
  sellerId: string;
  listingId: string;
  listingVersion: number;
  listingTitle: string | null;
  sellerDisplayName: string;
  reason?: string;
}): Promise<void> {
  const emailConfig = parseModerationEmailConfig(process.env);
  const supabaseCfg = serviceConfig();
  const service = supabaseCfg ? serviceClient() : null;
  if (!emailConfig || !supabaseCfg || !service) {
    return;
  }

  try {
    const { data, error } = await service.auth.admin.getUserById(input.sellerId);
    const recipient = data?.user?.email?.trim();
    if (error || !recipient) {
      console.info(
        JSON.stringify({
          event: 'email.moderation_decision',
          decision: input.decision,
          outcome: 'no_recipient',
          httpStatus: null,
        }),
      );
      return;
    }

    const payload = buildModerationDecisionEmail({
      decision: input.decision,
      appOrigin: supabaseCfg.origin,
      listingId: input.listingId,
      listingVersion: input.listingVersion,
      listingTitle: input.listingTitle,
      sellerDisplayName: input.sellerDisplayName,
      reason: input.reason,
    });

    const result = await sendResendEmail(emailConfig, recipient, payload);
    console.info(
      JSON.stringify({
        event: 'email.moderation_decision',
        decision: input.decision,
        outcome: result.ok ? 'sent' : 'failed',
        httpStatus: result.httpStatus,
      }),
    );
  } catch {
    console.error(
      JSON.stringify({
        event: 'email.moderation_decision',
        decision: input.decision,
        outcome: 'error',
        httpStatus: null,
      }),
    );
  }
}
