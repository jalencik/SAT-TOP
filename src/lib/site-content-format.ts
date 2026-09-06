// Pure formatting helpers shared by the public landing page (server) and the
// admin content editor (client).
//
// These live outside site-content.ts because that module imports the
// service-role Supabase client at the top level. A client component importing
// even one runtime value from it pulls the whole server module - and with it
// the service-role key path - into the browser bundle. The `server-only`
// guard on supabase/server.ts turns that into a build error rather than a
// silent leak, and this split is the fix: types and pure functions here,
// database reads there.

/**
 * 1400000 -> "1 400 000 so'm". Uzbek convention groups with spaces and shows
 * no decimals. ru-RU already groups with a non-breaking space, which is what
 * we want - it stops a price wrapping mid-number on a narrow phone.
 */
export function formatUzs(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} so'm`;
}

/** How far above the benchmark our average sits, e.g. 36 for "+36%". */
export function percentAboveBenchmark(average: number, benchmark: number): number {
  if (benchmark <= 0) return 0;
  return Math.round(((average - benchmark) / benchmark) * 100);
}

// WHICH PHOTO HOSTS next/image WILL ACTUALLY RENDER.
//
// Mirrors images.remotePatterns in next.config.ts. next/image THROWS when it
// is handed a src on a host that is not in that list, and there is no error
// boundary anywhere in src/app - so one bad URL does not break one card, it
// takes down the entire landing page render for every visitor.
//
// It lived as a private copy inside SiteContentEditor.tsx, where the only
// consequence of failing it was an 11px red hint beside the field. The Save
// button stayed enabled, saveTeachersSection stored the string verbatim, and
// parseTeachers read it back verbatim - so the owner pasting a Telegram or
// Google Drive link and pressing Save took sattop.uz down, with no error he
// could read and no way to connect the two events.
//
// Here so BOTH sides can use the same list: the editor to refuse the save, and
// parseTeachers to drop an unrenderable URL to "" on the way out of the
// database. The second is the one that actually protects the page, because it
// holds even for a row written before this existed, or by hand.
export const ALLOWED_PHOTO_HOSTS = ["img.clerk.com", "oppisobicgggxeyhmfym.supabase.co"];

export function isSafePhotoUrl(url: string): boolean {
  // A relative /teachers/... path is served by this app and always fine.
  if (url === "" || url.startsWith("/")) return true;
  try {
    return ALLOWED_PHOTO_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
