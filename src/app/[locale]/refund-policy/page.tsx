import { legalMetadata, LegalPage } from '@/features/legal/legal-page';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return legalMetadata((await params).locale, 'refund');
}

export default async function RefundPolicyPage() {
  return <LegalPage kind="refund" />;
}
