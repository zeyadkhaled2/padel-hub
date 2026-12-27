'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';

export function WhatsAppStarters({
  title,
  isNegotiable,
  supportsSwap,
}: {
  title: string;
  isNegotiable: boolean;
  supportsSwap: boolean;
}) {
  const t = useTranslations('buyer');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const starters = [
    { id: 'available', label: t('starterAvailableShort'), text: t('starterAvailable', { title }) },
    ...(isNegotiable
      ? [{ id: 'negotiable', label: t('starterNegotiableShort'), text: t('starterNegotiable', { title }) }]
      : []),
    ...(supportsSwap
      ? [{ id: 'swap', label: t('starterSwapShort'), text: t('starterSwap', { title }) }]
      : []),
  ];

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 2200);
    } catch {
      // Ignore clipboard permission errors.
    }
  }

  return (
    <div className="detail-starters">
      <p className="detail-starters-label">{t('quickStartersHeading')}</p>
      <div className="detail-starters-list">
        {starters.map((starter) => {
          const isCopied = copiedId === starter.id;
          return (
            <button
              key={starter.id}
              type="button"
              title={starter.text}
              aria-label={starter.text}
              className={`detail-starter-chip${isCopied ? ' is-copied' : ''}`}
              onClick={() => void handleCopy(starter.id, starter.text)}
            >
              {isCopied ? <Check size={13} className="shrink-0" aria-hidden /> : <Copy size={13} className="shrink-0" aria-hidden />}
              <span>
                <bdi>{isCopied ? t('starterCopied') : starter.label}</bdi>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
