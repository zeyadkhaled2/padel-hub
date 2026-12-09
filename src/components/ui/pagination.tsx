import type { ComponentProps, HTMLAttributes } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { buttonVariants } from '@/components/ui/button';
import { cn, getPaginationItems, type PaginationToken } from '@/lib/utils';

export { getPaginationItems, type PaginationToken };

export function Pagination({
  className,
  ...props
}: ComponentProps<'nav'>) {
  return (
    <nav
      role="navigation"
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  );
}

export function PaginationContent({
  className,
  ...props
}: HTMLAttributes<HTMLUListElement>) {
  return (
    <ul
      className={cn('m-0 flex list-none flex-wrap items-center justify-center gap-0.5 sm:gap-1.5 p-0', className)}
      {...props}
    />
  );
}

export function PaginationItem({
  className,
  ...props
}: HTMLAttributes<HTMLLIElement>) {
  return <li className={cn('list-none', className)} {...props} />;
}

interface PaginationLinkProps extends ComponentProps<typeof Link> {
  isActive?: boolean;
  size?: 'default' | 'icon';
}

export function PaginationLink({
  className,
  isActive = false,
  size = 'icon',
  prefetch = false,
  ...props
}: PaginationLinkProps) {
  return (
    <Link
      prefetch={prefetch}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        buttonVariants({
          variant: 'ghost',
          size,
        }),
        'min-h-11 rounded-[var(--radius-pill)] tabular-nums',
        size === 'icon' ? 'min-w-9 px-2 sm:min-w-11 sm:px-3' : 'px-2.5 sm:px-4',
        isActive
          ? 'bg-[var(--accent-soft)] font-bold text-[var(--accent)] hover:bg-[var(--accent-soft)]'
          : 'text-foreground hover:bg-secondary',
        className,
      )}
      {...props}
    />
  );
}

interface PaginationDirectionalProps {
  href: ComponentProps<typeof Link>['href'];
  label: string;
  disabled?: boolean;
  className?: string;
}

export function PaginationPrevious({
  href,
  label,
  disabled = false,
  className,
}: PaginationDirectionalProps) {
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        aria-label={label}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'default' }),
          'pointer-events-none min-h-11 min-w-9 rounded-[var(--radius-pill)] px-2 opacity-45 sm:min-w-11 sm:px-4',
          className,
        )}
      >
        <ChevronLeft size={16} className="icon-directional" aria-hidden />
        <span className="hidden sm:inline">{label}</span>
      </span>
    );
  }

  return (
    <PaginationLink
      href={href}
      size="default"
      aria-label={label}
      className={cn('min-w-9 px-2 sm:min-w-11 sm:px-4', className)}
    >
      <ChevronLeft size={16} className="icon-directional" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </PaginationLink>
  );
}

export function PaginationNext({
  href,
  label,
  disabled = false,
  className,
}: PaginationDirectionalProps) {
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        aria-label={label}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'default' }),
          'pointer-events-none min-h-11 min-w-9 rounded-[var(--radius-pill)] px-2 opacity-45 sm:min-w-11 sm:px-4',
          className,
        )}
      >
        <span className="hidden sm:inline">{label}</span>
        <ChevronRight size={16} className="icon-directional" aria-hidden />
      </span>
    );
  }

  return (
    <PaginationLink
      href={href}
      size="default"
      aria-label={label}
      className={cn('min-w-9 px-2 sm:min-w-11 sm:px-4', className)}
    >
      <span className="hidden sm:inline">{label}</span>
      <ChevronRight size={16} className="icon-directional" aria-hidden />
    </PaginationLink>
  );
}

export function PaginationEllipsis({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'flex min-h-11 min-w-6 items-center justify-center text-muted-foreground sm:min-w-9',
        className,
      )}
    >
      <MoreHorizontal size={16} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}
