"use client";

import type { ComponentType, SVGProps } from "react";
import { useDialog } from "@/components/app/useDialog";
import { InstagramIcon, TelegramIcon } from "@/components/app/icons";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

export type SocialPlatform = "instagram" | "telegram";

// Changes.pdf item 14: rounded card, icon + heading, a few short benefit
// bullets, one primary action, one "Maybe Later" dismiss - explicitly NOT
// the pink/purple gradient treatment shown as the "before" example. Neutral
// icon badge, one accent colour (blue, same as every other primary button in
// the app), design tokens only - the same restrained language SocialModal.tsx
// (the "Follow us" sidebar trigger) already uses, just arranged as a single
// platform's pitch instead of a two-link list.
const CONTENT: Record<
  SocialPlatform,
  { heading: string; href: string; cta: string; bullets: string[]; icon: ComponentType<SVGProps<SVGSVGElement>> }
> = {
  instagram: {
    heading: "Join our Instagram",
    // The founder's account on purpose - see SocialModal.tsx's note.
    href: "https://www.instagram.com/ulugbek_nishonovv/",
    cta: "Follow on Instagram",
    bullets: [
      "Quick SAT tips and score strategies",
      "A behind-the-scenes look at SAT TOP",
      "New features and courses, first",
    ],
    icon: InstagramIcon,
  },
  telegram: {
    heading: "Join our Telegram",
    href: "https://t.me/SAT_Top",
    cta: "Join on Telegram",
    bullets: [
      "Fast answers from our team",
      "Study reminders that keep you on track",
      "First to hear about new mock exams",
    ],
    icon: TelegramIcon,
  },
};

export function SocialNudgeModal({
  platform,
  open,
  onClose,
}: {
  platform: SocialPlatform;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { ref: dialogRef, dialogProps } = useDialog({ open, onClose, labelledBy: "social-nudge-title" });

  if (!open) return null;

  const content = CONTENT[platform];
  const Icon = content.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={onClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-card bg-surface p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-lift text-text">
              <Icon className="h-5 w-5" />
            </span>
            <h2 id="social-nudge-title" className="font-heading text-lg font-semibold text-text">
              {t(content.heading)}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
            aria-label={t("Close")}
          >
            <CloseIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <ul className="mt-4 flex flex-col gap-2">
          {content.bullets.map((bullet) => (
            <li key={bullet} className="flex items-start gap-2.5 text-sm text-text-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-text-3" aria-hidden="true" />
              {t(bullet)}
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-col gap-2">
          <a
            href={content.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110"
          >
            {t(content.cta)}
          </a>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-11 items-center justify-center rounded-control text-sm text-text-2 hover:text-text"
          >
            {t("Maybe later")}
          </button>
        </div>
      </div>
    </div>
  );
}
