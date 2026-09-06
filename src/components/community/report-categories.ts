// The five things a student can say about a message, and the words the
// moderation queue uses for them.
//
// WHY THIS IS ITS OWN FILE. src/lib/community.ts is a "use server" module and
// may only export async functions - a plain constant there fails the build,
// which is the same reason community-constants.ts exists next to it. The list
// is needed in three places at once: the report dialog a student sees, the
// server action that validates what comes back (a server action is a public
// HTTP endpoint and will accept whatever string it is handed), and the staff
// queue that has to label a stored row. It sits beside the UI that renders it
// and carries no imports at all, so a client component, a server component and
// a "use server" module can all read it without dragging anything into a
// bundle that does not belong there.
//
// The KEYS are also spelled out in the check constraint on
// community_message_reports.category (migration 20260906210000). Adding a
// sixth means editing both, on purpose: a category the database refuses is a
// student's report silently failing.

export const REPORT_CATEGORIES = [
  // Ordered by what a 13-18 year old is most likely to be reaching for. The
  // first two are the reason this feature exists.
  { key: "harassment", label: "Harassment or bullying" },
  { key: "hate", label: "Hate or abusive language" },
  { key: "spam", label: "Spam" },
  { key: "inappropriate", label: "Inappropriate content" },
  { key: "other", label: "Other" },
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number]["key"];

const CATEGORY_KEYS: readonly string[] = REPORT_CATEGORIES.map((c) => c.key);

/** Narrows an untrusted string from the wire to one of the five categories. */
export function isReportCategory(value: unknown): value is ReportCategory {
  return typeof value === "string" && CATEGORY_KEYS.includes(value);
}

export function reportCategoryLabel(key: string): string {
  return REPORT_CATEGORIES.find((c) => c.key === key)?.label ?? "Other";
}

// What the queue calls each state. 'open' is the only one that means somebody
// still has to do something, which is why it is the only one the badge counts.
export const REPORT_STATUS_LABELS = {
  open: "Open",
  reviewed: "Reviewed",
  action_taken: "Action taken",
  dismissed: "Dismissed",
} as const;

export type ReportStatus = keyof typeof REPORT_STATUS_LABELS;
