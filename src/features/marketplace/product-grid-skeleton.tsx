import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';
import styles from './marketplace-home.module.css';

interface ProductGridSkeletonProps {
  heading: string;
  loadingLabel: string;
}

export function ProductGridSkeleton({ heading, loadingLabel }: ProductGridSkeletonProps) {
  return (
    <section className="market-section" aria-labelledby="equipment-heading">
      <div className="section-heading relative">
        <h1 id="equipment-heading" className="sr-only top-0 start-0">{heading}</h1>
        <p className="sr-only" role="status">{loadingLabel}</p>
      </div>
      <div className="product-grid-loading" role="group" aria-busy="true" aria-label={loadingLabel}>
        <div className="grid-workspace" aria-hidden="true">
          <aside className="feed-left-sidebar skeleton-sidebar-col">
            <div className="skeleton-sidebar-stack">
              <div className="skeleton-bar is-w40" />
              {Array.from({ length: 5 }, (_, index) => (
                <div className="skeleton-bar is-sidebar-row" key={`cat-${index}`} />
              ))}
              <div className="skeleton-sidebar-divider" />
              <div className="skeleton-bar is-w35" />
              <div className="skeleton-field is-compact" />
              <div className="skeleton-bar is-w60" />
            </div>
          </aside>

          <div className={styles.gridResults}>
            <div className="skeleton-toolbar-row">
              <div className="skeleton-bar is-toolbar-chip" />
              <div className="skeleton-toolbar-icons">
                <div className="skeleton-bar is-toolbar-icon" />
                <div className="skeleton-bar is-toolbar-icon" />
              </div>
            </div>

            <div className="listing-grid">
              {Array.from({ length: 12 }, (_, index) => (
                <div className="listing-card product-skeleton" key={index}>
                  <div className="public-photo product-skeleton-image">
                    <SkeletonPhotoIcon size={36} />
                  </div>
                  <div className="listing-content product-skeleton-content">
                    <div className="product-skeleton-price-row">
                      <div className="product-skeleton-line product-skeleton-price" />
                      <div className="product-skeleton-line product-skeleton-icon" />
                    </div>
                    <div className="product-skeleton-line product-skeleton-title" />
                    <div className="product-skeleton-footer">
                      <div className="product-skeleton-line product-skeleton-seller" />
                      <div className="product-skeleton-line product-skeleton-loc" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FeedStreamSkeleton({ heading, loadingLabel }: ProductGridSkeletonProps) {
  return (
    <section className="market-section" aria-labelledby="equipment-heading">
      <div className="section-heading relative">
        <h1 id="equipment-heading" className="sr-only top-0 start-0">{heading}</h1>
        <p className="sr-only" role="status">{loadingLabel}</p>
      </div>
      <div className="feed-stream-loading" role="group" aria-busy="true" aria-label={loadingLabel}>
        <div className="feed-stream" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="feed-skeleton-card" key={index}>
              <div className="feed-skeleton-header">
                <div className="product-skeleton-line feed-skeleton-avatar" />
                <div className="feed-skeleton-author">
                  <div className="product-skeleton-line feed-skeleton-name" />
                  <div className="product-skeleton-line feed-skeleton-meta" />
                </div>
              </div>
              <div className="product-skeleton-image feed-skeleton-photo">
                <SkeletonPhotoIcon size={40} />
              </div>
              <div className="feed-skeleton-body">
                <div className="product-skeleton-line product-skeleton-title" />
                <div className="product-skeleton-line product-skeleton-price" />
                <div className="product-skeleton-line feed-skeleton-cta" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
