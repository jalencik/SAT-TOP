"use client";

import { useT } from "@/lib/i18n/client";

// The browser's own print, which is also how a phone saves a page as a PDF to
// send on Telegram. Nothing is uploaded anywhere.
export function PrintButton({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`flex min-h-11 items-center justify-center rounded-control border border-input-border px-4 text-sm font-medium text-text hover:bg-lift print:hidden ${className}`}
    >
      {t("Save as PDF or print")}
    </button>
  );
}
