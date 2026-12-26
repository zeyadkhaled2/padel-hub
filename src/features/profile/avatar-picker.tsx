'use client';

import { Button } from '@/components/ui/button';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Pencil, Upload, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Link } from '@/i18n/navigation';
import { AVATAR_PRESET_KEYS, isAvatarPresetKey } from '@/lib/avatars';

type AvatarEditBaseProps = {
  value: string;
  avatarMediaId?: string | null;
  pendingAvatarMediaId?: string | null;
  avatarModerationStatus?: 'pending' | 'approved' | 'rejected' | 'removed' | null;
  avatarRejectionReason?: string | null;
  canUploadCustomAvatar?: boolean;
  displayName: string;
  size?: number;
  disabled?: boolean;
  readinessPercent?: number;
  readinessLabel?: string;
};

type AvatarEditDraftProps = AvatarEditBaseProps & {
  mode: 'draft';
  onChange: (next: string) => void;
};

type AvatarEditSaveProps = AvatarEditBaseProps & {
  mode: 'save';
  version: number;
  formAction: (formData: FormData) => void;
  pending: boolean;
  savedAt?: number;
};

export type AvatarEditButtonProps = AvatarEditDraftProps | AvatarEditSaveProps;

export function AvatarEditButton(props: AvatarEditButtonProps) {
  const t = useTranslations('account');
  const rewardsT = useTranslations('rewards');
  const router = useRouter();
  const selectedKey = isAvatarPresetKey(props.value) ? props.value : '';
  const activeCustomMediaId = props.pendingAvatarMediaId ?? props.avatarMediaId ?? null;
  const hasCustomOrPending = Boolean(activeCustomMediaId);
  const [open, setOpen] = useState(false);
  const [draftSelection, setDraftSelection] = useState<string>(selectedKey);
  const [hasExplicitPresetPick, setHasExplicitPresetPick] = useState(false);
  const [uploadingCustom, setUploadingCustom] = useState(false);
  const [customFeedback, setCustomFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const size = props.size ?? 72;

  const savedAt = props.mode === 'save' ? props.savedAt : undefined;
  const [openedAtToken, setOpenedAtToken] = useState<number | undefined>(undefined);
  const isDialogOpen =
    open &&
    !(
      props.mode === 'save' &&
      savedAt !== undefined &&
      openedAtToken !== undefined &&
      savedAt !== openedAtToken
    );

  const showReadiness =
    props.readinessPercent !== undefined && props.readinessPercent < 100;
  const ringGap = showReadiness ? 14 : 0;
  const frameSize = size + ringGap;
  const radius = size / 2 + 5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = showReadiness
    ? circumference * (1 - Math.max(0, Math.min(100, props.readinessPercent ?? 0)) / 100)
    : 0;

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraftSelection(selectedKey);
      setHasExplicitPresetPick(false);
      setCustomFeedback(null);
      setOpenedAtToken(savedAt);
    }
    setOpen(nextOpen);
  }

  function handleSelectPresetTile(nextKey: string) {
    setDraftSelection(nextKey);
    setHasExplicitPresetPick(true);
  }

  function handleApplyDraft() {
    if (props.mode === 'draft') {
      props.onChange(draftSelection);
      setOpen(false);
    }
  }

  const canSaveSelection = hasCustomOrPending
    ? hasExplicitPresetPick
    : draftSelection !== selectedKey;
  const previewMediaId = hasExplicitPresetPick ? null : activeCustomMediaId;
  const showTileSelection = !hasCustomOrPending || hasExplicitPresetPick;

  async function handleCustomAvatarFile(file: File | null) {
    if (!file || props.mode !== 'save' || uploadingCustom) return;
    setUploadingCustom(true);
    setCustomFeedback(null);
    try {
      const res = await fetch('/api/account/avatar', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'x-profile-version': String(props.version),
        },
        body: file,
      });
      if (!res.ok) {
        setCustomFeedback({ ok: false, text: rewardsT('customAvatarUploadError') });
      } else {
        setHasExplicitPresetPick(false);
        setCustomFeedback({ ok: true, text: rewardsT('customAvatarUploadSuccess') });
        router.refresh();
      }
    } catch {
      setCustomFeedback({ ok: false, text: rewardsT('customAvatarUploadError') });
    } finally {
      setUploadingCustom(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <DialogPrimitive.Root open={isDialogOpen} onOpenChange={handleOpenChange}>
      {props.mode === 'draft' && (
        <input type="hidden" name="avatar_preset" value={selectedKey} />
      )}

      <div className="avatar-ring-wrap">
        <DialogPrimitive.Trigger asChild>
          <button
            type="button"
            className="avatar-edit-trigger"
            style={{ width: frameSize, height: frameSize }}
            aria-label={t('changeAvatar')}
            disabled={props.disabled}
          >
            {showReadiness && (
              <svg
                className="avatar-ring-svg"
                width={frameSize}
                height={frameSize}
                viewBox={`0 0 ${frameSize} ${frameSize}`}
                aria-hidden="true"
              >
                <circle
                  cx={frameSize / 2}
                  cy={frameSize / 2}
                  r={radius}
                  className="avatar-ring-track"
                />
                <circle
                  cx={frameSize / 2}
                  cy={frameSize / 2}
                  r={radius}
                  className="avatar-ring-progress"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
            )}
            <span
              className="avatar-edit-inner"
              style={{ width: size, height: size }}
            >
              <SellerAvatar
                avatarPreset={selectedKey || null}
                avatarMediaId={activeCustomMediaId}
                displayName={props.displayName}
                size={size}
                className="avatar avatar-edit-avatar"
                priority
              />
            </span>
            <span className="avatar-edit-badge" aria-hidden="true">
              <Pencil size={13} strokeWidth={2.25} />
            </span>
          </button>
        </DialogPrimitive.Trigger>

        {showReadiness && props.readinessLabel && (
          <span className="avatar-ring-pill">{props.readinessLabel}</span>
        )}
      </div>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="avatar-dialog-overlay" />
        <DialogPrimitive.Content className="avatar-dialog-content">
          <div className="avatar-dialog-head">
            <DialogPrimitive.Title className="avatar-dialog-title">
              {t('avatarDialogTitle')}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label={t('closeDialog')}
              className="avatar-dialog-close"
            >
              <X size={18} aria-hidden />
            </DialogPrimitive.Close>
          </div>

          <div className="avatar-dialog-preview">
            <SellerAvatar
              avatarPreset={draftSelection || null}
              avatarMediaId={previewMediaId}
              displayName={props.displayName}
              size={68}
              className="avatar avatar-dialog-preview-img"
              priority
            />
          </div>

          <div
            className="avatar-dialog-grid"
            role="radiogroup"
            aria-label={t('avatarDialogTitle')}
          >
            <button
              type="button"
              role="radio"
              aria-checked={showTileSelection && draftSelection === ''}
              aria-label={t('avatarDefault')}
              className={`avatar-dialog-tile ${showTileSelection && draftSelection === '' ? 'is-selected' : ''}`}
              onClick={() => handleSelectPresetTile('')}
            >
              <span className="avatar-dialog-thumb-wrap">
                <SellerAvatar
                  avatarPreset={null}
                  displayName={props.displayName}
                  size={60}
                  className="avatar avatar-dialog-thumb"
                />
                {showTileSelection && draftSelection === '' && (
                  <span className="avatar-dialog-check" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </span>
            </button>

            {AVATAR_PRESET_KEYS.map((key) => {
              const isSelected = showTileSelection && draftSelection === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={t(`avatars.${key}`)}
                  className={`avatar-dialog-tile ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPresetTile(key)}
                >
                  <span className="avatar-dialog-thumb-wrap">
                    <SellerAvatar
                      avatarPreset={key}
                      displayName={props.displayName}
                      size={60}
                      className="avatar avatar-dialog-thumb"
                    />
                    {isSelected && (
                      <span className="avatar-dialog-check" aria-hidden="true">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {props.mode === 'save' && (
            <div className="avatar-custom-section" style={{ marginBlockStart: 12, paddingBlockStart: 12, borderBlockStart: '1px solid var(--border)', display: 'grid', gap: 8 }}>
              <strong style={{ fontSize: '0.88rem' }}>{rewardsT('customAvatarSectionTitle')}</strong>
              {props.avatarModerationStatus === 'pending' && (
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--muted)' }}>
                  {rewardsT('customAvatarStatusPending')}
                </p>
              )}
              {props.avatarModerationStatus === 'approved' && (
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--status-new-text, #15803d)' }}>
                  {rewardsT('customAvatarStatusApproved')}
                </p>
              )}
              {props.avatarModerationStatus === 'rejected' && (
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--status-danger-text, #b91c1c)' }}>
                  {rewardsT('customAvatarStatusRejected', { reason: props.avatarRejectionReason ?? '' })}
                </p>
              )}
              {props.avatarModerationStatus === 'removed' && (
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--status-danger-text, #b91c1c)' }}>
                  {rewardsT('customAvatarStatusRemoved')}
                </p>
              )}
              {props.canUploadCustomAvatar ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(event) => handleCustomAvatarFile(event.target.files?.[0] ?? null)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={uploadingCustom || props.disabled}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} aria-hidden />
                    <span>{uploadingCustom ? rewardsT('customAvatarUploading') : rewardsT('customAvatarChooseFile')}</span>
                  </Button>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted)' }}>
                    {rewardsT('customAvatarUploadHint')}
                  </p>
                </>
              ) : (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>
                  {rewardsT('customAvatarLockedHint')}{' '}
                  <Link href="/community?tab=rewards" className="text-link">
                    {rewardsT('exploreCta')}
                  </Link>
                </p>
              )}
              {customFeedback && (
                <p
                  role="status"
                  style={{
                    margin: 0,
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: customFeedback.ok ? 'var(--status-new-text, #15803d)' : 'var(--status-danger-text, #b91c1c)',
                  }}
                >
                  {customFeedback.text}
                </p>
              )}
            </div>
          )}

          <div className="avatar-dialog-footer">
            <DialogPrimitive.Close asChild>
              <Button variant="secondary" type="button">
                {t('cancelEdit')}
              </Button>
            </DialogPrimitive.Close>

            {props.mode === 'draft' ? (
              <Button variant="primary"
                type="button"
                onClick={handleApplyDraft}
              >
                {t('avatarApply')}
              </Button>
            ) : (
              <form action={props.formAction} className="avatar-dialog-save-form">
                <input type="hidden" name="version" value={props.version} />
                <input type="hidden" name="avatar_preset" value={draftSelection} />
                <Button variant="primary"
                  type="submit"
                  name="intent"
                  value="avatar"
                  disabled={props.pending || !canSaveSelection}
                >
                  {t(props.pending ? 'working' : 'avatarSave')}
                </Button>
              </form>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
