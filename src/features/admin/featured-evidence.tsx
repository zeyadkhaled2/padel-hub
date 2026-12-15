import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { AdminPhotoPreview } from './photo-preview';
import type { requireAdminAccess } from './server';

type Client = Extract<Awaited<ReturnType<typeof requireAdminAccess>>, { status: 'ok' }>['client'];
const identity = z.object({
  category: z.string(), brand_slug: z.string().nullable(), brand_custom: z.string().nullable(),
  model: z.string().nullable(), media_ids: z.array(z.string().uuid()),
});
const evidence = z.object({
  previous_approved: identity.nullable(),
  proposed: identity,
  cycles_90d: z.object({
    transfers: z.number(), quick_sale_transfers_24h: z.number(), relists_after_sale: z.number(),
  }),
  resubmissions_30d: z.object({
    listing_withdrawals: z.number(), listing_submissions: z.number(),
    seller_withdrawals: z.number(), seller_submissions: z.number(),
  }),
  related_accounts_by_contact: z.array(z.object({
    seller_public_id: z.string().uuid(), username: z.string().nullable(),
  })),
});

export async function FeaturedEvidence({ client, id }: { client: Client; id: string }) {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return null;
  const { data, error } = await client.rpc('admin_featured_review_evidence', { p_listing_id: id });
  if (error?.code === '42501') return null;
  const t = await getTranslations('featured');
  const parsed = evidence.safeParse(data);
  if (error || !parsed.success) return <p role="status">{t('missingEvidence')}</p>;
  const { previous_approved, proposed, cycles_90d, resubmissions_30d, related_accounts_by_contact } = parsed.data;
  return (
    <Card as="section" className="min-w-0 p-4 text-sm" data-featured-evidence>
      <details open={Boolean(previous_approved || related_accounts_by_contact.length)}>
        <summary className="cursor-pointer font-semibold">{t('reviewEvidence')}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([['previousItem', previous_approved], ['currentItem', proposed]] as const).map(([label, item]) => (
            <div key={label} className="min-w-0 rounded-lg border p-3">
              <strong>{t(label)}</strong>
              <p className="break-words">{item ? [item.category, item.brand_custom || item.brand_slug, item.model]
                .filter(Boolean).join(' · ') : t('noSnapshot')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {item && !item.media_ids.length && t('missingPhoto')}
                {item?.media_ids.map((asset, index) => {
                  const src = `/api/admin/listings/${id}/photos/${asset}?variant=card`;
                  return <a key={asset} href={src} target="_blank" rel="noreferrer">
                    <AdminPhotoPreview thumbnail src={src} alt={t('reviewPhoto', { n: index + 1 })}
                      fallback={t('missingPhoto')} />
                  </a>;
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3">{t('cycles', cycles_90d)}</p>
        <p>{t('submissions', resubmissions_30d)}</p>
        {related_accounts_by_contact.length > 0 && <p className="mt-2">
          {t('relatedContact')}
          {related_accounts_by_contact.map(({ seller_public_id, username }) => (
            <Link key={seller_public_id} className="ms-2 underline" href={`/admin/sellers/${seller_public_id}`}>
              <bdi>{username || seller_public_id.slice(0, 8)}</bdi>
            </Link>
          ))}
        </p>}
        <p className="mt-2 text-xs text-muted-foreground">{t('reviewOnly')}</p>
      </details>
    </Card>
  );
}
