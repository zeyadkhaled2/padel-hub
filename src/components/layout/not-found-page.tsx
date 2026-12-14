import { Button } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export async function NotFoundPage() {
  const t = await getTranslations('notFoundPage');
  return (
    <main id="main" className="container not-found-page">
      <p className="not-found-code" aria-hidden="true">404</p>
      <h1>{t('title')}</h1>
      <p>{t('description')}</p>
      <Button asChild variant="primary"><Link href="/">{t('browse')}</Link></Button>
    </main>
  );
}
