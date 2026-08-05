"use client";

import { MessageIcon } from "@/components/app/icons";

// A real in-app live chat (with "admin is online" presence) is exactly the
// class of feature the project's own risk review flags as unmaintainable by
// a non-coder when it breaks silently. This keeps the UX New Infrastructure
// describes - a right-side panel with quick reply options - but each option
// hands off to a real person on Telegram instead of a backend to babysit.
const QUICK_REPLIES = [
  { label: "Want to know the current available courses?", text: "Salom! Hozirgi mavjud kurslar haqida bilmoqchi edim." },
  { label: "Give feedback about lesson quality", text: "Salom! Darslar sifati haqida fikr bildirmoqchi edim." },
  { label: "Feedback about the website", text: "Salom! Sayt haqida fikr bildirmoqchi edim." },
  { label: "Free consultation", text: "Salom! Bepul konsultatsiya olishni xohlardim." },
];

function telegramUrl(text: string) {
  return `https://t.me/SAT_Top_admin?text=${encodeURIComponent(text)}`;
}

export function ContactSupportPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col border-l border-divider bg-surface p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-heading text-lg text-text">Contact support</h2>
          <button onClick={onClose} className="min-h-11 min-w-11 text-text-2 hover:text-text" aria-label="Close">
            ✕
          </button>
        </div>
        <p className="mb-4 text-sm text-text-2">
          Pick what you need — this opens Telegram with your teacher/admin, prefilled.
        </p>
        <ul className="flex flex-col gap-2">
          {QUICK_REPLIES.map((q) => (
            <li key={q.label}>
              <a
                href={telegramUrl(q.text)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-3 rounded-[2px] border border-divider px-3 text-sm text-text hover:border-blue"
              >
                <MessageIcon className="shrink-0 text-text-3" />
                {q.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
