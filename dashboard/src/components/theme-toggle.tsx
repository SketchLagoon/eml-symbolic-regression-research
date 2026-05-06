"use client";

/**
 * Two-state theme toggle for the global header. Switches between light
 * and dark via next-themes. The button shows the *destination* state's
 * icon (sun when on dark → click to go light; moon when on light →
 * click to go dark), which matches user expectation that the icon
 * represents what you're switching to.
 *
 * Hydration: next-themes resolves the active theme on the client only,
 * so we render an inert placeholder during SSR / first paint to avoid
 * a hydration mismatch and the brief flash of the wrong icon. The
 * placeholder reserves the same layout footprint so the header doesn't
 * shift when the real toggle mounts.
 */
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-hidden="true"
        tabIndex={-1}
        className="opacity-0 pointer-events-none"
      >
        <Sun />
      </Button>
    );
  }

  const isDark = resolvedTheme === "dark";
  const next = isDark ? "light" : "dark";

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      {isDark ? <Sun /> : <Moon />}
    </Button>
  );
}
