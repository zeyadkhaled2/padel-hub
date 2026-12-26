import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';

interface ProductGridSkeletonProps {
  heading: string;
  loadingLabel: string;
}

export function ProductGridSkeleton({ heading, loadingLabel }: ProductGridSkeletonProps) {
  return (
    <section className="market-section" aria-labelledby="equipment-heading">
      <div className="section-heading relative">
        <h1 id="equipment-heading" className="sr-only top-0 start-0">{heading}</h1>
        <p className="result-count" role="status">{loadingLabel}</p>
      </div>
      <div className="product-grid-loading" role="group" aria-busy="true" aria-label={loadingLabel}>
        <div className="listing-grid" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="product-skeleton" key={index}>
              <div className="product-skeleton-image">
                <SkeletonPhotoIcon size={40} />
              </div>
              <div className="listing-content product-skeleton-content">
                <div className="product-skeleton-line product-skeleton-tag" />
                <div className="product-skeleton-line product-skeleton-title" />
                <div className="product-skeleton-line product-skeleton-subtitle" />
                <div className="product-skeleton-line product-skeleton-price" />
                <div className="product-skeleton-footer">
                  <div className="product-skeleton-line" />
                  <div className="product-skeleton-line" />
                </div>
              </div>
            </div>
          ))}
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
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
