// Contact routes and the message templates that go with them.
//
// The landing page's editable content - teacher profiles, student results,
// course pricing - moved to the `site_content` table so the founder can
// change it without a developer. See src/lib/site-content.ts. What stays here
// is the handful of constants no admin screen should be able to break: if
// someone mistypes the Telegram username, every enquiry on the site stops
// arriving, so it is code and it is reviewed.

export const TELEGRAM_ADMIN_USERNAME = "SAT_Top_admin";

// The brand account, and the only place it is spelled out. The in-app
// "Follow us" modals used to hardcode a founder's personal Instagram, so a
// student tapping Instagram inside the app landed somewhere different from
// one tapping it in the site footer. Handle and URL are one constant apart
// so the displayed @name and the link it opens cannot drift.
export const INSTAGRAM_HANDLE = "sat.top.uz";
export const INSTAGRAM_URL = `https://instagram.com/${INSTAGRAM_HANDLE}`;

export function buildTelegramLink(message: string): string {
  return `https://t.me/${TELEGRAM_ADMIN_USERNAME}?text=${encodeURIComponent(message)}`;
}

// Messages open in Uzbek because that is what the student and the person
// reading the inbox both speak.
export function teacherBookingMessage(teacherName: string): string {
  return `Salom! ${teacherName} o'qituvchisi bilan darsga yozilmoqchiman.`;
}

export function courseEnrollMessage(courseName: string): string {
  return `Salom! "${courseName}" kursiga yozilmoqchiman.`;
}
