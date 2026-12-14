import type { ReactNode } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import {
  EGYPT_GOVERNORATES,
  EQUIPMENT_CATEGORIES,
  LISTING_CONDITIONS,
  LISTING_PRICE_BOUNDS,
  MAX_SEARCH_QUERY_LENGTH,
  OFFER_TYPES,
  SHOE_SIZES_EU,
  formatBrandLabel,
  getBrandsForCategory,
  type BrandSlug,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { SearchControls } from './search-controls';
import {
  DesktopSearchControls,
  type ActiveChip,
  type FilterOption,
  type FilterState,
} from './desktop-search-controls';
import type { MarketplaceSearchValues } from './types';

interface SearchPanelProps {
  children?: ReactNode;
  variant?: 'desktop' | 'main-mobile';
  query: string;
  category: string;
  sort: string;
  values?: MarketplaceSearchValues;
  base?: '/';
}

export async function SearchPanel({
  children,
  variant = 'desktop',
  query,
  category,
  sort,
  values,
  base = '/',
}: SearchPanelProps) {
  const [t, b, e, a, locale] = await Promise.all([
    getTranslations('market'),
    getTranslations('buyer'),
    getTranslations('listingEditor'),
    getTranslations('account'),
    getLocale(),
  ]);

  const initialValues: FilterState = {
    q: query,
    category,
    sort,
    governorate: values?.governorate ?? '',
    zone: variant === 'desktop' ? values?.zone ?? '' : '',
    brand: values?.brand ?? '',
    condition: values?.condition ?? '',
    offer: values?.offer ?? '',
    min: values?.min ?? '',
    max: values?.max ?? '',
    size: values?.size ?? '',
  };

  const activeFilterCount = [
    initialValues.category,
    initialValues.sort,
    initialValues.size,
    initialValues.governorate,
    initialValues.zone,
    initialValues.brand,
    initialValues.condition,
    initialValues.offer,
    initialValues.min,
    initialValues.max,
  ].filter(Boolean).length;

  const formatBrandOption = (slug: BrandSlug): FilterOption => ({
    value: slug,
    label: slug === 'other' ? e('other') : formatBrandLabel(slug),
  });

  const brandsByCategory: Record<string, FilterOption[]> = {
    '': getBrandsForCategory('').map(formatBrandOption),
    ...Object.fromEntries(
      EQUIPMENT_CATEGORIES.map((cat) => [
        cat,
        getBrandsForCategory(cat).map(formatBrandOption),
      ]),
    ),
  };

  const chips: ActiveChip[] = [];
  const pushChip = (key: keyof FilterState, label: string) => {
    chips.push({
      key,
      label,
      removeAriaLabel: t('removeFilter', { label }),
    });
  };

  if (initialValues.q) pushChip('q', `“${initialValues.q}”`);
  if (initialValues.category) pushChip('category', t(initialValues.category));
  if (initialValues.condition) pushChip('condition', e(initialValues.condition));
  if (initialValues.offer) pushChip('offer', e(initialValues.offer));
  if (initialValues.brand) {
    pushChip(
      'brand',
      initialValues.brand === 'other'
        ? e('other')
        : formatBrandLabel(initialValues.brand as BrandSlug),
    );
  }
  if (initialValues.governorate) {
    pushChip('governorate', a(`governorates.${initialValues.governorate}`));
  }
  if (initialValues.size) {
    pushChip('size', t('euSizeShort', { size: initialValues.size }));
  }
  if (initialValues.min) {
    const parsedMin = Number(initialValues.min);
    pushChip(
      'min',
      t('minPriceLabel', {
        amount: Number.isFinite(parsedMin)
          ? formatAmount(parsedMin, locale)
          : initialValues.min,
      }),
    );
  }
  if (initialValues.max) {
    const parsedMax = Number(initialValues.max);
    pushChip(
      'max',
      t('maxPriceLabel', {
        amount: Number.isFinite(parsedMax)
          ? formatAmount(parsedMax, locale)
          : initialValues.max,
      }),
    );
  }
  if (initialValues.sort) {
    pushChip('sort', t(initialValues.sort));
  }

  const props = {
    base,
    hasLiveFilters: Boolean(values),
    initialValues,
    activeFilterCount,
    maxQueryLength: MAX_SEARCH_QUERY_LENGTH,
    priceMin: LISTING_PRICE_BOUNDS.searchMin,
    priceMax: LISTING_PRICE_BOUNDS.max,
    options: {
        categories: EQUIPMENT_CATEGORIES.map((item) => ({
          value: item,
          label: t(item),
        })),
        sorts: [
          { value: '', label: t('newest') },
          { value: 'low', label: t('low') },
          { value: 'high', label: t('high') },
        ],
        conditions: LISTING_CONDITIONS.map((item) => ({
          value: item,
          label: e(item),
        })),
        offers: OFFER_TYPES.map((item) => ({
          value: item,
          label: e(item),
        })),
        governorates: EGYPT_GOVERNORATES.map((item) => ({
          value: item,
          label: a(`governorates.${item}`),
        })),
        brandsByCategory,
        shoeSizes: SHOE_SIZES_EU.map((size) => String(size)),
    },
    chips,
    labels: {
        heading: t('browseHeading'),
        intro: t('intro'),
        search: t('search'),
        placeholder: t('placeholder'),
        searchButton: t('searchButton'),
        clearSearch: t('clearSearch'),
        filtersShort: t('filtersShort'),
        quickFilters: t('quickFilters'),
        filtersTitle: t('filters'),
        closeFilters: t('closeFilters'),
        activeFiltersSr: t('activeFilters', { count: activeFilterCount }),
        category: t('category'),
        allCategories: t('all'),
        browseAllShort: t('browseAllShort'),
        browseShoesShort: t('browseShoesShort'),
        sort: t('sort'),
        condition: b('condition'),
        all: t('all'),
        allEgypt: t('allEgypt'),
        anyCondition: t('anyCondition'),
        minShort: t('minShort'),
        maxShort: t('maxShort'),
        offer: b('offer'),
        priceRange: variant === 'desktop' ? t('priceRangeEgp') : `${b('min')} / ${b('max')}`,
        min: b('min'),
        max: b('max'),
        priceHint: b('priceHint'),
        shoeSize: e('shoe_size_eu'),
        anySize: b('anySize'),
        brand: b('brand'),
        governorate: b('governorate'),
        applyFilters: t('applyFilters'),
        reset: t('reset'),
    },
  };
  const key = JSON.stringify(initialValues);

  if (variant === 'main-mobile') {
    const mobileChips = chips.flatMap(({ key, ...chip }) => key === 'zone' ? [] : [{ key, ...chip }]);
    return <SearchControls key={key} {...props} chips={mobileChips} />;
  }

  return <DesktopSearchControls key={key} {...props}>{children}</DesktopSearchControls>;
}
