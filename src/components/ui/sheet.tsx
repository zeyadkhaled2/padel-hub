'use client';

import type { ComponentProps, HTMLAttributes } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

export function SheetOverlay({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        'sheet-overlay fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px]',
        className,
      )}
      {...props}
    />
  );
}

interface SheetContentProps
  extends ComponentProps<typeof DialogPrimitive.Content> {
  closeLabel?: string;
}

export function SheetContent({
  className,
  children,
  closeLabel = 'Close',
  ...props
}: SheetContentProps) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        className={cn(
          'sheet-content overscroll-contain fixed z-50 flex flex-col bg-card text-foreground shadow-2xl outline-none',
          'inset-x-0 bottom-0 max-h-[86dvh] rounded-t-[24px] border-t border-border/50',
          'sm:inset-x-auto sm:inset-y-0 sm:end-0 sm:h-full sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none sm:border-t-0 sm:border-s',
          className,
        )}
        {...props}
      >
        <div className="sheet-grabber-wrap sm:hidden" aria-hidden="true">
          <span className="sheet-grabber" />
        </div>
        {children}
        <DialogPrimitive.Close
          aria-label={closeLabel}
          className="absolute top-5 sm:top-2 end-3 inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ring"
        >
          <X size={18} aria-hidden />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </SheetPortal>
  );
}

export function SheetHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex min-h-13 flex-col justify-center gap-0.5 border-b border-border/45 px-5 py-3.5 pe-14 text-start',
        className,
      )}
      {...props}
    />
  );
}

export function SheetFooter({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 border-t border-border/45 bg-card px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]',
        className,
      )}
      {...props}
    />
  );
}

export function SheetTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('text-lg font-bold leading-snug text-foreground', className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('text-xs leading-relaxed text-muted-foreground', className)}
      {...props}
    />
  );
}
