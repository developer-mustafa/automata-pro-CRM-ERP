import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-slate-900 text-white dark:bg-emerald-600 dark:text-white",
        secondary:
          "border-transparent bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
        success:
          "border-transparent bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
        warning:
          "border-transparent bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
        destructive:
          "border-transparent bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
        outline:
          "border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
