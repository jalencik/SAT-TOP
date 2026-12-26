import Image from "next/image";
import { SignOutButton } from "@clerk/nextjs";
import { syncCurrentProfile } from "@/lib/profile";
import { TASHKENT } from "@/lib/tashkent-time";
import { getLocale, getT } from "@/lib/i18n/server";
import { makeT, monthName } from "@/lib/i18n/translate";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Profile") };
}

/** "mart 2026": the Tashkent month, in Uzbek. */
function uzMonthYear(ms: number): string {
  const [month, year] = new Intl.DateTimeFormat("en-US", { month: "numeric", year: "numeric", timeZone: TASHKENT })
    .format(new Date(ms))
    .split("/");
  return `${monthName("uz", Number(month) - 1)} ${year}`;
}

export default async function ProfilePage() {
  // ONE profile lookup, and no Clerk call of the page's own.
  //
  // How much this call costs depends on how the student got here. On a full
  // page load, the /app layout makes the same call in this same request, and
  // cache() lets the two share one database read - whichever of them reaches
  // it first. On a tap from another tab, the layout is not rendered again, so
  // this call makes the one read itself. Either way Clerk is asked only when
  // the stored row is missing or more than six hours old - the rule every /app
  // screen shares - and never just because Profile was opened.
  //
  // This page used to run Clerk's currentUser() beside it - a Backend API
  // round trip on every visit, for nothing but the "Member since" line - with
  // no fallback, so a Clerk blip turned the Profile tab into the error screen
  // instead of the student's name. profile.createdAt is the account row's own
  // first-insert time, which says the same thing at month granularity.
  //
  // The month is Tashkent's, not the server's. This page renders on a Netlify
  // function whose clock is UTC, five hours behind, so an account first made
  // between 00:00 and 05:00 on the 1st of a month printed the month before.
  const [profile, locale] = await Promise.all([syncCurrentProfile(), getLocale()]);
  const t = makeT(locale);
  const joined = Date.parse(profile.createdAt);
  const memberSince = !Number.isFinite(joined)
    ? null
    : locale === "uz"
      ? uzMonthYear(joined)
      : new Date(joined).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: TASHKENT });

  return (
    <div className="mx-auto w-full max-w-lg flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">{t("Profile")}</h1>

      <div className="mt-6 flex items-center gap-4 rounded-card bg-surface p-5">
        {profile.avatarUrl ? (
          <Image
            src={profile.avatarUrl}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-button text-lg font-medium text-on-accent">
            {(profile.name || profile.email || "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          {/* || throughout: a placeholder row stores "" rather than null, and ??
              only falls through on null - so this card showed a blank name above
              a blank email, on the one screen whose whole job is to tell a
              student who they are signed in as. */}
          <p className="font-medium text-text">{profile.name || t("SAT TOP student")}</p>
          <p className="text-sm text-text-2 break-all">{profile.email || t("Email not available yet")}</p>
          {memberSince && <p className="text-sm text-text-3">{t("Member since {date}", { date: memberSince })}</p>}
        </div>
      </div>

      <div className="mt-6">
        <SignOutButton>
          <button className="flex min-h-11 w-full items-center justify-center rounded-control border border-input-border px-4 text-text hover:bg-surface">
            {t("Sign out")}
          </button>
        </SignOutButton>
      </div>
    </div>
  );
}
