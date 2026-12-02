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
  return (
    <RouteSkeletonShell>
      <div className="route-skeleton-header">
        <div className="skeleton-bar is-heading" />
        <div className="skeleton-bar is-subtitle" />
      </div>
      <div className="admin-skeleton-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="admin-skeleton-card" key={index} />
        ))}
      </div>
      <div className="skeleton-panel">
        <div className="skeleton-bar is-w35 is-lg" />
        <div className="skeleton-table-rows">
          {Array.from({ length: 5 }, (_, index) => (
            <div className="skeleton-table-row" key={index}>
              <div className="skeleton-bar is-w45" />
              <div className="skeleton-bar is-w20" />
              <div className="skeleton-bar is-w25" />
            </div>
          ))}
        </div>
      </div>
    </RouteSkeletonShell>
  );
}
