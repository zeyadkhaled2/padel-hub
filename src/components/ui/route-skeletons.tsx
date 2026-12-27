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
      <span role="status" className="sr-only">
        {t('pageLoading')}
      </span>
      <div className="route-skeleton-body" aria-hidden="true">
        {children}
      </div>
    </main>
  );
}

/**
 * Matches the redesigned 1240px My Profile layout:
 * compact identity rail -> 2-column workspace (settings + 2 active ads | privacy & account).
 */
export function AccountProfileSkeleton() {
  return (
    <RouteSkeletonShell className="seller-page">
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-heading" />
      </div>

      <div className="skeleton-panel skeleton-profile-rail">
        <div className="skeleton-profile-head">
          <div className="skeleton-avatar is-lg" />
          <div className="skeleton-stack">
            <div className="skeleton-bar is-w45 is-lg" />
            <div className="skeleton-pills-row">
              <div className="skeleton-bar is-pill is-short" />
              <div className="skeleton-bar is-pill is-short" />
            </div>
            <div className="skeleton-bar is-w35" />
          </div>
        </div>
        <div className="skeleton-profile-rail-actions">
          <div className="skeleton-bar is-button" />
          <div className="skeleton-bar is-button" />
        </div>
      </div>

      <div className="account-skeleton-workspace">
        <div className="skeleton-stack">
          <div className="skeleton-panel is-compact">
            <div className="skeleton-bar is-w45 is-lg" />
            <div className="skeleton-bar is-w60" />
          </div>
          <div className="route-skeleton-header is-split">
            <div className="skeleton-bar is-w35 is-lg" />
            <div className="skeleton-bar is-pill" />
          </div>
          {Array.from({ length: 2 }, (_, index) => (
            <div className="skeleton-panel skeleton-profile-ad-row" key={index}>
              <div className="skeleton-row-thumb is-sm">
                <SkeletonPhotoIcon size={24} />
              </div>
              <div className="skeleton-stack">
                <div className="skeleton-bar is-w35 is-lg" />
                <div className="skeleton-bar is-w65" />
                <div className="skeleton-bar is-w25" />
              </div>
            </div>
          ))}
        </div>

        <div className="skeleton-stack">
          <div className="skeleton-bar is-w45 is-lg" />
          <div className="skeleton-panel is-compact">
            <div className="skeleton-bar is-w75" />
          </div>
          <div className="skeleton-bar is-button is-full" />
          <div className="skeleton-panel is-compact">
            <div className="skeleton-bar is-w55" />
            <div className="skeleton-bar is-w75" />
          </div>
        </div>
      </div>
    </RouteSkeletonShell>
  );
}

/**
 * Matches the redesigned My Ads inventory list:
 * compact heading + New ad CTA, single slot-usage/meta row, search + sort bar,
 * and horizontal inventory rows.
 */
export function AccountListingsSkeleton() {
  return (
    <RouteSkeletonShell className="seller-page">
      <div className="skeleton-bar is-w20" />
      <div className="route-skeleton-header is-split">
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-bar is-button" />
      </div>
      <div className="route-skeleton-header is-split">
        <div className="skeleton-bar is-pill" />
        <div className="skeleton-pills-row">
          <div className="skeleton-bar is-pill is-short" />
          <div className="skeleton-bar is-pill is-short" />
        </div>
      </div>
      <div className="skeleton-inventory-controls">
        <div className="skeleton-field is-compact" />
        <div className="skeleton-field is-compact is-select" />
      </div>
      <div className="skeleton-inventory-list">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="skeleton-panel skeleton-inventory-row" key={index}>
            <div className="skeleton-row-thumb">
              <SkeletonPhotoIcon size={28} />
            </div>
            <div className="skeleton-stack">
              <div className="skeleton-pills-row">
                <div className="skeleton-bar is-pill is-short" />
                <div className="skeleton-bar is-pill is-short" />
              </div>
              <div className="skeleton-bar is-w60 is-lg" />
              <div className="skeleton-pills-row">
                <div className="skeleton-bar is-pill" />
                <div className="skeleton-bar is-pill" />
                <div className="skeleton-bar is-pill is-short" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </RouteSkeletonShell>
  );
}

/**
 * Matches the redesigned 2-step Listing Editor:
 * utility header, 2-step tab strip, main form column + readiness guidance sidebar.
 */
