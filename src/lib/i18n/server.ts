import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, parseLocale, type Locale } from "./locale";
import { makeT, type T } from "./translate";

// For server components and server actions. Client components use useT() from
// "@/lib/i18n/client" instead; the app layout hands them the same locale.
export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  return parseLocale(jar.get(LOCALE_COOKIE)?.value);
}

export async function getT(): Promise<T> {
  return makeT(await getLocale());
}
