// Whether this browser was signed in to SAT TOP last time it looked, read from
// Clerk's own __client_uat cookie: the time of the last sign-in, 0 once signed
// out. Only a hint for public pages that are the same for everyone, so a
// button can go straight to the app; the app itself always checks properly.
export function looksSignedIn(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split("; ")
    .some((c) => /^__client_uat(_[^=]*)?=/.test(c) && Number(c.split("=")[1]) > 0);
}
