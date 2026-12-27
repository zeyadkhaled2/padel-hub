import { getTranslations } from 'next-intl/server';
import { SectionHeader } from '@/components/ui/section-header';
import { Link } from '@/i18n/navigation';

export async function FaqSection({ demo = false }: { demo?: boolean }) {
  const t = await getTranslations('marketing.faq');
  const buyer = await getTranslations('buyer');

  const questions = [
    { id: 'q1', question: t('q1'), answer: t('a1'), plansLink: true },
    { id: 'q2', question: t('q2'), answer: t('a2'), plansLink: false },
    { id: 'q3', question: t('q3'), answer: t('a3'), plansLink: false },
    { id: 'q4', question: t('q4'), answer: demo ? t('a4') : buyer('availabilityAnswer'), plansLink: false },
  ] as const;

  return (
    <section className="faq-section" aria-labelledby="faq-heading">
      <SectionHeader id="faq-heading" title={t('title')} />

      <div className="faq-list">
        {questions.map((item, index) => (
          <details key={item.id} className="faq-item" open={index === 0}>
            <summary>{item.question}</summary>
            <p>
              {item.answer}
              {item.plansLink && (
                <>
                  {' '}
                  <Link href="/plans" className="text-link">
                    {t('plansLink')}
                  </Link>
                </>
              )}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
