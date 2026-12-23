import { notFound } from "next/navigation";
import { countLessonSignups, listLessonSignups } from "@/lib/lesson-signups-action";
import {
  ENGLISH_LEVEL_LABELS,
  SIGNUPS_PER_PAGE,
  prettyMentorName,
  telegramLink,
} from "@/lib/lesson-signups";
import { getSiteContent } from "@/lib/site-content";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BackLink } from "@/components/app/BackLink";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

export const metadata = { title: "Admin: Lesson sign-ups" };

// WHO ASKED FOR A LESSON, AND HOW TO RING THEM BACK.
//
// This is the other half of the public book-a-lesson form. Everything on it is
// something the owner does something with: a name to say, a number to tap, a
// Telegram account to open, and enough context to know which language to speak
// and which teacher was being asked for.
//
// NOT ONE WORD OF IT IS A STORED VALUE. "upper_intermediate", "uz" and
// "ulugbek-nishonov" are the shapes these arrive in and none of them is
// English. Every one is turned into a sentence here, because the person
// reading this has never written code and should never have to learn that a
// database exists.
//
// Same guard as every other admin sub-page. The /app/admin layout already
// turns a student away, but a page must not lean on that alone: Next renders a
// layout and its page in PARALLEL, not layout first, so without this the reads
// below would run for any student who typed the address in - and
// listLessonSignups would throw "Access denied" into the log every time. All
// four staff roles reach this; somebody asking for a lesson is not scoped to a
// subject.

// The number is the point of this screen, so it is shown the way it is dialled
// rather than as the thirteen unbroken characters it is stored as.
function readableNumber(stored: string): string {
  const d = stored.replace(/\D/g, "").slice(-9);
  return `+998 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
}

const LANGUAGE_THEY_READ: Record<"en" | "uz", string> = {
  en: "Read the page in English",
  uz: "Read the page in Uzbek",
};

export default async function AdminLessonSignupsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const asked = Number(Array.isArray(params.page) ? params.page[0] : params.page);
  const page = Number.isFinite(asked) && asked > 1 ? Math.trunc(asked) : 1;

  const [signups, total, content] = await Promise.all([
    listLessonSignups({ page }),
    countLessonSignups(),
    // So a teacher can be named rather than pointed at. The published list is
    // the same one the visitor saw when they pressed "Book a lesson", so the
    // name here is the name they were looking at.
    getSiteContent(),
  ]);

  const teacherNames = new Map(content.teachers.items.map((t) => [t.id, t.name]));
  const firstOnPage = (page - 1) * SIGNUPS_PER_PAGE + 1;
  const lastOnPage = firstOnPage + signups.length - 1;
  const hasOlder = lastOnPage < total;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Lesson sign-ups</h1>
      <p className="mt-1 text-text-2">
        People who left their details on the booking page asking for a lesson. Newest first.
      </p>

      {signups.length === 0 ? (
        <p className="mt-8 rounded-card bg-surface p-5 text-text-2">
          {total === 0
            ? "Nobody has asked for a lesson yet. When somebody fills in the booking page, their name and phone number appear here - and the number on the Admin screen goes up."
            : "Nobody has asked for a lesson this far back. Go to the newest ones and work forwards."}
        </p>
      ) : (
        <>
          {/* Deliberately a sentence and not "1-50 / 128". He needs to know
              that what he is looking at is not everybody, and a fraction does
              not say that to somebody who does not already know it does. */}
          <p className="mt-3 text-sm text-text-2">
            Showing the {firstOnPage === lastOnPage ? "one" : `${firstOnPage} to ${lastOnPage}`} of{" "}
            {total} newest.
          </p>

          <div className="mt-6 flex flex-col gap-3">
            {signups.map((s) => {
              const teacher = s.mentorSlug
                ? (teacherNames.get(s.mentorSlug) ?? prettyMentorName(s.mentorSlug))
                : null;
              return (
                <div key={s.id} className="rounded-card bg-surface p-4">
                  <p className="font-heading text-lg font-semibold break-words text-text">{s.fullName}</p>
                  <p className="mt-1 text-sm text-text-2">
                    {ENGLISH_LEVEL_LABELS[s.englishLevel]} English
                  </p>
                  <p className="mt-0.5 text-sm text-text-2">
                    {teacher ? `Asked for ${teacher}` : "Did not pick a teacher"} ·{" "}
                    {LANGUAGE_THEY_READ[s.locale]}
                  </p>
                  <p className="mt-0.5 text-sm text-text-2">{formatTashkentDateTime(s.createdAt)}</p>
                  {/* THE TWO THINGS HE ACTUALLY DOES. Full width at 375px so
                      each is a comfortable target, side by side once there is
                      room. Both clear the 44px minimum on their own. */}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <a
                      href={`tel:${s.phone}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                    >
                      Call {readableNumber(s.phone)}
                    </a>
                    {s.telegram && (
                      <a
                        href={telegramLink(s.telegram)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                      >
                        Telegram: @{s.telegram}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* A LINK AND NOT A BUTTON, like the filter on the Errors screen:
              the address has to survive a reload and being sent to somebody.
              Only shown when there is somewhere to go, so he is never offered
              a door that leads nowhere. */}
          {(page > 1 || hasOlder) && (
            <div className="mt-6 flex items-center justify-between gap-3">
              {page > 1 ? (
                <a
                  href={page === 2 ? "/app/admin/signups" : `/app/admin/signups?page=${page - 1}`}
                  className="inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                >
                  Newer
                </a>
              ) : (
                <span />
              )}
              {hasOlder && (
                <a
                  href={`/app/admin/signups?page=${page + 1}`}
                  className="inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                >
                  Older
                </a>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
