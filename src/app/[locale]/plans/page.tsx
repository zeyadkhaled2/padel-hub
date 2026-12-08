import { plansMetadata, PlansPage } from '@/features/legal/plans-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return plansMetadata((await params).locale);
}

export default async function PlansRoute() {
  return <PlansPage />;
}
