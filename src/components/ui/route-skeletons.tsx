'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { SkeletonPhotoIcon } from './skeleton-photo-icon';

function RouteSkeletonShell({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations('shell');
  return (
    <main
      id="main"
      className={`container page-loading route-skeleton-page${className ? ` ${className}` : ''}`}
      aria-busy="true"
    >
      <div role="status" className="route-skeleton-status">
        <span className="page-loading-spinner is-compact" aria-hidden="true" />
        <span>{t('pageLoading')}</span>
      </div>
      <div className="route-skeleton-body" aria-hidden="true">
        {children}
      </div>
    </main>
  );
}

export function AccountProfileSkeleton() {
  return (
    <RouteSkeletonShell>
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-bar is-subtitle" />
      </div>
      <div className="account-skeleton-grid">
        <div className="skeleton-panel">
          <div className="skeleton-profile-head">
            <div className="skeleton-avatar" />
            <div className="skeleton-stack">
              <div className="skeleton-bar is-w60 is-lg" />
              <div className="skeleton-bar is-w40" />
            </div>
          </div>
          <div className="skeleton-pills-row">
            <div className="skeleton-bar is-pill" />
            <div className="skeleton-bar is-pill" />
            <div className="skeleton-bar is-pill is-short" />
          </div>
          <div className="skeleton-bar is-w85" />
          <div className="skeleton-bar is-w65" />
          <div className="skeleton-bar is-button" />
        </div>
        <div className="skeleton-panel is-centered">
          <div className="skeleton-qr-box" />
          <div className="skeleton-circle-actions">
            <div className="skeleton-circle-btn" />
            <div className="skeleton-circle-btn" />
            <div className="skeleton-circle-btn" />
          </div>
        </div>
      </div>
    </RouteSkeletonShell>
  );
}

export function AccountListingsSkeleton() {
  return (
    <RouteSkeletonShell>
      <div className="route-skeleton-header is-split">
        <div className="skeleton-stack">
          <div className="skeleton-bar is-heading" />
          <div className="skeleton-bar is-subtitle" />
        </div>
        <div className="skeleton-bar is-button" />
      </div>
      <div className="listing-grid">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="product-skeleton" key={index}>
            <div className="product-skeleton-image">
              <SkeletonPhotoIcon size={36} />
            </div>
            <div className="listing-content product-skeleton-content">
              <div className="product-skeleton-line product-skeleton-tag" />
              <div className="product-skeleton-line product-skeleton-title" />
              <div className="product-skeleton-line product-skeleton-price" />
              <div className="product-skeleton-footer">
                <div className="product-skeleton-line" />
                <div className="product-skeleton-line" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </RouteSkeletonShell>
  );
}

export function ListingEditorSkeleton() {
  return (
    <RouteSkeletonShell>
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-w25" />
        <div className="skeleton-bar is-heading" />
      </div>
      <div className="skeleton-checklist-bar">
        <div className="skeleton-bar is-pill" />
        <div className="skeleton-bar is-pill" />
        <div className="skeleton-bar is-pill" />
        <div className="skeleton-bar is-pill" />
      </div>
      <div className="skeleton-panel">
        <div className="skeleton-bar is-w35 is-lg" />
        <div className="skeleton-fields-grid">
          <div className="skeleton-field" />
          <div className="skeleton-field" />
          <div className="skeleton-field" />
          <div className="skeleton-field" />
        </div>
      </div>
      <div className="skeleton-panel">
        <div className="skeleton-bar is-w35 is-lg" />
        <div className="skeleton-photo-slots">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="skeleton-photo-slot" key={index}>
              <SkeletonPhotoIcon size={28} />
            </div>
          ))}
        </div>
      </div>
    </RouteSkeletonShell>
  );
}

export function AccountPhotosSkeleton() {
  return (
    <RouteSkeletonShell>
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-bar is-subtitle" />
      </div>
      <div className="listing-grid">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="skeleton-panel" key={index}>
            <div className="skeleton-photo-slot is-tall">
              <SkeletonPhotoIcon size={34} />
            </div>
            <div className="skeleton-bar is-w75 is-lg" />
            <div className="skeleton-bar is-w45" />
          </div>
        ))}
      </div>
    </RouteSkeletonShell>
  );
}

