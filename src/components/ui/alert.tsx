import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-sm font-semibold',
  {
    variants: {
      variant: {
        default: 'border-border bg-card text-foreground',
        info: 'border-border bg-accent text-accent-foreground',
        success: 'border-transparent bg-status-success-bg text-status-success',
        warning: 'border-transparent bg-status-warn-bg text-status-warn',
        destructive: 'border-transparent bg-status-danger-bg text-status-danger',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {}

function Alert({ className, variant, ...props }: AlertProps) {
  return <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p data-slot="alert-title" className={cn('font-bold leading-snug', className)} {...props} />;
}

function AlertDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p data-slot="alert-description" className={cn('text-xs font-medium opacity-90', className)} {...props} />;
}

export { Alert, AlertDescription, AlertTitle };
