"use client";

import { useSyncExternalStore } from "react";
import { SunIcon, MoonIcon } from "@/components/app/icons";

export type Theme = "dark" | "light";

const STORAGE_KEY = "sat-top-theme";

export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage - the theme still applies for this visit.
  }
}

// The <html data-theme> attribute is the single source of truth: the inline
// script in the root layout sets it before first paint, and every toggle on
// the page reads the same value. Subscribing to it rather than mirroring it
// into React state keeps them from disagreeing.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function getSnapshot(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function getServerSnapshot(): Theme {
  return "dark";
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [theme, applyTheme];
}

// Sun means "you are in dark, tap for light"; moon is the reverse - the icon
// shows the destination, matching how most apps label this control.
export function ThemeToggle({ className = "", withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [theme, setTheme] = useTheme();
  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className={`flex min-h-11 items-center gap-2 rounded-[2px] ${className}`}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      {withLabel && <span className="text-sm">{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
