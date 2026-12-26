"use client";

import { FigureThemeToggle } from "@/components/app/FigureThemeToggle";
import {
  usePage,
  useThemeChoice,
  type Page,
  type ThemeChoice,
} from "@/components/app/ThemeToggle";
import type { FigureTheme } from "@/lib/profile";
import { useT } from "@/lib/i18n/client";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

const PAGES: { value: Page; label: string }[] = [
  { value: "white", label: "White" },
  { value: "dark", label: "Dark" },
];

// HOW THE SITE LOOKS, for the student who wants to choose. The same two choices
// are on the sun in the menus and under More on a question; here they have all
// their options and say what they do.
export function AppearanceSettings({ figureTheme }: { figureTheme: FigureTheme }) {
  const t = useT();
  const [theme, setTheme] = useThemeChoice();
  const [page, setPage] = usePage();

  return (
    <div className="flex flex-col gap-6 rounded-card bg-surface p-5">
      <Choice
        title={t("App")}
        help={t("System follows your phone or computer.")}
        options={THEMES}
        value={theme}
        onChange={setTheme}
      />
      <Choice
        title={t("Question pages")}
        help={t("White looks like the real exam. Dark is easier on the eyes at night.")}
        options={PAGES}
        value={page}
        onChange={setPage}
      />
      {/* Only on a dark page is there anything to choose: graphs come in black
          ink, and a white page shows them as they are. A switch that changes
          nothing would only raise a question. */}
      {page === "dark" && <FigureThemeToggle figureTheme={figureTheme} />}
    </div>
  );
}

function Choice<T extends string>({
  title,
  help,
  options,
  value,
  onChange,
}: {
  title: string;
  help: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const t = useT();
  return (
    <div role="group" aria-label={title}>
      <p className="font-medium text-text">{title}</p>
      <p className="mt-0.5 text-sm text-text-2">{help}</p>
      <div className="mt-3 grid auto-cols-fr grid-flow-col gap-1 rounded-control bg-canvas p-1 sm:max-w-sm">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-11 rounded-chip px-3 text-base ${
              value === o.value ? "bg-picked font-medium text-on-picked" : "text-text-2 hover:text-text"
            }`}
          >
            {t(o.label)}
          </button>
        ))}
      </div>
    </div>
  );
}
