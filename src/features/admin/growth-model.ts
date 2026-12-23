import { z } from 'zod';
import { EQUIPMENT_CATEGORIES } from '@/lib/domain/equipment';
import { uuidSchema } from '@/lib/validation/shared';

export const GROWTH_CATEGORIES = ['', ...EQUIPMENT_CATEGORIES] as const;
export type GrowthCategory = typeof GROWTH_CATEGORIES[number];
export const GROWTH_LIMIT = 8;
export const GROWTH_MIN_VIEWS = 20;
export const GROWTH_MAX_CLICK_RATIO = 0.05;
export const GROWTH_STALE_DAYS = 14;
export const GROWTH_THIN_SUPPLY_MAX = 2;

const categorySchema = z.enum(EQUIPMENT_CATEGORIES);
const countSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestampSchema = z.iso.datetime({ offset: true });

export function normalizeGrowthCategory(value: unknown): GrowthCategory {
  return typeof value === 'string' && GROWTH_CATEGORIES.includes(value as GrowthCategory)
    ? value as GrowthCategory : '';
}

export function growthCategoryHref(category: GrowthCategory) {
  return category ? '/admin/analytics?growthCategory=' + category : '/admin/analytics';
}

const listingShape = {
  id: uuidSchema,
  title: z.string().trim().min(1).max(120),
  category: categorySchema,
  seller_public_id: uuidSchema,
  seller_username: z.string().regex(/^[A-Za-z0-9_]{3,24}$/),
};

const growthSnapshotSchema = z.object({
  generated_at: timestampSchema,
  window_start_utc: z.iso.date(),
  window_end_utc: z.iso.date(),
  category: z.enum(GROWTH_CATEGORIES),
  high_views: z.array(z.object({
    ...listingShape,
    views: countSchema.min(GROWTH_MIN_VIEWS),
    clicks: countSchema,
  }).strict().refine(row => row.clicks <= row.views / 20)).max(GROWTH_LIMIT),
  stale: z.array(z.object({
    ...listingShape,
    last_activity_at: timestampSchema,
  }).strict()).max(GROWTH_LIMIT),
  supply: z.array(z.object({
    category: categorySchema,
    active_count: countSchema,
  }).strict()).length(EQUIPMENT_CATEGORIES.length),
}).strict().superRefine((data, ctx) => {
  const generated = new Date(data.generated_at);
  const todayUtc = new Date(Date.UTC(generated.getUTCFullYear(), generated.getUTCMonth(), generated.getUTCDate())).getTime();
  const start = Date.parse(data.window_start_utc);
  const end = Date.parse(data.window_end_utc);
  const day = 86_400_000;
  if (start !== todayUtc - 7 * day || end !== todayUtc - day) {
    ctx.addIssue({ code: 'custom', message: 'Unexpected complete UTC window', path: ['window_start_utc'] });
  }
  if (new Set(data.supply.map(row => row.category)).size !== EQUIPMENT_CATEGORIES.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate category', path: ['supply'] });
  }
  for (const [key, rows] of [['high_views', data.high_views], ['stale', data.stale]] as const) {
    if (new Set(rows.map(row => row.id)).size !== rows.length || (data.category && rows.some(row => row.category !== data.category))) {
      ctx.addIssue({ code: 'custom', message: 'Invalid shortlist', path: [key] });
    }
  }
  if (data.stale.some(row => Date.parse(row.last_activity_at) > generated.getTime() - GROWTH_STALE_DAYS * day)) {
    ctx.addIssue({ code: 'custom', message: 'Unexpected recent listing', path: ['stale'] });
  }
});

export type GrowthSnapshot = z.infer<typeof growthSnapshotSchema>;
export type GrowthListing = GrowthSnapshot['high_views'][number] | GrowthSnapshot['stale'][number];

export function parseGrowthSnapshot(value: unknown, category: GrowthCategory): GrowthSnapshot | null {
  const parsed = growthSnapshotSchema.safeParse(value);
  return parsed.success && parsed.data.category === category ? parsed.data : null;
}

export function formatGrowthClickRatio(clicks: number, views: number, locale: string) {
  if (!Number.isFinite(views) || views <= 0 || !Number.isFinite(clicks) || clicks < 0) return null;
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(clicks / views);
}
