'use client';
/* eslint-disable @next/next/no-img-element -- Owner preview photos bypass the shared optimizer. */

import { useActionState, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Archive,
  Camera,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardCheck,
  ExternalLink,
  Info,
  MapPin,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Tag,
  Trash2,
} from 'lucide-react';
import { PhotoForm } from '@/features/photos/photo-form';
import type { Profile } from '@/features/profile/types';
import { Link } from '@/i18n/navigation';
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
  isBrandSupportedForCategory,
  isListingArchivable,
  isListingDeletable,
  isListingEditable,
  isListingRelistable,
  meetsListingPhotoRules,
  type BrandSlug,
  type EquipmentCategory,
  type ListingTextFieldKey,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { readFormStrings } from '@/lib/validation/shared';
import { enableSellerVisibilityFromEditor, saveListing } from './actions';
import type { Listing, ListingDraftPatch, ListingFormFieldKey } from './types';
import { buildListingDraftPatch, getListingSubmissionReadiness } from './validation';

const QUICK_SHOE_SIZES = ['38', '39', '40', '41', '42', '42.5', '43', '44', '45'] as const;

type EditorProfileSummary = Pick<
  Profile,
  | 'is_public'
  | 'public_contact_consent'
  | 'whatsapp_e164'
  | 'account_status'
  | 'governorate_slug'
  | 'district_text'
>;

