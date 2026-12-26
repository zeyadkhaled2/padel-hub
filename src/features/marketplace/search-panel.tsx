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
import { zoneSlugSchema } from '@/lib/validation/shared';
import {
  SearchControls,
  type ActiveChip,
  type FilterOption,
  type FilterState,
} from './search-controls';
import type { MarketplaceSearchValues } from './types';

interface SearchPanelProps {
  query: string;
  category: string;
  sort: string;
  values?: MarketplaceSearchValues;
  base?: '/';
}

export async function SearchPanel({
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
    zone: values?.zone ?? '',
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
  const zone = zoneSlugSchema.safeParse(initialValues.zone);
  if (zone.success) pushChip('zone', a(`zones.${zone.data}`));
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
  if (
    initialValues.sort === 'newest' ||
    initialValues.sort === 'low' ||
    initialValues.sort === 'high'
  ) {
    pushChip('sort', t(initialValues.sort));
  }

  return (
    <SearchControls
      key={JSON.stringify(initialValues)}
      base={base}
      hasLiveFilters={Boolean(values)}
      initialValues={initialValues}
      activeFilterCount={activeFilterCount}
      maxQueryLength={MAX_SEARCH_QUERY_LENGTH}
      priceMin={LISTING_PRICE_BOUNDS.searchMin}
      priceMax={LISTING_PRICE_BOUNDS.max}
      options={{
        categories: EQUIPMENT_CATEGORIES.map((item) => ({
          value: item,
          label: t(item),
        })),
        sorts: [
          { value: '', label: t('recommended') },
          { value: 'newest', label: t('newest') },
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
      }}
      chips={chips}
      labels={{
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
        sort: t('sort'),
        condition: b('condition'),
        anyCondition: t('anyCondition'),
        anyOffer: t('anyOffer'),
        allBrands: t('allBrands'),
        allEgypt: t('allEgypt'),
        offer: b('offer'),
        priceRange: t('priceRangeEgp'),
        min: b('min'),
        max: b('max'),
        priceHint: b('priceHint'),
        priceRangeError: b('priceRangeError'),
        shoeSize: e('shoe_size_eu'),
        anySize: b('anySize'),
        brand: b('brand'),
        governorate: b('governorate'),
        applyFilters: t('applyFilters'),
        reset: t('reset'),
        budgetUnder3k: t('budgetUnder3k'),
        budget3kTo6k: t('budget3kTo6k'),
      }}
    />
  );
}
