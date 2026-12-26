"use client";

import { useDialog } from "@/components/app/useDialog";
import { InstagramIcon, TelegramIcon } from "@/components/app/icons";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

const SOCIAL_LINKS = [
  // DELIBERATE, and not a mistake to "fix" again. The in-app Follow us points
  // at the founder's personal Instagram while the public landing page points at
  // the brand account - the owner confirmed that is what he wants. An audit
  // flagged the difference as an inconsistency and it was briefly changed to
  // the brand handle; he reverted it. Two surfaces, two audiences.
  { label: "Instagram", handle: "@ulugbek_nishonovv", href: "https://www.instagram.com/ulugbek_nishonovv/", icon: InstagramIcon },
  { label: "Telegram", handle: "@SAT_Top", href: "https://t.me/SAT_Top", icon: TelegramIcon },
];

// Was a permanent "Social" section in the sidebar, two full-width text links
// eating vertical space above the fold on every screen. Now a popup opened
// on demand from one compact trigger - see the "Follow us" button in
// Sidebar.tsx - so the sidebar spends its height on practice, not on links a
// student taps once.
export function SocialModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const { ref: dialogRef, dialogProps } = useDialog({ open, onClose, labelledBy: "social-modal-title" });

  if (!open) return null;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="animate-scale-in w-full max-w-sm rounded-card bg-surface p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="social-modal-title" className="font-heading text-lg font-semibold text-text">
            {t("Follow SAT TOP")}
          </h2>
          <button
            onClick={onClose}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
            aria-label={t("Close")}
          >
            <CloseIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <ul className="flex flex-col gap-2">
          {SOCIAL_LINKS.map((s) => {
            const Icon = s.icon;
            return (
              <li key={s.label}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-14 items-center gap-3 rounded-control border border-divider px-4 transition-colors hover:border-blue"
                >
                  <Icon className="shrink-0 text-text-2" />
                  <span>
                    <span className="block text-sm text-text">{s.label}</span>
                    <span className="block text-xs text-text-3">{s.handle}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
