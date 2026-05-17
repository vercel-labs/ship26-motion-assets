import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * SectionHeader — a small, muted, uppercase header used to group
 * controls into named sections (Appearance, Screen Transitions, etc.).
 *
 * One source of truth so headers across the app stay consistent.
 * For *field* labels (Color, Size, Reshape duration, …) use the
 * shadcn `<Label>` component instead — those are styled differently
 * on purpose (smaller-uppercase vs tracking-widest column header).
 */
export const SectionHeader = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement>
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    className={cn(
      "text-[10px] font-mono uppercase tracking-widest text-muted-foreground",
      className,
    )}
    {...props}
  />
));
SectionHeader.displayName = "SectionHeader";
