'use client';

import type { ComponentProps } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

type SiteNavLinkProps = ComponentProps<typeof Link> & {
  href: string;
  exact?: boolean;
};

export function SiteNavLink({
  href,
  exact = false,
  className,
  ...props
}: SiteNavLinkProps) {
  const pathname = usePathname();
  const isActive = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);

  const mergedClassName = [className, isActive ? 'is-active' : undefined]
    .filter(Boolean)
    .join(' ');

  return (
    <Link
      href={href}
      className={mergedClassName || undefined}
      aria-current={isActive ? 'page' : undefined}
      {...props}
    />
  );
}
