'use client';

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  FileText,
  Globe,
  Heart,
  Info,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { FeedbackGroupCard } from '@/components/ui/feedback-group-card';
import { ListingCardPhoto } from '@/features/marketplace/listing-card-photo';
import { Link } from '@/i18n/navigation';
import {
  EGYPT_GOVERNORATES,
  type EquipmentCategory,
  type ListingStatus,
  type OfferType,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { saveProfile } from './actions';
import { AvatarEditButton } from './avatar-picker';
import {
  ProfileEditSheet,
  ProfileInlineEditor,
  type ProfileEditTarget,
} from './profile-edit-sheet';
import { ShareProfile } from './share-profile';
import {
  PROFILE_TEXT_LIMITS,
  type Profile,
  type ProfileFormField,
  type ProfileIntent,
  type ProfileState,
} from './types';
import {
  computeProfileReadiness,
  suggestUsernameFromDisplayName,
} from './validation';

type ProfileHubTab = 'profile' | 'storefront' | 'privacy';

export type ProfileAdCardItem = {
  id: string;
  title: string | null;
  category: EquipmentCategory;
  status: ListingStatus;
  offerType: OfferType | null;
  priceEgp: number | null;
  mediaIds: string[];
};

function subscribeHash(onStoreChange: () => void) {
  window.addEventListener('hashchange', onStoreChange);
  return () => window.removeEventListener('hashchange', onStoreChange);
}

function getHashIsDeletion(): boolean {
  return typeof window !== 'undefined' && window.location.hash === '#account-deletion';
}

function getServerHashIsDeletion(): boolean {
  return false;
}

export function ProfileForm({
  initial,
  isAdmin = false,
  signOutAction,
  deletionSlot,
  listingsLabel,
  adminQueueLabel,
  ownerListings = [],
}: {
  initial: Profile | null;
  isAdmin?: boolean;
  signOutAction?: () => Promise<void>;
  deletionSlot?: ReactNode;
  listingsLabel?: string;
  adminQueueLabel?: string;
  ownerListings?: ProfileAdCardItem[];
}) {
  const t = useTranslations('account');
  const publicText = useTranslations('publicProfile');
  const editorText = useTranslations('listingEditor');
  const marketText = useTranslations('market');
  const locale = useLocale();
  const [handleCopied, setHandleCopied] = useState(false);
  const handleCopyTimerRef = useRef<number | null>(null);
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfile, {
    profile: initial,
  });
  const [draft, setDraft] = useState<Partial<Record<ProfileFormField, string>>>({});
  const [usernameTouched, setUsernameTouched] = useState(false);
  const change = (name: ProfileFormField, value: string) => {
    if (name === 'username') {
      setUsernameTouched(true);
    }
    setDraft((previous) => {
      const next: Partial<Record<ProfileFormField, string>> = { ...previous, [name]: value };
      if (name === 'display_name' && !usernameTouched && !state.values?.username) {
        next.username = suggestUsernameFromDisplayName(value);
      }
      return next;
    });
  };
  const status = useRef<HTMLDivElement>(null);

  const hashIsDeletion = useSyncExternalStore(
    subscribeHash,
    getHashIsDeletion,
    getServerHashIsDeletion,
  );
  const [tab, setTab] = useState<ProfileHubTab>('profile');
  const [userPickedTab, setUserPickedTab] = useState(false);
  const activeTab: ProfileHubTab = !userPickedTab && hashIsDeletion ? 'privacy' : tab;

  const [sheetTarget, setSheetTarget] = useState<ProfileEditTarget | null>(null);
  const [sheetOpenedAtSaved, setSheetOpenedAtSaved] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (state.message) status.current?.focus();
  }, [state]);

  useEffect(() => {
    return () => {
      if (handleCopyTimerRef.current !== null) {
        window.clearTimeout(handleCopyTimerRef.current);
      }
    };
  }, []);

  async function copyProfileHandle(username: string) {
    const url = `${window.location.origin}/@${encodeURIComponent(username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setHandleCopied(true);
      if (handleCopyTimerRef.current !== null) {
        window.clearTimeout(handleCopyTimerRef.current);
      }
      handleCopyTimerRef.current = window.setTimeout(() => {
        setHandleCopied(false);
      }, 2000);
    } catch {
      // Clipboard blocked; ignore silently.
    }
  }

  const p = state.profile;
  const isErrorMessage = Boolean(state.message && state.message !== 'saved');
  const sheetOpen =
    sheetTarget !== null &&
    !(
      state.savedAt !== undefined &&
      sheetOpenedAtSaved !== undefined &&
      state.savedAt !== sheetOpenedAtSaved
    );

  function openSheet(target: ProfileEditTarget) {
    setSheetOpenedAtSaved(state.savedAt);
    setSheetTarget(target);
  }

  function handleSheetOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSheetTarget(null);
    }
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

  const feedbackBanner = (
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
  );

  if (!p) {
    return (
      <>
        {feedbackBanner}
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
                size={84}
                onChange={(next) => change('avatar_preset', next)}
              />
            </div>

            {field('display_name', '', {
              required: true,
              maxLength: PROFILE_TEXT_LIMITS.display_name,
            })}
            {field('username', '', {
              dir: 'ltr',
              required: true,
              maxLength: PROFILE_TEXT_LIMITS.username,
              hint: 'usernameHint',
            })}
            <div className="form-field">
              <div className="field-header">
                <label htmlFor="governorate_slug">{t('governorate_slug')}</label>
                <span className="field-badge is-required">{t('requiredTag')}</span>
              </div>
              <select
                id="governorate_slug"
                name="governorate_slug"
                value={draft.governorate_slug ?? ''}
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
            <div className="profile-edit-divider" role="separator" />
            <div className="profile-contact-subsection">
              <div className="detail-panel-head">
                <span className="detail-panel-icon" aria-hidden>
                  <MessageCircle size={18} />
                </span>
                <div>
                  <div className="profile-contact-title-row">
                    <h3>{t('contactTitle')}</h3>
                    <span className="field-badge is-optional">{t('optionalTag')}</span>
                  </div>
                  <p className="detail-panel-subtitle">{t('contactSubtitle')}</p>
                </div>
              </div>

              {field('whatsapp_e164', '', {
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
                        ? state.values?.public_contact_consent === 'on'
                        : draft.public_contact_consent === 'on'
                    }
                    onChange={(event) =>
                      change('public_contact_consent', event.target.checked ? 'on' : '')
                    }
                  />
                  <span className="seller-consent-copy">
                    <strong>{t('createPublicContactConsent')}</strong>
                    <span className="field-hint">{t('contactHint')}</span>
                  </span>
                </label>
              </div>
            </div>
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
                  <Globe size={15} aria-hidden />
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
          </aside>
        </div>
      </>
    );
  }

  const readiness = computeProfileReadiness(p);
  const canEdit = p.account_status === 'active';
  const whatsappSummary =
    p.public_contact_consent && p.whatsapp_e164
      ? p.whatsapp_e164
      : p.whatsapp_e164
        ? `${t('whatsappSavedOffSummary')} · ${p.whatsapp_e164}`
        : t('whatsappOffSummary');
  const likesText = publicText('likesCount', {
    count: p.likes_count,
    formatted: formatAmount(p.likes_count, locale),
  });

  const tabs: { id: ProfileHubTab; label: string; icon: ReactNode }[] = [
    { id: 'profile', label: t('tabProfile'), icon: <User size={16} /> },
    { id: 'storefront', label: t('tabStorefront'), icon: <QrCode size={16} /> },
    { id: 'privacy', label: t('tabPrivacy'), icon: <Shield size={16} /> },
  ];

  function selectTab(nextTab: ProfileHubTab, focusElement = false) {
    setUserPickedTab(true);
    setTab(nextTab);
    if (focusElement) {
      document.getElementById(`profile-tab-${nextTab}`)?.focus();
    }
  }

  function handleTabListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const isRtl = document.documentElement.dir === 'rtl';
    const currentIndex = tabs.findIndex((item) => item.id === activeTab);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    switch (event.key) {
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % tabs.length;
        break;
      case 'ArrowUp':
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        break;
      case 'ArrowRight':
        nextIndex = (currentIndex + (isRtl ? -1 : 1) + tabs.length) % tabs.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex + (isRtl ? 1 : -1) + tabs.length) % tabs.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = tabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    selectTab(tabs[nextIndex].id, true);
  }

  return (
    <div className="profile-hub-shell">
      {!sheetOpen && feedbackBanner}

      {!canEdit && (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('notAllowed')}</span>
        </div>
      )}

      {/* Mobile compact header */}
      <div className="profile-hub-mobile-bar">
        <h1>{t('title')}</h1>
        {isAdmin && (
          <div className="profile-hub-mobile-actions">
            <Link className="button secondary seller-compact-btn" href="/admin">
              <ShieldCheck size={15} aria-hidden />
              <span>{adminQueueLabel}</span>
            </Link>
          </div>
        )}
      </div>

      <div className="profile-hub">
        {/* Identity Rail (left sticky column on desktop, centered hero on mobile) */}
        <aside className="profile-hub-rail">
          <AvatarEditButton
            mode="save"
            value={p.avatar_preset ?? ''}
            displayName={p.display_name}
            size={96}
            version={p.version}
            formAction={action}
            pending={pending}
            savedAt={state.savedAt}
            disabled={!canEdit}
            readinessPercent={readiness.percent}
            readinessLabel={t('readinessBadge', { percent: readiness.percent })}
          />

          <div className="profile-hub-identity">
            <div className="profile-hub-name-row">
              <h2 className="profile-hub-name">
                <bdi>{p.display_name}</bdi>
              </h2>
              <span className="condition">{t(p.account_type)}</span>
            </div>
            <div className="profile-hub-meta">
              <button
                type="button"
                className={`profile-hub-handle-copy${handleCopied ? ' is-copied' : ''}`}
                onClick={() => copyProfileHandle(p.username)}
                dir="ltr"
              >
                {handleCopied ? (
                  <>
                    <Check size={13} aria-hidden />
                    <span>{publicText('copiedShort')}</span>
                  </>
                ) : (
                  <>
                    <Link2 size={13} aria-hidden />
                    <span>raketna.com/@{p.username}</span>
                  </>
                )}
              </button>
              <span className="profile-hub-likes">
                <Heart size={13} aria-hidden />
                <span>{likesText}</span>
              </span>
            </div>
          </div>

          <div className="profile-hub-rail-actions">
            <Link
              className="button primary profile-hub-rail-btn profile-hub-rail-postad"
              href="/account/listings"
            >
              <Plus size={16} aria-hidden />
              <span>{marketText('heroSellCta')}</span>
            </Link>
            {isAdmin && (
              <Link className="button secondary profile-hub-rail-btn" href="/admin">
                <ShieldCheck size={16} aria-hidden />
                <span>{adminQueueLabel}</span>
              </Link>
            )}
            {signOutAction && (
              <form action={signOutAction} className="profile-hub-signout-form">
                <button type="submit" className="profile-hub-signout-btn">
                  <LogOut size={15} aria-hidden />
                  <span>{t('signout')}</span>
                </button>
              </form>
            )}
          </div>
        </aside>

        {/* Main Workspace: Nav/tabs + Borderless sectioned rows */}
        <div className="profile-hub-main">
          <div
            className="profile-hub-tabs"
            role="tablist"
            aria-label={t('title')}
            onKeyDown={handleTabListKeyDown}
          >
            {tabs.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`profile-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`profile-panel-${item.id}`}
                  className={`profile-hub-tab ${selected ? 'is-active' : ''}`}
                  onClick={() => selectTab(item.id)}
                >
                  <span className="profile-hub-tab-icon" aria-hidden>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div
            className="profile-hub-panel"
            role="tabpanel"
            id={`profile-panel-${activeTab}`}
            aria-labelledby={`profile-tab-${activeTab}`}
          >
            {activeTab === 'profile' && (
              <div className="profile-hub-profile-stack">
                <details className="profile-settings-summary">
                  <summary className="profile-settings-summary-head">
                    <div className="profile-settings-summary-copy">
                      <strong>{t('settingsSummaryTitle')}</strong>
                      <span>
                        {t(`governorates.${p.governorate_slug}`)}
                        {' · '}
                        {t(p.is_public ? 'statusLive' : 'statusPrivate')}
                        {' · '}
                        {t(
                          p.public_contact_consent && p.whatsapp_e164
                            ? 'statusActive'
                            : 'statusOff',
                        )}
                      </span>
                    </div>
                    <span className="profile-settings-summary-chevron" aria-hidden>
                      <ChevronDown size={16} />
                    </span>
                  </summary>

                  <section className="profile-hub-surface profile-settings-summary-body" aria-label={t('tabProfile')}>
                    <div className="profile-hub-strip">{t('sectionBasics')}</div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'display_name' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'display_name' ? (
                    <ProfileInlineEditor
                      target="display_name"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          <User size={16} />
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('display_name')}</span>
                          <strong className="profile-hub-row-value">
                            <bdi>{p.display_name}</bdi>
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t('editAction')} ${t('display_name')}`}
                        title={t('editAction')}
                        onClick={() => openSheet('display_name')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </button>
                    </>
                  )}
                </div>

                <div className="profile-hub-row">
                  <div className="profile-hub-row-main">
                    <span className="profile-hub-row-icon" aria-hidden>
                      <AtSign size={16} />
                    </span>
                    <div className="profile-hub-row-copy">
                      <span className="profile-hub-row-label">{t('username')}</span>
                      <strong className="profile-hub-row-value">
                        <bdi dir="ltr">@{p.username}</bdi>
                      </strong>
                    </div>
                  </div>
                  <span className="profile-hub-fixed-pill">{t('fixedTag')}</span>
                </div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'location' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'location' ? (
                    <ProfileInlineEditor
                      target="location"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          <MapPin size={16} />
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('rowLocation')}</span>
                          <strong className="profile-hub-row-value">
                            <bdi>{t(`governorates.${p.governorate_slug}`)}</bdi>
                            {p.district_text && (
                              <>
                                {' · '}
                                <bdi>{p.district_text}</bdi>
                              </>
                            )}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t('editAction')} ${t('rowLocation')}`}
                        title={t('editAction')}
                        onClick={() => openSheet('location')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </button>
                    </>
                  )}
                </div>

                <div className="profile-hub-strip">{t('sectionPadelBio')}</div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'favorite_racket' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'favorite_racket' ? (
                    <ProfileInlineEditor
                      target="favorite_racket"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          <CircleDot size={16} />
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('favorite_racket')}</span>
                          <strong
                            className={`profile-hub-row-value ${p.favorite_racket ? '' : 'is-empty'}`}
                          >
                            <bdi>{p.favorite_racket || t('notSet')}</bdi>
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t(p.favorite_racket ? 'editAction' : 'addAction')} ${t('favorite_racket')}`}
                        title={t(p.favorite_racket ? 'editAction' : 'addAction')}
                        onClick={() => openSheet('favorite_racket')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </button>
                    </>
                  )}
                </div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'bio' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'bio' ? (
                    <ProfileInlineEditor
                      target="bio"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          <FileText size={16} />
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('bio')}</span>
                          <strong className={`profile-hub-row-value ${p.bio ? '' : 'is-empty'}`}>
                            <bdi>{p.bio || t('notSet')}</bdi>
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t(p.bio ? 'editAction' : 'addAction')} ${t('bio')}`}
                        title={t(p.bio ? 'editAction' : 'addAction')}
                        onClick={() => openSheet('bio')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </button>
                    </>
                  )}
                </div>

                <div className="profile-hub-strip">{t('sectionContactVisibility')}</div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'visibility' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'visibility' ? (
                    <ProfileInlineEditor
                      target="visibility"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          {p.is_public ? <Globe size={16} /> : <Lock size={16} />}
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('rowVisibility')}</span>
                          <strong className="profile-hub-row-value">
                            {t(p.is_public ? 'publicSelected' : 'privateSelected')}
                          </strong>
                        </div>
                      </div>
                      <div className="profile-hub-row-end">
                        <span className={`seller-pill ${p.is_public ? 'is-ready' : 'is-muted'}`}>
                          {t(p.is_public ? 'statusLive' : 'statusPrivate')}
                        </span>
                        <button
                          type="button"
                          className="profile-hub-row-pen-btn"
                          aria-label={`${t('editAction')} ${t('rowVisibility')}`}
                          title={t('editAction')}
                          onClick={() => openSheet('visibility')}
                        >
                          <Pencil size={13} strokeWidth={2.25} aria-hidden />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className={`profile-hub-row ${sheetOpen && sheetTarget === 'whatsapp' ? 'is-editing' : ''}`}>
                  {sheetOpen && sheetTarget === 'whatsapp' ? (
                    <ProfileInlineEditor
                      target="whatsapp"
                      profile={p}
                      formAction={action}
                      pending={pending}
                      state={state}
                      onClose={() => handleSheetOpenChange(false)}
                    />
                  ) : (
                    <>
                      <div className="profile-hub-row-main">
                        <span className="profile-hub-row-icon" aria-hidden>
                          <MessageCircle size={16} />
                        </span>
                        <div className="profile-hub-row-copy">
                          <span className="profile-hub-row-label">{t('contactTitle')}</span>
                          <strong className="profile-hub-row-value">
                            <bdi dir="ltr">{whatsappSummary}</bdi>
                          </strong>
                        </div>
                      </div>
                      <div className="profile-hub-row-end">
                        <span
                          className={`seller-pill ${
                            p.public_contact_consent && p.whatsapp_e164 ? 'is-ready' : 'is-muted'
                          }`}
                        >
                          {t(
                            p.public_contact_consent && p.whatsapp_e164
                              ? 'statusActive'
                              : 'statusOff',
                          )}
                        </span>
                        <button
                          type="button"
                          className="profile-hub-row-pen-btn"
                          disabled={!canEdit}
                          aria-label={`${t(p.whatsapp_e164 ? 'editAction' : 'addAction')} ${t('contactTitle')}`}
                          title={t(p.whatsapp_e164 ? 'editAction' : 'addAction')}
                          onClick={() => openSheet('whatsapp')}
                        >
                          <Pencil size={13} strokeWidth={2.25} aria-hidden />
                        </button>
                      </div>
                    </>
                  )}
                </div>
                  </section>
                </details>

                <section className="profile-inline-ads-section" aria-label={listingsLabel ?? t('tabProfile')}>
                  <div className="profile-inline-ads-head">
                    <h3>
                      {listingsLabel}
                      {ownerListings.length > 0 ? ` (${ownerListings.length})` : ''}
                    </h3>
                    <Link href="/account/listings" className="profile-inline-ads-manage">
                      {t('manageAllAds')}
                    </Link>
                  </div>

                  {ownerListings.length > 0 ? (
                    <div className="profile-inline-ads-grid">
                      {ownerListings.map((ad) => {
                        const adTitle = ad.title || marketText(ad.category);
                        const adPrice =
                          ad.offerType === 'swap'
                            ? editorText('swap')
                            : ad.priceEgp !== null
                              ? marketText('price', { amount: formatAmount(ad.priceEgp, locale) })
                              : editorText('dashboardPriceUnset');
                        return (
                          <article key={ad.id} className="profile-inline-ad-card">
                            <div className="profile-inline-ad-visual">
                              <span className={`profile-inline-ad-status is-${ad.status}`}>
                                {editorText(ad.status)}
                              </span>
                              {ad.mediaIds.length > 0 ? (
                                <ListingCardPhoto
                                  listingId={ad.id}
                                  mediaIds={ad.mediaIds}
                                  alt={adTitle}
                                />
                              ) : (
                                <div className="profile-inline-ad-placeholder" aria-hidden>
                                  <LayoutGrid size={22} />
                                </div>
                              )}
                            </div>
                            <div className="profile-inline-ad-body">
                              <h4 className="profile-inline-ad-title">
                                <bdi>{adTitle}</bdi>
                              </h4>
                              <div className="profile-inline-ad-foot">
                                <span className="profile-inline-ad-price">{adPrice}</span>
                                <Link
                                  href={`/account/listings/${ad.id}`}
                                  prefetch={false}
                                  className="profile-inline-ad-edit"
                                >
                                  <Pencil size={12} aria-hidden />
                                  <span>{t('editAction')}</span>
                                </Link>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="profile-inline-ads-empty">
                      <p>{editorText('dashboardEmptyTitle')}</p>
                      <Link href="/account/listings" className="button primary seller-compact-btn">
                        <Plus size={15} aria-hidden />
                        <span>{marketText('heroSellCta')}</span>
                      </Link>
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'storefront' && (
              <section className="profile-hub-surface" aria-label={t('tabStorefront')}>
                <div className="profile-hub-strip">{t('usernameTitle')}</div>
                <div className="profile-hub-storefront-box">
                  {p.is_public && p.account_status === 'active' ? (
                    <>
                      <div className="profile-hub-storefront-head">
                        <div>
                          <strong className="profile-hub-row-value">
                            <bdi dir="ltr">@{p.username}</bdi>
                          </strong>
                          <p className="field-hint">{publicText('shareHeading')}</p>
                        </div>
                      </div>
                      <ShareProfile username={p.username} publicId={p.public_id} />
                    </>
                  ) : (
                    <div className="profile-hub-storefront-private">
                      <p className="seller-private-storefront-note">
                        <Lock size={15} aria-hidden />
                        <span>{t('storefrontPrivateNote')}</span>
                      </p>
                      <button
                        type="button"
                        className="button secondary seller-compact-btn"
                        onClick={() => openSheet('visibility')}
                      >
                        {t('enablePublicAction')}
                      </button>
                    </div>
                  )}
                </div>

                <div className="profile-hub-strip">{t('account_type')}</div>
                <div className="profile-hub-row">
                  <div className="profile-hub-row-main">
                    <span className="profile-hub-row-icon" aria-hidden>
                      <UserCheck size={16} />
                    </span>
                    <div className="profile-hub-row-copy">
                      <span className="profile-hub-row-label">{t('account_type')}</span>
                      <strong className="profile-hub-row-value">{t(p.account_type)}</strong>
                    </div>
                  </div>
                  {p.account_type === 'individual' && (
                    <Link href="/plans" className="profile-hub-row-btn">
                      {t('plansLinkLabel')}
                    </Link>
                  )}
                </div>
              </section>
            )}

            {activeTab === 'privacy' && (
              <div className="profile-hub-privacy-stack">
                <section className="profile-hub-surface" aria-label={t('privacyGuideTitle')}>
                  <div className="profile-hub-strip">{t('privacyGuideTitle')}</div>
                  <div className="profile-hub-privacy-rows">
                    <div className="seller-privacy-block">
                      <h3>
                        <Globe size={15} aria-hidden />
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
                </section>

                <FeedbackGroupCard variant="surface" />

                {deletionSlot}

                {signOutAction && (
                  <form action={signOutAction} className="profile-hub-mobile-signout">
                    <button type="submit" className="button secondary profile-hub-rail-btn">
                      <LogOut size={15} aria-hidden />
                      <span>{t('signout')}</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <ProfileEditSheet
        open={sheetOpen && activeTab !== 'profile'}
        target={sheetTarget}
        profile={p}
        formAction={action}
        pending={pending}
        state={state}
        onOpenChange={handleSheetOpenChange}
      />
    </div>
  );
}
