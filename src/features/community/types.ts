import { z } from 'zod';
import { uuidSchema } from '@/lib/validation/shared';

export const COMMUNITY_IDEA_STATUSES = ['under_review', 'public', 'declined'] as const;
export type CommunityIdeaStatus = (typeof COMMUNITY_IDEA_STATUSES)[number];

export const COMMUNITY_IDEA_MIN_CHARS = 10;
export const COMMUNITY_IDEA_MAX_CHARS = 1000;
export const COMMUNITY_WEEKLY_SUBMISSION_LIMIT = 3;

export const publicCommunityIdeaSchema = z.object({
  id: uuidSchema,
  body: z.string(),
  upvotes_count: z.number().int().nonnegative(),
  downvotes_count: z.number().int().nonnegative(),
  published_at: z.string(),
  created_at: z.string(),
  viewer_vote: z.union([z.literal(-1), z.literal(0), z.literal(1)]).default(0),
});

export type PublicCommunityIdea = z.infer<typeof publicCommunityIdeaSchema>;

export const publicCommunityIdeasPageSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
  items: z.array(publicCommunityIdeaSchema),
});

export type PublicCommunityIdeasPage = z.infer<typeof publicCommunityIdeasPageSchema>;

export const myCommunityIdeaSchema = z.object({
  id: uuidSchema,
  body: z.string(),
  status: z.enum(COMMUNITY_IDEA_STATUSES),
  consent_whatsapp_contact: z.boolean(),
  consent_social_credit: z.boolean(),
  upvotes_count: z.number().int().nonnegative(),
  downvotes_count: z.number().int().nonnegative(),
  published_at: z.string().nullable(),
  created_at: z.string(),
  rewarded: z.boolean().default(false),
  rewarded_points: z.number().int().nonnegative().default(0),
  rewarded_at: z.string().nullable().default(null),
});

export type MyCommunityIdea = z.infer<typeof myCommunityIdeaSchema>;

export const myCommunityIdeasSchema = z.object({
  submissions_this_week: z.number().int().nonnegative(),
  weekly_submission_limit: z.number().int().positive(),
  next_submission_reset_at: z.string(),
  items: z.array(myCommunityIdeaSchema),
});

export type MyCommunityIdeas = z.infer<typeof myCommunityIdeasSchema>;

export const adminCommunityIdeaSchema = z.object({
  id: uuidSchema,
  body: z.string(),
  status: z.enum(COMMUNITY_IDEA_STATUSES),
  consent_whatsapp_contact: z.boolean(),
  consent_social_credit: z.boolean(),
  consent_recorded_at: z.string(),
  upvotes_count: z.number().int().nonnegative(),
  downvotes_count: z.number().int().nonnegative(),
  published_at: z.string().nullable(),
  moderated_at: z.string().nullable(),
  moderation_note: z.string().nullable(),
  removed_at: z.string().nullable(),
  created_at: z.string(),
  author_public_id: uuidSchema.nullable(),
  author_username: z.string().nullable(),
  author_display_name: z.string().nullable(),
  author_account_type: z.enum(['individual', 'business']).nullable(),
  author_account_status: z.enum(['active', 'suspended', 'hidden']).nullable(),
  author_whatsapp_e164: z.string().nullable(),
  rewarded: z.boolean().default(false),
  rewarded_points: z.number().int().nonnegative().default(0),
  rewarded_at: z.string().nullable().default(null),
});

export type AdminCommunityIdea = z.infer<typeof adminCommunityIdeaSchema>;

export const adminCommunityIdeasPageSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  counts: z.object({
    under_review: z.number().int().nonnegative(),
    public: z.number().int().nonnegative(),
    declined: z.number().int().nonnegative(),
  }),
  items: z.array(adminCommunityIdeaSchema),
});

export type AdminCommunityIdeasPage = z.infer<typeof adminCommunityIdeasPageSchema>;

export function parsePublicCommunityIdeas(raw: unknown): PublicCommunityIdeasPage | null {
  const parsed = publicCommunityIdeasPageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseMyCommunityIdeas(raw: unknown): MyCommunityIdeas | null {
  const parsed = myCommunityIdeasSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseAdminCommunityIdeas(raw: unknown): AdminCommunityIdeasPage | null {
  const parsed = adminCommunityIdeasPageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function validateCommunityIdeaInput(rawBody: string):
  | { ok: true; body: string }
  | { ok: false; error: 'tooShort' | 'tooLong' } {
  const trimmed = rawBody.trim();
  if (trimmed.length < COMMUNITY_IDEA_MIN_CHARS) return { ok: false, error: 'tooShort' };
  if (trimmed.length > COMMUNITY_IDEA_MAX_CHARS) return { ok: false, error: 'tooLong' };
  return { ok: true, body: trimmed };
}

export type CommunityVoteSnapshot = {
  viewer_vote: -1 | 0 | 1;
  upvotes_count: number;
  downvotes_count: number;
};

export function applyOptimisticVote<T extends CommunityVoteSnapshot>(
  idea: T,
  targetVote: -1 | 1,
): { nextVote: -1 | 0 | 1; nextIdea: T } {
  const prevVote = idea.viewer_vote;
  const nextVote: -1 | 0 | 1 = prevVote === targetVote ? 0 : targetVote;
  let upvotes = idea.upvotes_count;
  let downvotes = idea.downvotes_count;

  if (prevVote === 1) upvotes = Math.max(0, upvotes - 1);
  if (prevVote === -1) downvotes = Math.max(0, downvotes - 1);
  if (nextVote === 1) upvotes += 1;
  if (nextVote === -1) downvotes += 1;

  return {
    nextVote,
    nextIdea: {
      ...idea,
      viewer_vote: nextVote,
      upvotes_count: upvotes,
      downvotes_count: downvotes,
    },
  };
}

export function formatRelativeTimeCompact(iso: string, locale: string, nowMs: number = Date.now()): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar-EG' : 'en', { numeric: 'auto' });

  if (diffSec < 60) return rtf.format(0, 'minute');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return rtf.format(-diffMin, 'minute');
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return rtf.format(-diffHours, 'hour');
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return rtf.format(-diffDays, 'day');
  const diffMonths = Math.floor(diffDays / 30);
  return rtf.format(-diffMonths, 'month');
}
