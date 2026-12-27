'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Clock,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import {
  clearRecentSearches,
  filterBilingualSuggestions,
  getRecentSearchesServerSnapshot,
  getRecentSearchesSnapshot,
  removeRecentSearch,
  saveRecentSearch,
  subscribeRecentSearches,
} from './search-autocomplete';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export type FilterState = {
  q: string;
  category: string;
  sort: string;
  governorate: string;
  zone: string;
  brand: string;
  condition: string;
  offer: string;
  min: string;
  max: string;
  size: string;
};

export type FilterOption = {
  value: string;
  label: string;
};

export type ActiveChip = {
  key: keyof FilterState;
  label: string;
  removeAriaLabel: string;
};

export interface SearchControlsProps {
  base: '/';
  hasLiveFilters: boolean;
  initialValues: FilterState;
  activeFilterCount: number;
  maxQueryLength: number;
  priceMin: number;
  priceMax: number;
  options: {
    categories: FilterOption[];
    sorts: FilterOption[];
    conditions: FilterOption[];
    offers: FilterOption[];
    governorates: FilterOption[];
    brandsByCategory: Record<string, FilterOption[]>;
    shoeSizes: string[];
  };
  chips: ActiveChip[];
  labels: {
    search: string;
    placeholder: string;
    searchButton: string;
    clearSearch: string;
    filtersShort: string;
    quickFilters: string;
    filtersTitle: string;
    closeFilters: string;
    activeFiltersSr: string;
    category: string;
    allCategories: string;
    sort: string;
    condition: string;
    anyCondition: string;
    anyOffer: string;
    allBrands: string;
    allEgypt: string;
    offer: string;
    priceRange: string;
    min: string;
    max: string;
    priceHint: string;
    priceRangeError: string;
    shoeSize: string;
    anySize: string;
    brand: string;
    governorate: string;
    applyFilters: string;
    reset: string;
    budgetUnder3k: string;
    budget3kTo6k: string;
  };
}

function buildSearchHref(base: '/', state: FilterState): string {
  const params = new URLSearchParams();
  const orderedKeys: (keyof FilterState)[] = [
    'q',
    'category',
    'governorate',
    'zone',
    'brand',
    'condition',
    'offer',
    'size',
    'min',
    'max',
    'sort',
  ];

  for (const key of orderedKeys) {
    const val = state[key].trim();
    if (val) params.set(key, val);
  }

  const queryString = params.toString();
  return `${base}${queryString ? `?${queryString}` : ''}#equipment-heading`;
}

