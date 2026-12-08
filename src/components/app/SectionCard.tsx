import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type SectionCardProps = HTMLAttributes<HTMLDivElement> & {
  /** Lifts the surface on hover, like the dashboard quick-link cards. */
  interactive?: boolean;
};

/**
 * Landing's liquid-glass card: the repo's `.liquid-glass` material
 * (near-transparent fill, 4px frosted blur, masked gradient hairline
 * border) with Landing's 28px radius. Static by design — pair with
 * <Reveal> for entrance animation.
 */
export const SectionCard = forwardRef<HTMLDivElement, SectionCardProps>(
  ({ interactive, className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "liquid-glass relative overflow-hidden rounded-[28px] p-6",
        interactive && "transition-colors duration-300 hover:bg-white/5",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
);
SectionCard.displayName = "SectionCard";
