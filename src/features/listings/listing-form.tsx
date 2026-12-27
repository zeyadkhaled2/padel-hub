'use client';
import { Button } from '@/components/ui/button';
import { MediaImage } from '@/components/ui/media-image';

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ExternalLink,
  MapPin,
  Pencil,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { PhotoForm } from '@/features/photos/photo-form';
import type { Profile } from '@/features/profile/types';
import { Link, useRouter } from '@/i18n/navigation';
import {
  EGYPT_GOVERNORATES,
  EQUIPMENT_CATEGORIES,
  LISTING_CONDITIONS,
  LISTING_PRICE_BOUNDS,
  LISTING_TEXT_LIMITS,
  MAX_LISTING_PHOTOS,
  MIN_LISTING_PHOTOS,
  RACKET_SHAPES,
  RACKET_WEIGHT_BOUNDS,
  RACKET_YEAR_BOUNDS,
  SHOE_SIZE_BOUNDS,
  canMarkListingSold,
  canMarkListingTraded,
  formatBrandLabel,
  getCategoryConfig,
  getZonesForGovernorate,
  isBrandSupportedForCategory,
  type GovernorateSlug,
  isListingArchivable,
  isListingDeletable,
  isListingEditable,
  isListingRelistable,
  isListingWithdrawable,
  meetsListingPhotoRules,
  type BrandSlug,
  type EquipmentCategory,
  type ListingTextFieldKey,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { readFormStrings } from '@/lib/validation/shared';
import { newDraftRecoveryKey, parseNewDraftRecovery, recoverableListingValues, type DraftCreationAttempt } from './new-draft';
import { autosaveListingDraft, enableSellerVisibilityFromEditor, saveListing, startListingDraft } from './actions';
import styles from './submission-confirmation.module.css';
import type {
  Listing,
  ListingDraftPatch,
  ListingFormFieldKey,
  ListingReadinessItem,
  ListingRejectionDecision,
  ListingState,
} from './types';
import { buildListingDraftPatch, computeAutoTitle, getListingSubmissionReadiness, parseCreateListingCategory } from './validation';

const QUICK_SHOE_SIZES = ['38', '39', '40', '41', '42', '42.5', '43', '44', '45'] as const;

const READINESS_ORDER: readonly ListingReadinessItem['key'][] = [
  'photos',
  'basics',
  'condition',
  'offer',
  'account',
];

type EditorProfileSummary = Pick<
  Profile,
  | 'is_public'
  | 'public_contact_consent'
  | 'whatsapp_e164'
  | 'account_status'
  | 'governorate_slug'
  | 'district_text'
  | 'listing_limit'
>;

function readListingFieldValue(
  listing: Listing,
  key: ListingFormFieldKey,
  profile: EditorProfileSummary | null,
): string {
  switch (key) {
    case 'category':
      return listing.category;
    case 'title':
      return listing.title ?? '';
    case 'brand_slug':
      return listing.brand_slug ?? '';
    case 'brand_custom':
      return listing.brand_custom ?? '';
    case 'model':
      return listing.model ?? '';
    case 'description':
      return listing.description ?? '';
    case 'governorate_slug':
      return listing.governorate_slug ?? profile?.governorate_slug ?? '';
    case 'zone_slug':
      return listing.zone_slug ?? '';
    case 'district_text':
      if (listing.governorate_slug === null && listing.district_text === null) {
        return profile?.district_text ?? '';
      }
      return listing.district_text ?? '';
    case 'condition':
      return listing.condition ?? '';
    case 'condition_disclosure':
      if (listing.category === 'rackets' && listing.racket_damage_repair_disclosure) {
        return listing.condition_disclosure
          ? `${listing.condition_disclosure}\n${listing.racket_damage_repair_disclosure}`
          : listing.racket_damage_repair_disclosure;
      }
      return listing.condition_disclosure ?? '';
    case 'offer_type':
      return listing.offer_type ?? getCategoryConfig(listing.category).defaultOfferType;
    case 'swap_preference':
      return listing.swap_preference ?? '';
    case 'racket_damage_repair_disclosure':
      return listing.racket_damage_repair_disclosure ?? '';
    case 'balls_quantity_packaging':
      return listing.balls_quantity_packaging ?? '';
    case 'balls_availability_note':
      return listing.balls_availability_note ?? '';
    case 'price_egp':
      return listing.price_egp === null ? '' : String(listing.price_egp);
    case 'shoe_size_eu':
      return listing.shoe_size_eu === null ? '' : String(listing.shoe_size_eu);
    case 'racket_year':
      return listing.racket_year === null ? '' : String(listing.racket_year);
    case 'racket_weight_grams':
      return listing.racket_weight_grams === null ? '' : String(listing.racket_weight_grams);
    case 'racket_shape':
      return listing.racket_shape ?? '';
  }
}

const SUCCESS_MESSAGES = new Set([
  'saved',
  'submitted',
  'withdrawn',
  'deleted',
  'reopened',
  'statusUpdated',
]);

function scrollAndFocus(targetId: string, focusId?: string, focusSelector?: string) {
  const behavior: ScrollBehavior =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
  const targetEl = document.getElementById(targetId);
  targetEl?.scrollIntoView({ behavior, block: 'center' });
  if (focusId) {
    requestAnimationFrame(() => {
      document.getElementById(focusId)?.focus({ preventScroll: true });
    });
  } else if (focusSelector && targetEl) {
    requestAnimationFrame(() => {
      targetEl.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true });
    });
  }
}

function SubmissionConfirmation({ live }: { live: boolean }) {
  const t = useTranslations('listingEditor');
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Focus the confirmation when the editor (including its focused submit button) unmounts.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className={styles.confirmation} aria-labelledby="submission-confirmation-title">
      <span className={styles.icon} aria-hidden="true">
        <span className={styles.ballShadow} />
        <svg
          width="28"
          height="28"
          viewBox="0 0 32 32"
          fill="none"
          className={styles.ballBounce}
        >
          <circle cx="16" cy="15" r="11" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2" />
          <path d="M9.5 9.8c2.6 2.6 2.6 7.8 0 10.4M22.5 9.8c-2.6 2.6-2.6 7.8 0 10.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M12.2 15.3l2.6 2.6 5.2-5.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <h1
        id="submission-confirmation-title"
        ref={headingRef}
        tabIndex={-1}
        aria-describedby="submission-confirmation-description"
      >
        {t(live ? 'postLiveTitle' : 'postSubmitTitle')}
      </h1>
      <p id="submission-confirmation-description">{t(live ? 'postLiveBody' : 'postSubmitBody')}</p>
      <Button asChild variant="primary">
        <Link href="/account/listings" prefetch={false}>
          {t('myListings')}
        </Link>
      </Button>
    </section>
  );
}

