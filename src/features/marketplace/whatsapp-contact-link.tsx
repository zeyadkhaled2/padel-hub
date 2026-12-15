'use client';

import type { ComponentProps, MouseEvent } from 'react';

type Props = Omit<ComponentProps<'a'>, 'onClick' | 'onAuxClick'> & {
  listingId: string;
};

export function WhatsAppContactLink({ listingId, ...props }: Props) {
  function recordActivation(event: MouseEvent<HTMLAnchorElement>) {
    event.stopPropagation();
    if (event.defaultPrevented || !event.nativeEvent.isTrusted) return;
    if (event.type === 'auxclick' && event.button !== 1) return;
    // Preserve the actual link and its native navigation even if this write fails.
    void fetch(`/api/analytics/listings/${listingId}/whatsapp-click`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  }

  return <a {...props} onClick={recordActivation} onAuxClick={recordActivation} />;
}
