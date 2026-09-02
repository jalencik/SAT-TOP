// Kept out of support.ts because a "use server" module may only export async
// functions - a plain constant there fails the build.
export const SUPPORT_TOPICS = [
  "Available courses",
  "Feedback about lesson quality",
  "Feedback about the website",
  "Free consultation",
  "Other",
] as const;
