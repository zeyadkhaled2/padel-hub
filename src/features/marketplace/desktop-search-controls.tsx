'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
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
  children: ReactNode;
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
    heading: string;
    intro: string;
    search: string;
    placeholder: string;
    searchButton: string;
    clearSearch: string;
    filtersShort: string;
    filtersTitle: string;
    closeFilters: string;
    activeFiltersSr: string;
    category: string;
    allCategories: string;
    browseAllShort: string;
    browseShoesShort: string;
    sort: string;
    condition: string;
    all: string;
    allEgypt: string;
    anyCondition: string;
    minShort: string;
    maxShort: string;
    offer: string;
    priceRange: string;
    min: string;
    max: string;
    priceHint: string;
    shoeSize: string;
    anySize: string;
    brand: string;
    governorate: string;
    applyFilters: string;
    reset: string;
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

export function DesktopSearchControls({
  children,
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
  const [open, setOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const [searchText, setSearchText] = useState(initialValues.q);
  const [rail, setRail] = useState(initialValues);
  const [draft, setDraft] = useState<FilterState>(initialValues);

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

  const activeSortLabel =
    options.sorts.find((opt) => opt.value === initialValues.sort)?.label ??
    options.sorts[0]?.label ??
    labels.sort;

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraft({ ...initialValues, q: searchText });
    }
    setOpen(nextOpen);
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    router.push(
      buildSearchHref(base, {
        ...initialValues,
        q: searchText.trim(),
      }),
    );
  };

  const handleClearSearch = () => {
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
    if (key === 'q') setSearchText('');
    if (key === 'governorate') nextState.zone = '';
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

  const handleCategory = (category: string) => {
    const allowedBrands = options.brandsByCategory[category] ?? options.brandsByCategory[''] ?? [];
    router.push(buildSearchHref(base, {
      ...initialValues,
      q: searchText.trim(),
      category,
      brand: allowedBrands.some((item) => item.value === initialValues.brand) ? initialValues.brand : '',
      size: category === 'shoes' ? initialValues.size : '',
      offer: !category || category === 'rackets' || initialValues.offer !== 'swap'
        ? initialValues.offer
        : '',
    }));
  };

  const handleApplyRail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    router.push(buildSearchHref(base, { ...rail, q: searchText.trim() }));
  };

  return (
    <div className="marketplace-browse">
      <div className="browse-search-hero">
        <div className="browse-intro">
          <h1>{labels.heading}</h1>
          <p>{labels.intro}</p>
        </div>

        <search aria-label={labels.search}>
          <form
            id="desktop-marketplace-search"
            action="#equipment-heading"
            onSubmit={handleSearchSubmit}
            className="browse-search-form"
          >
            <div className="browse-search-input-wrap">
              <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden />
              <input
                id="desktop-marketplace-search-input"
                name="q"
                type="search"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={maxQueryLength}
                aria-label={labels.search}
                placeholder={labels.placeholder}
                className="browse-search-input"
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
            </div>

            <Button type="submit" className="browse-search-submit" aria-label={labels.searchButton}>
              <Search size={17} aria-hidden className="sm:hidden" />
              <span className="hidden sm:inline">{labels.searchButton}</span>
            </Button>
          </form>
        </search>
      </div>

      <div className="browse-catalog">
        {hasLiveFilters && (
          <aside className="browse-filter-rail" aria-label={labels.filtersShort}>
            <div className="browse-filter-title">
              <h2>{labels.filtersShort}</h2>
              {chips.length > 0 && <button type="button" onClick={handleClearAll}>{labels.reset}</button>}
            </div>
            <form className="browse-filter-form" onSubmit={handleApplyRail}>
              <label>
                <span>{labels.governorate}</span>
                <select
                  value={rail.governorate}
                  onChange={(event) => setRail({ ...rail, governorate: event.target.value, zone: '' })}
                >
                  <option value="">{labels.allEgypt}</option>
                  {options.governorates.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </select>
              </label>
              <label>
                <span>{labels.condition}</span>
                <select
                  value={rail.condition}
                  onChange={(event) => setRail({ ...rail, condition: event.target.value })}
                >
                  <option value="">{labels.anyCondition}</option>
                  {options.conditions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </select>
              </label>
              <fieldset>
                <legend>{labels.priceRange}</legend>
                <div className="browse-price-range">
                  {(['min', 'max'] as const).map((field) => (
                    <label key={field}>
                      <span>{field === 'min' ? labels.minShort : labels.maxShort}</span>
                      <input
                        type="number"
                        aria-label={labels[field]}
                        min={priceMin}
                        max={priceMax}
                        step="1"
                        value={rail[field]}
                        onChange={(event) => setRail({ ...rail, [field]: event.target.value })}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button type="submit" variant="outline">{labels.applyFilters}</Button>
            </form>
          </aside>
        )}

        <div className="browse-results">
          <div className="browse-toolbar">
            <div className="browse-categories" role="group" aria-label={labels.category}>
              {[{ value: '', label: labels.allCategories }, ...options.categories].map((opt) => (
                <button
                  key={opt.value || 'all'}
                  type="button"
                  aria-pressed={initialValues.category === opt.value}
                  onClick={() => handleCategory(opt.value)}
                >
                  {opt.value === '' ? labels.browseAllShort : opt.value === 'shoes' ? labels.browseShoesShort : opt.label}
                </button>
              ))}
            </div>
            <div className="browse-toolbar-controls">
              <Sheet open={open} onOpenChange={handleOpenChange}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-9 shrink-0 px-2.5 py-1.5 sm:min-h-11 sm:px-3.5 sm:py-2.5"
                  >
                    <SlidersHorizontal size={16} aria-hidden />
                    <span>{labels.filtersShort}</span>
                    {activeFilterCount > 0 ? (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary/12 px-1.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                        <span aria-hidden>{activeFilterCount}</span>
                        <span className="sr-only">{labels.activeFiltersSr}</span>
                      </span>
                    ) : null}
                  </Button>
                </SheetTrigger>

                <div ref={sortRef} className="relative min-w-0 shrink">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={sortOpen}
                    aria-label={`${labels.sort}: ${activeSortLabel}`}
                    onClick={() => setSortOpen((prev) => !prev)}
                    className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-xl bg-transparent px-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-11"
                  >
                    <ArrowUpDown
                      size={15}
                      className="shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="truncate">{activeSortLabel}</span>
                    <ChevronDown
                      size={14}
                      className={cn(
                        'shrink-0 text-muted-foreground transition-transform',
                        sortOpen && 'rotate-180',
                      )}
                      aria-hidden
                    />
                  </button>

                  {sortOpen && (
                    <div
                      role="listbox"
                      aria-label={labels.sort}
                      className="absolute top-full start-0 z-40 mt-2 min-w-48 rounded-2xl bg-card p-1.5 shadow-xl ring-1 ring-border/60 sm:start-auto sm:end-0"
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
                              {[{ value: '', label: labels.all }, ...options.offers].map(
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
                                <option value="">{labels.all}</option>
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
                                    governorate: event.target.value,
                                    zone: '',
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
                </div>
              </div>

          {chips.length > 0 && (
            <div
              className="browse-active-chips mt-2.5 flex flex-wrap items-center gap-2"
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
          {children}
        </div>
      </div>
    </div>
  );
}
