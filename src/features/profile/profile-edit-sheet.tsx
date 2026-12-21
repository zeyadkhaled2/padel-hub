'use client';

import { startTransition, useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { EGYPT_GOVERNORATES } from '@/lib/domain/equipment';
import {
  PROFILE_TEXT_LIMITS,
  type Profile,
  type ProfileState,
} from './types';

export type ProfileEditTarget =
  | 'display_name'
  | 'location'
  | 'favorite_racket'
  | 'bio'
  | 'visibility'
  | 'whatsapp';

interface ProfileEditSheetProps {
  open: boolean;
  target: ProfileEditTarget | null;
  profile: Profile;
  formAction: (formData: FormData) => void;
  pending: boolean;
  state: ProfileState;
  onOpenChange: (open: boolean) => void;
}

export function ProfileEditSheet({
  open,
  target,
  profile,
  formAction,
  pending,
  state,
  onOpenChange,
}: ProfileEditSheetProps) {
  const t = useTranslations('account');

  return (
    <Sheet open={open && target !== null} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={t('closeDialog')} className="profile-edit-sheet">
        {target && (
          <ProfileEditSheetBody
            key={`${target}-${profile.version}-${profile.contact_version}`}
            target={target}
            profile={profile}
            formAction={formAction}
            pending={pending}
            state={state}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

export function ProfileInlineEditor({
  target,
  profile,
  formAction,
  pending,
  state,
  onClose,
}: {
  target: ProfileEditTarget;
  profile: Profile;
  formAction: (formData: FormData) => void;
  pending: boolean;
  state: ProfileState;
  onClose: () => void;
}) {
  return (
    <div className="profile-inline-editor">
      <ProfileEditSheetBody
        key={`${target}-${profile.version}-${profile.contact_version}`}
        target={target}
        profile={profile}
        formAction={formAction}
        pending={pending}
        state={state}
        onClose={onClose}
        inline
      />
    </div>
  );
}

function ProfileEditSheetBody({
  target,
  profile,
  formAction,
  pending,
  state,
  onClose,
  inline = false,
}: {
  target: ProfileEditTarget;
  profile: Profile;
  formAction: (formData: FormData) => void;
  pending: boolean;
  state: ProfileState;
  onClose: () => void;
  inline?: boolean;
}) {
  const t = useTranslations('account');

  const [displayName, setDisplayName] = useState(
    state.values?.display_name ?? profile.display_name,
  );
  const [governorate, setGovernorate] = useState<string>(
    state.values?.governorate_slug ?? profile.governorate_slug,
  );
  const [district, setDistrict] = useState(
    state.values?.district_text ?? profile.district_text ?? '',
  );
  const [favoriteRacket, setFavoriteRacket] = useState(
    state.values?.favorite_racket ?? profile.favorite_racket ?? '',
  );
  const [bio, setBio] = useState(state.values?.bio ?? profile.bio ?? '');
  const [isPublic, setIsPublic] = useState(
    state.values
      ? state.values.is_public === 'on'
      : profile.is_public,
  );
  const [whatsapp, setWhatsapp] = useState(
    state.values?.whatsapp_e164 ?? profile.whatsapp_e164 ?? '',
  );
  const [consent, setConsent] = useState(
    state.values
      ? state.values.public_contact_consent === 'on'
      : profile.public_contact_consent,
  );
  const [consentOpen, setConsentOpen] = useState(false);

  const isContact = target === 'whatsapp';
  const hasError = Boolean(state.message && state.message !== 'saved');
  const titleMap: Record<ProfileEditTarget, string> = {
    display_name: t('display_name'),
    location: t('rowLocation'),
    favorite_racket: t('favorite_racket'),
    bio: t('bio'),
    visibility: t('rowVisibility'),
    whatsapp: t('contactTitle'),
  };
  const subtitleMap: Record<ProfileEditTarget, string> = {
    display_name: t('profileDetailsSubtitle'),
    location: t('profileDetailsSubtitle'),
    favorite_racket: t('profileDetailsSubtitle'),
    bio: t('profileDetailsSubtitle'),
    visibility: t('visibilityHint'),
    whatsapp: t('contactSubtitle'),
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(event.currentTarget, submitter);
        startTransition(() => {
          formAction(formData);
        });
      }}
      className={inline ? 'profile-inline-editor-form' : 'profile-sheet-form'}
      onKeyDown={inline ? (event) => {
        if (event.key !== 'Escape' || pending || event.defaultPrevented) return;
        event.preventDefault();
        onClose();
      } : undefined}
    >
      {!inline && (
        <SheetHeader>
          <SheetTitle>{titleMap[target]}</SheetTitle>
          <SheetDescription>{subtitleMap[target]}</SheetDescription>
        </SheetHeader>
      )}

      <input type="hidden" name="version" value={profile.version} />

      {isContact ? (
        <input type="hidden" name="contact_version" value={profile.contact_version} />
      ) : (
        <>
          {target !== 'display_name' && (
            <input type="hidden" name="display_name" value={profile.display_name} />
          )}
          {target !== 'location' && (
            <>
              <input type="hidden" name="governorate_slug" value={profile.governorate_slug} />
              <input type="hidden" name="district_text" value={profile.district_text ?? ''} />
            </>
          )}
          {target !== 'favorite_racket' && (
            <input type="hidden" name="favorite_racket" value={profile.favorite_racket ?? ''} />
          )}
          {target !== 'bio' && (
            <input type="hidden" name="bio" value={profile.bio ?? ''} />
          )}
          {target !== 'visibility' && profile.is_public && (
            <input type="hidden" name="is_public" value="on" />
          )}
        </>
      )}

      <div className={inline ? 'profile-inline-editor-body' : 'profile-sheet-body'}>
        {hasError && state.message && (
          <div role="alert" className="seller-feedback-banner is-error">
            <AlertTriangle size={16} aria-hidden />
            <div>
              <p>{t(state.message)}</p>
              {state.message === 'conflict' && (
                <p className="seller-status-action">
                  <a href="" className="text-link">
                    {t('reload')}
                  </a>
                </p>
              )}
              {state.message === 'sessionExpired' && (
                <p className="seller-status-action">
                  <a href="./auth/signin" className="text-link">
                    {t('signin')}
                  </a>
                </p>
              )}
            </div>
          </div>
        )}

        {target === 'display_name' && (
          <div className="form-field">
            <label htmlFor="sheet-display_name">{t('display_name')}</label>
            <input
              id="sheet-display_name"
              name="display_name"
              type="text"
              required
              autoFocus={inline}
              maxLength={PROFILE_TEXT_LIMITS.display_name}
              placeholder={profile.display_name}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-invalid={!!state.errors?.display_name}
              aria-describedby={state.errors?.display_name ? 'sheet-display-error' : undefined}
            />
            {state.errors?.display_name && (
              <p className="field-error" id="sheet-display-error">
                {t(state.errors.display_name)}
              </p>
            )}
          </div>
        )}

        {target === 'location' && (
          <>
            <div className="form-field">
              <label htmlFor="sheet-governorate">{t('governorate_slug')}</label>
              <select
                id="sheet-governorate"
                name="governorate_slug"
                required
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
                aria-invalid={!!state.errors?.governorate_slug}
              >
                <option value="">{t('chooseLocation')}</option>
                {EGYPT_GOVERNORATES.map((slug) => (
                  <option key={slug} value={slug}>
                    {t(`governorates.${slug}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="sheet-district">{t('district_text')}</label>
              <input
                id="sheet-district"
                name="district_text"
                type="text"
                maxLength={PROFILE_TEXT_LIMITS.district_text}
                placeholder={profile.district_text ?? undefined}
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                aria-invalid={!!state.errors?.district_text}
              />
            </div>
          </>
        )}

        {target === 'favorite_racket' && (
          <div className="form-field">
            <label htmlFor="sheet-racket">{t('favorite_racket')}</label>
            <input
              id="sheet-racket"
              name="favorite_racket"
              type="text"
              autoFocus={inline}
              maxLength={PROFILE_TEXT_LIMITS.favorite_racket}
              placeholder={profile.favorite_racket ?? undefined}
              value={favoriteRacket}
              onChange={(e) => setFavoriteRacket(e.target.value)}
              aria-invalid={!!state.errors?.favorite_racket}
            />
          </div>
        )}

        {target === 'bio' && (
          <div className="form-field">
            <div className="field-header">
              <label htmlFor="sheet-bio">{t('bio')}</label>
              <span className="report-char-count" dir="ltr">
                {bio.length} / {PROFILE_TEXT_LIMITS.bio}
              </span>
            </div>
            <textarea
              id="sheet-bio"
              name="bio"
              rows={inline ? 3 : 5}
              autoFocus={inline}
              maxLength={PROFILE_TEXT_LIMITS.bio}
              placeholder={profile.bio ?? undefined}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              aria-invalid={!!state.errors?.bio}
            />
          </div>
        )}

        {target === 'visibility' && (
          <div className="seller-consent-box">
            <label className="check-field">
              <input
                type="checkbox"
                name="is_public"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              <span className="seller-consent-copy">
                <strong>{t('is_public')}</strong>
                <span className="field-hint">{t('visibilityHint')}</span>
              </span>
            </label>
          </div>
        )}

        {target === 'whatsapp' && (
          <>
            <div className="form-field">
              <label htmlFor="sheet-whatsapp">{t('whatsapp_e164')}</label>
              <input
                id="sheet-whatsapp"
                name="whatsapp_e164"
                type="tel"
                dir="ltr"
                autoComplete="tel"
                maxLength={PROFILE_TEXT_LIMITS.whatsapp_e164}
                placeholder={profile.whatsapp_e164 || '010XXXXXXXX'}
                autoFocus={inline}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                aria-invalid={!!state.errors?.whatsapp_e164}
                aria-describedby="sheet-whatsapp-hint"
              />
              <p
                className={state.errors?.whatsapp_e164 ? 'field-error' : 'field-hint'}
                id="sheet-whatsapp-hint"
              >
                {t(state.errors?.whatsapp_e164 ?? 'phoneHint')}
              </p>
            </div>

            <div className="seller-consent-disclosure">
              <button
                type="button"
                className="seller-consent-toggle"
                aria-expanded={consentOpen}
                aria-controls="sheet-whatsapp-consent-panel"
                onClick={() => setConsentOpen((prev) => !prev)}
              >
                <span className="seller-consent-toggle-meta">
                  <span className="seller-consent-toggle-title">{t('consentToggleLabel')}</span>
                  <span className={`seller-consent-pill ${consent ? 'is-active' : 'is-muted'}`}>
                    {t(consent ? 'statusActive' : 'statusOff')}
                  </span>
                </span>
                <ChevronDown
                  size={16}
                  className={`seller-consent-chevron${consentOpen ? ' is-open' : ''}`}
                  aria-hidden
                />
              </button>

              {!consentOpen && consent && (
                <input type="hidden" name="public_contact_consent" value="on" />
              )}

              {consentOpen && (
                <div id="sheet-whatsapp-consent-panel" className="seller-consent-panel">
                  <label className="check-field">
                    <input
                      type="checkbox"
                      name="public_contact_consent"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    <span className="seller-consent-copy">
                      <strong>{t('public_contact_consent')}</strong>
                      <span className="field-hint">{t('contactHint')}</span>
                    </span>
                  </label>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {inline ? (
        <div className="profile-inline-editor-actions">
          <Button
            type="button"
            variant="tonal"
            size="sm"
            disabled={pending}
            onClick={onClose}
          >
            {t('cancelEdit')}
          </Button>
          <Button
            type="submit"
            variant="default"
            size="sm"
            name="intent"
            value={isContact ? 'contact' : 'details'}
            disabled={
              pending ||
              state.message === 'conflict' ||
              state.message === 'sessionExpired'
            }
          >
            {t(pending ? 'working' : isContact ? 'saveContact' : 'saveDetails')}
          </Button>
        </div>
      ) : (
        <SheetFooter className="profile-sheet-footer">
          <Button
            type="button"
            variant="tonal"
            disabled={pending}
            onClick={onClose}
          >
            {t('cancelEdit')}
          </Button>
          <Button
            type="submit"
            variant="default"
            name="intent"
            value={isContact ? 'contact' : 'details'}
            disabled={
              pending ||
              state.message === 'conflict' ||
              state.message === 'sessionExpired'
            }
          >
            {t(pending ? 'working' : isContact ? 'saveContact' : 'saveDetails')}
          </Button>
        </SheetFooter>
      )}
    </form>
  );
}
