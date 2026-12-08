'use client';

import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Pencil, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { AVATAR_PRESET_KEYS, isAvatarPresetKey } from '@/lib/avatars';

type AvatarEditBaseProps = {
  value: string;
  displayName: string;
  size?: number;
  disabled?: boolean;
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
  const selectedKey = isAvatarPresetKey(props.value) ? props.value : '';
  const [open, setOpen] = useState(false);
  const [draftSelection, setDraftSelection] = useState<string>(selectedKey);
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

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraftSelection(selectedKey);
      setOpenedAtToken(savedAt);
    }
    setOpen(nextOpen);
  }

  function handleApplyDraft() {
    if (props.mode === 'draft') {
      props.onChange(draftSelection);
      setOpen(false);
    }
  }

  const previewLabel = draftSelection
    ? t(`avatars.${draftSelection}`)
    : t('avatarDefault');

  return (
    <DialogPrimitive.Root open={isDialogOpen} onOpenChange={handleOpenChange}>
      {props.mode === 'draft' && (
        <input type="hidden" name="avatar_preset" value={selectedKey} />
      )}

      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          className="avatar-edit-trigger"
          style={{ width: size, height: size }}
          aria-label={t('changeAvatar')}
          disabled={props.disabled}
        >
          <SellerAvatar
            avatarPreset={selectedKey || null}
            displayName={props.displayName}
            size={size}
            className="avatar avatar-edit-avatar"
            priority
          />
          <span className="avatar-edit-badge" aria-hidden="true">
            <Pencil size={13} strokeWidth={2.25} />
          </span>
        </button>
      </DialogPrimitive.Trigger>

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
              displayName={props.displayName}
              size={64}
              className="avatar avatar-dialog-preview-img"
              priority
            />
            <span className="avatar-dialog-preview-name">{previewLabel}</span>
          </div>

          <div
            className="avatar-dialog-grid"
            role="radiogroup"
            aria-label={t('avatarDialogTitle')}
          >
            <button
              type="button"
              role="radio"
              aria-checked={draftSelection === ''}
              className={`avatar-dialog-tile ${draftSelection === '' ? 'is-selected' : ''}`}
              onClick={() => setDraftSelection('')}
            >
              <span className="avatar-dialog-thumb-wrap">
                <SellerAvatar
                  avatarPreset={null}
                  displayName={props.displayName}
                  size={52}
                  className="avatar avatar-dialog-thumb"
                />
                {draftSelection === '' && (
                  <span className="avatar-dialog-check" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="avatar-dialog-label">{t('avatarDefault')}</span>
            </button>

            {AVATAR_PRESET_KEYS.map((key) => {
              const isSelected = draftSelection === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`avatar-dialog-tile ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => setDraftSelection(key)}
                >
                  <span className="avatar-dialog-thumb-wrap">
                    <SellerAvatar
                      avatarPreset={key}
                      displayName={props.displayName}
                      size={52}
                      className="avatar avatar-dialog-thumb"
                    />
                    {isSelected && (
                      <span className="avatar-dialog-check" aria-hidden="true">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="avatar-dialog-label">{t(`avatars.${key}`)}</span>
                </button>
              );
            })}
          </div>

          <div className="avatar-dialog-footer">
            <DialogPrimitive.Close asChild>
              <button type="button" className="button secondary">
                {t('cancelEdit')}
              </button>
            </DialogPrimitive.Close>

            {props.mode === 'draft' ? (
              <button
                type="button"
                className="button primary"
                onClick={handleApplyDraft}
              >
                {t('avatarApply')}
              </button>
            ) : (
              <form action={props.formAction} className="avatar-dialog-save-form">
                <input type="hidden" name="version" value={props.version} />
                <input type="hidden" name="avatar_preset" value={draftSelection} />
                <button
                  type="submit"
                  name="intent"
                  value="avatar"
                  className="button primary"
                  disabled={props.pending || draftSelection === selectedKey}
                >
                  {t(props.pending ? 'working' : 'avatarSave')}
                </button>
              </form>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
