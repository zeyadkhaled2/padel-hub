import type { ReactNode } from 'react';
import { LocaleDocument } from '@/components/layout/locale-document';
import { ClarityControls } from '@/features/analytics/clarity-controls';
import { getClaritySettings } from '@/features/analytics/clarity-settings';

export { generateMetadata, generateStaticParams, viewport } from '@/components/layout/locale-document';

// The full document change detaches the recorder before entering any
// other part of the site, including sign-in, account tools, and admin.
export default function ListingDocument(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const settings = getClaritySettings();
  return <LocaleDocument {...props} analyticsControls={
    settings ? <ClarityControls {...settings} /> : undefined
  } />;
}
