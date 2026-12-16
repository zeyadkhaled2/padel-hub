import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { uuidSchema } from '@/lib/validation/shared';
import { BulkImportClient } from './bulk-import-client';
import { sellerDetailSchema, sellersReturnHref, type SellerQueryParams } from './sellers';
import { requireAdminAccess } from './server';
import { AdminShell } from './shell';
import { AdminPageHeader } from './workspace-ui';

export async function AdminBulkImportPage({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SellerQueryParams>;
}) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const returnTo = sellersReturnHref((await searchParams).returnTo);
  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const t = await getTranslations('admin');
  const back = <Link
    href={`/admin/sellers/${id}?returnTo=${encodeURIComponent(returnTo)}`}
    className={buttonVariants({ variant: 'outline', className: 'min-h-11 self-start' })}
  >
    <ArrowLeft aria-hidden className="rtl:rotate-180" />
    {t('bulkEntry.back')}
  </Link>;

  if (gate.status !== 'ok') {
    return <AdminShell active="sellers"><Alert role="alert" variant="destructive">{t('unavailable')}</Alert></AdminShell>;
  }
  const access = await gate.client.rpc('admin_bulk_import_access');
  if (access.error) {
    return <AdminShell active="sellers">{back}<Alert role="alert" variant="destructive">{t('unavailable')}</Alert></AdminShell>;
  }
  if (access.data !== true) notFound();

  const seller = await gate.client.rpc('admin_seller_detail', { p_seller_public_id: id });
  const parsed = sellerDetailSchema.safeParse(seller.data);
  if (!seller.error && seller.data === null) notFound();
  if (!parsed.success || seller.error) {
    return <AdminShell active="sellers">{back}<Alert role="alert" variant="destructive">{t('unavailable')}</Alert></AdminShell>;
  }
  const { profile, allowance } = parsed.data;
  if (profile.account_type !== 'business' || profile.account_status !== 'active') notFound();

  return <AdminShell active="sellers">
    <AdminPageHeader
      section="sellers"
      title={t('bulkImport.title')}
      description={<><bdi>{profile.display_name}</bdi> · <bdi dir="ltr">@{profile.username}</bdi></>}
      meta={<Badge variant="info">{t('bulkEntry.draftsOnly')}</Badge>}
      back={back}
    />
    <BulkImportClient sellerPublicId={id} remaining={allowance.remaining_count} />
  </AdminShell>;
}
