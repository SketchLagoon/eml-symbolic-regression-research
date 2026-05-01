"use client";

import * as React from "react";
import { Tooltip } from "@base-ui/react/tooltip";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface InfoTooltipProps {
  /** Tooltip body — string or rich content. */
  children: React.ReactNode;
  /** Optional accessible label override (defaults to "More info"). */
  label?: string;
  /** Tooltip max width in px. Default 320 — fits a paragraph + caveat. */
  maxWidth?: number;
  className?: string;
}

/**
 * Subtle info icon that reveals an explanatory tooltip on hover/focus.
 * Designed to drop into `CardAction` so it auto-positions top-right of a card.
 *
 * Hover delay is brief (150ms) so power users aren't slowed; focus opens it
 * immediately for keyboard navigation. Click on the icon also pins the
 * tooltip open (Base UI default).
 */
export function InfoTooltip({
  children,
  label = "More info",
  maxWidth = 320,
  className,
}: InfoTooltipProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        className={cn(
          "inline-flex h-5 w-5 items-center justify-center rounded-full",
          "text-muted-foreground/70 transition-colors",
          "hover:text-foreground hover:bg-muted",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        {/* The Positioner is the outermost portaled wrapper — z-index needs
            to live there to win against Sheet/Dialog at z-50. Putting it
            only on the inner Popup leaves the parent positioner div at
            z-auto, which on some browsers loses the stacking comparison.
            Tailwind's z-[100] gives plenty of headroom. */}
        <Tooltip.Positioner
          sideOffset={6}
          side="top"
          align="end"
          className="z-[100]"
        >
          <Tooltip.Popup
            className={cn(
              "rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md",
              "leading-relaxed",
              "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
              "data-[starting-style]:scale-95 data-[ending-style]:scale-95",
              "transition-[opacity,transform] duration-150",
            )}
            style={{ maxWidth }}
          >
            <Tooltip.Arrow className="fill-popover" />
            {children}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/**
 * Wrap your app once near the root so any number of InfoTooltips share a
 * single delay-coordinated provider (matches Radix-style behavior).
 */
export const InfoTooltipProvider = Tooltip.Provider;
