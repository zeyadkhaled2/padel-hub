'use client';

import { Button } from '@/components/ui/button';
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Eye,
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
  Shield,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { FeatureAdButton, RedeemFeaturedSheet } from '@/features/featured/seller-featured-panel';
import {
  canRedeemFeatured,
  getOpenFeaturedListingIds,
  type OwnerFeaturedSummary,
  type SellerFeaturedDashboard,
} from '@/features/featured/types';
import { ListingCardPhoto } from '@/features/marketplace/listing-card-photo';
import { Link } from '@/i18n/navigation';
import {
  EGYPT_GOVERNORATES,
  type EquipmentCategory,
  type ListingCondition,
  type ListingStatus,
  type OfferType,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { claimWeeklyShareRewardAction } from '@/features/rewards/actions';
import {
  ProfileRewardsCard,
  type ShareRewardFeedback,
} from '@/features/rewards/profile-rewards-card';
import type { RewardsDashboard, ShareActionType } from '@/features/rewards/types';
import { saveProfile } from './actions';
import { AvatarEditButton } from './avatar-picker';
import {
  ProfileEditSheet,
  ProfileInlineEditor,
  type ProfileEditTarget,
} from './profile-edit-sheet';
import { ShareProfile } from './share-profile';
import styles from './profile-hub.module.css';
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

type LocalProfileState = ProfileState & { savedSessionId?: number };

export type ProfileAdCardItem = {
  id: string;
  title: string | null;
  category: EquipmentCategory;
  condition?: ListingCondition | null;
  status: ListingStatus;
  offerType: OfferType | null;
  priceEgp: number | null;
  photoCount?: number;
  mediaIds: string[];
};

export function ProfileForm({
  initial,
  isAdmin = false,
  signOutAction,
  initialRewards = null,
  rewardsSlot,
  deletionSlot,
  listingsLabel,
  adminQueueLabel,
  ownerListings = [],
  ownerListingsUnavailable = false,
  featured = {},
  featuredDashboard = null,
  featuredSupportHref = null,
}: {
  initial: Profile | null;
  isAdmin?: boolean;
  signOutAction?: () => Promise<void>;
  initialRewards?: RewardsDashboard | null;
  rewardsSlot?: ReactNode;
  deletionSlot?: ReactNode;
  listingsLabel?: string;
  adminQueueLabel?: string;
  ownerListings?: ProfileAdCardItem[];
  ownerListingsUnavailable?: boolean;
  featured?: Record<string, OwnerFeaturedSummary>;
  featuredDashboard?: SellerFeaturedDashboard | null;
  featuredSupportHref?: string | null;
}) {
  const t = useTranslations('account');
  const rewardsT = useTranslations('rewards');
  const publicText = useTranslations('publicProfile');
  const editorText = useTranslations('listingEditor');
  const featuredText = useTranslations('featured');
  const marketText = useTranslations('market');
  const locale = useLocale();
  const [handleCopied, setHandleCopied] = useState(false);
  const [manualShareLink, setManualShareLink] = useState('');
  const [rewardsData, setRewardsData] = useState<RewardsDashboard | null>(initialRewards);
  const [shareRewardBusy, setShareRewardBusy] = useState(false);
  const [shareRewardFeedback, setShareRewardFeedback] = useState<ShareRewardFeedback | null>(null);
  const shareClaimInFlightRef = useRef(false);
  const rewardsSeqRef = useRef(0);
  const handleCopyTimerRef = useRef<number | null>(null);
  const featureTrigger = useRef<HTMLButtonElement | null>(null);
  const listingsHeading = useRef<HTMLHeadingElement | null>(null);
  const [redeemId, setRedeemId] = useState<string | null>(null);
  const [featuredFeedback, setFeaturedFeedback] = useState(false);
  const [buyerPreviewOpen, setBuyerPreviewOpen] = useState(false);
  const activeSessionIdRef = useRef(0);
  const [sheetSessionId, setSheetSessionId] = useState(0);
  const [sheetTarget, setSheetTarget] = useState<ProfileEditTarget | null>(null);
  const [visibilitySheetMode, setVisibilitySheetMode] = useState(false);
  const profileHub = useRef<HTMLDivElement>(null);
  const inlineCancelTarget = useRef<ProfileEditTarget | null>(null);
  const [state, action, pending] = useActionState<LocalProfileState, FormData>(
    async (previous, formData) => {
      const submittedId = activeSessionIdRef.current;
      const intent = String(formData.get('intent') ?? '');
      const next = await saveProfile(previous, formData);
      if (
        next.message === 'saved' &&
        submittedId > 0 &&
        (intent === 'details' || intent === 'contact')
      ) {
        return { ...next, savedSessionId: submittedId };
      }
      return { ...next, savedSessionId: previous.savedSessionId };
    },
    { profile: initial },
  );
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

  useEffect(() => {
    // Sync server-refreshed rewards snapshot (e.g., after visibility toggle)
    // unless a local claim is currently in flight.
    if (initialRewards && !shareClaimInFlightRef.current) {
      rewardsSeqRef.current += 1;
      setRewardsData(initialRewards);
    }
  }, [initialRewards]);

  async function claimWeeklyShare(actionType: ShareActionType): Promise<void> {
    if (!rewardsData?.has_profile || rewardsData.account_type === 'business') {
      return;
    }
    if (shareClaimInFlightRef.current) return;
    shareClaimInFlightRef.current = true;
    setShareRewardBusy(true);
    const reqSeq = ++rewardsSeqRef.current;

    try {
      const res = await claimWeeklyShareRewardAction(actionType);
      if (reqSeq !== rewardsSeqRef.current) return;
      if (!res.ok) {
        setShareRewardFeedback({ tone: 'error', kind: 'error', text: rewardsT('errGeneric') });
        return;
      }

      setRewardsData((curr) =>
        curr
          ? {
              ...curr,
              spendable_balance: res.spendableBalance,
              lifetime_earned: res.lifetimeEarned,
              weekly_share: {
                ...curr.weekly_share,
                collected_this_week:
                  res.awarded || res.alreadyCollected || curr.weekly_share.collected_this_week,
                collected_action: res.awarded ? actionType : curr.weekly_share.collected_action,
                eligible: res.eligible,
                ineligible_reason:
                  (res.ineligibleReason as RewardsDashboard['weekly_share']['ineligible_reason']) ??
                  null,
                next_reset_at: res.nextResetAt || curr.weekly_share.next_reset_at,
              },
            }
          : curr,
      );

      if (res.awarded) {
        setShareRewardFeedback({ tone: 'success', kind: 'awarded', text: rewardsT('shareJustAwarded') });
      } else if (res.alreadyCollected) {
        setShareRewardFeedback({
          tone: 'info',
          kind: 'already_collected',
          text: rewardsT('shareAlreadyCollected'),
        });
      } else if (!res.eligible && res.ineligibleReason === 'active_ad_required') {
        setShareRewardFeedback({
          tone: 'info',
          kind: 'ineligible',
          text: rewardsT('shareNeedActiveAdShort'),
        });
      } else if (!res.eligible && res.ineligibleReason === 'profile_private') {
        setShareRewardFeedback({
          tone: 'info',
          kind: 'ineligible',
          text: rewardsT('shareNeedPublicShort'),
        });
      }
    } catch {
      if (reqSeq === rewardsSeqRef.current) {
        setShareRewardFeedback({ tone: 'error', kind: 'error', text: rewardsT('errGeneric') });
      }
    } finally {
      shareClaimInFlightRef.current = false;
      setShareRewardBusy(false);
    }
  }

  function handleShareOutcome(outcome: 'cancelled' | 'failed') {
    if (!rewardsData?.has_profile || rewardsData.account_type === 'business') return;
    setShareRewardFeedback({
      tone: outcome === 'cancelled' ? 'info' : 'error',
      kind: outcome === 'cancelled' ? 'cancelled' : 'error',
      text:
        outcome === 'cancelled'
          ? rewardsT('shareActionCancelled')
          : rewardsT('shareActionFailed'),
    });
  }

  async function copyProfileHandle(username: string) {
    const url = `${window.location.origin}/@${encodeURIComponent(username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setManualShareLink('');
      setHandleCopied(true);
      void claimWeeklyShare('copy_link');
      if (handleCopyTimerRef.current !== null) {
        window.clearTimeout(handleCopyTimerRef.current);
      }
      handleCopyTimerRef.current = window.setTimeout(() => {
        setHandleCopied(false);
      }, 2000);
    } catch {
      setManualShareLink(url);
      handleShareOutcome('failed');
    }
  }

  function handleProfileShareSuccess(actionType: ShareActionType) {
    void claimWeeklyShare(actionType);
  }

  const p =
    state.profile && initial
      ? initial.version > state.profile.version ||
        (initial.version === state.profile.version &&
          initial.contact_version >= state.profile.contact_version &&
          (initial.avatar_media_id !== state.profile.avatar_media_id ||
            initial.pending_avatar_media_id !== state.profile.pending_avatar_media_id ||
            initial.avatar_moderation_status !== state.profile.avatar_moderation_status))
        ? initial
        : state.profile
      : (state.profile ?? initial);
  const isErrorMessage = Boolean(state.message && state.message !== 'saved');
  const sheetOpen =
    sheetTarget !== null &&
    (sheetSessionId === 0 || state.savedSessionId !== sheetSessionId);

  useEffect(() => {
    const target = inlineCancelTarget.current;
    if (!sheetOpen && target) {
      inlineCancelTarget.current = null;
      profileHub.current?.querySelector<HTMLButtonElement>(`[data-inline-edit-target="${target}"]`)?.focus();
    }
  }, [sheetOpen]);

  function openSheet(target: ProfileEditTarget, asDrawer = false) {
    const nextId = activeSessionIdRef.current + 1;
    activeSessionIdRef.current = nextId;
    setSheetSessionId(nextId);
    setVisibilitySheetMode(asDrawer);
    setSheetTarget(target);
  }

  function handleSheetOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      activeSessionIdRef.current += 1;
      if (!visibilitySheetMode) inlineCancelTarget.current = sheetTarget;
      setSheetTarget(null);
      setVisibilitySheetMode(false);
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
    <Button variant="primary" type="submit"
      name="intent"
      value={intent}
      disabled={pending || state.message === 'conflict' || state.message === 'sessionExpired'}
    >
      {t(pending ? 'working' : label)}
    </Button>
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

          <details className="seller-card seller-privacy-guide" aria-labelledby="privacy-guide-heading">
            <summary className="profile-settings-summary-head">
              <span className="detail-panel-icon" aria-hidden>
                <Shield size={18} />
              </span>
              <div className="profile-settings-summary-copy">
                <strong id="privacy-guide-heading">{t('privacyGuideTitle')}</strong>
                <span>{t('privacyGuideSubtitle')}</span>
              </div>
              <span className="profile-settings-summary-chevron" aria-hidden>
                <ChevronDown size={16} />
              </span>
            </summary>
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
          </details>
        </div>
      </>
    );
  }

  const readiness = computeProfileReadiness(p);
  const canEdit = p.account_status === 'active';
  const storefrontIsPublic = p.is_public && canEdit;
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
  const activeListings = ownerListings.filter((ad) => ad.status === 'active');
  const previewListings = activeListings.slice(0, 2);
  const openFeaturedIds = getOpenFeaturedListingIds(featuredDashboard, featured);
  const canFeature = canRedeemFeatured(featuredDashboard, !canEdit);
  const redeemListing = canFeature
    ? activeListings.find((ad) => ad.id === redeemId && !openFeaturedIds.has(ad.id)) ?? null
    : null;

  function restoreFeatureFocus() {
    (featureTrigger.current?.isConnected ? featureTrigger.current : listingsHeading.current)?.focus();
  }

  const hasPersonalRewards =
    p.account_type !== 'business' && Boolean(rewardsData || rewardsSlot);
  const settingsSubtitle =
    readiness.percent < 100
      ? `${t('readinessBadge', { percent: readiness.percent })} · ${t('settingsHint')}`
      : t('settingsHint');

  return (
    <div ref={profileHub} className={`profile-hub-shell ${styles.hub}`}>
      {!sheetOpen && feedbackBanner}

      {!canEdit && (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('notAllowed')}</span>
        </div>
      )}

      <div className={styles.pageHead}>
        <h1 className={styles.title}>{t('title')}</h1>
        {isAdmin && (
          <Button asChild variant="secondary" className={styles.manage}>
            <Link href="/admin">
              <ShieldCheck size={16} aria-hidden />
              <span>{adminQueueLabel}</span>
            </Link>
          </Button>
        )}
      </div>

      <div className="profile-hub">
        <section className="profile-hub-rail" aria-labelledby="profile-identity">
          <AvatarEditButton
            mode="save"
            value={p.avatar_preset ?? ''}
            avatarMediaId={p.avatar_media_id}
            pendingAvatarMediaId={p.pending_avatar_media_id}
            avatarModerationStatus={p.avatar_moderation_status}
            avatarRejectionReason={p.avatar_rejection_reason}
            canUploadCustomAvatar={p.can_upload_custom_avatar}
            displayName={p.display_name}
            size={64}
            version={p.version}
            formAction={action}
            pending={pending}
            savedAt={state.savedAt}
            disabled={!canEdit}
          />

          <div className="profile-hub-identity">
            <div className="profile-hub-name-row">
              <h2 id="profile-identity" className="profile-hub-name">
                <bdi>{p.display_name}</bdi>
              </h2>
              <span className="profile-account-type-pill">
                {t(p.account_type === 'business' ? 'accountTypeShop' : 'accountTypePlayer')}
              </span>
            </div>
            <div className="profile-hub-meta">
              <span className={styles.handle}>
                <bdi dir="ltr">@{p.username}</bdi>
              </span>
              <span className={styles.metaDot} aria-hidden>·</span>
              <span className={styles.visibility} data-public={storefrontIsPublic}>
                {storefrontIsPublic ? <Globe size={13} aria-hidden /> : <Lock size={13} aria-hidden />}
                {t(storefrontIsPublic ? 'rowVisibility' : 'privateSelected')}
              </span>
              <span className={styles.metaDot} aria-hidden>·</span>
              <span className="profile-hub-likes">
                <Heart size={13} aria-hidden />
                <span>{likesText}</span>
              </span>
            </div>
          </div>

          <div className="profile-hub-rail-actions">
            {storefrontIsPublic ? (
              <>
                <Button asChild variant="secondary" className={`profile-hub-rail-btn ${styles.heroBuyerBtn}`}>
                  <Link href={`/@${p.username}`} prefetch={false}>
                    <Eye size={15} aria-hidden />
                    <span>{t('viewAsBuyer')}</span>
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className={`profile-hub-handle-copy ${styles.heroCopyBtn}${handleCopied ? ' is-copied' : ''}`}
                  aria-label={handleCopied ? publicText('copiedShort') : `${publicText('copy')}: @${p.username}`}
                  onClick={() => copyProfileHandle(p.username)}
                >
                  {handleCopied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
                  <span aria-live="polite">
                    {handleCopied ? publicText('copiedShort') : publicText('copy')}
                  </span>
                </Button>
                <ShareProfile
                  username={p.username}
                  publicId={p.public_id}
                  variant="icon"
                  onShareSuccess={handleProfileShareSuccess}
                  onShareOutcome={handleShareOutcome}
                />
                {manualShareLink && (
                  <label className={styles.manualCopy}>
                    {publicText('copyManually')}
                    <input readOnly dir="ltr" value={manualShareLink} onFocus={(event) => event.currentTarget.select()} />
                  </label>
                )}
              </>
            ) : (
              <>
                <Button
                  variant="secondary"
                  type="button"
                  className={`profile-hub-rail-btn ${styles.heroBuyerBtn}`}
                  aria-expanded={buyerPreviewOpen}
                  onClick={() => setBuyerPreviewOpen((prev) => !prev)}
                >
                  <Eye size={15} aria-hidden />
                  <span>{t('viewAsBuyer')}</span>
                </Button>
                {canEdit && (
                  <Button
                    variant="secondary"
                    type="button"
                    className={`profile-hub-rail-btn ${styles.heroPublicBtn}`}
                    onClick={() => openSheet('visibility', true)}
                  >
                    <Globe size={15} aria-hidden />
                    <span>{t('enablePublicAction')}</span>
                  </Button>
                )}
              </>
            )}
          </div>
        </section>

        {!storefrontIsPublic && buyerPreviewOpen && (
          <section className="seller-card profile-buyer-private-preview" aria-live="polite">
            <div className="detail-panel-head">
              <span className="detail-panel-icon" aria-hidden>
                <Lock size={18} />
              </span>
              <div>
                <h3>{t('viewAsBuyerPrivateTitle')}</h3>
                <p className="detail-panel-subtitle">{t('viewAsBuyerPrivateBody')}</p>
              </div>
            </div>
            {canEdit && (
              <Button
                type="button"
                variant="primary"
                className="seller-compact-btn"
                onClick={() => openSheet('visibility', true)}
              >
                <Globe size={15} aria-hidden />
                <span>{t('enablePublicAction')}</span>
              </Button>
            )}
          </section>
        )}

        <div className={`${styles.workspace}${hasPersonalRewards ? ` ${styles.hasRewards}` : ''}`}>
          {hasPersonalRewards && (
            <div className={styles.rewardsArea}>
              {rewardsData ? (
                <ProfileRewardsCard
                  initial={rewardsData}
                  data={rewardsData}
                  busy={shareRewardBusy}
                  feedback={shareRewardFeedback}
                  onClaimShare={claimWeeklyShare}
                  onShareOutcome={handleShareOutcome}
                />
              ) : (
                rewardsSlot
              )}
            </div>
          )}

          <div className={styles.primary}>
            <section className="profile-inline-ads-section" aria-labelledby="profile-listings-heading">
              <div className="profile-inline-ads-head">
                <h2 id="profile-listings-heading" ref={listingsHeading} tabIndex={-1}>
                  {t('activeAdsHeading')}
                  {activeListings.length > 0 && (
                    <span className={styles.count}>{formatAmount(activeListings.length, locale)}</span>
                  )}
                </h2>
                <Button asChild variant="outline" className={styles.manage}>
                  <Link href="/account/listings">{listingsLabel ?? t('manageAllAds')}</Link>
                </Button>
              </div>

              <div role="status" aria-live="polite" className={featuredFeedback ? 'seller-feedback-banner is-success' : 'sr-only'}>
                {featuredFeedback && featuredText('redeemSuccess')}
              </div>
              {ownerListingsUnavailable ? (
                <p role="status" className="profile-inline-ads-empty">{t('activeListingsUnavailable')}</p>
              ) : previewListings.length > 0 ? (
                <div className="profile-dubizzle-ads-rail">
                  {previewListings.map((ad) => {
                    const adTitle = ad.title || marketText(ad.category);
                    const adPrice =
                      ad.offerType === 'swap'
                        ? editorText('swap')
                        : ad.priceEgp !== null
                          ? marketText('price', { amount: formatAmount(ad.priceEgp, locale) })
                          : editorText('dashboardPriceUnset');
                    const activeBoost = openFeaturedIds.has(ad.id);
                    const boostSummary = featured[ad.id];
                    const campaign = featuredDashboard?.campaigns.find(({ listing_id }) => listing_id === ad.id);
                    const boostLabel = boostSummary && boostSummary.tone !== 'muted'
                      ? boostSummary.statusLabel
                      : featuredText(campaign?.state === 'running' ? 'statusRunning' : 'metricPaused');
                    return (
                      <article key={ad.id} className="profile-dubizzle-ad-card">
                        <div className="profile-dubizzle-ad-visual">
                          <div className={styles.adPhotoOverlay} aria-hidden="true">
                            <span className={styles.adPhotoPill}>
                              {marketText(ad.category)}
                              {ad.condition ? ` · ${editorText(ad.condition)}` : ''}
                            </span>
                          </div>
                          {ad.mediaIds.length > 0 ? (
                            <ListingCardPhoto
                              listingId={ad.id}
                              mediaIds={ad.mediaIds}
                              alt={adTitle}
                              href={`/account/listings/${ad.id}`}
                            />
                          ) : (
                            <Link
                              href={`/account/listings/${ad.id}`}
                              prefetch={false}
                              className="profile-inline-ad-placeholder"
                              aria-label={adTitle}
                            >
                              <LayoutGrid size={28} aria-hidden />
                            </Link>
                          )}
                        </div>
                        <div className="profile-dubizzle-ad-body">
                          <span className="profile-dubizzle-ad-price">{adPrice}</span>
                          <h3 className="profile-dubizzle-ad-title">
                            <Link href={`/account/listings/${ad.id}`} prefetch={false}>
                              <bdi>{adTitle}</bdi>
                            </Link>
                          </h3>
                          <span className="profile-dubizzle-ad-cat">
                            {marketText(ad.category)}
                            {ad.condition ? ` · ${editorText(ad.condition)}` : ''}
                          </span>
                        </div>
                        <div className={styles.adActions}>
                          {canFeature && !activeBoost && (
                            <FeatureAdButton listingId={ad.id}
                              className={styles.adAction}
                              onClick={(event) => {
                                featureTrigger.current = event.currentTarget;
                                setFeaturedFeedback(false);
                                setRedeemId(ad.id);
                              }}
                            />
                          )}
                          {activeBoost && (
                            <span data-profile-featured-status={ad.id} className={styles.adStatus}>
                              {boostLabel}
                            </span>
                          )}
                          <Button asChild variant="outline" className={styles.adAction}>
                            <Link href={`/account/listings/${ad.id}`} prefetch={false}>
                              <Pencil size={15} aria-hidden />
                              <span>{t('editAction')}</span>
                            </Link>
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="profile-inline-ads-empty">
                  <p>{t('noActiveListings')}</p>
                </div>
              )}
            </section>

            <details className="profile-settings-summary">
              <summary className="profile-settings-summary-head">
                <span className={styles.settingsIcon} aria-hidden><Pencil size={17} /></span>
                <div className="profile-settings-summary-copy">
                  <strong>{t('settingsSummaryTitle')}</strong>
                  <span>{settingsSubtitle}</span>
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t('editAction')} ${t('display_name')}`}
                        title={t('editAction')}
                        data-inline-edit-target="display_name"
                        onClick={() => openSheet('display_name')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </Button>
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t('editAction')} ${t('rowLocation')}`}
                        title={t('editAction')}
                        data-inline-edit-target="location"
                        onClick={() => openSheet('location')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </Button>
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t(p.favorite_racket ? 'editAction' : 'addAction')} ${t('favorite_racket')}`}
                        title={t(p.favorite_racket ? 'editAction' : 'addAction')}
                        data-inline-edit-target="favorite_racket"
                        onClick={() => openSheet('favorite_racket')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </Button>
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="profile-hub-row-pen-btn"
                        disabled={!canEdit}
                        aria-label={`${t(p.bio ? 'editAction' : 'addAction')} ${t('bio')}`}
                        title={t(p.bio ? 'editAction' : 'addAction')}
                        data-inline-edit-target="bio"
                        onClick={() => openSheet('bio')}
                      >
                        <Pencil size={13} strokeWidth={2.25} aria-hidden />
                      </Button>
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
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="profile-hub-row-pen-btn"
                          disabled={!canEdit}
                          aria-label={`${t('editAction')} ${t('rowVisibility')}`}
                          title={t('editAction')}
                          data-inline-edit-target="visibility"
                          onClick={() => openSheet('visibility')}
                        >
                          <Pencil size={13} strokeWidth={2.25} aria-hidden />
                        </Button>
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
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="profile-hub-row-pen-btn"
                          disabled={!canEdit}
                          aria-label={`${t(p.whatsapp_e164 ? 'editAction' : 'addAction')} ${t('contactTitle')}`}
                          title={t(p.whatsapp_e164 ? 'editAction' : 'addAction')}
                          data-inline-edit-target="whatsapp"
                          onClick={() => openSheet('whatsapp')}
                        >
                          <Pencil size={13} strokeWidth={2.25} aria-hidden />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </section>
            </details>
          </div>

          <aside className={styles.side} aria-label={t('tabPrivacy')}>
            <h2 className={styles.accountHeading}>{t('tabPrivacy')}</h2>
            <div className={styles.accountCard}>
              <Link href="/privacy" className={styles.accountLinkRow}>
                <span className={styles.accountRowIcon} aria-hidden>
                  <Shield size={16} />
                </span>
                <span className={styles.accountRowCopy}>
                  <span className={styles.accountRowTitle}>{t('privacyGuideTitle')}</span>
                  <span className={styles.accountRowHint}>{t('privacyGuideSubtitle')}</span>
                </span>
                <ChevronRight size={16} className={styles.rowArrow} aria-hidden />
              </Link>

              {signOutAction && (
                <form action={signOutAction} className={styles.signoutForm}>
                  <button type="submit" className={styles.signoutRow}>
                    <span className={styles.accountRowIcon} aria-hidden>
                      <LogOut size={16} />
                    </span>
                    <span className={styles.accountRowTitle}>{t('signout')}</span>
                    <ChevronRight size={16} className={styles.rowArrow} aria-hidden />
                  </button>
                </form>
              )}

              {deletionSlot && <div className={styles.deletionRow}>{deletionSlot}</div>}
            </div>
          </aside>
        </div>
      </div>

      {featuredDashboard && redeemListing && (
        <RedeemFeaturedSheet
          key={redeemListing.id}
          listing={redeemListing}
          dashboard={featuredDashboard}
          supportHref={featuredSupportHref}
          onClose={() => setRedeemId(null)}
          restoreFocus={restoreFeatureFocus}
          onSuccess={() => setFeaturedFeedback(true)}
        />
      )}

      <ProfileEditSheet
        open={sheetOpen && visibilitySheetMode}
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