function formatBrandTitleWord(slug: string): string {
  return formatBrandLabel(slug as BrandSlug).replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function computeAutoTitle(
  category: EquipmentCategory,
  brandSlug: string,
  brandCustom: string,
  modelStr: string,
  shoeSizeStr = '',
): string {
  const brandPart =
    brandSlug === 'other'
      ? brandCustom.trim()
      : brandSlug
        ? formatBrandTitleWord(brandSlug)
        : '';
  const modelPart = modelStr.trim();
  const base = [brandPart, modelPart].filter(Boolean).join(' ').trim();
  const cleanSize = shoeSizeStr.trim();
  if (category === 'shoes' && base && cleanSize) {
    return `${base} · EU ${cleanSize}`;
  }
  return base;
}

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

export function ListingForm({
  initial,
  profile,
  readOnly = false,
}: {
  initial: Listing;
  profile: EditorProfileSummary | null;
  readOnly?: boolean;
}) {
  const t = useTranslations('listingEditor');
  const account = useTranslations('account');
  const market = useTranslations('market');
  const photos = useTranslations('photos');
  const locale = useLocale();
  const [state, action, busy] = useActionState(saveListing, { listing: initial });
  const listing = state.listing;

  const [inlineProfile, setInlineProfile] = useState<Profile | null>(null);
  const effectiveProfile = inlineProfile ?? profile;

  const [photoSync, setPhotoSync] = useState<{ version: number; media_ids: string[] } | null>(null);
  const [clearPhotoBannerToken, setClearPhotoBannerToken] = useState(0);
  const [formResetSeq, setFormResetSeq] = useState(0);

  const effectiveVersion =
    photoSync && photoSync.version > listing.version ? photoSync.version : listing.version;
  const effectiveMediaIds =
    photoSync && photoSync.version > listing.version ? photoSync.media_ids : listing.media_ids;

  const [dirty, setDirty] = useState(false);
  const [livePatch, setLivePatch] = useState<ListingDraftPatch | null>(null);

  // Interactive conditional field overrides preserve uncontrolled FormData values across toggles.
  const [categoryOverride, setCategoryOverride] = useState<EquipmentCategory | null>(null);
  const [brandOverride, setBrandOverride] = useState<string | null>(null);
  const [conditionOverride, setConditionOverride] = useState<string | null>(null);
  const [offerOverride, setOfferOverride] = useState<string | null>(null);
  const [govOverride, setGovOverride] = useState<string | null>(null);
  const [districtOverride, setDistrictOverride] = useState<string | null>(null);
  const [editingLocation, setEditingLocation] = useState(false);
  const [shoeSizeQuick, setShoeSizeQuick] = useState<string | null>(null);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Inline storefront & WhatsApp consent state for first-time private sellers
  const [whatsappInput, setWhatsappInput] = useState(() => effectiveProfile?.whatsapp_e164 ?? '');
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentFeedback, setConsentFeedback] = useState<'saved' | 'error' | null>(null);
  const [isEnablingConsent, startConsentTransition] = useTransition();

  const editable = !readOnly && isListingEditable(listing.status);
  const value = (key: ListingFormFieldKey) =>
    state.values?.[key] ?? readListingFieldValue(listing, key, effectiveProfile);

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
  const currentCondition = conditionOverride ?? value('condition');
  const currentOffer = categoryConfig.supportsSwap
    ? (offerOverride ?? value('offer_type'))
    : 'sale';
  const currentGov = govOverride ?? value('governorate_slug');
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

  function syncLiveReadiness(formEl: HTMLFormElement | null | undefined) {
    if (!formEl) return;
    const built = buildListingDraftPatch(listing.category, readFormStrings(new FormData(formEl)), {
      allowCategoryChange: listing.status === 'draft',
    });
    if (built.ok) {
      setLivePatch(built.patch);
    }
  }

  function handleSectionsInputOrChange(event: React.SyntheticEvent<HTMLDivElement>) {
    setDirty(true);
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const formEl = event.currentTarget.closest('form');
    if (!formEl) return;

    const fieldName = target.getAttribute('name');
    if (fieldName === 'title' && target instanceof HTMLInputElement) {
      const trimmed = target.value.trim();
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
      refreshAutoTitle(formEl, currentCategory, currentBrand);
    }

    syncLiveReadiness(formEl);
  }

  function refreshAutoTitle(
    formEl: HTMLFormElement,
    effectiveCat: EquipmentCategory,
    fallbackBrand: string,
  ) {
    const titleItem = formEl.elements.namedItem('title');
    if (!(titleItem instanceof HTMLInputElement)) return;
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
    }
  }

  function handleDraftCategoryChange(
    event: React.ChangeEvent<HTMLInputElement>,
    nextCat: EquipmentCategory,
  ) {
    setCategoryOverride(nextCat);
    const formEl = event.currentTarget.closest('form');
    let nextBrand = currentBrand;
    if (
      nextBrand &&
      !isBrandSupportedForCategory(nextCat, nextBrand as BrandSlug)
    ) {
      nextBrand = '';
      setBrandOverride('');
      const brandEl = formEl?.elements.namedItem('brand_slug');
      if (brandEl instanceof HTMLSelectElement) {
        brandEl.value = '';
      }
    }
    if (formEl) {
      refreshAutoTitle(formEl, nextCat, nextBrand);
      syncLiveReadiness(formEl);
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

  const renderTextField = (
    key: ListingTextFieldKey,
    options: {
      multiline?: boolean;
      required?: boolean;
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
          <label htmlFor={id}>{t(key)}</label>
          <span className={`field-badge ${options.required ? 'is-required' : 'is-optional'}`}>
            {t(options.required ? 'requiredTag' : 'optionalTag')}
          </span>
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
    key: 'brand_slug' | 'governorate_slug',
    options: readonly string[],
    onSelectChange?: (next: string) => void,
  ) => {
    const err = fieldError(key);
    const id = `listing-field-${key}`;
    const descId = err ? `${id}-desc` : undefined;
    const selectDefault =
      key === 'brand_slug' && !options.includes(currentBrand)
        ? ''
        : key === 'brand_slug'
          ? currentBrand
          : value(key);
    return (
      <div className="form-field" key={key}>
        <div className="field-header">
          <label htmlFor={id}>{t(key)}</label>
          <span className="field-badge is-required">{t('requiredTag')}</span>
        </div>
        <select
          key={key === 'brand_slug' ? `brand-${currentCategory}` : key}
          id={id}
          aria-label={t(key)}
          name={key}
          defaultValue={selectDefault}
          aria-invalid={!!err}
          aria-describedby={descId}
          onChange={(event) => onSelectChange?.(event.target.value)}
        >
          <option value="">{t('choose')}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {key === 'governorate_slug'
                ? account(`governorates.${option}`)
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

  return (
    <section className="editor-workspace">
      <div className="editor-status-bar">
        <p className={`seller-status-badge is-${listing.status} editor-status-pill`}>
          {t('status')}: {t(listing.status)}
        </p>
        <span className="editor-photo-summary-chip" dir="ltr">
          <Camera size={14} aria-hidden />
          <span>
            {effectiveMediaIds.length} / {MAX_LISTING_PHOTOS}
          </span>
        </span>
      </div>

      {state.message && (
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
            {state.message === 'conflict' && (
              <p className="seller-status-action">
                <a
                  className="button secondary seller-inline-btn"
                  href={`/${locale}/account/listings/${listing.id}`}
                >
                  {t('reload')}
                </a>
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
                  <Link
                    href={`/equipment/${listing.id}`}
                    prefetch={false}
                    className="button secondary seller-compact-btn"
                  >
                    <ExternalLink size={15} aria-hidden />
                    <span>{t('dashboardViewPublic')}</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Photo-First Inline 4-Slot Uploader (outside Server Action <form> so binary files never post with FormData) */}
          {editable && (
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
              onListingSync={(next) => {
                setPhotoSync(next);
              }}
            />
          )}

          <form
            action={async (form) => {
              setClearPhotoBannerToken((n) => n + 1);
              setConsentFeedback(null);
              setConfirmingDelete(false);
              await action(form);
              setDirty(false);
              setLivePatch(null);
              setCategoryOverride(null);
              setBrandOverride(null);
              setConditionOverride(null);
              setOfferOverride(null);
              setGovOverride(null);
              setDistrictOverride(null);
              setShoeSizeQuick(null);
              setFormResetSeq((n) => n + 1);
            }}
            className="account-form editor-form"
          >
            <input type="hidden" name="id" value={listing.id} />
            <input type="hidden" name="version" value={effectiveVersion} />
            <input type="hidden" name="locale" value={locale} />

            <fieldset
              disabled={readOnly || busy || state.message === 'conflict'}
              className="listing-fields"
            >
              {editable && (
                <div
                  key={`${formResetSeq}-${state.message ?? 'idle'}`}
                  onChange={handleSectionsInputOrChange}
                  onInput={handleSectionsInputOrChange}
                  className="editor-sections-stack"
                >
                  {/* Section 1: Category-matched Equipment basics */}
                  <div className="seller-card editor-section">
                    <div className="detail-panel-head">
                      <span className="detail-panel-icon" aria-hidden>
                        <Tag size={18} />
                      </span>
                      <div>
                        <h2>{t(`sectionBasicsByCategory.${currentCategory}`)}</h2>
                        <p className="detail-panel-subtitle">
                          {t(`sectionBasicsHintByCategory.${currentCategory}`)}
                        </p>
                      </div>
                    </div>

                    {listing.status === 'draft' && (
                      <div className="form-field">
                        <div className="field-header">
                          <span id="editor-draft-category-label" className="form-label-text">
                            {t('draftCategoryLabel')}
                          </span>
                          <span className="field-hint">{t('draftCategoryHint')}</span>
                        </div>
                        <div
                          role="radiogroup"
                          aria-labelledby="editor-draft-category-label"
                          className="segmented-pills is-four"
                        >
                          {EQUIPMENT_CATEGORIES.map((cat) => (
                            <label
                              key={cat}
                              className={`segmented-pill ${currentCategory === cat ? 'is-active' : ''}`}
                            >
                              <input
                                type="radio"
                                name="category"
                                value={cat}
                                checked={currentCategory === cat}
                                onChange={(e) => handleDraftCategoryChange(e, cat)}
                              />
                              <span>{photos(cat)}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {currentCategory === 'accessories' && (
                      <p className="seller-inline-hint">
                        <Info size={14} aria-hidden />
                        <span>{t('accessoriesCategoryHint')}</span>
                      </p>
                    )}

                    <div className="form-columns">
                      {renderSelectField('brand_slug', categoryConfig.curatedBrands, (next) =>
                        setBrandOverride(next),
                      )}
                      {renderTextField('model', {
                        required: categoryConfig.requiresModel,
                        placeholder: t(`modelPlaceholder.${currentCategory}`),
                      })}
                    </div>

                    {showCustomBrand &&
                      renderTextField('brand_custom', {
                        required: true,
                      })}

                    {categoryConfig.hasShoeSize && (
                      <div className="form-field">
                        <div className="field-header">
                          <label htmlFor="listing-field-shoe_size_eu">{t('shoe_size_eu')}</label>
                          <span className="field-badge is-required">{t('requiredTag')}</span>
                        </div>
                        <div className="editor-quick-chips">
                          <span className="field-hint">{t('quickShoeSizesLabel')}</span>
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
                                  if (formEl) {
                                    refreshAutoTitle(formEl, currentCategory, currentBrand);
                                    syncLiveReadiness(formEl);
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
                        <p
                          id="listing-field-shoe_size_eu-desc"
                          className={fieldError('shoe_size_eu') ? 'field-error' : 'field-hint'}
                        >
                          {fieldError('shoe_size_eu')
                            ? t(fieldError('shoe_size_eu')!)
                            : t('shoeSizeHint')}
                        </p>
                      </div>
                    )}

                    {categoryConfig.extraTextFields
                      .filter((spec) => spec.key !== 'racket_damage_repair_disclosure')
                      .map((spec) =>
                        renderTextField(spec.key, {
                          multiline: spec.multiline,
                          required: spec.key !== 'balls_availability_note',
                          placeholder:
                            spec.key === 'balls_quantity_packaging'
                              ? t('ballsPackagingPlaceholder')
                              : t('ballsAvailabilityPlaceholder'),
                        }),
                      )}

                    {renderTextField('title', {
                      required: true,
                      hint: t('autoTitleHint'),
                      placeholder: t(`titlePlaceholder.${currentCategory}`),
                    })}

                    {renderTextField('description', {
                      multiline: true,
                      required: false,
                      rows: 3,
                    })}

                    {categoryConfig.hasRacketSpecs && (
                      <details
                        className="editor-optional-specs editor-basics-specs"
                        open={specsOpen || hasRacketSpecsOpen || undefined}
                        onToggle={(event) => setSpecsOpen(event.currentTarget.open)}
                      >
                        <summary className="editor-optional-summary">
                          <span>{t('racketSpecsSummary')}</span>
                          <ChevronDown size={18} aria-hidden />
                        </summary>
                        <fieldset className="editor-section editor-racket-specs">
                          <legend className="sr-only">{t('racketSpecs')}</legend>
                          <p className="field-hint">{t('racketSpecsHint')}</p>
                          <div className="form-columns">
                            <div className="form-field">
                              <div className="field-header">
                                <label htmlFor="listing-field-racket_year">{t('racket_year')}</label>
                                <span className="field-badge is-optional">{t('optionalTag')}</span>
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
                                <span className="field-badge is-optional">{t('optionalTag')}</span>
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
                              <span className="field-badge is-optional">{t('optionalTag')}</span>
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
                        </fieldset>
                      </details>
                    )}
                  </div>

                  {/* Section 2: Condition (strictly New / Used + disclosure when Used; no quick-comment chips) */}
                  <div className="seller-card editor-section">
                    <div className="detail-panel-head">
                      <span className="detail-panel-icon" aria-hidden>
                        <ShieldAlert size={18} />
                      </span>
                      <div>
                        <h2>{t('sectionCondition')}</h2>
                        <p className="detail-panel-subtitle">{t('sectionConditionHint')}</p>
                      </div>
                    </div>

                    <div className="form-field">
                      <div className="field-header">
                        <span id="listing-condition-group" className="form-label-text">
                          {t('condition')}
                        </span>
                        <span className="field-badge is-required">{t('requiredTag')}</span>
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

                    {currentCondition === 'new' && (
                      <p className="seller-inline-hint is-positive">
                        <CheckCircle2 size={15} aria-hidden />
                        <span>{t('newConditionZeroHint')}</span>
                      </p>
                    )}

                    {showConditionDisclosure && (
                      <div className="editor-disclosure-block">
                        {renderTextField('condition_disclosure', {
                          multiline: true,
                          required: true,
                          hint:
                            currentCategory === 'rackets' ? t('racketConditionHint') : undefined,
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section 3: Offer & pricing */}
                  <div className="seller-card editor-section">
                    <div className="detail-panel-head">
                      <span className="detail-panel-icon" aria-hidden>
                        <SlidersHorizontal size={18} />
                      </span>
                      <div>
                        <h2>{t('sectionOffer')}</h2>
                        <p className="detail-panel-subtitle">{t('offerHint')}</p>
                      </div>
                    </div>

                    {categoryConfig.supportsSwap ? (
                      <div className="form-field">
                        <div className="field-header">
                          <span id="listing-offer-group" className="form-label-text">
                            {t('offer_type')}
                          </span>
                          <span className="field-badge is-required">{t('requiredTag')}</span>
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
                    ) : (
                      <p className="seller-inline-hint">
                        <Info size={14} aria-hidden />
                        <span>{t('saleOnlyNotice')}</span>
                      </p>
                    )}

                    {showPriceField ? (
                      <>
                        <div className="form-field">
                          <div className="field-header">
                            <label htmlFor="listing-field-price_egp">{t('price_egp')}</label>
                            <span className="field-badge is-required">{t('requiredTag')}</span>
                          </div>
                          <input
                            id="listing-field-price_egp"
                            name="price_egp"
                            type="number"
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
                              state.values
                                ? state.values.is_negotiable === 'on'
                                : listing.is_negotiable
                            }
                          />
                          <span>{t('is_negotiable')}</span>
                        </label>
                      </>
                    ) : (
                      <p className="seller-inline-hint">
                        <Info size={14} aria-hidden />
                        <span>{t('swapNoPriceNotice')}</span>
                      </p>
                    )}

                    {showSwapField &&
                      renderTextField('swap_preference', { multiline: true, required: true })}
                  </div>

                  {/* Section 4: Pickup Location (Pre-filled from profile & collapsed into 1-line chip when ready) */}
                  <div className="seller-card editor-section">
                    <div className="detail-panel-head">
                      <span className="detail-panel-icon" aria-hidden>
                        <MapPin size={18} />
                      </span>
                      <div>
                        <h2>{t('sectionLocation')}</h2>
                        <p className="detail-panel-subtitle">{t('sectionLocationHint')}</p>
                      </div>
                    </div>

                    {locationCollapsed && (
                      <div className="editor-location-summary">
                        <div className="editor-location-summary-text">
                          <MapPin size={16} aria-hidden />
                          <strong>{account(`governorates.${currentGov}`)}</strong>
                          {currentDistrict.trim() && (
                            <span className="editor-location-district">
                              · <bdi>{currentDistrict.trim()}</bdi>
                            </span>
                          )}
                          {isLocationFromProfile && (
                            <span className="seller-pill is-muted">{t('locationFromProfile')}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="button secondary seller-compact-btn"
                          onClick={() => setEditingLocation(true)}
                        >
                          {t('changeLocation')}
                        </button>
                      </div>
                    )}

                    <div className="form-columns" hidden={locationCollapsed}>
                      {renderSelectField('governorate_slug', EGYPT_GOVERNORATES, (next) =>
                        setGovOverride(next),
                      )}
                      {renderTextField('district_text', {
                        required: false,
                        onInput: (next) => setDistrictOverride(next),
                      })}
                    </div>

                    {editingLocation && Boolean(currentGov) && !hasLocationError && (
                      <div className="editor-location-done-row">
                        <button
                          type="button"
                          className="button secondary seller-compact-btn"
                          onClick={() => setEditingLocation(false)}
                        >
                          {t('doneLocation')}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Inline First-Time Seller Storefront & WhatsApp Consent Banner */}
                  {effectiveProfile && !accountDone && (
                    <div className="seller-card editor-inline-consent">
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
                          disabled={isEnablingConsent}
                          onChange={(e) => setWhatsappInput(e.target.value)}
                        />
                      </div>

                      <label className="check-field checkbox-label">
                        <input
                          type="checkbox"
                          checked={consentChecked}
                          disabled={isEnablingConsent}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                        />
                        <span>{t('inlineConsentCheckbox')}</span>
                      </label>

                      {consentFeedback === 'error' && (
                        <p className="field-error">{t('inlineConsentError')}</p>
                      )}

                      <div className="editor-inline-consent-actions">
                        <button
                          type="button"
                          className="button secondary"
                          disabled={isEnablingConsent}
                          onClick={handleEnableInlineConsent}
                        >
                          <span>
                            {isEnablingConsent ? t('inlineConsentSaving') : t('inlineConsentButton')}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {consentFeedback === 'saved' && !state.message && (
                    <div role="status" aria-live="polite" className="seller-feedback-banner is-success">
                      <CheckCircle2 size={16} aria-hidden />
                      <p>{t('inlineConsentSaved')}</p>
                    </div>
                  )}

                  {/* 1-Tap Save, Submit & Delete Actions Card */}
                  <div className="seller-card editor-actions-card">
                    <div className="editor-actions-buttons">
                      <button name="intent" value="submit" className="button primary">
                        <Send size={16} aria-hidden />
                        <span>{t('submit')}</span>
                      </button>
                      <button
                        name="intent"
                        value="save"
                        formNoValidate
                        className="button secondary"
                      >
                        <Save size={16} aria-hidden />
                        <span>{t('save')}</span>
                      </button>
                      {isListingDeletable(listing.status) && !readOnly && (
                        confirmingDelete ? (
                          <div className="seller-delete-confirm-inline">
                            <button
                              name="intent"
                              value="delete"
                              formNoValidate
                              className="button seller-danger-button"
                            >
                              <Trash2 size={16} aria-hidden />
                              <span>{t('deleteConfirm')}</span>
                            </button>
                            <button
                              type="button"
                              className="button secondary"
                              onClick={() => setConfirmingDelete(false)}
                            >
                              <span>{t('deleteCancel')}</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="button secondary seller-delete-trigger"
                            onClick={() => setConfirmingDelete(true)}
                          >
                            <Trash2 size={16} aria-hidden />
                            <span>{t('delete')}</span>
                          </button>
                        )
                      )}
                    </div>
                    <p className="field-hint">{t('saveAndSubmitHint')}</p>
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
                          <button name="intent" value="sold" className="button secondary">
                            <Tag size={15} aria-hidden />
                            <span>{t('markSold')}</span>
                          </button>
                        )}
                        {canMarkListingTraded(listing.category, listing.status, listing.offer_type) && (
                          <button name="intent" value="traded" className="button secondary">
                            <RotateCcw size={15} aria-hidden />
                            <span>{t('markTraded')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isListingArchivable(listing.status) && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t('archive')}</h3>
                      <p className="field-hint">{t('archiveHint')}</p>
                      <button
                        name="intent"
                        value="archive"
                        disabled={dirty}
                        className="button secondary"
                      >
                        <Archive size={15} aria-hidden />
                        <span>{t('archive')}</span>
                      </button>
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
                                <button name="intent" value="relist" className="button primary">
                                  <Send size={15} aria-hidden />
                                  <span>{t('relist')}</span>
                                </button>
                                <button name="intent" value="reopen" className="button secondary">
                                  <RotateCcw size={15} aria-hidden />
                                  <span>{t('reopen')}</span>
                                </button>
                              </>
                            ) : (
                              <button name="intent" value="reopen" className="button primary">
                                <RotateCcw size={15} aria-hidden />
                                <span>{t('reopen')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                  {isListingDeletable(listing.status) && !readOnly && (
                    <div className="seller-card editor-lifecycle-card">
                      <h3>{t('delete')}</h3>
                      <p className="field-hint">{t('deleteHint')}</p>
                      {confirmingDelete ? (
                        <div className="seller-delete-confirm-inline">
                          <button
                            name="intent"
                            value="delete"
                            formNoValidate
                            className="button seller-danger-button"
                          >
                            <Trash2 size={15} aria-hidden />
                            <span>{t('deleteConfirm')}</span>
                          </button>
                          <button
                            type="button"
                            className="button secondary"
                            onClick={() => setConfirmingDelete(false)}
                          >
                            <span>{t('deleteCancel')}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="button secondary seller-delete-trigger"
                          onClick={() => setConfirmingDelete(true)}
                        >
                          <Trash2 size={15} aria-hidden />
                          <span>{t('delete')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
          </form>
        </div>

        {/* Sticky Side Column: Read-Only Photos Summary (only when !editable) & Live Submission Readiness */}
        <aside className="editor-side-column">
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
                      <img
                        src={`/api/media/${mediaId}?variant=thumb`}
                        alt={photos('photoAlt', { number: index + 1 })}
                        width={120}
                        height={90}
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
            <div className="seller-card editor-side-card">
              <div className="detail-panel-head">
                <span className="detail-panel-icon" aria-hidden>
                  <ClipboardCheck size={18} />
                </span>
                <div>
                  <h2>{t('checklistTitle')}</h2>
                  <p className="detail-panel-subtitle">
                    {t('requirementsHint', {
                      count: categoryConfig.minPhotos,
                      max: categoryConfig.maxPhotos,
                    })}
                  </p>
                </div>
              </div>

              <ul className="editor-checklist">
                {readiness.items.map((item) => (
                  <li key={item.key} className={item.done ? 'is-done' : ''}>
                    {item.done ? (
                      <CheckCircle2 size={16} aria-hidden />
                    ) : (
                      <Circle size={16} aria-hidden />
                    )}
                    <span>
                      {t(`checklist.${item.key}`, {
                        min: MIN_LISTING_PHOTOS,
                        max: MAX_LISTING_PHOTOS,
                      })}
                    </span>
                  </li>
                ))}
              </ul>

              {!accountDone && (
                <Link href="/account" className="text-link editor-account-link">
                  {t('dashboardEnableProfileLink')}
                </Link>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
