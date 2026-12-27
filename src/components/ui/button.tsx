import type { ComponentProps } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const utilityButtonVariants = cva(
  'inline-flex touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] text-sm font-semibold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.975] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[var(--cta)] text-[var(--cta-text)] hover:bg-[var(--cta-hover)]',
        tonal:
          'border border-border bg-secondary text-secondary-foreground hover:border-[var(--border-strong)] hover:bg-secondary/80',
        outline:
          'border border-border bg-transparent text-foreground hover:border-[var(--border-strong)] hover:bg-secondary',
        ghost: 'text-foreground hover:bg-secondary',
        destructive:
          'bg-destructive text-destructive-foreground hover:opacity-90',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-11 px-4.5 py-2.5',
        sm: 'min-h-9 rounded-[var(--radius-sm)] px-3 text-xs',
        lg: 'min-h-12 px-6 text-base',
        icon: 'size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

// Site variants keep the approved storefront styles; utility variants are used
// for compact tools and existing shadcn controls.
const siteButtonTones = {
  primary: 'primary',
  secondary: 'secondary',
  danger: 'seller-danger-button',
  whatsapp: 'primary is-whatsapp',
} as const;

type UtilityButtonVariant = VariantProps<typeof utilityButtonVariants>['variant'];
type ButtonSize = VariantProps<typeof utilityButtonVariants>['size'];
type SiteButtonVariant = keyof typeof siteButtonTones;
type ButtonVariant = UtilityButtonVariant | SiteButtonVariant;

function isSiteVariant(variant: ButtonVariant | undefined): variant is SiteButtonVariant {
  return typeof variant === 'string' && Object.hasOwn(siteButtonTones, variant);
}

export function buttonVariants({
  variant,
  size,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  if (isSiteVariant(variant)) {
    return cn('button', siteButtonTones[variant], size && size !== 'default' && `button-size-${size}`, className);
  }
  return cn(utilityButtonVariants({ variant, size }), className);
}

export interface ButtonProps extends ComponentProps<'button'> {
  asChild?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  asChild = false,
  className,
  variant,
  size,
  type = 'button',
  ...props
}: ButtonProps) {
  const styles = buttonVariants({ variant, size, className });

  if (asChild) {
    return <Slot data-slot="button" className={styles} {...props} />;
  }

  return <button type={type} data-slot="button" className={styles} {...props} />;
}
