'use client';

import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';

export function isAdminRoutePath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function SiteChrome({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();

  if (isAdminRoutePath(pathname)) {
    return <div className="admin-root">{children}</div>;
  }

  return (
    <div className="site-shell">
      {header}
      {children}
      {footer}
    </div>
  );
}
