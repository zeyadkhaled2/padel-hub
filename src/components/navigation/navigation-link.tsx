'use client';

import type { ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { useLinkStatus } from 'next/link';
import { LocalizedLink } from '@/i18n/navigation-base';

function NavigationProgress() {
  const { pending } = useLinkStatus();
  // The router owns this state, including cancelled navigation and back/forward.
  // Portal out of cards: transformed ancestors must not trap the fixed progress line.
  if (!pending) return null;
  return (
    <>
      <span className="link-pending-marker" data-link-pending="" aria-hidden="true" />
      {createPortal(<span className="route-progress" aria-hidden="true" />, document.body)}
    </>
  );
}

export function NavigationLink({ children, ...props }: ComponentProps<typeof LocalizedLink>) {
  return (
    <LocalizedLink {...props}>
      {children}
      <NavigationProgress />
    </LocalizedLink>
  );
}
