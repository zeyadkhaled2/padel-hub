'use client';

import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Download, Link2, Maximize2, QrCode, Share2, X } from 'lucide-react';
import { buildRaketnaQrCardDataUrl, shareProfileQrCard } from './qr-card';

type ShareFeedbackKey =
  | 'copied'
  | 'copyManually'
  | 'qrError'
  | 'qrShared'
  | 'qrImageCopied'
  | '';

export function ShareProfile({
  username,
  publicId,
  variant = 'default',
}: {
  username: string;
  publicId: string;
  variant?: 'default' | 'hero' | 'icon';
}) {
  const t = useTranslations('publicProfile');
  const [message, setMessage] = useState<ShareFeedbackKey>('');
  const [link, setLink] = useState('');
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const qrPanelId = useId();
  const qrDialog = useRef<HTMLDialogElement>(null);

  async function ensureQr(): Promise<string | null> {
    if (qr) return qr;
    setBusy(true);
    try {
      const cardDataUrl = await buildRaketnaQrCardDataUrl({
        origin: window.location.origin,
        publicId,
        username,
      });
      setQr(cardDataUrl);
      if (message === 'qrError') {
        setMessage('');
      }
      return cardDataUrl;
    } catch {
      setMessage('qrError');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function showQr() {
    if (variant === 'hero' || variant === 'icon') {
      const card = await ensureQr();
      if (card) {
        qrDialog.current?.showModal();
      }
      return;
    }
    if (open) {
      setOpen(false);
      return;
    }
    const card = await ensureQr();
    if (card) {
      setOpen(true);
    }
  }

  async function copy() {
    const url = `${window.location.origin}/@${encodeURIComponent(username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLink('');
      setMessage('copied');
    } catch {
      setLink(url);
      setMessage('copyManually');
    }
  }

  async function shareQr() {
    if (!qr || sharing) return;
    setSharing(true);
    try {
      const profileUrl = `${window.location.origin}/@${encodeURIComponent(username)}`;
      const outcome = await shareProfileQrCard({
        qrDataUrl: qr,
        username,
        profileUrl,
        shareTitle: t('qrShareTitle', { username }),
        shareText: t('qrShareText', { username }),
      });

      if (outcome.kind === 'shared') {
        setLink('');
        setMessage('qrShared');
      } else if (outcome.kind === 'imageCopied') {
        setLink('');
        setMessage('qrImageCopied');
      } else if (outcome.kind === 'linkCopied') {
        setLink('');
        setMessage('copied');
      } else if (outcome.kind === 'manualCopy') {
        setLink(outcome.url);
        setMessage('copyManually');
      }
    } catch {
      setMessage('qrError');
    } finally {
      setSharing(false);
    }
  }

  const isSuccessFeedback =
    message === 'copied' || message === 'qrShared' || message === 'qrImageCopied';

  if (variant === 'hero' || variant === 'icon') {
    return (
      <div className={variant === 'icon' ? 'profile-hub-qr-wrap' : 'hero-share-group'}>
        {variant === 'icon' ? (
          <button
            type="button"
            className="profile-hub-qr-icon-btn"
            onClick={showQr}
            disabled={busy}
            aria-haspopup="dialog"
            aria-label={t('showQr')}
            title={t('showQr')}
          >
            <QrCode size={15} aria-hidden />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button secondary hero-share-btn"
              onClick={copy}
            >
              {message === 'copied' ? (
                <Check size={15} aria-hidden />
              ) : (
                <Link2 size={15} aria-hidden />
              )}
              <span>{t(message === 'copied' ? 'copiedShort' : 'shareMyLink')}</span>
            </button>

            <button
              type="button"
              className="button secondary hero-share-btn hero-share-qr-btn"
              onClick={showQr}
              disabled={busy}
              aria-haspopup="dialog"
              aria-label={t('showQr')}
            >
              <QrCode size={15} aria-hidden />
              <span>{t(busy ? 'qrLoadingShort' : 'qrShort')}</span>
            </button>
          </>
        )}

        <dialog
          ref={qrDialog}
          className="profile-qr-dialog hero-qr-dialog"
          aria-label={t('qrAlt', { username })}
        >
          <form method="dialog" className="profile-qr-dialog-close">
            <button type="submit" className="button secondary" aria-label={t('closeQr')}>
              <X size={20} aria-hidden />
            </button>
          </form>
          {qr && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- Locally generated PNG card with a fixed white quiet zone. */}
              <img src={qr} width={800} height={960} alt={t('qrAlt', { username })} />
              <div className="hero-qr-dialog-actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={shareQr}
                  disabled={sharing}
                >
                  <Share2 size={16} aria-hidden />
                  <span>{t(sharing ? 'sharingQr' : 'shareQr')}</span>
                </button>
                <a
                  className="button secondary"
                  href={qr}
                  download={`raketna-${username}-qr.png`}
                >
                  <Download size={16} aria-hidden />
                  <span>{t('downloadQr')}</span>
                </a>
                <button
                  type="button"
                  className="button secondary"
                  onClick={copy}
                >
                  {message === 'copied' ? (
                    <Check size={16} aria-hidden />
                  ) : (
                    <Link2 size={16} aria-hidden />
                  )}
                  <span>{t('copy')}</span>
                </button>
              </div>
            </>
          )}
          {message && (
            <p
              role="status"
              aria-live="polite"
              className={`share-feedback${message === 'qrError' ? ' is-error' : ''}`}
            >
              {isSuccessFeedback && <Check size={15} aria-hidden />}
              <span>{t(message)}</span>
            </p>
          )}
          {link && (
            <div className="share-manual-copy">
              <input
                aria-label={t('copy')}
                readOnly
                value={link}
                dir="ltr"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          )}
        </dialog>
      </div>
    );
  }

  return (
    <div className="share-profile">
      <div className="share-profile-actions">
        <button type="button" className="button secondary share-action-btn" onClick={copy}>
          {message === 'copied' ? (
            <Check size={16} aria-hidden />
          ) : (
            <Link2 size={16} aria-hidden />
          )}
          <span>{t('copy')}</span>
        </button>

        <button
          type="button"
          className={`button secondary share-action-btn${open ? ' is-active' : ''}`}
          onClick={showQr}
          disabled={busy}
          aria-expanded={open}
          aria-controls={qrPanelId}
        >
          <QrCode size={16} aria-hidden />
          <span>{t(busy ? 'qrLoading' : open ? 'hideQr' : 'showQr')}</span>
        </button>
      </div>

      {message && (
        <p
          role="status"
          aria-live="polite"
          className={`share-feedback${message === 'qrError' ? ' is-error' : ''}`}
        >
          {isSuccessFeedback && <Check size={15} aria-hidden />}
          <span>{t(message)}</span>
        </p>
      )}

      {link && (
        <div className="share-manual-copy">
          <input
            aria-label={t('copy')}
            readOnly
            value={link}
            dir="ltr"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}

      {open && (
        <div id={qrPanelId} className="profile-qr">
          <div className="profile-qr-frame">
            {/* eslint-disable-next-line @next/next/no-img-element -- Locally generated PNG card, not remote image content. */}
            <img src={qr} width={200} height={240} alt={t('qrAlt', { username })} />
          </div>
          <div className="profile-qr-body">
            <button
              type="button"
              className="button primary profile-qr-share"
              onClick={shareQr}
              disabled={sharing}
              aria-label={t(sharing ? 'sharingQr' : 'shareQr')}
              title={t(sharing ? 'sharingQr' : 'shareQr')}
            >
              <Share2 size={20} aria-hidden />
            </button>
            <a
              className="button secondary profile-qr-download"
              href={qr}
              download={`raketna-${username}-qr.png`}
              aria-label={t('downloadQr')}
              title={t('downloadQr')}
            >
              <Download size={20} aria-hidden />
            </a>
            <button
              type="button"
              className="button secondary"
              onClick={() => qrDialog.current?.showModal()}
              aria-haspopup="dialog"
              aria-label={t('enlargeQr')}
              title={t('enlargeQr')}
            >
              <Maximize2 size={20} aria-hidden />
            </button>
          </div>
          <dialog ref={qrDialog} className="profile-qr-dialog" aria-label={t('qrAlt', { username })}>
            <form method="dialog" className="profile-qr-dialog-close">
              <button type="submit" className="button secondary" aria-label={t('closeQr')}>
                <X size={20} aria-hidden />
              </button>
            </form>
            {/* eslint-disable-next-line @next/next/no-img-element -- Locally generated PNG card with a fixed white quiet zone. */}
            <img src={qr} width={800} height={960} alt={t('qrAlt', { username })} />
          </dialog>
        </div>
      )}
    </div>
  );
}