const compactSearchQuery = '(max-width: 700px), (max-height: 500px)';
function subscribeCompactSearch(onChange: () => void) {
  const media = window.matchMedia(compactSearchQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function SearchControls({
  base,
  hasLiveFilters,
  initialValues,
  activeFilterCount,
  maxQueryLength,
  priceMin,
  priceMax,
  options,
  chips,
  labels,
}: SearchControlsProps) {
  const router = useRouter();
  const locale = useLocale();
  const tFeed = useTranslations('feed');
  const [open, setOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const sortRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const [searchText, setSearchText] = useState(initialValues.q);
  const [draft, setDraft] = useState<FilterState>(initialValues);
  const [pendingCategory, setPendingCategory] = useState<string | null>(null);
  const [prevCategory, setPrevCategory] = useState(initialValues.category);

  if (prevCategory !== initialValues.category) {
    setPrevCategory(initialValues.category);
    setPendingCategory(null);
  }

  const displayedCategory = pendingCategory ?? initialValues.category;
  const historyTerms = useSyncExternalStore(
    subscribeRecentSearches,
    getRecentSearchesSnapshot,
    getRecentSearchesServerSnapshot,
  );
  const compact = useSyncExternalStore(
    subscribeCompactSearch,
    () => window.matchMedia(compactSearchQuery).matches,
    () => false,
  );
  const recentSearches = compact ? historyTerms.slice(0, 2) : historyTerms;
  const bilingualSuggestions = compact && !searchText.trim()
    ? []
    : filterBilingualSuggestions(searchText);

  const [triedApply, setTriedApply] = useState(false);
  const maxPriceRef = useRef<HTMLInputElement>(null);
  const priceErrorRef = useRef<HTMLParagraphElement>(null);
  const priceErrorId = useId();
  const priceRangeInvalid =
    draft.min !== '' && draft.max !== '' && Number(draft.min) > Number(draft.max);
  const showPriceError = triedApply && priceRangeInvalid;

  useEffect(() => {
    if (!showPriceError) return;
    maxPriceRef.current?.focus();
    priceErrorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [showPriceError]);

  useEffect(() => {
    if (!sortOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (sortRef.current && !sortRef.current.contains(event.target as Node)) {
        setSortOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSortOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [sortOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
        setActiveSuggestionIdx(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [searchOpen]);

  const activeSortLabel =
    options.sorts.find((opt) => opt.value === initialValues.sort)?.label ??
    options.sorts[0]?.label ??
    labels.sort;

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraft({ ...initialValues, q: searchText });
      setTriedApply(false);
    }
    setOpen(nextOpen);
  };

  const submitQueryText = (rawText: string) => {
    const trimmed = rawText.trim();
    if (trimmed) saveRecentSearch(trimmed);
    setSearchText(trimmed);
    setSearchOpen(false);
    setActiveSuggestionIdx(-1);
    router.push(
      buildSearchHref(base, {
        ...initialValues,
        q: trimmed,
      }),
    );
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitQueryText(searchText);
  };

  const selectableQueries = [
    ...(!searchText.trim() ? recentSearches : []),
    ...bilingualSuggestions.map((s) => s.query),
  ];

  const showSuggestions = searchOpen && selectableQueries.length > 0;

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setSearchOpen(true);
      return;
    }
    if (!searchOpen) return;
    if (event.key === 'Escape') {
      setSearchOpen(false);
      setActiveSuggestionIdx(-1);
      return;
    }
    if (event.key === 'ArrowDown' && selectableQueries.length > 0) {
      event.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % selectableQueries.length);
    } else if (event.key === 'ArrowUp' && selectableQueries.length > 0) {
      event.preventDefault();
      setActiveSuggestionIdx((prev) =>
        prev <= 0 ? selectableQueries.length - 1 : prev - 1,
      );
    } else if (event.key === 'Enter' && activeSuggestionIdx >= 0 && selectableQueries[activeSuggestionIdx]) {
      event.preventDefault();
      submitQueryText(selectableQueries[activeSuggestionIdx]);
    }
  };

  const handleCategoryChip = (catValue: string) => {
    const nextCat = displayedCategory === catValue ? '' : catValue;
    const offerStillValid = nextCat === '' || nextCat === 'rackets';
    setPendingCategory(nextCat);
    router.push(
      buildSearchHref(base, {
        ...initialValues,
        q: searchText.trim(),
        category: nextCat,
        size: nextCat === 'shoes' ? initialValues.size : '',
        offer: offerStillValid ? initialValues.offer : '',
      }),
    );
  };

  const handleClearSearch = () => {
    setActiveSuggestionIdx(-1);
    setSearchText('');
    if (initialValues.q) {
      router.push(buildSearchHref(base, { ...initialValues, q: '' }));
    }
  };

  const handleSortChange = (nextSort: string) => {
    router.push(
      buildSearchHref(base, {
        ...initialValues,
        q: searchText.trim(),
        sort: nextSort,
      }),
    );
  };

  const handleDraftCategory = (nextCategory: string) => {
    const allowedBrands =
      options.brandsByCategory[nextCategory] ?? options.brandsByCategory[''] ?? [];
    const brandStillValid = allowedBrands.some((b) => b.value === draft.brand);
    const offerStillValid =
      nextCategory === '' || nextCategory === 'rackets';

    setDraft((prev) => ({
      ...prev,
      category: nextCategory,
      size: nextCategory === 'shoes' ? prev.size : '',
      offer: offerStillValid ? prev.offer : '',
      brand: brandStillValid ? prev.brand : '',
    }));
  };

  const handleApplySheet = () => {
    if (priceRangeInvalid) {
      setTriedApply(true);
      maxPriceRef.current?.focus();
      return;
    }
    setOpen(false);
    router.push(
      buildSearchHref(base, {
        ...draft,
        q: searchText.trim(),
      }),
    );
  };

  const handleClearAll = () => {
    setSearchText('');
    setOpen(false);
    router.push(`${base}#equipment-heading`);
  };

  const handleRemoveChip = (key: keyof FilterState) => {
    const nextState: FilterState = { ...initialValues, [key]: '' };
    if (key === 'governorate') nextState.zone = '';
    if (key === 'q') setSearchText('');
    router.push(buildSearchHref(base, nextState));
  };

  const showOfferPills =
    hasLiveFilters &&
    (draft.category === '' ||
      draft.category === 'rackets' ||
      Boolean(draft.offer));

  const showShoeSize =
    hasLiveFilters && (draft.category === 'shoes' || Boolean(draft.size));

  const draftBrands =
    options.brandsByCategory[draft.category] ??
    options.brandsByCategory[''] ??
    [];

  const budgetPills = [
    { id: 'under-3k', min: '', max: '3000', label: labels.budgetUnder3k },
    { id: '3k-6k', min: '3000', max: '6000', label: labels.budget3kTo6k },
  ];

  return (
    <section className="search-panel mt-1.5 mb-0 sm:my-3" aria-label={labels.search}>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <form
          id="marketplace-search"
          role="search"
          action="#equipment-heading"
          onSubmit={handleSearchSubmit}
          className="relative flex items-center gap-0.5 rounded-xl bg-card p-1 ring-1 ring-border/70 sm:flex-nowrap sm:gap-1.5 sm:rounded-2xl sm:p-1.5"
        >
          <div ref={searchWrapRef} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-transparent px-2 sm:relative sm:px-3">
            <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden />
            <input
              id="marketplace-search-input"
              name="q"
              value={searchText}
              onChange={(event) => {
                setSearchText(event.target.value);
                setSearchOpen(true);
                setActiveSuggestionIdx(-1);
              }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={handleSearchKeyDown}
              enterKeyHint="search"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions}
              aria-controls={showSuggestions ? 'marketplace-search-suggestions' : undefined}
              maxLength={maxQueryLength}
              aria-label={labels.search}
              placeholder={labels.placeholder}
              className="min-h-9 w-full min-w-0 border-0 bg-transparent py-1.5 text-base text-foreground outline-none placeholder:text-muted-foreground/85 sm:min-h-11 sm:py-2"
            />
            {searchText.length > 0 && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={labels.clearSearch}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X size={15} aria-hidden />
              </button>
            )}

            {showSuggestions && (
              <div
                id="marketplace-search-suggestions"
                role="listbox"
                aria-label={tFeed('searchSuggestionsLabel')}
                className="search-autocomplete-popover"
              >
                {!searchText.trim() && recentSearches.length > 0 && (
                  <div className="search-autocomplete-group">
                    <div className="search-autocomplete-head">
                      <span>{tFeed('recentSearches')}</span>
                      <button
                        type="button"
                        className="search-autocomplete-clear"
                        onClick={() => { setActiveSuggestionIdx(-1); clearRecentSearches(); }}
                      >
                        {tFeed('clearRecent')}
                      </button>
                    </div>
                    {recentSearches.map((term, idx) => (
                      <div key={term} className="search-autocomplete-row">
                        <button
                          type="button"
                          role="option"
                          aria-selected={activeSuggestionIdx === idx}
                          className={`search-autocomplete-opt${activeSuggestionIdx === idx ? ' is-active' : ''}`}
                          onClick={() => submitQueryText(term)}
                        >
                          <Clock size={14} className="shrink-0 text-muted-foreground" aria-hidden />
                          <span className="truncate"><bdi>{term}</bdi></span>
                        </button>
                        <button
                          type="button"
                          className="search-autocomplete-remove"
                          aria-label={tFeed('removeRecentItem', { term })}
                          onClick={(event) => {
                            event.stopPropagation();
                            setActiveSuggestionIdx(-1);
                            removeRecentSearch(term);
                          }}
                        >
                          <X size={13} aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {bilingualSuggestions.length > 0 && (
                  <div className="search-autocomplete-group">
                    <div className="search-autocomplete-head">
                      <span>{tFeed('popularSearches')}</span>
                    </div>
                    {bilingualSuggestions.map((item, sIdx) => {
                      const flatIdx = (!searchText.trim() ? recentSearches.length : 0) + sIdx;
                      const label = locale === 'ar' ? item.labelAr : item.labelEn;
                      return (
                        <button
                          key={item.query}
                          type="button"
                          role="option"
                          aria-selected={activeSuggestionIdx === flatIdx}
                          className={`search-autocomplete-opt${activeSuggestionIdx === flatIdx ? ' is-active' : ''}`}
                          onClick={() => submitQueryText(item.query)}
                        >
                          <Sparkles size={14} className="shrink-0 text-primary" aria-hidden />
                          <span className="truncate"><bdi>{label}</bdi></span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <span
            aria-hidden
            className="hidden h-6 w-px shrink-0 bg-border/60 sm:block"
          />

          <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-1.5">
            <div ref={sortRef} className="relative min-w-0 shrink">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={sortOpen}
                aria-label={`${labels.sort}: ${activeSortLabel}`}
                title={`${labels.sort}: ${activeSortLabel}`}
                onClick={() => setSortOpen((prev) => !prev)}
                className="inline-flex min-h-11 min-w-11 max-w-full items-center justify-center gap-1.5 rounded-xl bg-transparent px-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ArrowUpDown
                  size={16}
                  className={cn(
                    'shrink-0',
                    initialValues.sort ? 'text-primary' : 'text-muted-foreground',
                  )}
                  aria-hidden
                />
                <span className="hidden truncate sm:inline">{activeSortLabel}</span>
                <ChevronDown
                  size={14}
                  className={cn(
                    'hidden shrink-0 text-muted-foreground transition-transform sm:block',
                    sortOpen && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>

              {sortOpen && (
                <div
                  role="listbox"
                  aria-label={labels.sort}
                  className="absolute top-full end-0 z-40 mt-2 min-w-48 rounded-2xl bg-card p-1.5 shadow-xl ring-1 ring-border/60"
                >
                  {options.sorts.map((opt) => {
                    const active = initialValues.sort === opt.value;
                    return (
                      <button
                        key={opt.value || 'recommended'}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setSortOpen(false);
                          handleSortChange(opt.value);
                        }}
                        className={cn(
                          'flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-start text-sm font-medium transition-colors',
                          active
                            ? 'bg-secondary/80 font-semibold text-primary'
                            : 'text-foreground hover:bg-secondary/60',
                        )}
                      >
                        <span>{opt.label}</span>
                        {active && (
                          <Check size={15} className="shrink-0 text-primary" aria-hidden />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <SheetTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                aria-label={activeFilterCount ? `${labels.filtersShort}, ${labels.activeFiltersSr}` : labels.filtersShort}
                className="min-h-11 min-w-11 shrink-0 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5"
              >
                <SlidersHorizontal size={16} aria-hidden />
                <span className="hidden sm:inline">{labels.filtersShort}</span>
                {activeFilterCount > 0 ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary/12 px-1.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                    <span aria-hidden>{activeFilterCount}</span>
                    <span className="sr-only">{labels.activeFiltersSr}</span>
                  </span>
                ) : null}
              </Button>
            </SheetTrigger>

            <Button
              type="submit"
              variant="default"
              aria-label={labels.searchButton}
              title={labels.searchButton}
              className="min-h-11 min-w-11 shrink-0 px-2.5 py-1.5 sm:px-4 sm:py-2.5"
            >
              <Search size={17} aria-hidden />
            </Button>
          </div>
        </form>

        <SheetContent closeLabel={labels.closeFilters}>
          <SheetHeader>
            <SheetTitle>{labels.filtersTitle}</SheetTitle>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-4 py-3.5 sm:px-5 sm:py-4">
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {labels.category}
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[{ value: '', label: labels.allCategories }, ...options.categories].map(
                  (opt) => {
                    const active = draft.category === opt.value;
                    return (
                      <button
                        key={opt.value || 'all'}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleDraftCategory(opt.value)}
                        className={cn(
                          'inline-flex min-h-10 w-full items-center justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-center text-[13px] font-semibold transition-colors',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/70 bg-secondary/50 text-foreground hover:bg-secondary',
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  },
                )}
              </div>
            </fieldset>

            {hasLiveFilters && (
              <>
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {labels.condition}
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {[{ value: '', label: labels.anyCondition }, ...options.conditions].map(
                      (opt) => {
                        const active = draft.condition === opt.value;
                        return (
                          <button
                            key={opt.value || 'all'}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, condition: opt.value }))
                            }
                            className={cn(
                              'inline-flex min-h-10 w-full items-center justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-center text-[13px] font-semibold transition-colors',
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border/70 bg-secondary/50 text-foreground hover:bg-secondary',
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      },
                    )}
                  </div>
                </fieldset>

                {showOfferPills && (
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      {labels.offer}
                    </legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[{ value: '', label: labels.anyOffer }, ...options.offers].map(
                        (opt) => {
                          const active = draft.offer === opt.value;
                          return (
                            <button
                              key={opt.value || 'all'}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                setDraft((prev) => ({ ...prev, offer: opt.value }))
                              }
                              className={cn(
                                'inline-flex min-h-10 w-full items-center justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-center text-[13px] font-semibold transition-colors',
                                active
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border/70 bg-secondary/50 text-foreground hover:bg-secondary',
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </fieldset>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {labels.priceRange}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={labels.quickFilters}>
                    {budgetPills.map((pill) => {
                      const active = draft.min === pill.min && draft.max === pill.max;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          aria-pressed={active}
                          className={cn(
                            'inline-flex min-h-10 w-full items-center justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-center text-[13px] font-semibold transition-colors',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border/70 bg-secondary/50 text-foreground hover:bg-secondary',
                          )}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              min: active ? '' : pill.min,
                              max: active ? '' : pill.max,
                            }))
                          }
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
                      <span>{labels.min}</span>
                      <input
                        type="number"
                        name="min"
                        min={priceMin}
                        max={priceMax}
                        step="1"
                        value={draft.min}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, min: event.target.value }))
                        }
                        className="min-h-11 w-full rounded-xl border-0 bg-secondary/65 px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
                      <span>{labels.max}</span>
                      <input
                        type="number"
                        name="max"
                        ref={maxPriceRef}
                        aria-invalid={showPriceError || undefined}
                        aria-describedby={showPriceError ? priceErrorId : undefined}
                        min={priceMin}
                        max={priceMax}
                        step="1"
                        value={draft.max}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, max: event.target.value }))
                        }
                        className="min-h-11 w-full rounded-xl border-0 bg-secondary/65 px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      />
                    </label>
                  </div>
                  {showPriceError && (
                    <p ref={priceErrorRef} id={priceErrorId} role="alert" className="text-xs font-semibold text-status-danger">
                      {labels.priceRangeError}
                    </p>
                  )}
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {labels.priceHint}
                  </p>
                </div>

                {showShoeSize && (
                  <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <span>{labels.shoeSize}</span>
                    <div className="relative flex items-center">
                      <select
                        aria-label={labels.shoeSize}
                        name="size"
                        value={draft.size}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, size: event.target.value }))
                        }
                        style={{ WebkitAppearance: 'none', appearance: 'none' }}
                        className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border-0 bg-secondary/65 ps-3.5 pe-9 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <option value="">{labels.anySize}</option>
                        {options.shoeSizes.map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={15}
                        className="pointer-events-none absolute end-3 text-muted-foreground"
                        aria-hidden
                      />
                    </div>
                  </label>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <span>{labels.brand}</span>
                    <div className="relative flex items-center">
                      <select
                        aria-label={labels.brand}
                        name="brand"
                        value={draft.brand}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, brand: event.target.value }))
                        }
                        style={{ WebkitAppearance: 'none', appearance: 'none' }}
                        className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border-0 bg-secondary/65 ps-3.5 pe-9 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <option value="">{labels.allBrands}</option>
                        {draftBrands.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={15}
                        className="pointer-events-none absolute end-3 text-muted-foreground"
                        aria-hidden
                      />
                    </div>
                  </label>

                  <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <span>{labels.governorate}</span>
                    <div className="relative flex items-center">
                      <select
                        aria-label={labels.governorate}
                        name="governorate"
                        value={draft.governorate}
                        onChange={(event) =>
                          setDraft((prev) => ({
                            ...prev,
                            governorate: event.target.value, zone: '',
                          }))
                        }
                        style={{ WebkitAppearance: 'none', appearance: 'none' }}
                        className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border-0 bg-secondary/65 ps-3.5 pe-9 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <option value="">{labels.allEgypt}</option>
                        {options.governorates.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={15}
                        className="pointer-events-none absolute end-3 text-muted-foreground"
                        aria-hidden
                      />
                    </div>
                  </label>
                </div>
              </>
            )}

            <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <span>{labels.sort}</span>
              <div className="relative flex items-center">
                <select
                  aria-label={labels.sort}
                  name="sort"
                  value={draft.sort}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, sort: event.target.value }))
                  }
                  style={{ WebkitAppearance: 'none', appearance: 'none' }}
                  className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border-0 bg-secondary/65 ps-3.5 pe-9 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {options.sorts.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={15}
                  className="pointer-events-none absolute end-3 text-muted-foreground"
                  aria-hidden
                />
              </div>
            </label>
          </div>

          <SheetFooter>
            <Button
              type="button"
              variant="ghost"
              className="flex-1"
              onClick={handleClearAll}
            >
              {labels.reset}
            </Button>
            <Button
              type="button"
              variant="default"
              className="flex-1"
              onClick={handleApplySheet}
            >
              {labels.applyFilters}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {hasLiveFilters && (
        <div
          className="category-chip-bar"
          role="group"
          aria-label={tFeed('categoriesHeading')}
        >
          <button
            type="button"
            aria-pressed={displayedCategory === ''}
            onClick={() => handleCategoryChip('')}
            className={`category-chip-pill${displayedCategory === '' ? ' is-active' : ''}`}
          >
            <span>{tFeed('chipAll')}</span>
          </button>
          {options.categories.map((cat) => {
            const active = displayedCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleCategoryChip(cat.value)}
                className={`category-chip-pill${active ? ' is-active' : ''}`}
              >
                <span>{cat.value === 'shoes' ? tFeed('chipShoes') : cat.value === 'balls' ? tFeed('chipBalls') : cat.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {chips.length > 0 && (
        <div
          className="mt-2.5 flex flex-wrap items-center gap-2"
          aria-label={labels.activeFiltersSr}
        >
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-label={chip.removeAriaLabel}
              onClick={() => handleRemoveChip(chip.key)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-secondary/80 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              <span>{chip.label}</span>
              <X size={13} className="text-muted-foreground" aria-hidden />
            </button>
          ))}
          {chips.length > 1 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex min-h-9 items-center px-2 text-xs font-semibold text-primary underline underline-offset-4 hover:opacity-80"
            >
              {labels.reset}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
