import * as React from 'react';
import { cn } from '@/lib/utils';

function NativeSelect({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      data-slot="select"
      className={cn(
        'flex min-h-11 w-full min-w-0 rounded-xl border border-transparent bg-background px-3 py-2 text-sm font-medium text-foreground ring-1 ring-inset ring-border/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
