import { notFound } from 'next/navigation';
import { CategoryPreview } from '@/features/marketplace/category-preview';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

export default function Page() {
  if (process.env.CATEGORY_PREVIEW !== '1') notFound();
  return <CategoryPreview />;
}
