'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { localeValue } from '@/features/auth/types';
import { uuidSchema } from '@/lib/validation/shared';
import { verifiedClient } from '@/server/supabase/server';
import {
  mapFeaturedRpcError,
  type FeaturedCreditActionError,
} from './types';

const idempotencyKeySchema = z.string().trim().min(8).max(128);

export type RedeemCreditResult =
  | {
      ok: true;
      campaignId: string;
      endsAt: string;
      idempotentReplay: boolean;
    }
  | {
      ok: false;
      error: FeaturedCreditActionError;
    };

export async function redeemFeaturedCreditAction(
  locale: string,
  input: {
    listingId: string;
    creditId: string;
    idempotencyKey: string;
  },
): Promise<RedeemCreditResult> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') {
    return { ok: false, error: 'unavailable' };
  }
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'session' };

  const parsed = z
    .object({
      listingId: uuidSchema,
      creditId: uuidSchema,
      idempotencyKey: idempotencyKeySchema,
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };

  const { data, error } = await client.rpc('redeem_featured_credit', {
    p_listing_id: parsed.data.listingId,
    p_credit_id: parsed.data.creditId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (error) {
    return { ok: false, error: mapFeaturedRpcError(error) };
  }

  const parsedData = z
    .object({
      campaign_id: uuidSchema,
      ends_at: z.string(),
      idempotent_replay: z.boolean().optional(),
    })
    .safeParse(data);
  if (!parsedData.success) {
    return { ok: false, error: 'unavailable' };
  }

  revalidatePath(`/${safeLocale}/account/listings`);
  revalidatePath(`/${safeLocale}/account`);
  return {
    ok: true,
    campaignId: parsedData.data.campaign_id,
    endsAt: parsedData.data.ends_at,
    idempotentReplay: Boolean(parsedData.data.idempotent_replay),
  };
}

export type TransferCampaignResult =
  | {
      ok: true;
      campaignId: string;
      endsAt: string;
      idempotentReplay: boolean;
    }
  | {
      ok: false;
      error: FeaturedCreditActionError;
    };

export async function transferFeaturedCampaignAction(
  locale: string,
  input: {
    sourceCampaignId: string;
    destinationListingId: string;
    idempotencyKey: string;
  },
): Promise<TransferCampaignResult> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') {
    return { ok: false, error: 'unavailable' };
  }
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'session' };

  const parsed = z
    .object({
      sourceCampaignId: uuidSchema,
      destinationListingId: uuidSchema,
      idempotencyKey: idempotencyKeySchema,
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };

  const { data, error } = await client.rpc('transfer_featured_campaign', {
    p_source_campaign_id: parsed.data.sourceCampaignId,
    p_destination_listing_id: parsed.data.destinationListingId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (error) {
    return { ok: false, error: mapFeaturedRpcError(error) };
  }

  const parsedData = z
    .object({
      campaign_id: uuidSchema,
      ends_at: z.string(),
      idempotent_replay: z.boolean().optional(),
    })
    .safeParse(data);
  if (!parsedData.success) {
    return { ok: false, error: 'unavailable' };
  }

  revalidatePath(`/${safeLocale}/account/listings`);
  return {
    ok: true,
    campaignId: parsedData.data.campaign_id,
    endsAt: parsedData.data.ends_at,
    idempotentReplay: Boolean(parsedData.data.idempotent_replay),
  };
}
