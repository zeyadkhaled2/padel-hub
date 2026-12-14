import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';

interface ProductGridSkeletonProps {
  heading: string;
  mobileHeading?: string;
  loadingLabel: string;
}

export function ProductGridSkeleton({ heading, mobileHeading, loadingLabel }: ProductGridSkeletonProps) {
  return (
    <section className="market-section" aria-labelledby="equipment-heading">
      <div className="section-heading">
        <div>
          <h2 id="equipment-heading">
            {mobileHeading ? (
              <>
                <span className="browse-mobile-heading">{mobileHeading}</span>
                <span className="browse-desktop-heading">{heading}</span>
              </>
            ) : heading}
          </h2>
        </div>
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
