"use client";

import { useSyncExternalStore } from "react";
import { SunIcon, MoonIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// HOW THE SITE LOOKS ON THIS PHONE. Two choices, both kept in the browser:
//   theme   dark, light, or the same as the phone      <html data-theme>
//   page    the sheet a question stands on, white like
//           the real exam unless the student wants it
//           dark. The same in both themes.             <html data-page>
//
// The attributes are the single source of truth. The script in
// src/app/layout.tsx sets them before the first paint, out of the same two
// stored values, and every switch on the site reads them from there. Nothing
// here keeps a copy in React state, so two switches cannot disagree.

export type Theme = "dark" | "light";
export type ThemeChoice = Theme | "system";
export type Page = "white" | "dark";

const THEME_KEY = "sat-top-theme";
const PAGE_KEY = "sat-top-page";

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage - it still applies for this visit.
  }
}

export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  const light = choice === "light" || (choice === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  root.setAttribute("data-theme", light ? "light" : "dark");
  root.toggleAttribute("data-theme-system", choice === "system");
  store(THEME_KEY, choice);
}

export function applyPage(page: Page) {
  if (page === "dark") document.documentElement.setAttribute("data-page", "dark");
  else document.documentElement.removeAttribute("data-page");
  store(PAGE_KEY, page);
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-theme-system", "data-page"],
  });
  return () => observer.disconnect();
}

function themeNow(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function themeChoiceNow(): ThemeChoice {
  return document.documentElement.hasAttribute("data-theme-system") ? "system" : themeNow();
}

function pageNow(): Page {
  return document.documentElement.getAttribute("data-page") === "dark" ? "dark" : "white";
}

// What is on screen: dark or light, whoever decided it.
export function useTheme(): [Theme, (theme: ThemeChoice) => void] {
  return [useSyncExternalStore(subscribe, themeNow, () => "dark"), applyTheme];
}

// What the student chose, for Settings.
export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  return [useSyncExternalStore(subscribe, themeChoiceNow, () => "dark"), applyTheme];
}

export function usePage(): [Page, (page: Page) => void] {
  return [useSyncExternalStore(subscribe, pageNow, () => "white"), applyPage];
}

// Sun means "you are in dark, tap for light"; moon is the reverse - the icon
// shows the destination, matching how most apps label this control.
export function ThemeToggle({ className = "", withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [theme, setTheme] = useTheme();
  const t = useT();
  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={next === "dark" ? t("Switch to dark mode") : t("Switch to light mode")}
      title={next === "dark" ? t("Switch to dark mode") : t("Switch to light mode")}
      className={`flex min-h-11 items-center gap-2 rounded-control ${className}`}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      {withLabel && <span className="text-sm">{theme === "dark" ? t("Light mode") : t("Dark mode")}</span>}
    </button>
  );
}
