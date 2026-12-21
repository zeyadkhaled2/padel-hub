import { MapPin } from 'lucide-react';

interface ListingPlaceTimeProps {
  locationLabel?: string | null;
  timeLabel?: string | null;
  today?: boolean;
  tooltip?: string;
  className?: string;
  showPin?: boolean;
}

export function ListingPlaceTime({
  locationLabel,
  timeLabel,
  today = false,
  tooltip,
  className,
  showPin = false,
}: ListingPlaceTimeProps) {
  const place = locationLabel?.trim();
  const time = timeLabel?.trim();
  if (!place && !time) return null;

  return (
    <span className={className ? `listing-place-time ${className}` : 'listing-place-time'}>
      {place && showPin ? <MapPin size={13} aria-hidden="true" /> : null}
      {place ? <bdi className="listing-place-time-label">{place}</bdi> : null}
      {place && time ? <span className="listing-place-time-separator" aria-hidden="true">·</span> : null}
      {time ? (
        <span className="listing-place-time-value" data-listing-today={today || undefined} title={tooltip}>
          <bdi>{time}</bdi>
        </span>
      ) : null}
    </span>
  );
}
