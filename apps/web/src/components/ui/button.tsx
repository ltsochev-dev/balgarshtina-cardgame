import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors disabled:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent font-extrabold hover:bg-accent-hover',
        outline: 'border border-border bg-transparent text-foreground hover:bg-surface',
        ghost: 'bg-transparent text-foreground hover:bg-surface',
        quiet: 'border border-border bg-surface text-muted',
        danger: 'border border-danger/40 bg-transparent text-danger hover:bg-danger/10',
      },
      size: {
        lg: 'h-13 rounded-button px-7 text-base',
        md: 'h-11 rounded-xl px-4 text-sm',
        sm: 'h-9 rounded-lg px-3 text-sm',
        icon: 'size-11 rounded-xl',
      },
    },
    compoundVariants: [
      { variant: 'primary', className: 'disabled:bg-surface disabled:text-muted' },
    ],
    defaultVariants: { variant: 'primary', size: 'lg' },
  },
);

export function Button({
  className,
  variant,
  size,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