export function ListingForm({
  initial,
  draftOwner,
  profile,
  readOnly = false,
  activePendingCount = 0,
  decision = null,
  decisionError = false,
}: {
  initial: Listing;
  draftOwner?: string;
  profile: EditorProfileSummary | null;
  readOnly?: boolean;
  activePendingCount?: number;
  decision?: ListingRejectionDecision | null;
  decisionError?: boolean;
}) {
  const t = useTranslations('listingEditor');
  const account = useTranslations('account');
  const market = useTranslations('market');
  const photos = useTranslations('photos');
  const admin = useTranslations('admin');
  const locale = useLocale();
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<
    'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'
  >('idle');
  const [startedListing, setStartedListing] = useState<Listing | null>(null);
  const startingPromise = useRef<ReturnType<typeof startListingDraft> | null>(null);
  const startedRef = useRef<Listing | null>(null);
  const recoveryKey = draftOwner ? newDraftRecoveryKey(draftOwner, initial.id || initial.category) : null;
  const recoveryStorageKey = useRef(recoveryKey);
  const trackingRecovery = useRef(!initial.id);
  const [recoveredValues, setRecoveredValues] = useState<Record<string, string> | null>(null);
  const [restoredForm, setRestoredForm] = useState(false);
  const [creationUncertain, setCreationUncertain] = useState(false);
  const [canRecoverCreation, setCanRecoverCreation] = useState(false);
  const uncertainRef = useRef(false);
  const creationAttempt = useRef<DraftCreationAttempt | null>(null);
  const protectedDraftId = useRef<string | null>(null);
  const [advancedDraftId, setAdvancedDraftId] = useState<string | null>(null);
  const autosaveSeqRef = useRef(0);
  function clearDraftRecovery() {
    const key = recoveryStorageKey.current;
    if (!key) return;
    try { window.sessionStorage.removeItem(key); } catch { /* Already saved on the server. */ }
    trackingRecovery.current = !startedRef.current && !initial.id;
    if (startedRef.current && window.location.pathname === `/${locale}/account/listings/new`) {
      window.history.replaceState(null, '', `/${locale}/account/listings/${startedRef.current.id}`);
    }
  }


  const manualSaveSeq = useRef(0);
  const [state, action, busy] = useActionState(async (previous: ListingState, form: FormData) => {
    const seq = manualSaveSeq.current;
    const result = await saveListing(previous, form);
    if (result.message && SUCCESS_MESSAGES.has(result.message)) {
      if (seq === autosaveSeqRef.current) {
        clearDraftRecovery();
        setRecoveredValues(null);
        setDirty(false);
        setAutosaveStatus('saved');
      }
      setCategoryOpen(false);
    } else if (isListingEditable(previous.listing.status)) {
      setAutosaveStatus(result.message === 'conflict' ? 'conflict' : 'error');
    }
    return result;
  }, { listing: initial });
  const listing = state.listing.id ? state.listing : startedListing ?? state.listing;

  const formRef = useRef<HTMLFormElement>(null);
  const categoryTriggerRef = useRef<HTMLButtonElement>(null);
  const [inlineProfile, setInlineProfile] = useState<Profile | null>(null);
  const effectiveProfile = inlineProfile ?? profile;

  const [photoSync, setPhotoSync] = useState<{ version: number; media_ids: string[] } | null>(null);
  const [autosaveListing, setAutosaveListing] = useState<Listing | null>(null);

  const [clearPhotoBannerToken, setClearPhotoBannerToken] = useState(0);

  const effectiveListing =
    autosaveListing && autosaveListing.version > listing.version ? autosaveListing : listing;
  const effectiveVersion = Math.max(
    effectiveListing.version,
    photoSync && photoSync.version > listing.version ? photoSync.version : 0,
  );
  const effectiveMediaIds =
    photoSync && photoSync.version > listing.version ? photoSync.media_ids : effectiveListing.media_ids;

  const effectiveVersionRef = useRef(effectiveVersion);
  useEffect(() => {
    effectiveVersionRef.current = effectiveVersion;
  }, [effectiveVersion]);

  const autosaveTimerRef = useRef<number | null>(null);
  const autosaveInFlightRef = useRef(false);
  const autosaveQueuedRef = useRef(false);
  const savedSeqRef = useRef(0);
  const autosavePromiseRef = useRef<Promise<void> | null>(null);


  const [livePatch, setLivePatch] = useState<ListingDraftPatch | null>(null);
  const [invalidDetails, setInvalidDetails] = useState(false);

  // Interactive conditional field overrides preserve uncontrolled FormData values across toggles.
  const [categoryOverride, setCategoryOverride] = useState<EquipmentCategory | null>(null);

  const [brandOverride, setBrandOverride] = useState<string | null>(null);
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [conditionOverride, setConditionOverride] = useState<string | null>(null);
  const [offerOverride, setOfferOverride] = useState<string | null>(null);
  const [govOverride, setGovOverride] = useState<string | null>(null);
  const [zoneOverride, setZoneOverride] = useState<string | null>(null);
  const [districtOverride, setDistrictOverride] = useState<string | null>(null);
  const [editingLocation, setEditingLocation] = useState(false);
  const [shoeSizeQuick, setShoeSizeQuick] = useState<string | null>(null);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [incompleteSubmitNotice, setIncompleteSubmitNotice] = useState(false);

  // Inline storefront & WhatsApp consent state for first-time private sellers
  const [whatsappInput, setWhatsappInput] = useState(() => effectiveProfile?.whatsapp_e164 ?? '');
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentFeedback, setConsentFeedback] = useState<'saved' | 'error' | null>(null);
  const [isEnablingConsent, startConsentTransition] = useTransition();
  const [activeStep, setActiveStep] = useState<1 | 2>(1);
  const editable = !readOnly && isListingEditable(listing.status);

  useEffect(() => {
    if (!recoveryKey) return;
    try {
      const saved = parseNewDraftRecovery(window.sessionStorage.getItem(recoveryKey));
      if (!saved) return;
      trackingRecovery.current = true;
      const restoredCategory = parseCreateListingCategory(saved.values.category ?? null);
      uncertainRef.current = saved.outgoing;
      creationAttempt.current = saved.attempt ?? null;
      // Defer render side effects until after rehydration; no auto-save replay on mount.
      const id = window.requestAnimationFrame(() => {
        if (restoredCategory) setCategoryOverride(restoredCategory);
        setRecoveredValues(saved.values);
        setRestoredForm(true);
        setCreationUncertain(saved.outgoing);
        setCanRecoverCreation(Boolean(saved.attempt));
        setDirty(Object.keys(saved.values).length > 0);
        setAutosaveStatus(saved.outgoing ? 'conflict' : 'dirty');
      });
      return () => window.cancelAnimationFrame(id);
    } catch { /* Browser storage is unavailable. */ }
  }, [recoveryKey]);

  function storeDraftRecovery(form: FormData, outgoing: boolean) {
    const key = recoveryStorageKey.current;
    if (!key) return;
    window.sessionStorage.setItem(key, JSON.stringify({
      outgoing, values: recoverableListingValues(form.entries()),
      ...(outgoing && creationAttempt.current ? { attempt: creationAttempt.current } : {}),
    }));
  }

  async function ensureDraft(form: FormData, mode: 'details' | 'photo') {
    if (startedRef.current) return { ok: true as const, listing: startedRef.current };
    if (listing.id) return { ok: true as const, listing };
    if (!draftOwner) return { ok: false as const, reason: 'session' as const };
    // Old pre-key snapshots cannot prove which earlier draft was created. Leave them fenced.
    if (protectedDraftId.current || (uncertainRef.current && !creationAttempt.current)) {
      return { ok: false as const, reason: 'conflict' as const };
    }
    // Autosave and first photo share one in-flight creation in this editor.
    // A completed no-op field check never suppresses an explicitly requested upload.
    if (startingPromise.current) {
      const current = await startingPromise.current;
      if (current.ok && !current.listing && mode === 'photo') return ensureDraft(form, mode);
      return current;
    }
    const category = parseCreateListingCategory(form.get('category'));
    if (!category) return { ok: false as const, reason: 'invalid' as const };
    const replaying = uncertainRef.current;
    try {
      creationAttempt.current ??= { id: window.crypto.randomUUID(), category };
      storeDraftRecovery(form, true);
    } catch {
      // Don't dispatch an irreversible create if the browser cannot record its attempt.
      return { ok: false as const, reason: 'unavailable' as const };
    }
    const dispatchedSeq = autosaveSeqRef.current;
    const pending = startListingDraft(draftOwner, mode, form, creationAttempt.current, replaying).then(result => {
      if (result.ok && result.listing) {
        // Do not adopt the newer write version or transplant stale recovered values.
        // The current editor keeps its text; opening the exact saved draft is explicit.
        if (replaying && result.listing.version > 1) {
          protectedDraftId.current = result.listing.id;
          setAdvancedDraftId(result.listing.id);
          return { ok: false as const, reason: 'conflict' as const };
        }
        creationAttempt.current = null;
        uncertainRef.current = false;
        setCreationUncertain(false);
        setCanRecoverCreation(false);
        startedRef.current = result.listing;
        effectiveVersionRef.current = result.listing.version;
        setStartedListing(result.listing);
        // Move the snapshot to the exact confirmed UUID before adopting its URL.
        // An existing owner editor can then restore the fields even if the first save fails.
        const previousKey = recoveryStorageKey.current;
        const nextKey = newDraftRecoveryKey(draftOwner, result.listing.id);
        recoveryStorageKey.current = nextKey;
        let exactRecoverySaved = false;
        try {
          storeDraftRecovery(formRef.current ? new FormData(formRef.current) : form, false);
          exactRecoverySaved = true;
          if (previousKey) window.sessionStorage.removeItem(previousKey);
        } catch {
          if (!exactRecoverySaved) recoveryStorageKey.current = previousKey;
        }
        // Adopting the real URL does not unmount uncontrolled fields or upload state.
        if (exactRecoverySaved && window.location.pathname === `/${locale}/account/listings/new`) {
          window.history.replaceState(null, '', `/${locale}/account/listings/${result.listing.id}`);
        }
      } else if (!result.ok && (result.ambiguous || replaying)) {
        uncertainRef.current = true;
        setCreationUncertain(true);
        setCanRecoverCreation(Boolean(creationAttempt.current));
      } else {
        creationAttempt.current = null;
        uncertainRef.current = false;
        setCreationUncertain(false);
        setCanRecoverCreation(false);
        // A definitive no-op resolves only this request, not any edits made while it was pending.
        if (result.ok && dispatchedSeq === autosaveSeqRef.current) clearDraftRecovery();
        else storeDraftRecovery(formRef.current ? new FormData(formRef.current) : form, false);
      }
      return result;
    }).catch(() => {
      uncertainRef.current = true;
      setCreationUncertain(true);
      setCanRecoverCreation(Boolean(creationAttempt.current));
      return { ok: false as const, reason: 'conflict' as const };
    }).finally(() => {
      if (startingPromise.current === pending) startingPromise.current = null;
    });
    startingPromise.current = pending;
    return pending;
  }

  async function runAutosave(): Promise<void> {
    if (!editable || busy || !formRef.current) return;
    if (autosaveInFlightRef.current) {
      autosaveQueuedRef.current = true;
      if (autosavePromiseRef.current) {
        await autosavePromiseRef.current;
      }
      return;
    }

    const execute = async () => {
      const seq = autosaveSeqRef.current;
      autosaveInFlightRef.current = true;
      autosaveQueuedRef.current = false;
      setAutosaveStatus('saving');

      try {
        const fd = new FormData(formRef.current!);
        fd.set('intent', 'save');
        fd.set('locale', locale);
        const identity = await ensureDraft(fd, 'details');
        if (!identity.ok) {
          setAutosaveStatus(identity.reason === 'conflict' ? 'conflict' : 'error');
          return;
        }
        if (!identity.listing) {
          savedSeqRef.current = seq;
          if (seq === autosaveSeqRef.current) {
            setAutosaveStatus('idle');
            setDirty(false);
          } else autosaveQueuedRef.current = true;
          return;
        }
        fd.set('id', identity.listing.id);
        fd.set('version', String(effectiveVersionRef.current));
        const res = await autosaveListingDraft(fd);
        if (res.ok) {
          savedSeqRef.current = seq;
          effectiveVersionRef.current = Math.max(effectiveVersionRef.current, res.listing.version);
          setAutosaveListing(res.listing);
          if (seq === autosaveSeqRef.current) {
            clearDraftRecovery();
            setRecoveredValues(null);
            setAutosaveStatus('saved');
            setDirty(false);
          } else {
            autosaveQueuedRef.current = true;
          }
        } else {
          setAutosaveStatus(res.reason === 'conflict' ? 'conflict' : 'error');
        }
      } catch {
        setAutosaveStatus('error');
      } finally {
        autosaveInFlightRef.current = false;
        autosavePromiseRef.current = null;
        if (autosaveQueuedRef.current) {
          autosaveQueuedRef.current = false;
          await runAutosave();
        }
      }
    };

    const p = execute();
    autosavePromiseRef.current = p;
    await p;
  }

  async function flushAutosave(): Promise<boolean> {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (autosaveInFlightRef.current && autosavePromiseRef.current) {
      await autosavePromiseRef.current;
    }
    if (savedSeqRef.current !== autosaveSeqRef.current) {
      await runAutosave();
    }
    return savedSeqRef.current === autosaveSeqRef.current;
  }

  function scheduleAutosave() {
    if (!editable || formLocked) return;
    autosaveSeqRef.current += 1;
    setAutosaveStatus('dirty');
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void runAutosave();
    }, 900);
    // Capture after the event/conditional input redraw, before the debounce.
    if (recoveryKey && trackingRecovery.current) {
      window.requestAnimationFrame(() => {
        if (!formRef.current || !trackingRecovery.current) return;
        const outgoing = Boolean(!startedRef.current && !initial.id && (startingPromise.current || uncertainRef.current));
        try { storeDraftRecovery(new FormData(formRef.current), outgoing); } catch { /* save reports failure */ }
      });
    }
  }

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!editable) return;
    const hasUnsaved =
      dirty || autosaveStatus === 'dirty' || autosaveStatus === 'saving' || autosaveStatus === 'error';
    if (!hasUnsaved) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const guardLink = (event: MouseEvent) => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || link.target || link.hasAttribute('download') || link.matches('.editor-utility-row .detail-back-link')) return;
      if (link.origin !== location.origin || (link.pathname === location.pathname && link.search === location.search)) return;
      if (!window.confirm(t('leaveUnsaved'))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', guardLink, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', guardLink, true);
    };
  }, [editable, dirty, autosaveStatus, t]);

  const [focusTarget, setFocusTarget] = useState<{ field: ListingFormFieldKey } | null>(null);
  const focusEditorField = useCallback((firstKey: ListingFormFieldKey) => {
    const stage2Keys = new Set<ListingFormFieldKey>([
      'offer_type',
      'price_egp',
      'swap_preference',
      'governorate_slug',
      'zone_slug',
      'district_text',
    ]);
    const targetStage = stage2Keys.has(firstKey) ? 2 : 1;
    const raf = requestAnimationFrame(() => {
      setActiveStep(targetStage);
      if (firstKey === 'title') setEditingTitle(true);
      if (
        firstKey === 'governorate_slug' ||
        firstKey === 'zone_slug' ||
        firstKey === 'district_text'
      ) {
        setEditingLocation(true);
      }
      if (
        firstKey === 'description' ||
        firstKey === 'racket_year' ||
        firstKey === 'racket_weight_grams' ||
        firstKey === 'racket_shape'
      ) {
        setSpecsOpen(true);
      }
      setFocusTarget({ field: firstKey });
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!focusTarget) return;
    const firstKey = focusTarget.field;
    const raf = requestAnimationFrame(() => {
      if (firstKey === 'condition') {
        scrollAndFocus('editor-field-condition', undefined, 'input[name="condition"]');
      } else if (firstKey === 'offer_type') {
        scrollAndFocus('editor-field-offer', undefined, 'input[name="offer_type"]');
      } else {
        const el = document.getElementById(`listing-field-${firstKey}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [focusTarget]);

  useEffect(() => {
    if (!state.fieldErrors) return;
    const keys = Object.keys(state.fieldErrors) as ListingFormFieldKey[];
    if (keys.length === 0) return;
    return focusEditorField(keys[0]);
  }, [state.fieldErrors, focusEditorField]);

  const listingLimit = effectiveProfile?.listing_limit ?? 5;
  const atListingLimit =
    editable && effectiveProfile !== null && activePendingCount >= listingLimit;
  const formLocked = readOnly || busy || state.message === 'conflict';
  const value = (key: ListingFormFieldKey) =>
    state.values?.[key] ?? recoveredValues?.[key] ?? readListingFieldValue(effectiveListing, key, effectiveProfile);

  const [lastAutoTitle, setLastAutoTitle] = useState<string | null>(() => {
    const initialTitle = readListingFieldValue(initial, 'title', profile).trim();
    const initialAuto = computeAutoTitle(
      initial.category,
      readListingFieldValue(initial, 'brand_slug', profile),
      readListingFieldValue(initial, 'brand_custom', profile),
      readListingFieldValue(initial, 'model', profile),
      readListingFieldValue(initial, 'shoe_size_eu', profile),
    );
    return initialTitle === '' || initialTitle === initialAuto ? initialTitle : null;
  });

  const currentCategory: EquipmentCategory =
    listing.status === 'draft'
      ? (categoryOverride ??
        ((state.values?.category as EquipmentCategory | undefined) || listing.category))
      : listing.category;
  const categoryConfig = getCategoryConfig(currentCategory);

  const currentBrand = brandOverride ?? value('brand_slug');
  const liveTitle = titleOverride ?? value('title');
  const displayTitle = liveTitle.trim();
  const currentCondition = conditionOverride ?? value('condition');
  const currentOffer = categoryConfig.supportsSwap
    ? (offerOverride ?? value('offer_type'))
    : 'sale';
  const currentGov = govOverride ?? value('governorate_slug');
  const availableZones = getZonesForGovernorate((currentGov || null) as GovernorateSlug | null);
  const rawCurrentZone = zoneOverride ?? value('zone_slug');
  const currentZone = availableZones.includes(rawCurrentZone as (typeof availableZones)[number])
    ? rawCurrentZone
    : '';
  const currentDistrict = districtOverride ?? value('district_text');
  const currentShoeSize = shoeSizeQuick ?? value('shoe_size_eu');

  const showCustomBrand = currentBrand === 'other' || value('brand_custom').trim().length > 0;
  const showConditionDisclosure = currentCondition === 'used';
  const showPriceField = !categoryConfig.supportsSwap || currentOffer !== 'swap';
  const showSwapField =
    categoryConfig.supportsSwap &&
    (currentOffer === 'swap' || currentOffer === 'both' || value('swap_preference').trim().length > 0);
  const hasRacketSpecsOpen = Boolean(
    value('racket_year').trim() ||
      value('racket_weight_grams').trim() ||
      value('racket_shape').trim() ||
      state.fieldErrors?.racket_year ||
      state.fieldErrors?.racket_weight_grams ||
      state.fieldErrors?.racket_shape,
  );

  const listingForReadiness = {
    ...listing,
    ...(livePatch ?? {}),
    category: livePatch?.category ?? currentCategory,
    governorate_slug:
      (livePatch ? livePatch.governorate_slug : listing.governorate_slug) ??
      effectiveProfile?.governorate_slug ??
      null,
    media_ids: effectiveMediaIds,
  };
  const readiness = getListingSubmissionReadiness(listingForReadiness, effectiveProfile);
  const isDraftWizard = listing.status === 'draft';
  const detailsComplete = readiness.readyForOffer && !invalidDetails;
  const canContinue = !formLocked && (!isDraftWizard || detailsComplete);

  function continueToOffer() {
    if (!canContinue) return;
    setActiveStep(2);
    requestAnimationFrame(() =>
      document.getElementById('editor-section-pricing')?.scrollIntoView({ block: 'start' }),
    );
  }
  const orderedReadiness = READINESS_ORDER.map(
    (key) => readiness.items.find((item) => item.key === key) ?? { key, done: false },
  );
  const doneCount = orderedReadiness.filter((item) => item.done).length;
  const missingItems = orderedReadiness.filter((item) => !item.done);
  const accountDone = Boolean(readiness.items.find((item) => item.key === 'account')?.done);

  const isSuccess = Boolean(state.message && SUCCESS_MESSAGES.has(state.message));
  const photoProgressPct = Math.min(
    100,
    Math.round((effectiveMediaIds.length / MAX_LISTING_PHOTOS) * 100),
  );
  const canViewPublic =
    ['active', 'reserved', 'sold', 'traded'].includes(listing.status) &&
    Boolean(
      effectiveProfile?.is_public &&
        effectiveProfile?.public_contact_consent &&
        effectiveProfile?.account_status === 'active',
    );

  const fieldError = (key: ListingFormFieldKey) => state.fieldErrors?.[key];
  const hasLocationError = Boolean(fieldError('governorate_slug') || fieldError('district_text'));
  const locationCollapsed = Boolean(currentGov) && !editingLocation && !hasLocationError;
  const isLocationFromProfile =
    listing.governorate_slug === null &&
    Boolean(effectiveProfile?.governorate_slug) &&
    currentGov === effectiveProfile?.governorate_slug;

  const hasTitleError = Boolean(fieldError('title'));
  const titleCollapsed = displayTitle.length > 0 && !editingTitle && !hasTitleError;

  function syncLiveReadiness(
    formEl: HTMLFormElement | null | undefined,
    overrides?: Record<string, string>,
  ) {
    if (!formEl) return;
    const rawValues: Record<string, string> = {
      ...readFormStrings(new FormData(formEl)),
      ...(overrides ?? {}),
    };
    const built = buildListingDraftPatch(listing.category, rawValues, {
      allowCategoryChange: listing.status === 'draft',
    });
    if (built.ok) {
      setLivePatch(built.patch);
      setInvalidDetails(false);
    } else {
      // An invalid offer or location must not trap a seller on the Details step.
      const details = buildListingDraftPatch(
        listing.category,
        {
          ...rawValues,
          price_egp: '', offer_type: '', swap_preference: '',
          governorate_slug: '', zone_slug: '', district_text: '',
        },
        { allowCategoryChange: listing.status === 'draft' },
      );
      setInvalidDetails(!details.ok);
      if (details.ok) {
        const { patch } = details;
        setLivePatch((previous) => ({
          ...patch,
          price_egp: previous?.price_egp ?? listing.price_egp,
          offer_type: previous?.offer_type ?? listing.offer_type,
          swap_preference: previous?.swap_preference ?? listing.swap_preference,
          governorate_slug: previous?.governorate_slug ?? listing.governorate_slug,
          zone_slug: previous?.zone_slug ?? listing.zone_slug,
          district_text: previous?.district_text ?? listing.district_text,
        }));
      }
    }
  }

  function refreshAutoTitle(
    formEl: HTMLFormElement,
    effectiveCat: EquipmentCategory,
    fallbackBrand: string,
  ): string {
    const titleItem = formEl.elements.namedItem('title');
    if (!(titleItem instanceof HTMLInputElement)) return liveTitle;
    const currentTrimmed = titleItem.value.trim();
    if (lastAutoTitle !== null || currentTrimmed === '') {
      const brandItem = formEl.elements.namedItem('brand_slug');
      const customItem = formEl.elements.namedItem('brand_custom');
      const modelItem = formEl.elements.namedItem('model');
      const shoeItem = formEl.elements.namedItem('shoe_size_eu');
      const nextAuto = computeAutoTitle(
        effectiveCat,
        brandItem instanceof HTMLSelectElement ? brandItem.value : fallbackBrand,
        customItem instanceof HTMLInputElement ? customItem.value : '',
        modelItem instanceof HTMLInputElement ? modelItem.value : '',
        shoeItem instanceof HTMLInputElement ? shoeItem.value : '',
      );
      titleItem.value = nextAuto;
      setLastAutoTitle(nextAuto);
      setTitleOverride(nextAuto);
      return nextAuto;
    }
    return titleItem.value;
  }

  function handleSectionsInputOrChange(event: React.SyntheticEvent<HTMLDivElement>) {
    setDirty(true);
    scheduleAutosave();
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const formEl = event.currentTarget.closest('form');
    if (!formEl) return;

    const fieldName = target.getAttribute('name');
    if (fieldName === 'title' && target instanceof HTMLInputElement) {
      const trimmed = target.value.trim();
      setTitleOverride(target.value);
      if (trimmed === '') {
        setLastAutoTitle('');
      } else if (trimmed !== lastAutoTitle) {
        setLastAutoTitle(null);
      }
      syncLiveReadiness(formEl);
      return;
    }

    if (
      fieldName === 'brand_slug' ||
      fieldName === 'brand_custom' ||
      fieldName === 'model' ||
      fieldName === 'shoe_size_eu'
    ) {
      const nextTitle = refreshAutoTitle(formEl, currentCategory, currentBrand);
      syncLiveReadiness(formEl, { title: nextTitle });
      return;
    }

    syncLiveReadiness(formEl);
  }

  function closeCategoryPicker() {
    setCategoryOpen(false);
    categoryTriggerRef.current?.focus();
  }

  function handleDraftCategoryChange(nextCat: EquipmentCategory) {
    closeCategoryPicker();
    if (nextCat === currentCategory) return;
    setCategoryOverride(nextCat);
    setDirty(true);
    const formEl = formRef.current;
    let nextBrand = currentBrand;
    if (nextBrand && !isBrandSupportedForCategory(nextCat, nextBrand as BrandSlug)) {
      nextBrand = '';
      setBrandOverride('');
      const brandEl = formEl?.elements.namedItem('brand_slug');
      if (brandEl instanceof HTMLSelectElement) {
        brandEl.value = '';
      }
    }
    if (formEl) {
      const nextTitle = refreshAutoTitle(formEl, nextCat, nextBrand);
      syncLiveReadiness(formEl, {
        category: nextCat,
        brand_slug: nextBrand,
        title: nextTitle,
      });
      requestAnimationFrame(() => scheduleAutosave());
    }
  }

  function handleEnableInlineConsent() {
    setConsentFeedback(null);
    setClearPhotoBannerToken((n) => n + 1);
    if (!consentChecked || !whatsappInput.trim()) {
      setConsentFeedback('error');
      return;
    }
    const fd = new FormData();
    fd.set('whatsapp_e164', whatsappInput.trim());
    fd.set('consent', 'on');

    startConsentTransition(async () => {
      const res = await enableSellerVisibilityFromEditor(locale, fd);
      if (res.ok) {
        setInlineProfile(res.profile);
        setConsentFeedback('saved');
      } else {
        setConsentFeedback('error');
      }
    });
  }

  function jumpToReadinessItem(key: ListingReadinessItem['key']) {
    if (isDraftWizard && !detailsComplete && activeStep === 1 && (key === 'offer' || key === 'account')) {
      key = !readiness.detailsDone || invalidDetails
        ? 'basics'
        : readiness.items.find((item) => (item.key === 'condition' || item.key === 'photos') && !item.done)?.key ?? 'basics';
    }
    if (key === 'photos') {
      setActiveStep(1);
      requestAnimationFrame(() =>
        scrollAndFocus('editor-section-photos', undefined, '.photo-empty-slot'),
      );
      return;
    }

    if (key === 'basics') {
      setActiveStep(1);
      const catCfg = getCategoryConfig(currentCategory);
      const brandInvalid =
        !listingForReadiness.brand_slug ||
        !isBrandSupportedForCategory(currentCategory, listingForReadiness.brand_slug);
      const customBrandInvalid =
        listingForReadiness.brand_slug === 'other' &&
        (listingForReadiness.brand_custom ?? '').trim().length < 1;
      const modelInvalid =
        catCfg.requiresModel && (listingForReadiness.model ?? '').trim().length < 1;
      const shoeInvalid =
        currentCategory === 'shoes' && listingForReadiness.shoe_size_eu === null;
      const ballsInvalid =
        currentCategory === 'balls' &&
        (listingForReadiness.balls_quantity_packaging ?? '').trim().length < 2;
      const titleInvalid = (listingForReadiness.title ?? '').trim().length < 3;

      requestAnimationFrame(() => {
        if (brandInvalid) {
          scrollAndFocus('editor-section-details', 'listing-field-brand_slug');
        } else if (customBrandInvalid) {
          scrollAndFocus('editor-section-details', 'listing-field-brand_custom');
        } else if (modelInvalid) {
          scrollAndFocus('editor-section-details', 'listing-field-model');
        } else if (shoeInvalid) {
          scrollAndFocus('editor-field-shoe-size', 'listing-field-shoe_size_eu');
        } else if (ballsInvalid) {
          scrollAndFocus('editor-section-details', 'listing-field-balls_quantity_packaging');
        } else if (titleInvalid) {
          setEditingTitle(true);
          scrollAndFocus('editor-field-title', 'listing-field-title');
        } else if (listingForReadiness.governorate_slug === null && (!isDraftWizard || detailsComplete)) {
          setActiveStep(2);
          setEditingLocation(true);
          scrollAndFocus('editor-field-location', 'listing-field-governorate_slug');
        } else {
          scrollAndFocus('editor-section-details', 'listing-field-brand_slug');
        }
      });
      return;
    }

    if (key === 'condition') {
      setActiveStep(1);
      requestAnimationFrame(() => {
        if (!listingForReadiness.condition) {
          scrollAndFocus('editor-field-condition', undefined, 'input[name="condition"]');
        } else {
          scrollAndFocus('editor-field-condition', 'listing-field-condition_disclosure');
        }
      });
      return;
    }

    setActiveStep(2);
    if (key === 'offer') {
      const effOffer = currentCategory === 'rackets' ? listingForReadiness.offer_type : 'sale';
      requestAnimationFrame(() => {
        if ((effOffer === 'sale' || effOffer === 'both') && listingForReadiness.price_egp === null) {
          scrollAndFocus('editor-field-offer', 'listing-field-price_egp');
        } else if (effOffer === 'swap' || effOffer === 'both') {
          scrollAndFocus('editor-field-offer', 'listing-field-swap_preference');
        } else {
          scrollAndFocus('editor-field-offer', undefined, 'input[name="offer_type"]');
        }
      });
      return;
    }

    requestAnimationFrame(() =>
      scrollAndFocus(
        'editor-section-account',
        effectiveProfile ? 'inline-consent-whatsapp' : 'inline-consent-create-profile',
      ),
    );
  }

  function getMissingShortLabel(key: ListingReadinessItem['key']): string {
    if (key === 'basics' && listingForReadiness.governorate_slug === null) {
      const catCfg = getCategoryConfig(currentCategory);
      const otherBasicsOk =
        (listingForReadiness.title ?? '').trim().length >= 3 &&
        Boolean(listingForReadiness.brand_slug) &&
        (!catCfg.requiresModel || (listingForReadiness.model ?? '').trim().length >= 1) &&
        (currentCategory !== 'shoes' || listingForReadiness.shoe_size_eu !== null) &&
        (currentCategory !== 'balls' ||
          (listingForReadiness.balls_quantity_packaging ?? '').trim().length >= 2);
      if (otherBasicsOk) {
        return t('checklistShort.location');
      }
    }
    if (key === 'offer' && currentOffer === 'swap') {
      return t('checklistShort.swap');
    }
    return t(`checklistShort.${key}`);
  }

  const missingLabels = missingItems.map((item) => getMissingShortLabel(item.key));

  const renderTextField = (
    key: ListingTextFieldKey,
    options: {
      multiline?: boolean;
      showOptionalMark?: boolean;
      hint?: string;
      placeholder?: string;
      rows?: number;
      onInput?: (value: string) => void;
    } = {},
  ) => {
    const err = fieldError(key);
    const id = `listing-field-${key}`;
    const descId = err || options.hint ? `${id}-desc` : undefined;
    return (
      <div className="form-field" key={key}>
        <div className="field-header">
          <label htmlFor={id}>
            {t(key)}
            {options.showOptionalMark && (
              <>
                {' '}
                <span className="editor-optional-mark">({t('optionalTag')})</span>
              </>
            )}
          </label>
        </div>
        {options.multiline ? (
          <textarea
            id={id}
            name={key}
            defaultValue={value(key)}
            maxLength={LISTING_TEXT_LIMITS[key]}
            placeholder={options.placeholder}
            rows={options.rows ?? 3}
            aria-invalid={!!err}
            aria-describedby={descId}
            onInput={(e) => options.onInput?.(e.currentTarget.value)}
          />
        ) : (
          <input
            id={id}
            name={key}
            defaultValue={value(key)}
            maxLength={LISTING_TEXT_LIMITS[key]}
            placeholder={options.placeholder}
            aria-invalid={!!err}
            aria-describedby={descId}
            onInput={(e) => options.onInput?.(e.currentTarget.value)}
          />
        )}
        {err ? (
          <p id={descId} className="field-error">
            {t(err)}
          </p>
        ) : options.hint ? (
          <p id={descId} className="field-hint">
            {options.hint}
          </p>
        ) : null}
      </div>
    );
  };

  const renderSelectField = (
    key: 'brand_slug' | 'governorate_slug' | 'zone_slug',
    options: readonly string[],
    onSelectChange?: (next: string) => void,
    optional = false,
  ) => {
    const err = fieldError(key);
    const id = `listing-field-${key}`;
    const descId = err ? `${id}-desc` : undefined;
    const selectDefault =
      key === 'brand_slug' && !options.includes(currentBrand)
        ? ''
        : key === 'brand_slug'
          ? currentBrand
          : key === 'zone_slug'
            ? currentZone
            : value(key);
    return (
      <div className="form-field" key={key}>
        <div className="field-header">
          <label htmlFor={id}>{t(key)}</label>
          {optional && <span className="field-badge is-optional">{t('optionalTag')}</span>}
        </div>
        <select
          key={key === 'brand_slug' ? `brand-${currentCategory}` : key}
          id={id}
          aria-label={t(key)}
          name={key}
          value={key === 'governorate_slug' ? currentGov : selectDefault}
          aria-invalid={!!err}
          aria-describedby={descId}
          onChange={(event) => onSelectChange?.(event.currentTarget.value)}
        >
          <option value="">{t('choose')}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {key === 'governorate_slug'
                ? account(`governorates.${option}`)
                : key === 'zone_slug'
                  ? account(`zones.${option}`)
                  : key === 'brand_slug' && option !== 'other'
                    ? formatBrandLabel(option as BrandSlug)
                    : t(option)}
            </option>
          ))}
        </select>
        {err && (
          <p id={descId} className="field-error">
            {t(err)}
          </p>
        )}
      </div>
    );
  };

  const showStateMessage = Boolean(state.message && !(state.message === 'saved' && dirty));
  const showIncompleteNotice = editable && incompleteSubmitNotice && missingItems.length > 0;
  const incompleteNoticeText = showIncompleteNotice
    ? t('incompleteSubmitNotice', {
        items: missingLabels.join(locale === 'ar' ? '، ' : ', '),
      })
    : null;
  const feedbackText = incompleteNoticeText
    ? incompleteNoticeText
    : showStateMessage
      ? t(state.message!)
      : consentFeedback === 'saved'
        ? t('inlineConsentSaved')
        : null;
  const feedbackSuccess = Boolean(
    !incompleteNoticeText &&
      ((showStateMessage && isSuccess) || (consentFeedback === 'saved' && !showStateMessage)),
  );

  if (state.message === 'submitted' && (listing.status === 'pending' || listing.status === 'active')) {
    return <SubmissionConfirmation live={listing.status === 'active'} />;
  }

  return (
    <section className={`editor-workspace${editable ? ' has-mobile-island' : ''}`}>
      {/* 1. Compact Header */}
      <header className="editor-compact-header">
        <div className="editor-utility-row">
          <Link
            href="/account/listings"
            className="detail-back-link"
            onClick={(event) => {
              if (!editable) return;
              if (dirty || autosaveStatus === 'dirty' || autosaveStatus === 'saving') {
                event.preventDefault();
                void flushAutosave().then((saved) => {
                  if (saved || window.confirm(t('leaveUnsaved'))) router.push('/account/listings');
                });
              }
            }}
          >
            <ArrowLeft size={16} className="icon-directional" aria-hidden />
            <span>{t('myListings')}</span>
          </Link>

          <div className="editor-utility-end">
            {editable && autosaveStatus !== 'idle' && (
              <span
                role="status"
                aria-live="polite"
                className={`editor-autosave-pill is-${autosaveStatus}`}
              >
                {autosaveStatus === 'saving'
                  ? t('autosaveSaving')
                  : autosaveStatus === 'saved'
                    ? t('autosaveSaved')
                    : autosaveStatus === 'conflict'
                      ? t('autosaveConflict')
                      : t('autosaveUnsaved')}
                {autosaveStatus === 'error' && (
                  <button
                    type="button"
                    className="editor-autosave-retry"
                    onClick={() => void runAutosave()}
                  >
                    {t('autosaveRetry')}
                  </button>
                )}
              </span>
            )}
            <span className={`seller-status-badge is-${listing.status} editor-status-pill`}>
              {t(listing.status)}
            </span>

            {listing.status === 'draft' && editable ? (
              <button
                type="button"
                className="editor-cat-trigger"
                ref={categoryTriggerRef}
                disabled={formLocked}
                aria-expanded={categoryOpen}
                aria-controls={categoryOpen ? "editor-category-picker" : undefined}
                onClick={() => setCategoryOpen((prev) => !prev)}
              >
                <span>{photos(currentCategory)}</span>
                <span className="editor-cat-sep" aria-hidden>
                  ·
                </span>
                <span className="editor-cat-action">{t('changeCategory')}</span>
              </button>
            ) : (
              <span className="editor-cat-static">{photos(currentCategory)}</span>
            )}

            {canViewPublic && (
              <Link
                href={`/equipment/${listing.id}`}
                prefetch={false}
                className="editor-inline-action-btn editor-view-public-link"
              >
                <ExternalLink size={14} aria-hidden />
                <span>{t('dashboardViewPublic')}</span>
              </Link>
            )}
          </div>
        </div>

        {categoryOpen && listing.status === 'draft' && editable && (
          <div
            id="editor-category-picker"
            role="group"
            aria-label={t('draftCategoryLabel')}
            className="editor-category-drawer segmented-pills is-four"
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              closeCategoryPicker();
            }}
          >
            {EQUIPMENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={currentCategory === cat}
                disabled={formLocked}
                className={`segmented-pill ${currentCategory === cat ? 'is-active' : ''}`}
                onClick={() => handleDraftCategoryChange(cat)}
              >
                <span>{photos(cat)}</span>
              </button>
            ))}
          </div>
        )}

        <h1 className="editor-dynamic-title">
          {displayTitle ? <bdi>{displayTitle}</bdi> : t(`newListingTitle.${currentCategory}`)}
        </h1>
      </header>

      {listing.status === 'rejected' && decisionError && (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{admin('unavailable')}</span>
        </div>
      )}

      {listing.status === 'rejected' && decision && (() => {
        const reasonLower = decision.reason.toLowerCase();
        const isPhotoIssue = /photo|image|picture|edge|grip|صورة|صور|حافة|مقبض/.test(reasonLower);
        const locationIssue = /location|gov|مكان|منطقة|محافظة|موقع/.test(reasonLower);
        const isPriceOfferIssue = /price|swap|سعر|تبديل|بدل/.test(reasonLower);
        const isConditionIssue = /condition|scratch|crack|repair|حالة|خدش|كسر|إصلاح/.test(reasonLower);
        const detailField: ListingFormFieldKey | undefined =
          /model|موديل/.test(reasonLower) ? 'model'
          : /brand|ماركة|براند/.test(reasonLower) ? 'brand_slug'
          : /title|عنوان/.test(reasonLower) ? 'title'
          : /description|ad text|وصف/.test(reasonLower) ? 'description'
          : undefined;
        const primaryLabel = isPhotoIssue
          ? t('rejectionJumpPhotos')
          : locationIssue
            ? t('rejectionJumpLocation')
          : isPriceOfferIssue
            ? t('rejectionJumpOffer')
            : isConditionIssue || detailField
              ? t('rejectionJumpDetails')
              : t('rejectionEditAd');
        const handleRejectionJump = () => {
          if (isPhotoIssue) jumpToReadinessItem('photos');
          else if (locationIssue) focusEditorField('governorate_slug');
          else if (/price|سعر/.test(reasonLower) && showPriceField) focusEditorField('price_egp');
          else if (isPriceOfferIssue) jumpToReadinessItem('offer');
          else if (detailField) focusEditorField(detailField);
          else if (isConditionIssue) jumpToReadinessItem('condition');
          else jumpToReadinessItem('basics');
        };
        return (
          <section className={`editor-rejection-banner is-compact${dirty ? ' is-muted' : ''}`} aria-labelledby="rejection-heading">
            <div className="editor-rejection-compact-row">
              <div className="editor-rejection-head">
                <span className="editor-rejection-icon" aria-hidden>
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <h2 id="rejection-heading">{t('rejectionCompactTitle')}</h2>
                  <p className="user-copy editor-rejection-reason">{decision.reason}</p>
                </div>
              </div>
              {editable && (
                <button
                  type="button"
                  className="editor-rejection-jump-btn is-primary"
                  onClick={handleRejectionJump}
                >
                  {primaryLabel}
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {!editable && state.message && (
        <div
          role="status"
          aria-live="polite"
          className={`seller-feedback-banner ${isSuccess ? 'is-success' : 'is-error'}`}
        >
          {isSuccess ? (
            <CheckCircle2 size={16} aria-hidden />
          ) : (
            <AlertTriangle size={16} aria-hidden />
          )}
          <div>
            <p>{t(state.message)}</p>
            {state.message === 'limitReached' && (
              <p className="seller-status-action">
                <Button asChild variant="primary" className="seller-inline-btn">
                  <Link href="/plans">
                    {t('quotaViewPlans')}
                  </Link>
                </Button>
              </p>
            )}
            {state.message === 'conflict' && (
              <p className="seller-status-action">
                <Button asChild variant="secondary" className="seller-inline-btn">
                  <a
                    href={`/${locale}/account/listings/${listing.id}`}
                  >
                    {t('reload')}
                  </a>
                </Button>
              </p>
            )}
          </div>
        </div>
      )}

      <div className="editor-workspace-grid">
        <div className="editor-main-column">
          {!editable && (
            <div className="seller-card editor-readonly-summary">
              <div className="editor-readonly-head">
                <div>
                  <h2>
                    <bdi>{listing.title || photos(listing.category)}</bdi>
                  </h2>
                  <p className="field-hint">
                    {listing.brand_slug === 'other'
                      ? listing.brand_custom || t('other')
                      : listing.brand_slug
                        ? formatBrandLabel(listing.brand_slug)
                        : '—'}
                    {listing.model ? ` · ${listing.model}` : ''}
                    {listing.governorate_slug
                      ? ` · ${account(`governorates.${listing.governorate_slug}`)}`
                      : ''}
                  </p>
                </div>
                <p className="seller-listing-price">
                  {listing.offer_type === 'swap'
                    ? t('swap')
                    : listing.price_egp !== null
                      ? market('price', { amount: formatAmount(listing.price_egp, locale) })
                      : t('dashboardPriceUnset')}
                </p>
              </div>

              {listing.description && (
                <p className="user-copy editor-readonly-desc">
                  <bdi>{listing.description}</bdi>
                </p>
              )}

              {canViewPublic && (
                <div className="editor-readonly-actions">
                  <Button asChild variant="secondary" className="seller-compact-btn">
                    <Link
                      href={`/equipment/${listing.id}`}
                      prefetch={false}
                    >
                      <ExternalLink size={15} aria-hidden />
                      <span>{t('dashboardViewPublic')}</span>
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}

          {editable && (
            <div className="editor-wizard-steps is-two" role="tablist" aria-label={t('editorSteps')}>
              {(
                [
                  {
                    step: 1 as const,
                    label: t('stage1Title'),
                    done: detailsComplete,
                  },
                  {
                    step: 2 as const,
                    label: t('stage2Title'),
                    done: readiness.readyToSubmit,
                  },
                ] as const
              ).map((entry) => (
                <button
                  key={entry.step}
                  type="button"
                  role="tab"
                  aria-selected={activeStep === entry.step}
                  disabled={entry.step === 2 && activeStep === 1 && !canContinue}
                  className={`editor-wizard-tab${activeStep === entry.step ? ' is-current' : ''}${entry.done ? ' is-done' : ''}`}
                  onClick={() => entry.step === 1 ? setActiveStep(1) : continueToOffer()}
                >
                  <span className="editor-wizard-num" aria-hidden="true">
                    {entry.step}
                  </span>
                  <span>{entry.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Section 1: Photos (outside Server Action <form> so binary files never post with FormData) */}
          {editable && (
            <div className="editor-step-panel" data-active={activeStep === 1}>
              <PhotoForm
                embedded
                readOnly={readOnly}
                clearBannerToken={clearPhotoBannerToken}
                listing={{
                  id: listing.id,
                  version: effectiveVersion,
                  media_ids: effectiveMediaIds,
                  title: listing.title,
                }}
                ensureListing={listing.id ? undefined : async () => {
                  const form = formRef.current;
                  if (!form) return null;
                  const result = await ensureDraft(new FormData(form), 'photo');
                  if (!result.ok || !result.listing) return null;
                  const { id, version, media_ids } = result.listing;
                  return { id, version, media_ids };
                }}
                onListingSync={(next) => {
                  effectiveVersionRef.current = Math.max(effectiveVersionRef.current, next.version);
                  setPhotoSync(next);
                }}
              />
            </div>
          )}

          {creationUncertain && !listing.id && (
            <div className="seller-feedback-banner is-error" role="alert">
              <span>{t(advancedDraftId ? 'draftCreationAdvanced' : canRecoverCreation ? 'draftCreationRecoverable' : 'draftCreationUncertain')}</span>
              {advancedDraftId && <Link href={'/account/listings/' + advancedDraftId}>{t('openSavedDraft')}</Link>}
              {!advancedDraftId && canRecoverCreation && (
                <Button variant="secondary" type="button" onClick={() => void runAutosave()}>
                  {t('recoverDraft')}
                </Button>
              )}
              <Link href="/account/listings">{t('myListings')}</Link>
            </div>
          )}
          <form
            id="listing-editor-form"
            ref={formRef}
            onKeyDown={(event) => {
              // Pressing Enter in an ordinary input must never accidentally submit for moderation.
              if (
                editable &&
                event.key === 'Enter' &&
                event.target instanceof HTMLInputElement &&
                !['submit', 'button', 'reset'].includes(event.target.type)
              ) {
                event.preventDefault();
              }
            }}
            onReset={(event) => {
              // React resets uncontrolled fields after a form action, even on validation errors.
              if (editable) event.preventDefault();
            }}
            onSubmit={(event) => {
              const submitter = (event.nativeEvent as SubmitEvent).submitter;
              if (editable && !submitter) {
                event.preventDefault();
                return;
              }
              const intent =
                submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement
                  ? submitter.value
                  : 'submit';
              if (editable && isDraftWizard && activeStep === 1 && intent === 'submit') {
                event.preventDefault();
                continueToOffer();
                return;
              }
              if (editable && intent === 'submit' && !readiness.readyToSubmit && missingItems.length > 0) {
                event.preventDefault();
                setIncompleteSubmitNotice(true);
                jumpToReadinessItem(missingItems[0].key);
              }
            }}
            action={async (form) => {
              const seq = autosaveSeqRef.current;
              setClearPhotoBannerToken((n) => n + 1);
              setConsentFeedback(null);
              setConfirmingDelete(false);
              setIncompleteSubmitNotice(false);
              // Both actions save the captured form. Only wait for writes already in progress.
              if (autosaveTimerRef.current !== null) {
                window.clearTimeout(autosaveTimerRef.current);
                autosaveTimerRef.current = null;
              }
              await autosavePromiseRef.current;
              if (!listing.id) {
                try {
                  const identity = await ensureDraft(form, 'details');
                  if (!identity.ok) {
                    setAutosaveStatus(identity.reason === 'conflict' ? 'conflict' : 'error');
                    // Keep the original action's field validation feedback without persisting.
                    if (identity.reason === 'invalid') await action(form);
                    return;
                  }
                  if (!identity.listing) {
                    setAutosaveStatus('idle');
                    setDirty(false);
                    return;
                  }
                  form.set('id', identity.listing.id);
                } catch {
                  setAutosaveStatus('error');
                  return;
                }
              }
              form.set('version', String(effectiveVersionRef.current));
              manualSaveSeq.current = seq;
              await action(form);
            }}
            className="account-form editor-form"
          >
            <input type="hidden" name="id" value={listing.id} />
            <input type="hidden" name="version" value={effectiveVersion} />
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="category" value={currentCategory} />

            <fieldset disabled={formLocked} className="listing-fields">
              {editable && (
                <div
                  key={`${state.message ?? 'idle'}:${restoredForm ? 'recovered' : 'initial'}`}
                  onChange={handleSectionsInputOrChange}
                  onInput={(event) => {
                    // Native selects emit input before change. A render here can
                    // restore the old controlled value before onChange captures it.
                    if (!(event.target instanceof HTMLSelectElement)) {
                      handleSectionsInputOrChange(event);
                    }
                  }}
                  className="editor-sections-stack"
                >
                  {/* Stage 1 (continued): Equipment details & condition */}
                  <div className="editor-step-panel" data-active={activeStep === 1}>
                  <section id="editor-section-details" className="editor-section">
                    <div className="editor-section-head">
                      <h2>{t('sectionDetails')}</h2>
                    </div>

                    <div className="form-columns">
                      {renderSelectField('brand_slug', categoryConfig.curatedBrands, (next) =>
                        setBrandOverride(next),
                      )}
                      {renderTextField('model', {
                        showOptionalMark: !categoryConfig.requiresModel,
                        placeholder: t(`modelPlaceholder.${currentCategory}`),
                      })}
                    </div>

                    {showCustomBrand && renderTextField('brand_custom')}

                    {categoryConfig.hasShoeSize && (
                      <div className="form-field" id="editor-field-shoe-size">
                        <div className="field-header">
                          <label htmlFor="listing-field-shoe_size_eu">{t('shoe_size_eu')}</label>
                        </div>
                        <div className="editor-quick-chips">
                          <div className="editor-chip-row" dir="ltr">
                            {QUICK_SHOE_SIZES.map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                className={`editor-quick-chip ${currentShoeSize === sz ? 'is-selected' : ''}`}
                                onClick={(e) => {
                                  const formEl = e.currentTarget.closest('form');
                                  const shoeEl = formEl?.elements.namedItem('shoe_size_eu');
                                  if (shoeEl instanceof HTMLInputElement) {
                                    shoeEl.value = sz;
                                  }
                                  setShoeSizeQuick(sz);
                                  setDirty(true);
                                  scheduleAutosave();
                                  if (formEl) {
                                    const nextTitle = refreshAutoTitle(
                                      formEl,
                                      currentCategory,
                                      currentBrand,
                                    );
                                    syncLiveReadiness(formEl, {
                                      shoe_size_eu: sz,
                                      title: nextTitle,
                                    });
                                  }
                                }}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          id="listing-field-shoe_size_eu"
                          name="shoe_size_eu"
                          type="number"
                          min={SHOE_SIZE_BOUNDS.min}
                          max={SHOE_SIZE_BOUNDS.max}
                          step={SHOE_SIZE_BOUNDS.step}
                          defaultValue={value('shoe_size_eu')}
                          onInput={(e) => setShoeSizeQuick(e.currentTarget.value)}
                          aria-invalid={!!fieldError('shoe_size_eu')}
                          aria-describedby="listing-field-shoe_size_eu-desc"
                        />
                        {fieldError('shoe_size_eu') ? (
                          <p id="listing-field-shoe_size_eu-desc" className="field-error">
                            {t(fieldError('shoe_size_eu')!)}
                          </p>
                        ) : (
                          <p id="listing-field-shoe_size_eu-desc" className="field-hint">
                            {t('shoeSizeHint')}
                          </p>
                        )}
                      </div>
                    )}

                    {categoryConfig.extraTextFields
                      .filter((spec) => spec.key !== 'racket_damage_repair_disclosure')
                      .map((spec) =>
                        renderTextField(spec.key, {
                          multiline: spec.multiline,
                          placeholder:
                            spec.key === 'balls_quantity_packaging'
                              ? t('ballsPackagingPlaceholder')
                              : t('ballsAvailabilityPlaceholder'),
                        }),
                      )}

                    {/* Auto-title quiet 1-line row */}
                    <div id="editor-field-title" className="editor-field-title-block">
                      {titleCollapsed && (
                        <div className="editor-auto-title-row">
                          <p className="editor-auto-title-text">
                            <span className="editor-auto-title-label">{t('titleRowLabel')}:</span>{' '}
                            <strong className="editor-auto-title-val">
                              <bdi>{displayTitle}</bdi>
                            </strong>
                          </p>
                          <button
                            type="button"
                            className="editor-inline-action-btn"
                            onClick={() => {
                              setEditingTitle(true);
                              requestAnimationFrame(() =>
                                document.getElementById('listing-field-title')?.focus(),
                              );
                            }}
                          >
                            {t('editTitle')}
                          </button>
                        </div>
                      )}

                      <div className="form-field editor-title-input-wrap" hidden={titleCollapsed}>
                        <div className="field-header">
                          <label htmlFor="listing-field-title">{t('title')}</label>
                          {editingTitle && displayTitle.length > 0 && !hasTitleError && (
                            <button
                              type="button"
                              className="editor-inline-action-btn"
                              onClick={() => setEditingTitle(false)}
                            >
                              {t('doneTitle')}
                            </button>
                          )}
                        </div>
                        <input
                          id="listing-field-title"
                          name="title"
                          defaultValue={value('title')}
                          maxLength={LISTING_TEXT_LIMITS.title}
                          placeholder={t(`titlePlaceholder.${currentCategory}`)}
                          aria-invalid={hasTitleError}
                          aria-describedby={hasTitleError ? 'listing-field-title-desc' : undefined}
                          onFocus={() => setEditingTitle(true)}
                          onInput={(e) => setTitleOverride(e.currentTarget.value)}
                        />
                        {hasTitleError && (
                          <p id="listing-field-title-desc" className="field-error">
                            {t(fieldError('title')!)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div id="editor-field-condition" className="editor-condition-block">
                      <div className="form-field">
                        <div className="field-header">
                          <span id="listing-condition-group" className="form-label-text">
                            {t('condition')}
                          </span>
                        </div>
                        <div
                          role="radiogroup"
                          aria-labelledby="listing-condition-group"
                          aria-invalid={!!fieldError('condition')}
                          className="segmented-pills is-two"
                        >
                          {LISTING_CONDITIONS.map((cond) => (
                            <label
                              key={cond}
                              className={`segmented-pill ${currentCondition === cond ? 'is-active' : ''}`}
                            >
                              <input
                                type="radio"
                                name="condition"
                                value={cond}
                                checked={currentCondition === cond}
                                onChange={() => setConditionOverride(cond)}
                              />
                              <span>{t(cond)}</span>
                            </label>
                          ))}
                        </div>
                        {fieldError('condition') && (
                          <p className="field-error">{t(fieldError('condition')!)}</p>
                        )}
                      </div>

                      {showConditionDisclosure && (
                        <div className="editor-disclosure-block">
                          {renderTextField('condition_disclosure', {
                            multiline: true,
                            hint: t('conditionUsedGuidance'),
                          })}
                        </div>
                      )}

                      <div className="editor-trust-checks">
                        {currentCategory === 'rackets' && currentCondition === 'used' && (
                          <>
                            <label className="check-field checkbox-label">
                              <input
                                name="has_original_receipt"
                                type="checkbox"
                                defaultChecked={
                                  state.values || recoveredValues
                                    ? (state.values ?? recoveredValues)?.has_original_receipt === 'on'
                                    : listing.has_original_receipt
                                }
                              />
                              <span>{t('has_original_receipt')}</span>
                            </label>
                            <label className="check-field checkbox-label">
                              <input
                                name="has_original_cover"
                                type="checkbox"
                                defaultChecked={
                                  state.values || recoveredValues
                                    ? (state.values ?? recoveredValues)?.has_original_cover === 'on'
                                    : listing.has_original_cover
                                }
                              />
                              <span>{t('has_original_cover')}</span>
                            </label>
                          </>
                        )}
                        <label className="check-field checkbox-label">
                          <input
                            name="meetup_inspect_ok"
                            type="checkbox"
                            defaultChecked={
                              state.values || recoveredValues
                                ? (state.values ?? recoveredValues)?.meetup_inspect_ok === 'on'
                                : listing.meetup_inspect_ok
                            }
                          />
                          <span>{t('meetup_inspect_ok')}</span>
                        </label>
                        <p className="field-hint">{t('meetup_inspect_hint')}</p>
                      </div>
                    </div>

                    <details
                      className="editor-optional-specs is-hairline"
                      open={specsOpen || hasRacketSpecsOpen || Boolean(value('description').trim()) || undefined}
                      onToggle={(event) => setSpecsOpen(event.currentTarget.open)}
                    >
                      <summary className="editor-optional-summary">
                        <span>
                          {t('optionalDetailsToggle')}{' '}
                          <span className="editor-optional-mark">({t('optionalTag')})</span>
                        </span>
                        <ChevronDown size={16} aria-hidden />
                      </summary>
                      <div className="editor-racket-specs">
                        {renderTextField('description', {
                          multiline: true,
                          showOptionalMark: true,
                          rows: 3,
                        })}

                        {categoryConfig.hasRacketSpecs && (
                          <>
                          <div className="form-columns">
                            <div className="form-field">
                              <div className="field-header">
                                <label htmlFor="listing-field-racket_year">{t('racket_year')}</label>
                              </div>
                              <input
                                id="listing-field-racket_year"
                                aria-label={t('racket_year')}
                                name="racket_year"
                                type="number"
                                min={RACKET_YEAR_BOUNDS.min}
                                max={RACKET_YEAR_BOUNDS.max}
                                step="1"
                                defaultValue={value('racket_year')}
                                aria-invalid={!!fieldError('racket_year')}
                                aria-describedby={
                                  fieldError('racket_year')
                                    ? 'listing-field-racket_year-desc'
                                    : undefined
                                }
                              />
                              {fieldError('racket_year') && (
                                <p id="listing-field-racket_year-desc" className="field-error">
                                  {t(fieldError('racket_year')!)}
                                </p>
                              )}
                            </div>
                            <div className="form-field">
                              <div className="field-header">
                                <label htmlFor="listing-field-racket_weight_grams">
                                  {t('racket_weight_grams')}
                                </label>
                              </div>
                              <input
                                id="listing-field-racket_weight_grams"
                                aria-label={t('racket_weight_grams')}
                                name="racket_weight_grams"
                                type="number"
                                min={RACKET_WEIGHT_BOUNDS.min}
                                max={RACKET_WEIGHT_BOUNDS.max}
                                step="1"
                                defaultValue={value('racket_weight_grams')}
                                aria-invalid={!!fieldError('racket_weight_grams')}
                                aria-describedby={
                                  fieldError('racket_weight_grams')
                                    ? 'listing-field-racket_weight_grams-desc'
                                    : undefined
                                }
                              />
                              {fieldError('racket_weight_grams') && (
                                <p
                                  id="listing-field-racket_weight_grams-desc"
                                  className="field-error"
                                >
                                  {t(fieldError('racket_weight_grams')!)}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="form-field">
                            <div className="field-header">
                              <label htmlFor="listing-field-racket_shape">{t('racket_shape')}</label>
                            </div>
                            <select
                              id="listing-field-racket_shape"
                              aria-label={t('racket_shape')}
                              name="racket_shape"
                              defaultValue={value('racket_shape')}
                              aria-invalid={!!fieldError('racket_shape')}
                            >
                              <option value="">{t('unknown')}</option>
                              {RACKET_SHAPES.map((shape) => (
                                <option key={shape} value={shape}>
                                  {t(`shapes.${shape}`)}
                                </option>
                              ))}
                            </select>
                          </div>
                          </>
                        )}
                      </div>
                    </details>
                  </section>
                  </div>

                  {/* Stage 2: Offer, price, location & buyer preview */}
                  <div className="editor-step-panel" data-active={activeStep === 2}>
                  <section id="editor-section-pricing" className="editor-section">
                    <div className="editor-section-head">
                      <h2>{t('stage2Title')}</h2>
                    </div>

                    <div id="editor-field-offer" className="editor-offer-group">
                      {categoryConfig.supportsSwap && (
                        <div className="form-field">
                          <div className="field-header">
                            <span id="listing-offer-group" className="form-label-text">
                              {t('offer_type')}
                            </span>
                          </div>
                          <div
                            role="radiogroup"
                            aria-labelledby="listing-offer-group"
                            aria-invalid={!!fieldError('offer_type')}
                            className="segmented-pills is-three"
                          >
                            {categoryConfig.supportedOfferTypes.map((ot) => (
                              <label
                                key={ot}
                                className={`segmented-pill ${currentOffer === ot ? 'is-active' : ''}`}
                              >
                                <input
                                  type="radio"
                                  name="offer_type"
                                  value={ot}
                                  checked={currentOffer === ot}
                                  onChange={() => setOfferOverride(ot)}
                                />
                                <span>{t(ot)}</span>
                              </label>
                            ))}
                          </div>
                          {fieldError('offer_type') && (
                            <p className="field-error">{t(fieldError('offer_type')!)}</p>
                          )}
                        </div>
                      )}

                      {showPriceField ? (
                        <div className="editor-price-group">
                          <div className="form-field">
                            <div className="field-header">
                              <label htmlFor="listing-field-price_egp">{t('price_egp')}</label>
                            </div>
                            <input
                              id="listing-field-price_egp"
                              name="price_egp"
                              type="number"
                              inputMode="numeric"
                              min={LISTING_PRICE_BOUNDS.min}
                              max={LISTING_PRICE_BOUNDS.max}
                              step="1"
                              defaultValue={value('price_egp')}
                              aria-invalid={!!fieldError('price_egp')}
                              aria-describedby={
                                fieldError('price_egp') ? 'listing-field-price_egp-desc' : undefined
                              }
                            />
                            {fieldError('price_egp') && (
                              <p id="listing-field-price_egp-desc" className="field-error">
                                {t(fieldError('price_egp')!)}
                              </p>
                            )}
                          </div>

                          <label className="check-field checkbox-label">
                            <input
                              name="is_negotiable"
                              type="checkbox"
                              defaultChecked={
                                state.values || recoveredValues
                                  ? (state.values ?? recoveredValues)?.is_negotiable === 'on'
                                  : listing.is_negotiable
                              }
                            />
                            <span>{t('is_negotiable')}</span>
                          </label>
                        </div>
                      ) : (
                        <p className="field-hint">{t('swapNoPriceNotice')}</p>
                      )}

                      {showSwapField && renderTextField('swap_preference', { multiline: true })}
                    </div>

                    {/* Pickup row (hairline-separated, compact 1-line summary when pre-filled) */}
                    <div id="editor-field-location" className="editor-pickup-block">
                      {locationCollapsed && (
                        <div className="editor-location-summary">
                          <div className="editor-location-summary-text">
                            <MapPin size={15} aria-hidden />
                            <strong>{account(`governorates.${currentGov}`)}</strong>
                            {currentZone && (
                              <span className="editor-location-district">
                                · {account(`zones.${currentZone}`)}
                              </span>
                            )}
                            {currentDistrict.trim() && (
                              <span className="editor-location-district">
                                · <bdi>{currentDistrict.trim()}</bdi>
                              </span>
                            )}
                            {isLocationFromProfile && (
                              <span className="editor-location-origin">
                                {t('locationFromProfileInline')}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="editor-inline-action-btn"
                            onClick={() => setEditingLocation(true)}
                          >
                            {t('changeLocation')}
                          </button>
                        </div>
                      )}

                      <div className="form-columns editor-location-fields" hidden={locationCollapsed}>
                        {renderSelectField('governorate_slug', EGYPT_GOVERNORATES, (next) => {
                          setGovOverride(next);
                          setZoneOverride('');
                        })}
                        {availableZones.length > 0 &&
                          renderSelectField(
                            'zone_slug',
                            availableZones,
                            (next) => setZoneOverride(next),
                            true,
                          )}
                        {renderTextField('district_text', {
                          onInput: (next) => setDistrictOverride(next),
                        })}
                      </div>

                      {editingLocation && Boolean(currentGov) && !hasLocationError && (
                        <div className="editor-location-done-row">
                          <button
                            type="button"
                            className="editor-inline-action-btn"
                            onClick={() => setEditingLocation(false)}
                          >
                            {t('doneLocation')}
                          </button>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* First-time seller WhatsApp & visibility callout (tinted --surface-soft) */}
                  {!accountDone &&
                    (effectiveProfile ? (
                      <section id="editor-section-account" className="editor-inline-consent">
                        <div className="editor-inline-consent-head">
                          <AlertTriangle size={18} aria-hidden />
                          <div>
                            <h3>{t('inlineConsentTitle')}</h3>
                            <p className="field-hint">{t('inlineConsentBody')}</p>
                          </div>
                        </div>

                        <div className="form-field">
                          <label htmlFor="inline-consent-whatsapp">
                            {t('inlineConsentWhatsappLabel')}
                          </label>
                          <input
                            id="inline-consent-whatsapp"
                            type="tel"
                            dir="ltr"
                            value={whatsappInput}
                            placeholder="+201001234567"
                            disabled={readOnly || isEnablingConsent}
                            onChange={(e) => setWhatsappInput(e.target.value)}
                          />
                        </div>

                        <label className="check-field checkbox-label">
                          <input
                            type="checkbox"
                            checked={consentChecked}
                            disabled={readOnly || isEnablingConsent}
                            onChange={(e) => setConsentChecked(e.target.checked)}
                          />
                          <span>{t('inlineConsentCheckbox')}</span>
                        </label>

                        {consentFeedback === 'error' && (
                          <p className="field-error">{t('inlineConsentError')}</p>
                        )}

                        <div className="editor-inline-consent-actions">
                          <Button variant="secondary"
                            type="button"
                            disabled={readOnly || isEnablingConsent}
                            onClick={handleEnableInlineConsent}
                          >
                            <span>
                              {isEnablingConsent ? t('inlineConsentSaving') : t('inlineConsentButton')}
                            </span>
                          </Button>
                        </div>
                      </section>
                    ) : (
                      <section id="editor-section-account" className="editor-inline-consent">
                        <div className="editor-inline-consent-head">
                          <AlertTriangle size={18} aria-hidden />
                          <div>
                            <h3>{t('inlineConsentTitle')}</h3>
                            <p className="field-hint">{t('inlineConsentBody')}</p>
                          </div>
                        </div>
                        <div className="editor-inline-consent-actions">
                          <Button asChild variant="secondary">
                            <Link
                              id="inline-consent-create-profile"
                              href="/account"
                            >
                              {t('onboardingCreateProfile')}
                            </Link>
                          </Button>
                        </div>
                      </section>
                    ))}

                  {/* Quiet bottom danger action */}
                  {listing.id && isListingDeletable(listing.status) && !readOnly && (
                    <div className="editor-danger-footer">
                      {confirmingDelete ? (
                        <div className="seller-delete-confirm-inline">
                          <Button variant="danger"
                            type="submit"
                            name="intent"
                            value="delete"
                            formNoValidate
                          >
                            <Trash2 size={15} aria-hidden />
                            <span>{t('deleteConfirm')}</span>
                          </Button>
                          <Button variant="secondary"
                            type="button"
                            onClick={() => setConfirmingDelete(false)}
                          >
                            <span>{t('deleteCancel')}</span>
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="editor-danger-link"
                          onClick={() => setConfirmingDelete(true)}
                        >
                          <Trash2 size={15} aria-hidden />
                          <span>
                            {t(listing.status === 'draft' ? 'deleteDraft' : 'delete')}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Stage 2 (continued): Safe Buyer Preview & Submission Guidance */}
                    {(() => {
                      const previewContactReady = Boolean(
                        effectiveProfile?.is_public &&
                          effectiveProfile?.public_contact_consent &&
                          effectiveProfile?.whatsapp_e164,
                      );
                      const previewDetailsText = (
                        livePatch?.condition_disclosure ||
                        livePatch?.description ||
                        value('condition_disclosure') ||
                        value('description') ||
                        ''
                      ).trim();
                      return (
                        <section className="editor-section editor-buyer-preview" aria-labelledby="buyer-preview-heading">
                          <div className="editor-section-head">
                            <h2 id="buyer-preview-heading">{t('buyerPreviewHeading')}</h2>
                            {!previewContactReady && (
                              <span className="seller-pill is-warn">
                                {t('dashboardContactOff')}
                              </span>
                            )}
                          </div>
                          {!previewContactReady && (
                            <p className="field-hint">{t('buyerPreviewPrivateNote')}</p>
                          )}
                          <div className="editor-preview-card">
                            {effectiveMediaIds[0] ? (
                              <MediaImage
                                src={`/api/media/${effectiveMediaIds[0]}?variant=card`}
                                alt={displayTitle || photos(currentCategory)}
                                width={112}
                                height={112}
                                iconSize={24}
                                className="editor-preview-thumb"
                              />
                            ) : (
                              <div className="editor-preview-thumb is-empty" aria-hidden="true" />
                            )}
                            <div className="editor-preview-meta">
                              <strong><bdi>{(livePatch?.title ?? displayTitle) || t(`newListingTitle.${currentCategory}`)}</bdi></strong>
                              <p className="editor-preview-price">
                                {(() => {
                                  const livePrice = livePatch ? livePatch.price_egp : (value('price_egp') ? Number(value('price_egp')) : null);
                                  if (currentOffer === 'swap') return t('swap');
                                  return livePrice !== null && !Number.isNaN(livePrice)
                                    ? market('price', { amount: formatAmount(livePrice, locale) })
                                    : t('dashboardPriceUnset');
                                })()}
                              </p>
                              <p className="field-hint">
                                {[
                                  currentCondition ? t(currentCondition) : null,
                                  currentOffer ? t(currentOffer) : null,
                                  currentGov ? account(`governorates.${currentGov}`) : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </p>
                              <div className="editor-preview-shortcuts">
                                <button type="button" className="text-link editor-preview-edit-btn" onClick={() => setActiveStep(1)}>
                                  {t('stage1Title')}
                                </button>
                                <button type="button" className="text-link editor-preview-edit-btn" onClick={() => jumpToReadinessItem('offer')}>
                                  {t('rejectionJumpOffer')}
                                </button>
                              </div>
                            </div>
                          </div>
                          {previewDetailsText && (
                            <details className="editor-preview-expand">
                              <summary>{t('buyerPreviewExpand')}</summary>
                              <div className="editor-preview-expand-body">
                                <p className="field-hint">{previewDetailsText}</p>
                              </div>
                            </details>
                          )}
                          <p className="field-hint editor-draft-submit-hint">{t('draftVsSubmitHint')}</p>
                        </section>
                      );
                    })()}
                  </div>

                  <div className="editor-step-footer-nav">
                    {activeStep === 2 ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setActiveStep(1)}
                        >
                          <span>{t('stepBack')}</span>
                        </Button>
                        <div className="editor-step-footer-actions">
                          <Button
                            type="submit"
                            variant="secondary"
                            name="intent"
                            value="save"
                            formNoValidate
                            disabled={formLocked}
                          >
                            <Save size={15} aria-hidden />
                            <span>{t('save')}</span>
                          </Button>
                          {atListingLimit ? (
                            <Button asChild variant="primary" className="editor-primary-submit-btn">
                              <Link href="/plans">
                                <Sparkles size={15} aria-hidden />
                                <span>{t('quotaViewPlans')}</span>
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              type="submit"
                              variant="primary"
                              name="intent"
                              value="submit"
                              disabled={formLocked}
                              className="editor-primary-submit-btn"
                            >
                              <Send size={15} aria-hidden />
                              <span>{t('submit')}</span>
                            </Button>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        {!isDraftWizard ? (
                          <Button
                            type="submit"
                            variant="secondary"
                            name="intent"
                            value="save"
                            formNoValidate
                            disabled={formLocked}
                          >
                            <Save size={15} aria-hidden />
                            <span>{t('save')}</span>
                          </Button>
                        ) : <span aria-hidden="true" />}
                        <Button
                          type="button"
                          variant="primary"
                          disabled={!canContinue}
                          onClick={continueToOffer}
                          className="editor-primary-submit-btn"
                        >
                          <span>{t('stepContinue')}</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Lifecycle Controls for Non-Editable Listings */}
              {!editable && (
                <div className="editor-lifecycle-grid">
                  {listing.status === 'active' && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t('lifecycleCompletedTitle')}</h3>
                      <p className="field-hint">{t('completedHint')}</p>
                      <div className="editor-lifecycle-buttons">
                        {canMarkListingSold(listing.status, listing.offer_type) && (
                          <Button variant="secondary" type="submit" name="intent" value="sold">
                            <Tag size={15} aria-hidden />
                            <span>{t('markSold')}</span>
                          </Button>
                        )}
                        {canMarkListingTraded(listing.category, listing.status, listing.offer_type) && (
                          <Button variant="secondary" type="submit" name="intent" value="traded">
                            <RotateCcw size={15} aria-hidden />
                            <span>{t('markTraded')}</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {isListingWithdrawable(listing.status) && !readOnly && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t(listing.status === 'pending' ? 'withdraw' : 'editLiveTitle')}</h3>
                      <p className="field-hint">
                        {t(listing.status === 'pending' ? 'withdrawHint' : 'editLiveHint')}
                      </p>
                      <Button variant="secondary" type="submit" name="intent" value="withdraw">
                        {listing.status === 'pending' ? (
                          <RotateCcw size={15} aria-hidden />
                        ) : (
                          <Pencil size={15} aria-hidden />
                        )}
                        <span>{t(listing.status === 'pending' ? 'withdraw' : 'editLiveCta')}</span>
                      </Button>
                    </div>
                  )}

                  {isListingArchivable(listing.status) && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t('archive')}</h3>
                      <p className="field-hint">{t('archiveHint')}</p>
                      <Button variant="secondary" type="submit"
                        name="intent"
                        value="archive"
                        disabled={dirty}
                      >
                        <Archive size={15} aria-hidden />
                        <span>{t('archive')}</span>
                      </Button>
                    </div>
                  )}

                  {isListingRelistable(listing.status) &&
                    (() => {
                      const photoCount = effectiveMediaIds.length;
                      const photoCountValid = meetsListingPhotoRules(photoCount);
                      return (
                        <div className="seller-card editor-lifecycle-card">
                          <h3>{t('relist')}</h3>
                          {photoCountValid ? (
                            <p className="field-hint">{t('relistHint')}</p>
                          ) : (
                            <p className="seller-photo-alert">
                              <AlertTriangle size={15} aria-hidden />
                              <span>
                                {photoCount < MIN_LISTING_PHOTOS
                                  ? t('relistPhotoTooFew', {
                                      count: photoCount,
                                      min: MIN_LISTING_PHOTOS,
                                      max: MAX_LISTING_PHOTOS,
                                    })
                                  : t('relistPhotoTooMany', {
                                      count: photoCount,
                                      min: MIN_LISTING_PHOTOS,
                                      max: MAX_LISTING_PHOTOS,
                                    })}
                              </span>
                            </p>
                          )}
                          <div className="editor-lifecycle-buttons">
                            {photoCountValid ? (
                              <>
                                <Button variant="primary" type="submit" name="intent" value="relist">
                                  <Send size={15} aria-hidden />
                                  <span>{t('relist')}</span>
                                </Button>
                                <Button variant="secondary" type="submit" name="intent" value="reopen">
                                  <RotateCcw size={15} aria-hidden />
                                  <span>{t('reopen')}</span>
                                </Button>
                              </>
                            ) : (
                              <Button variant="primary" type="submit" name="intent" value="reopen">
                                <RotateCcw size={15} aria-hidden />
                                <span>{t('reopen')}</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                  {listing.id && isListingDeletable(listing.status) && !readOnly && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t('delete')}</h3>
                      <p className="field-hint">{t('deleteHint')}</p>
                      {confirmingDelete ? (
                        <div className="seller-delete-confirm-inline">
                          <Button variant="danger" type="submit"
                            name="intent"
                            value="delete"
                            formNoValidate
                          >
                            <Trash2 size={15} aria-hidden />
                            <span>{t('deleteConfirm')}</span>
                          </Button>
                          <Button variant="secondary"
                            type="button"
                            onClick={() => setConfirmingDelete(false)}
                          >
                            <span>{t('deleteCancel')}</span>
                          </Button>
                        </div>
                      ) : (
                        <Button variant="secondary" className="seller-delete-trigger"
                          type="button"
                          onClick={() => setConfirmingDelete(true)}
                        >
                          <Trash2 size={15} aria-hidden />
                          <span>{t('delete')}</span>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
          </form>
        </div>

        {/* Desktop / Tablet Sticky Sidebar OR Read-Only Photo Summary */}
        <aside className={`editor-side-column${editable ? ' is-editable-summary' : ''}`}>
          {!editable && (
            <div className="seller-card editor-side-card">
              <div className="editor-side-head">
                <h2>{t('sectionPhotos')}</h2>
                <span
                  dir="ltr"
                  className={`seller-pill ${
                    effectiveMediaIds.length >= MIN_LISTING_PHOTOS &&
                    effectiveMediaIds.length <= MAX_LISTING_PHOTOS
                      ? 'is-ready'
                      : 'is-warn'
                  }`}
                >
                  {t('photoRatio', {
                    count: effectiveMediaIds.length,
                    max: MAX_LISTING_PHOTOS,
                  })}
                </span>
              </div>

              <div className="photo-progress-track" aria-hidden="true">
                <span className="photo-progress-fill" style={{ width: `${photoProgressPct}%` }} />
              </div>

              <p className="field-hint">
                {t('photoCount', { count: effectiveMediaIds.length })} ·{' '}
                {t('photoRuleShort', {
                  min: MIN_LISTING_PHOTOS,
                  max: MAX_LISTING_PHOTOS,
                })}
              </p>

              {effectiveMediaIds.length > 0 ? (
                <div className="editor-thumb-strip">
                  {effectiveMediaIds.map((mediaId, index) => (
                    <div key={mediaId} className="editor-thumb-item">
                      <MediaImage
                        src={`/api/media/${mediaId}?variant=thumb`}
                        alt={photos('photoAlt', { number: index + 1 })}
                        width={120}
                        height={90}
                        iconSize={18}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="editor-no-photos-note">{photos('empty')}</p>
              )}

              {readiness.exceedsMaxPhotos && (
                <p className="field-hint editor-legacy-note">
                  {t('legacyPhotoLimitNote', {
                    count: effectiveMediaIds.length,
                    max: MAX_LISTING_PHOTOS,
                  })}
                </p>
              )}
            </div>
          )}

          {editable && (
            <div id="editor-section-review" className="editor-summary-panel">
              {readiness.readyToSubmit ? (
                <details className="editor-checklist-ready">
                  <summary className="editor-checklist-ready-summary">
                    <span className="editor-checklist-ready-main">
                      <CheckCircle2 size={17} aria-hidden />
                      <h2 className="editor-checklist-ready-title">{t('checklistReadyStatus')}</h2>
                    </span>
                    <span className="editor-checklist-ready-end">
                      <span dir="ltr" className="editor-summary-count is-ready">
                        {doneCount} / {orderedReadiness.length}
                      </span>
                      <ChevronDown size={15} className="editor-checklist-ready-chevron" aria-hidden />
                    </span>
                  </summary>
                  <ul className="editor-checklist editor-checklist-collapsed-list">
                    {orderedReadiness.map((item) => (
                      <li key={item.key} className="is-done">
                        <div className="editor-checklist-done">
                          <CheckCircle2 size={15} aria-hidden />
                          <span>
                            {t(`checklist.${item.key}`, {
                              min: MIN_LISTING_PHOTOS,
                              max: MAX_LISTING_PHOTOS,
                            })}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <>
                  <div className="editor-summary-head">
                    <h2>{t('checklistTitle')}</h2>
                    <span dir="ltr" className="editor-summary-count">
                      {doneCount} / {orderedReadiness.length}
                    </span>
                  </div>

                  <ul className="editor-checklist">
                    {orderedReadiness.map((item) => {
                      const labelText = t(`checklist.${item.key}`, {
                        min: MIN_LISTING_PHOTOS,
                        max: MAX_LISTING_PHOTOS,
                      });
                      return (
                        <li key={item.key} className={item.done ? 'is-done' : ''}>
                          {item.done ? (
                            <div className="editor-checklist-done">
                              <CheckCircle2 size={16} aria-hidden />
                              <span>{labelText}</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="editor-checklist-btn"
                              onClick={() => jumpToReadinessItem(item.key)}
                            >
                              <Circle size={16} aria-hidden />
                              <span>{labelText}</span>
                              <ChevronRight size={14} className="icon-directional" aria-hidden />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {feedbackText && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`seller-feedback-banner editor-summary-feedback ${
                    feedbackSuccess ? 'is-success' : 'is-error'
                  }`}
                >
                  {feedbackSuccess ? (
                    <CheckCircle2 size={16} aria-hidden />
                  ) : (
                    <AlertTriangle size={16} aria-hidden />
                  )}
                  <div>
                    <p>{feedbackText}</p>
                    {state.message === 'limitReached' && (
                      <p className="seller-status-action">
                        <Button asChild variant="primary" className="seller-inline-btn">
                          <Link href="/plans">
                            {t('quotaViewPlans')}
                          </Link>
                        </Button>
                      </p>
                    )}
                    {state.message === 'conflict' && (
                      <p className="seller-status-action">
                        <Button asChild variant="secondary" className="seller-inline-btn">
                          <a
                            href={`/${locale}/account/listings/${listing.id}`}
                          >
                            {t('reload')}
                          </a>
                        </Button>
                      </p>
                    )}
                  </div>
                </div>
              )}

              {atListingLimit && (
                <div role="status" aria-live="polite" className="editor-quota-notice">
                  <div className="editor-quota-notice-head">
                    <AlertTriangle size={16} aria-hidden />
                    <strong>
                      {t('editorLimitBannerTitle', {
                        used: activePendingCount,
                        limit: listingLimit,
                      })}
                    </strong>
                  </div>
                  <p>{t('editorLimitBannerBody')}</p>
                  <div className="editor-quota-notice-links">
                    <Button asChild variant="primary" className="seller-inline-btn">
                      <Link href="/plans">
                        <Sparkles size={14} aria-hidden />
                        <span>{t('quotaViewPlans')}</span>
                      </Link>
                    </Button>
                    <Button asChild variant="secondary" className="seller-inline-btn">
                      <Link href="/account/listings">
                        <span>{t('quotaManageAds')}</span>
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Floating Glass Action Island (<= 700px) */}
      {editable && (
        <div className="editor-mobile-island">
          {(feedbackText || atListingLimit || missingItems.length > 0) && (
            <div className="editor-island-top">
              {feedbackText ? (
                <div
                  role="status"
                  aria-live="polite"
                  className={`editor-island-status ${
                    feedbackSuccess ? 'is-success' : 'is-error'
                  }`}
                >
                  {feedbackSuccess ? (
                    <CheckCircle2 size={14} aria-hidden />
                  ) : (
                    <AlertTriangle size={14} aria-hidden />
                  )}
                  <span>{feedbackText}</span>
                  {state.message === 'limitReached' && (
                    <Link className="editor-island-reload" href="/plans">
                      {t('quotaViewPlans')}
                    </Link>
                  )}
                  {state.message === 'conflict' && (
                    <a
                      className="editor-island-reload"
                      href={`/${locale}/account/listings/${listing.id}`}
                    >
                      {t('reload')}
                    </a>
                  )}
                </div>
              ) : atListingLimit ? (
                <div role="status" aria-live="polite" className="editor-island-status is-warn">
                  <AlertTriangle size={14} aria-hidden />
                  <span>
                    {t('editorLimitBannerTitle', {
                      used: activePendingCount,
                      limit: listingLimit,
                    })}
                  </span>
                  <Link className="editor-island-reload" href="/account/listings">
                    {t('quotaManageAds')}
                  </Link>
                </div>
              ) : (
                <button
                  type="button"
                  className="editor-island-missing"
                  onClick={() => jumpToReadinessItem(missingItems[0].key)}
                >
                  <span>
                    {t('islandMissing', {
                      count: missingItems.length,
                      items: missingLabels.join(locale === 'ar' ? '، ' : ', '),
                    })}
                  </span>
                  <ChevronRight size={13} className="icon-directional" aria-hidden />
                </button>
              )}
            </div>
          )}

          {/* Keep the clicked Continue button from becoming a submitter during the same click. */}
          <div
            className={`editor-island-actions ${
              activeStep === 1
                ? isDraftWizard
                  ? 'is-single'
                  : 'is-pair'
                : isDraftWizard
                  ? 'is-pair'
                  : 'is-triple'
            }`}
            key={activeStep}
          >
            {activeStep === 1 ? (
              <>
                <Button
                  variant="primary"
                  className="editor-island-submit"
                  type="button"
                  disabled={!canContinue}
                  onClick={continueToOffer}
                >
                  <span>{t('stepContinue')}</span>
                </Button>
                {!isDraftWizard && (
                  <Button
                    variant="secondary"
                    className="editor-island-secondary"
                    type="submit"
                    form="listing-editor-form"
                    name="intent"
                    value="save"
                    formNoValidate
                    disabled={formLocked}
                  >
                    <span>{t('save')}</span>
                  </Button>
                )}
              </>
            ) : atListingLimit ? (
              <>
                <Button asChild variant="primary" className="editor-island-submit">
                  <Link href="/plans">
                    <Sparkles size={15} aria-hidden />
                    <span>{t('quotaViewPlans')}</span>
                  </Link>
                </Button>
                {!isDraftWizard && (
                  <Button
                    variant="secondary"
                    className="editor-island-secondary"
                    type="button"
                    onClick={() => setActiveStep(1)}
                  >
                    <span>{t('stepBack')}</span>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="editor-island-secondary"
                  type="submit"
                  form="listing-editor-form"
                  name="intent"
                  value="save"
                  formNoValidate
                  disabled={formLocked}
                >
                  <span>{t('save')}</span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  className="editor-island-submit"
                  type="submit"
                  form="listing-editor-form"
                  name="intent"
                  value="submit"
                  disabled={formLocked}
                >
                  <Send size={15} aria-hidden />
                  <span>{t('submit')}</span>
                </Button>
                {!isDraftWizard && (
                  <Button
                    variant="secondary"
                    className="editor-island-secondary"
                    type="button"
                    onClick={() => setActiveStep(1)}
                  >
                    <span>{t('stepBack')}</span>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="editor-island-secondary"
                  type="submit"
                  form="listing-editor-form"
                  name="intent"
                  value="save"
                  formNoValidate
                  disabled={formLocked}
                >
                  <span>{t('save')}</span>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