export function ListingEditorSkeleton() {
  return (
    <RouteSkeletonShell className="seller-page">
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-w25" />
        <div className="skeleton-bar is-heading" />
      </div>

      <div className="editor-workspace-grid">
        <div className="skeleton-stack">
          <div className="skeleton-two-step-tabs">
            <div className="skeleton-field is-compact" />
            <div className="skeleton-field is-compact" />
          </div>
          <div className="skeleton-panel">
            <div className="skeleton-bar is-w35 is-lg" />
            <div className="skeleton-photo-slots">
              {Array.from({ length: 4 }, (_, index) => (
                <div className="skeleton-photo-slot" key={index}>
                  <SkeletonPhotoIcon size={26} />
                </div>
              ))}
            </div>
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
        </div>

        <aside className="skeleton-panel is-compact">
          <div className="skeleton-bar is-w55 is-lg" />
          <div className="skeleton-bar is-w85" />
          <div className="skeleton-bar is-w75" />
          <div className="skeleton-bar is-w65" />
        </aside>
      </div>
    </RouteSkeletonShell>
  );
}

export function ProductDetailSkeleton() {
  return (
    <RouteSkeletonShell className="detail-page">
      <div className="skeleton-bar is-w25" />
      <div className="skeleton-pdp-grid">
        <div className="skeleton-stack">
          <div className="product-skeleton-image skeleton-pdp-stage">
            <SkeletonPhotoIcon size={48} />
          </div>
          <div className="skeleton-pdp-thumbs">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="skeleton-photo-slot is-thumb" key={index} />
            ))}
          </div>
        </div>

        <div className="skeleton-panel">
          <div className="skeleton-pills-row">
            <div className="skeleton-bar is-pill is-short" />
            <div className="skeleton-bar is-pill is-short" />
          </div>
          <div className="skeleton-bar is-heading" />
          <div className="skeleton-bar is-w40 is-lg" />
          <div className="skeleton-bar is-button is-full" />
          <div className="skeleton-bar is-w85" />
          <div className="skeleton-bar is-w65" />
        </div>
      </div>
    </RouteSkeletonShell>
  );
}

export function CommunitySkeleton() {
  return (
    <RouteSkeletonShell className="seller-page">
      <div className="route-skeleton-header is-split">
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-pills-row">
          <div className="skeleton-bar is-pill" />
          <div className="skeleton-bar is-pill" />
        </div>
      </div>
      <div className="account-skeleton-workspace">
        <div className="skeleton-stack">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="skeleton-panel" key={index}>
              <div className="skeleton-bar is-w35" />
              <div className="skeleton-bar is-w95" />
              <div className="skeleton-bar is-w75" />
              <div className="skeleton-pills-row">
                <div className="skeleton-bar is-pill is-short" />
                <div className="skeleton-bar is-pill is-short" />
              </div>
            </div>
          ))}
        </div>
        <div className="skeleton-panel">
          <div className="skeleton-bar is-w55 is-lg" />
          <div className="skeleton-bar is-w85" />
          <div className="skeleton-field is-tall" />
          <div className="skeleton-bar is-button is-full" />
        </div>
      </div>
    </RouteSkeletonShell>
  );
}

export function PublicProfileSkeleton() {
  return (
    <RouteSkeletonShell className="seller-page">
      <div className="skeleton-panel skeleton-profile-rail">
        <div className="skeleton-profile-head">
          <div className="skeleton-avatar is-lg" />
          <div className="skeleton-stack">
            <div className="skeleton-bar is-w45 is-lg" />
            <div className="skeleton-bar is-w35" />
            <div className="skeleton-bar is-w65" />
          </div>
        </div>
        <div className="skeleton-profile-rail-actions">
          <div className="skeleton-bar is-button" />
        </div>
      </div>
      <div className="listing-grid skeleton-storefront-grid">
        {Array.from({ length: 8 }, (_, index) => (
          <div className="listing-card product-skeleton" key={index}>
            <div className="public-photo product-skeleton-image">
              <SkeletonPhotoIcon size={34} />
            </div>
            <div className="listing-content product-skeleton-content">
              <div className="product-skeleton-line product-skeleton-price" />
              <div className="product-skeleton-line product-skeleton-title" />
              <div className="product-skeleton-line product-skeleton-loc" />
            </div>
          </div>
        ))}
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
