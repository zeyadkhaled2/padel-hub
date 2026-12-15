'use client';

import { Smartphone, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Choice, Scope } from './server';
import styles from './prompt.module.css';

const endpoint = '/api/ios-interest';
const choices = ['yes', 'web', 'no_iphone'] as const;
const surveyLock = 'raketna-ios-interest-v1';

async function send(body: object, signal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(abort, 8000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('survey_unavailable');
    return await res.json();
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export function IosInterestPrompt({ delayMs }: { delayMs: number }) {
  const t = useTranslations('iosInterest');
  const [scope, setScope] = useState<Scope | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error' | 'closed'>('idle');
  const thankYou = useRef<HTMLParagraphElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    let elapsed = 0;
    let previous = performance.now();
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden) elapsed += Math.min(now - previous, 1000);
      previous = now;
      if (document.hidden || elapsed < delayMs ||
          document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ||
          document.querySelector('dialog[open], [role="dialog"][data-state="open"]')) return;

      window.clearInterval(timer);
      const claim = async () => {
        if (controller.signal.aborted) return;
        try {
          const data = await send({ action: 'claim' }, controller.signal);
          if (!controller.signal.aborted && (data.scope === 'account' || data.scope === 'browser')) {
            setScope(data.scope);
          }
        } catch { /* The survey must never block or interrupt browsing. */ }
      };
      if (navigator.locks) void navigator.locks.request(surveyLock, claim).catch(() => {});
      else void claim();
    }, 500);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [delayMs]);

  useEffect(() => {
    if (state !== 'done') return;
    thankYou.current?.focus({ preventScroll: true });
  }, [state]);

  async function vote(choice: Choice) {
    if (busy.current || !scope) return;
    busy.current = true;
    setState('saving');
    try {
      const data = await send({ action: 'vote', choice, scope });
      if (data.ok !== true) throw new Error('survey_unavailable');
      setState('done');
    } catch {
      setState('error');
    } finally {
      busy.current = false;
    }
  }

  function close() {
    setState('closed');
    if (document.activeElement?.closest('[data-ios-interest]')) {
      const destination = document.getElementById('equipment-heading');
      if (destination && !destination.hasAttribute('tabindex')) {
        destination.setAttribute('tabindex', '-1');
        destination.addEventListener('blur', () => destination.removeAttribute('tabindex'), { once: true });
      }
      destination?.focus({ preventScroll: true });
    }
  }

  if (!scope || state === 'closed') return null;

  return (
    <aside
      className={styles.prompt}
      data-ios-interest
      aria-labelledby="ios-interest-heading"
      onKeyDown={event => { if (event.key === 'Escape' && state !== 'saving') { event.stopPropagation(); close(); } }}
    >
      <div className={styles.top}>
        <span className={styles.icon}><Smartphone size={17} aria-hidden /></span>
        <h2 id="ios-interest-heading">{t(state === 'done' ? 'savedTitle' : 'question')}</h2>
        <Button type="button" size="icon" variant="ghost" className={styles.close}
          aria-label={t('dismiss')} onClick={close} disabled={state === 'saving'}>
          <X size={18} aria-hidden />
        </Button>
      </div>
      {state === 'done' ? (
        <p className={styles.feedback} ref={thankYou} tabIndex={-1} role="status">{t('thanks')}</p>
      ) : (
        <>
          <div className={styles.options} aria-busy={state === 'saving'}>
            {choices.map(choice => (
              <Button key={choice} type="button" variant="outline" className={styles.option} disabled={state === 'saving'}
                onClick={() => void vote(choice)} data-ios-choice={choice}>
                {t(choice)}
              </Button>
            ))}
          </div>
          {state === 'error' && <p className={styles.feedback} role="alert">{t('error')}</p>}
        </>
      )}
    </aside>
  );
}
