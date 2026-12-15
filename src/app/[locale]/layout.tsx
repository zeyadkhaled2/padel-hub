import type { ReactNode } from 'react';
import { LocaleDocument } from '@/components/layout/locale-document';

export { generateMetadata, generateStaticParams, viewport } from '@/components/layout/locale-document';

export default function LocaleLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return <LocaleDocument {...props} />;
}
