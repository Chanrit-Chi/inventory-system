import { cva, type VariantProps } from 'class-variance-authority'

/**
 * shadcn-vue Button Variants — KC Shop Emerald Precision Design Tokens
 * - Brand Primary / CTA: #0F766E (Light, WCAG AA 5.5:1 w/ #FFFFFF) / #14B8A6 (Dark, #042F2E ink)
 */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium ' +
    'transition-colors duration-150 ease-out whitespace-nowrap select-none leading-none ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 ' +
    'disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-cta text-cta-foreground font-semibold hover:bg-cta-hover active:bg-cta-active focus-visible:ring-cta/40',
        cta:
          'bg-cta text-cta-foreground font-semibold hover:bg-cta-hover active:bg-cta-active focus-visible:ring-cta/40',
        amber:
          'bg-primary text-primary-foreground font-semibold hover:bg-primary-hover active:bg-primary-active focus-visible:ring-primary/40',
        destructive:
          'bg-destructive text-white hover:bg-[#9F1239] active:bg-[#881337] focus-visible:ring-destructive/40 font-semibold',
        success:
          'bg-[#047857] text-white hover:bg-[#065F46] active:bg-[#064E3B] focus-visible:ring-success/40 font-semibold',
        secondary:
          'bg-card text-foreground border border-border shadow-[0_1px_2px_rgba(15,23,22,0.04)] hover:bg-muted hover:border-border-strong',
        outline:
          'bg-card text-foreground border border-border shadow-[0_1px_2px_rgba(15,23,22,0.04)] hover:bg-muted hover:border-border-strong',
        ghost:
          'bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
        subtle:
          'bg-muted text-secondary-foreground hover:bg-border/70',
        link:
          'bg-transparent text-primary hover:bg-cta-muted font-semibold rounded-md px-2 h-7',
      },
      size: {
        sm: 'h-8 px-3 text-xs rounded-lg',
        md: 'h-9 px-3.5 text-[13px] rounded-lg',
        lg: 'h-10 px-5 text-sm rounded-lg',
        icon: 'h-9 w-9 p-0 rounded-lg',
        'icon-sm': 'h-8 w-8 p-0 text-xs rounded-lg',
        'icon-lg': 'h-10 w-10 p-0 rounded-lg',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
