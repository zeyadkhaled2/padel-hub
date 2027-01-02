'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Gift, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { claimWelcomeGiftAction } from './actions';
import {
  getWelcomeGiftDismissKey,
  isWelcomeGiftDismissed,
  WELCOME_GIFT_REWARDS_SYNC_EVENT,
  type WelcomeGiftState,
} from './types';
import { WelcomeGiftArtwork } from './welcome-gift-artwork';
import { WelcomeGiftToast } from './welcome-gift-toast';
import styles from './welcome-gift.module.css';

function hasOpenBlockingDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      'dialog[open], [role="dialog"][data-state="open"]',
    ),
  );
}

function recordTemporaryDismissal(audience: 'guest' | 'member', accountKey: string | null) {
  const key = getWelcomeGiftDismissKey(audience, accountKey);
  if (!key) return;
  try {
    window.localStorage.setItem(key, String(Date.now()));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
}

function broadcastRewardsSync() {
  try {
    window.localStorage.setItem(WELCOME_GIFT_REWARDS_SYNC_EVENT, String(Date.now()));
  } catch {
    // Ignore storage failures.
  }
  window.dispatchEvent(new Event(WELCOME_GIFT_REWARDS_SYNC_EVENT));
}

export function WelcomeGiftModal({
  state,
  forceShow = false,
}: {
  state: WelcomeGiftState;
  forceShow?: boolean;
}) {
  const t = useTranslations('welcomeGift');
  const router = useRouter();
  const isRenderable =
    state.enabled &&
    state.eligible &&
    state.points > 0 &&
    (state.audience === 'guest' || state.audience === 'member');

  const [open, setOpen] = useState(false);
  const [pillVisible, setPillVisible] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [toastPoints, setToastPoints] = useState<number | null>(null);
  const [claimedLocally, setClaimedLocally] = useState(false);
  const claimInFlightRef = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const audience = state.audience === 'member' ? 'member' : 'guest';

  // Content-first: open modal directly only on explicit ?welcome_gift=1 return;
  // otherwise surface a compact non-blocking claim pill that opens the modal on click.
  useEffect(() => {
    if (!isRenderable || claimedLocally) return;

    if (forceShow && state.audience === 'member') {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('welcome_gift')) {
          url.searchParams.delete('welcome_gift');
          window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        // Ignore history errors.
      }
      const frame = window.requestAnimationFrame(() => {
        if (!hasOpenBlockingDialog()) {
          setOpen(true);
        }
      });
      return () => window.cancelAnimationFrame(frame);
    }

    const dismissKey = getWelcomeGiftDismissKey(audience, state.account_key);
    let suppressed = false;
    if (dismissKey) {
      try {
        suppressed = isWelcomeGiftDismissed(window.localStorage.getItem(dismissKey));
      } catch {
        suppressed = false;
      }
    }
    if (suppressed) return;

    const timer = window.setTimeout(() => {
      setPillVisible(true);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [audience, claimedLocally, forceShow, isRenderable, state.account_key, state.audience]);

  // Close cleanly if another browser tab claims the gift.
  useEffect(() => {
    if (state.audience !== 'member') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key === WELCOME_GIFT_REWARDS_SYNC_EVENT) {
        setOpen(false);
        setPillVisible(false);
        setClaimedLocally(true);
        router.refresh();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [router, state.audience]);

  const handleDismissPill = useCallback(() => {
    setPillVisible(false);
    recordTemporaryDismissal(audience, state.account_key);
  }, [audience, state.account_key]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && open) {
        if (claiming) return;
        setOpen(false);
        setPillVisible(false);
        setErrorText(null);
        if (!claimedLocally) {
          recordTemporaryDismissal(audience, state.account_key);
        }
      }
    },
    [audience, claimedLocally, claiming, open, state.account_key],
  );

  async function handleClaim() {
    if (claimInFlightRef.current || state.audience !== 'member') return;
    claimInFlightRef.current = true;
    setClaiming(true);
    setErrorText(null);

    try {
      const result = await claimWelcomeGiftAction();
      if (result.ok) {
        setClaimedLocally(true);
        setOpen(false);
        broadcastRewardsSync();
        router.refresh();
        if (result.awarded && result.pointsAwarded > 0) {
          setToastPoints(result.pointsAwarded);
        }
        return;
      }

      if (result.status === 'disabled' || result.status === 'ineligible' || result.status === 'personal_only') {
        setClaimedLocally(true);
        setOpen(false);
        router.refresh();
        return;
      }

      setErrorText(t('claimError'));
    } catch {
      setErrorText(t('claimError'));
    } finally {
      claimInFlightRef.current = false;
      setClaiming(false);
    }
  }

  const handleDismissToast = useCallback(() => {
    setToastPoints(null);
  }, []);

  const formattedPoints = state.points.toLocaleString('en-US');

  return (
    <>
      {isRenderable && pillVisible && !open && !claimedLocally && (
        <aside
          className={styles.pill}
          aria-label={t('title')}
          data-welcome-gift-pill
          data-audience={audience}
        >
          <button
            type="button"
            className={styles.pillTrigger}
            onClick={() => setOpen(true)}
            data-welcome-gift-open
          >
            <span className={styles.pillIcon} aria-hidden="true">
              <Gift size={16} />
            </span>
            <span className={styles.pillCopy}>
              <strong className={styles.pillPoints}>
                <bdi dir="ltr">{formattedPoints}</bdi> {t('pointsUnit')}
              </strong>
              <span className={styles.pillLabel}>{t('title')}</span>
            </span>
          </button>
          <button
            type="button"
            className={styles.pillClose}
            aria-label={t('close')}
            onClick={handleDismissPill}
            data-welcome-gift-pill-close
          >
            <X size={15} aria-hidden="true" />
          </button>
        </aside>
      )}

      {isRenderable && (
        <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className={styles.overlay} data-welcome-gift-overlay />
            <DialogPrimitive.Content
              ref={contentRef}
              tabIndex={-1}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                contentRef.current?.focus({ preventScroll: true });
              }}
              className={styles.content}
              aria-describedby={undefined}
              data-welcome-gift-modal
              data-audience={audience}
            >
              <WelcomeGiftArtwork className={styles.art} />

              <DialogPrimitive.Close
                type="button"
                className={styles.close}
                aria-label={t('close')}
                disabled={claiming}
                data-welcome-gift-close
              >
                <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M3 3L17 17M3 17L17 3"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </DialogPrimitive.Close>

              <div className={styles.body}>
                <DialogPrimitive.Title className={styles.title}>
                  {t('title')}
                </DialogPrimitive.Title>

                <div className={styles.amount}>
                  <strong className={styles.amountValue}>
                    <bdi dir="ltr">{formattedPoints}</bdi>
                  </strong>
                  <span className={styles.amountUnit}>{t('pointsUnit')}</span>
                </div>

                {errorText && (
                  <p role="alert" className={styles.errorBox} data-welcome-gift-error>
                    {errorText}
                  </p>
                )}

                {state.audience === 'member' ? (
                  <button
                    type="button"
                    className={styles.cta}
                    disabled={claiming}
                    aria-busy={claiming}
                    onClick={() => void handleClaim()}
                    data-welcome-gift-claim
                  >
                    {claiming
                      ? t('claiming')
                      : errorText
                        ? t('retryCta')
                        : t('claimCta')}
                  </button>
                ) : (
                  <>
                    <Link
                      href="/auth/signup?gift=welcome"
                      prefetch={false}
                      className={styles.cta}
                      data-welcome-gift-signup
                      onClick={() => setOpen(false)}
                    >
                      {t('signUpCta')}
                    </Link>
                    <Link
                      href="/auth/signin?gift=welcome"
                      prefetch={false}
                      className={styles.secondaryLink}
                      data-welcome-gift-signin
                      onClick={() => setOpen(false)}
                    >
                      {t('signInCta')}
                    </Link>
                  </>
                )}
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}

      {toastPoints !== null && (
        <WelcomeGiftToast
          message={t('toastAdded', { points: toastPoints.toLocaleString('en-US') })}
          actionLabel={t('toastViewRewards')}
          onDismiss={handleDismissToast}
        />
      )}
    </>
  );
}
