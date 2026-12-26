"use client";

import { GlobeIcon } from "@/components/app/icons";
import { useLocale, useSetLocale, useT } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/locale";

// Each language is named in itself ("English", "O'zbekcha"), never translated:
// a student who landed in the wrong language has to recognise their own.
export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", uz: "O'zbekcha" };

/** One tap to the other language, for the sidebar and the phone's More menu. */
export function LanguageToggle({ className = "", onDone }: { className?: string; onDone?: () => void }) {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useT();
  const next: Locale = locale === "uz" ? "en" : "uz";
  return (
    <button
      type="button"
      lang={next}
      onClick={() => {
        setLocale(next);
        onDone?.();
      }}
      aria-label={`${LANGUAGE_NAMES[next]} · ${t("Change language")}`}
      title={t("Change language")}
      className={`flex min-h-11 items-center gap-2 rounded-control ${className}`}
    >
      <GlobeIcon />
      <span className="text-sm">{LANGUAGE_NAMES[next]}</span>
    </button>
  );
}

/** Both languages side by side, the current one pressed, for Settings. */
export function LanguageChoice() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useT();
  return (
    <div role="group" aria-label={t("Language")} className="inline-flex rounded-control border border-input-border p-1">
      {(Object.keys(LANGUAGE_NAMES) as Locale[]).map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={locale === option}
          onClick={() => locale !== option && setLocale(option)}
          className={`min-h-11 rounded-control px-4 text-sm transition-colors ${
            locale === option ? "bg-lift font-semibold text-text" : "text-text-2 hover:bg-canvas hover:text-text"
          }`}
        >
          {LANGUAGE_NAMES[option]}
        </button>
      ))}
    </div>
  );
}