export function AuthCardSkeleton() {
  return (
    <RouteSkeletonShell className="is-auth">
      <div className="skeleton-panel auth-skeleton-card">
        <div className="skeleton-bar is-w55 is-lg" />
        <div className="skeleton-bar is-w85" />
        <div className="skeleton-field" />
        <div className="skeleton-field" />
        <div className="skeleton-bar is-button is-full" />
        <div className="skeleton-bar is-w50 is-center" />
      </div>
    </RouteSkeletonShell>
  );
}

export function EditorialSkeleton() {
  return (
    <RouteSkeletonShell>
      <div className="skeleton-panel is-hero">
        <div className="skeleton-bar is-pill" />
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-bar is-w75" />
      </div>
      <div className="skeleton-editorial-stack">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="skeleton-panel" key={index}>
            <div className="skeleton-bar is-w40 is-lg" />
            <div className="skeleton-bar is-w95" />
            <div className="skeleton-bar is-w85" />
            <div className="skeleton-bar is-w65" />
          </div>
        ))}
      </div>
    </RouteSkeletonShell>
  );
}

export function AdminWorkspaceSkeleton() {
  const t = useTranslations('shell');
  return (
    <div className="admin-root min-h-screen w-full bg-background lg:flex" aria-busy="true">
      <aside
        aria-hidden="true"
        className="w-full shrink-0 bg-card px-4 py-4 shadow-[0_2px_14px_rgba(20,35,75,0.04)] dark:shadow-none lg:flex lg:min-h-screen lg:w-[264px] lg:flex-col lg:gap-5 lg:px-5 lg:py-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="skeleton-bar h-7 w-28" />
          <div className="skeleton-bar h-6 w-14 rounded-full" />
        </div>
        <div className="mt-3 flex gap-2 lg:hidden">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="skeleton-bar h-9 flex-1 rounded-xl" key={index} />
          ))}
        </div>
        <div className="hidden lg:flex lg:flex-col lg:gap-2.5">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="skeleton-bar h-11 w-full rounded-xl" key={index} />
          ))}
        </div>
      </aside>

      <main id="main" className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <div role="status" className="route-skeleton-status mb-5">
          <span className="page-loading-spinner is-compact" aria-hidden="true" />
          <span>{t('pageLoading')}</span>
        </div>

        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6" aria-hidden="true">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="skeleton-bar is-heading" />
              <div className="skeleton-bar is-subtitle" />
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="skeleton-bar is-pill" />
              <div className="skeleton-bar is-pill is-short" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 rounded-[20px] bg-card p-5 shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse"
              >
                <div className="skeleton-bar is-w50" />
                <div className="skeleton-bar h-8 w-20" />
                <div className="skeleton-bar is-w75" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-5 rounded-[20px] bg-card p-6 shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse">
              <div className="skeleton-bar is-w40 is-lg" />
              <div className="grid h-44 grid-cols-7 items-end gap-3 pt-2">
                {['h-[55%]', 'h-[78%]', 'h-[42%]', 'h-[88%]', 'h-[64%]', 'h-[72%]', 'h-[92%]'].map((heightClass, index) => (
                  <div key={index} className="flex h-full items-end gap-1.5">
                    <div className={`w-1/2 rounded-full bg-surface-soft ${heightClass}`} />
                    <div className="h-[40%] w-1/2 rounded-full bg-surface-soft" />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-4 rounded-[20px] bg-card p-6 shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse">
              <div className="skeleton-bar is-w45 is-lg" />
              <div className="flex flex-col divide-y divide-border/40">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="skeleton-bar is-w60" />
                    <div className="skeleton-bar is-w20" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.02fr)_minmax(0,1.18fr)]">
            <div className="flex flex-col gap-4 rounded-[20px] bg-card p-6 shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse">
              <div className="skeleton-bar is-w35 is-lg" />
              <div className="flex flex-wrap items-center gap-6">
                <div className="size-40 shrink-0 rounded-full bg-surface-soft" />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="skeleton-bar is-w75" />
                  <div className="skeleton-bar is-w60" />
                  <div className="skeleton-bar is-w50" />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 rounded-[20px] bg-card p-6 shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse">
              <div className="skeleton-bar is-w40 is-lg" />
              <div className="flex flex-col divide-y divide-border/45">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <div className="skeleton-bar is-w55" />
                    <div className="skeleton-bar is-w25" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
