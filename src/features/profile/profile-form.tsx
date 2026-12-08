'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  ExternalLink,
  Eye,
  Globe,
  Heart,
  Info,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { EGYPT_GOVERNORATES } from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { saveProfile } from './actions';
import { AvatarEditButton } from './avatar-picker';
import { ShareProfile } from './share-profile';
import {
  PROFILE_TEXT_LIMITS,
  type Profile,
  type ProfileFormField,
  type ProfileIntent,
  type ProfileState,
} from './types';

export function ProfileForm({ initial }: { initial: Profile | null }) {
  const t = useTranslations('account');
  const publicText = useTranslations('publicProfile');
  const locale = useLocale();
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfile, {
    profile: initial,
  });
  // Controlled drafts survive validation/conflict errors while editing.
  const [draft, setDraft] = useState<Partial<Record<ProfileFormField, string>>>({});
  const [editingTargetSavedAt, setEditingTargetSavedAt] = useState<number | null>(null);
  const change = (name: ProfileFormField, value: string) =>
    setDraft((previous) => ({ ...previous, [name]: value }));
  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.message) status.current?.focus();
  }, [state]);

  const p = state.profile;
  const currentSavedToken = state.savedAt ?? 0;
  const isEditing = editingTargetSavedAt !== null && editingTargetSavedAt === currentSavedToken;
  const isErrorMessage = Boolean(state.message && state.message !== 'saved');
  const bioValue = draft.bio ?? p?.bio ?? '';

  function openEditor() {
    setDraft({});
    setEditingTargetSavedAt(currentSavedToken);
  }

  function cancelEditor() {
    setDraft({});
    setEditingTargetSavedAt(null);
  }

  const field = (
    name: ProfileFormField,
    fallback = '',
    options: {
      maxLength?: number;
      dir?: 'ltr';
      required?: boolean;
      hint?: string;
      placeholder?: string;
    } = {},
  ) => {
    const fieldError = state.errors?.[name];
    const hintKey = fieldError ?? options.hint;
    return (
      <div className="form-field">
        <div className="field-header">
          <label htmlFor={name}>{t(name)}</label>
          <span className={`field-badge ${options.required ? 'is-required' : 'is-optional'}`}>
            {t(options.required ? 'requiredTag' : 'optionalTag')}
          </span>
        </div>
        <input
          id={name}
          name={name}
          type={name === 'whatsapp_e164' ? 'tel' : 'text'}
          autoComplete={name === 'whatsapp_e164' ? 'tel' : undefined}
          value={draft[name] ?? state.values?.[name] ?? fallback}
          onChange={(event) => change(name, event.target.value)}
          maxLength={options.maxLength}
          dir={options.dir}
          required={options.required}
          placeholder={options.placeholder}
          aria-invalid={!!fieldError}
          aria-describedby={hintKey ? `${name}-hint` : undefined}
        />
        {hintKey && (
          <p className={fieldError ? 'field-error' : 'field-hint'} id={`${name}-hint`}>
            {t(hintKey)}
          </p>
        )}
      </div>
    );
  };

  const basics = (
    <>
      {field('display_name', p?.display_name, {
        required: true,
        maxLength: PROFILE_TEXT_LIMITS.display_name,
      })}
      <div className="form-field">
        <div className="field-header">
          <label htmlFor="governorate_slug">{t('governorate_slug')}</label>
          <span className="field-badge is-required">{t('requiredTag')}</span>
        </div>
        <select
          id="governorate_slug"
          name="governorate_slug"
          value={draft.governorate_slug ?? p?.governorate_slug ?? ''}
          onChange={(event) => change('governorate_slug', event.target.value)}
          required
          aria-invalid={!!state.errors?.governorate_slug}
          aria-describedby={state.errors?.governorate_slug ? 'governorate_slug-error' : undefined}
        >
          <option value="">{t('chooseLocation')}</option>
          {EGYPT_GOVERNORATES.map((slug) => (
            <option key={slug} value={slug}>
              {t(`governorates.${slug}`)}
            </option>
          ))}
        </select>
        {state.errors?.governorate_slug && (
          <p className="field-error" id="governorate_slug-error">
            {t(state.errors.governorate_slug)}
          </p>
        )}
      </div>
      {(!p || p.account_type === 'individual') && (
        <p className="seller-inline-hint">
          <Info size={14} aria-hidden />
          <span>
            {t.rich('businessUpgradeHint', {
              plans: (chunks) => (
                <Link href="/plans" className="text-link">
                  {chunks}
                </Link>
              ),
              email: (chunks) => (
                <a href="mailto:support@raketna.com" className="text-link">
                  {chunks}
                </a>
              ),
            })}
          </span>
        </p>
      )}
    </>
  );

  const contactFields = (defaultPhone: string, defaultConsent: boolean, isCreate = false) => (
    <div className="profile-contact-subsection">
      <div className="detail-panel-head">
        <span className="detail-panel-icon" aria-hidden>
          <MessageCircle size={18} />
        </span>
        <div>
          <div className="profile-contact-title-row">
            <h3>{t('contactTitle')}</h3>
            {isCreate && (
              <span className="field-badge is-optional">{t('optionalTag')}</span>
            )}
          </div>
          <p className="detail-panel-subtitle">{t('contactSubtitle')}</p>
        </div>
      </div>

      {field('whatsapp_e164', defaultPhone, {
        dir: 'ltr',
        maxLength: PROFILE_TEXT_LIMITS.whatsapp_e164,
        hint: 'phoneHint',
        placeholder: '010XXXXXXXX',
      })}

      <div className="seller-consent-box">
        <label className="check-field">
          <input
            type="checkbox"
            name="public_contact_consent"
            checked={
              draft.public_contact_consent === undefined
                ? state.values?.public_contact_consent === 'on' || defaultConsent
                : draft.public_contact_consent === 'on'
            }
            onChange={(event) =>
              change('public_contact_consent', event.target.checked ? 'on' : '')
            }
          />
          <span className="seller-consent-copy">
            <strong>{t(isCreate ? 'createPublicContactConsent' : 'public_contact_consent')}</strong>
            <span className="field-hint">{t('contactHint')}</span>
          </span>
        </label>
      </div>
    </div>
  );

  const button = (intent: ProfileIntent, label: string) => (
    <button
      className="button primary"
      name="intent"
      value={intent}
      disabled={pending || state.message === 'conflict' || state.message === 'sessionExpired'}
    >
      {t(pending ? 'working' : label)}
    </button>
  );

  return (
    <>
      <div
        ref={status}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={
          state.message
            ? `seller-feedback-banner ${isErrorMessage ? 'is-error' : 'is-success'}`
            : 'sr-only'
        }
      >
        {state.message && (
          <>
            {isErrorMessage ? (
              <AlertTriangle size={16} aria-hidden />
            ) : (
              <CheckCircle2 size={16} aria-hidden />
            )}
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
          </>
        )}
      </div>

      {!p ? (
        <div className="profile-create-layout">
          <form action={action} className="account-form seller-card" key={`create-${state.message}`}>
            <div className="detail-panel-head">
              <span className="detail-panel-icon" aria-hidden>
                <UserCheck size={18} />
              </span>
              <div>
                <h2>{t('createProfile')}</h2>
                <p className="detail-panel-subtitle">{t('privateDefault')}</p>
              </div>
            </div>

            <div className="avatar-edit-row">
              <AvatarEditButton
                mode="draft"
                value={draft.avatar_preset ?? state.values?.avatar_preset ?? ''}
                displayName={draft.display_name ?? state.values?.display_name ?? ''}
                size={80}
                onChange={(next) => change('avatar_preset', next)}
              />
            </div>

            {field('username', '', {
              dir: 'ltr',
              required: true,
              maxLength: PROFILE_TEXT_LIMITS.username,
              hint: 'usernameHint',
            })}
            {basics}
            <div className="profile-edit-divider" role="separator" />
            {contactFields('', false, true)}
            <div className="seller-form-footer">{button('create', 'createProfile')}</div>
          </form>

          <aside className="seller-card seller-privacy-guide" aria-labelledby="privacy-guide-heading">
            <div className="detail-panel-head">
              <span className="detail-panel-icon" aria-hidden>
                <Shield size={18} />
              </span>
              <div>
                <h2 id="privacy-guide-heading">{t('privacyGuideTitle')}</h2>
                <p className="detail-panel-subtitle">{t('privacyGuideSubtitle')}</p>
              </div>
            </div>
            <div className="seller-privacy-columns">
              <div className="seller-privacy-block">
                <h3>
                  <Lock size={15} aria-hidden />
                  <span>{t('privacyPrivateHeading')}</span>
                </h3>
                <p>{t('privacyPrivateBody')}</p>
              </div>
              <div className="seller-privacy-block">
                <h3>
                  <Eye size={15} aria-hidden />
                  <span>{t('privacyPublicHeading')}</span>
                </h3>
                <p>{t('privacyPublicBody')}</p>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="profile-workspace-grid">
          <div className="profile-main-column">
            {p.account_status !== 'active' && (
              <div role="alert" className="seller-feedback-banner is-error">
                <AlertTriangle size={16} aria-hidden />
                <span>{t('notAllowed')}</span>
              </div>
            )}

            {!isEditing ? (
              <section className="seller-card profile-summary-card" aria-labelledby="profile-summary-heading">
                <div className="profile-summary-head">
                  <div className="detail-panel-head">
                    <span className="detail-panel-icon" aria-hidden>
                      <UserCheck size={18} />
                    </span>
                    <div>
                      <h2 id="profile-summary-heading">{t('profileDetails')}</h2>
                      <p className="detail-panel-subtitle">{t('usernameFixed')}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="button secondary seller-compact-btn profile-edit-trigger"
                    onClick={openEditor}
                  >
                    <Pencil size={15} aria-hidden />
                    <span>{t('editProfile')}</span>
                  </button>
                </div>

                <div className="profile-summary-body">
                  <div className="profile-summary-identity-row">
                    <AvatarEditButton
                      mode="save"
                      value={p.avatar_preset ?? ''}
                      displayName={p.display_name}
                      size={68}
                      version={p.version}
                      formAction={action}
                      pending={pending}
                      savedAt={state.savedAt}
                      disabled={p.account_status !== 'active'}
                    />
                    <div className="profile-summary-identity">
                      <p className="profile-summary-name">
                        <bdi>{p.display_name}</bdi>
                      </p>
                      <div className="storefront-meta-row profile-summary-meta">
                      <span className="storefront-meta-item">
                        <MapPin size={15} aria-hidden />
                        <span>
                          {t(`governorates.${p.governorate_slug}`)}
                          {p.district_text && (
                            <>
                              {' · '}
                              <bdi>{p.district_text}</bdi>
                            </>
                          )}
                        </span>
                      </span>

                      <span className="storefront-meta-item profile-summary-likes">
                        <Heart size={15} aria-hidden />
                        <span>
                          {publicText('likesCount', {
                            count: p.likes_count,
                            formatted: formatAmount(p.likes_count, locale),
                          })}
                        </span>
                      </span>

                      {p.favorite_racket && (
                        <span className="storefront-meta-item">
                          <CircleDot size={15} aria-hidden />
                          <span>
                            {publicText('favoriteRacket')}: <bdi>{p.favorite_racket}</bdi>
                          </span>
                        </span>
                      )}
                    </div>
                    </div>
                  </div>

                  {p.bio && (
                    <p className="user-copy profile-summary-bio">
                      <bdi>{p.bio}</bdi>
                    </p>
                  )}

                  <div className="profile-summary-statuses">
                    <span className={`seller-pill ${p.is_public ? 'is-ready' : 'is-muted'}`}>
                      {p.is_public ? <Globe size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
                      <span>{t(p.is_public ? 'publicSelected' : 'privateSelected')}</span>
                    </span>

                    <span
                      className={`seller-pill ${
                        p.public_contact_consent && p.whatsapp_e164 ? 'is-ready' : 'is-muted'
                      }`}
                    >
                      <MessageCircle size={14} aria-hidden />
                      <span>
                        {p.public_contact_consent && p.whatsapp_e164 ? (
                          <>
                            {t('whatsappActiveSummary')} · <bdi dir="ltr">{p.whatsapp_e164}</bdi>
                          </>
                        ) : p.whatsapp_e164 ? (
                          <>
                            {t('whatsappSavedOffSummary')} · <bdi dir="ltr">{p.whatsapp_e164}</bdi>
                          </>
                        ) : (
                          t('whatsappOffSummary')
                        )}
                      </span>
                    </span>
                  </div>
                </div>
              </section>
            ) : (
              <form
                action={action}
                className="account-form seller-card profile-unified-edit"
                key={`unified-${p.version}-${p.contact_version}-${state.message ?? 'open'}`}
              >
                <div className="profile-summary-head">
                  <div className="detail-panel-head">
                    <span className="detail-panel-icon" aria-hidden>
                      <UserCheck size={18} />
                    </span>
                    <div>
                      <h2>{t('profileDetails')}</h2>
                      <p className="detail-panel-subtitle">{t('profileDetailsSubtitle')}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="button secondary seller-compact-btn"
                    disabled={pending}
                    onClick={cancelEditor}
                  >
                    <X size={15} aria-hidden />
                    <span>{t('cancelEdit')}</span>
                  </button>
                </div>

                <input type="hidden" name="version" value={p.version} />
                <input type="hidden" name="contact_version" value={p.contact_version} />

                <p className="field-hint">{t('usernameFixed')}</p>

                <div className="avatar-edit-row">
                  <AvatarEditButton
                    mode="draft"
                    value={draft.avatar_preset ?? state.values?.avatar_preset ?? (p.avatar_preset ?? '')}
                    displayName={draft.display_name ?? state.values?.display_name ?? p.display_name}
                    size={76}
                    onChange={(next) => change('avatar_preset', next)}
                  />
                </div>

                {basics}

                <div className="form-columns">
                  {field('district_text', p.district_text ?? '', {
                    maxLength: PROFILE_TEXT_LIMITS.district_text,
                  })}
                  {field('favorite_racket', p.favorite_racket ?? '', {
                    maxLength: PROFILE_TEXT_LIMITS.favorite_racket,
                  })}
                </div>

                <div className="form-field">
                  <div className="field-header">
                    <label htmlFor="bio">{t('bio')}</label>
                    <span className="report-char-count" dir="ltr">
                      {bioValue.length} / {PROFILE_TEXT_LIMITS.bio}
                    </span>
                  </div>
                  <textarea
                    id="bio"
                    name="bio"
                    maxLength={PROFILE_TEXT_LIMITS.bio}
                    rows={4}
                    value={bioValue}
                    onChange={(event) => change('bio', event.target.value)}
                  />
                </div>

                <div className="seller-consent-box">
                  <label className="check-field">
                    <input
                      type="checkbox"
                      name="is_public"
                      checked={draft.is_public === undefined ? p.is_public : draft.is_public === 'on'}
                      onChange={(event) => change('is_public', event.target.checked ? 'on' : '')}
                    />
                    <span className="seller-consent-copy">
                      <strong>{t('is_public')}</strong>
                      <span className="field-hint">{t('visibilityHint')}</span>
                    </span>
                  </label>
                </div>

                <div className="profile-edit-divider" role="separator" />

                {contactFields(p.whatsapp_e164 ?? '', p.public_contact_consent)}

                <div className="seller-form-footer profile-edit-actions">
                  {button('save', 'saveDetails')}
                  <button
                    type="button"
                    className="button secondary"
                    disabled={pending}
                    onClick={cancelEditor}
                  >
                    <span>{t('cancelEdit')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          <aside className="profile-side-column">
            <section className="seller-card seller-storefront-card">
              <div className="detail-panel-head">
                <span className="detail-panel-icon" aria-hidden>
                  <Globe size={18} />
                </span>
                <div>
                  <h2>{t('usernameTitle')}</h2>
                  <p className="seller-handle-pill">
                    <bdi>@{p.username}</bdi>
                  </p>
                </div>
              </div>

              {p.is_public && p.account_status === 'active' ? (
                <div className="seller-storefront-share">
                  <Link
                    href={`/@${p.username}`}
                    prefetch={false}
                    className="button primary seller-storefront-link"
                  >
                    <ExternalLink size={16} aria-hidden />
                    <span>{publicText('view')}</span>
                  </Link>
                  <div className="seller-qr-embed">
                    <p className="seller-qr-heading">{publicText('shareHeading')}</p>
                    <ShareProfile username={p.username} publicId={p.public_id} />
                  </div>
                </div>
              ) : (
                <p className="seller-private-storefront-note">
                  <Lock size={15} aria-hidden />
                  <span>{t('storefrontPrivateNote')}</span>
                </p>
              )}
            </section>

            <details className="seller-card seller-privacy-guide profile-privacy-disclosure">
              <summary className="editor-optional-summary profile-privacy-summary">
                <span className="profile-privacy-summary-title">
                  <Shield size={16} aria-hidden />
                  <span>{t('privacyGuideTitle')}</span>
                </span>
                <ChevronDown size={18} aria-hidden />
              </summary>
              <div className="seller-privacy-columns profile-privacy-body">
                <div className="seller-privacy-block">
                  <h3>
                    <Eye size={15} aria-hidden />
                    <span>{t('privacyPublicHeading')}</span>
                  </h3>
                  <p>{t('privacyPublicBody')}</p>
                </div>
                <div className="seller-privacy-block">
                  <h3>
                    <Lock size={15} aria-hidden />
                    <span>{t('privacyPrivateHeading')}</span>
                  </h3>
                  <p>{t('privacyPrivateBody')}</p>
                </div>
              </div>
            </details>
          </aside>
        </div>
      )}
    </>
  );
}
