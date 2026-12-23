import { notFound } from "next/navigation";
import { ERRORS_ON_PAGE, groupErrors, type ErrorCause, type ErrorKind } from "@/instrumentation";
import { listClientErrors } from "@/lib/client-errors";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { ResolveErrorButton } from "@/components/admin/ResolveErrorButton";
import { BackLink } from "@/components/app/BackLink";
import { CheckIcon } from "@/components/app/icons";
import { ChevronDownIcon } from "@/components/practice/exam-icons";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

export const metadata = { title: "Admin: Errors" };

// What actually broke for a student, without waiting for one of them to write
// a bug report about it. See src/lib/client-errors.ts and the migration for
// why recording this is not the analytics CLAUDE.md forbids.
//
// ONE ENTRY PER CAUSE, newest first: 51 cards here were really a handful of
// faults. The sorting is groupErrors() in src/instrumentation.ts. Each entry
// says in plain words what happened and whether there is anything to do, and
// keeps the computer's words behind a toggle for whoever fixes it.
//
// Same guard as every other admin sub-page: the layout turns students away,
// but a page must not rely on that alone (Next renders layout and page in
// parallel). All four staff roles reach this - a broken page is not
// subject-scoped.

// WHAT A STUDENT SAW, AND WHAT TO DO ABOUT IT. The last one is for everything
// this page does not recognize: it says so, because a guess would be acted on.
const IN_PLAIN_WORDS: Record<ErrorKind, { title: string; sentence: string }> = {
  locked: {
    title: "A question kept closed by a mock exam",
    sentence:
      "A student tried to practice a question that is also in a mock exam they have not finished, so the site did not open it: this is on purpose, and there is nothing for you to do.",
  },
  database: {
    title: "The database was too slow",
    sentence:
      "The database did not answer in time, so a student saw an error screen with a Try again button: tell your developer only if this keeps coming back.",
  },
  translator: {
    title: "The browser's translator broke the page",
    sentence:
      "The student's browser was translating the page, which broke it and left an error screen: if a student asks about it, tell them to turn the translation off for this site.",
  },
  refused: {
    title: "A request from a strange address was refused",
    sentence:
      "Someone sent a request from another address, not from the site's own pages, and the site refused it: this is its protection working, and there is nothing for you to do.",
  },
  "old-page": {
    title: "An old page after an update",
    sentence:
      "A student still had a page open from before an update, or lost the connection while it was loading, so it stopped working until they opened it again: there is nothing for you to do.",
  },
  offline: {
    title: "The internet connection dropped",
    sentence:
      "The student's internet dropped, or they left before the page had loaded: it works again when the connection is back, and there is nothing for you to do.",
  },
  other: {
    title: "Something broke",
    sentence:
      "The site does not know what caused this, and a student may have seen an error screen: copy the computer's words below and send them to your developer.",
  },
};

// The menu's own names. The computer's address for a page is behind the toggle.
const PAGE_NAMES: [start: string, name: string][] = [
  ["/app/question-bank", "Question Bank"],
  ["/app/practice", "the practice screen"],
  ["/app/mocks", "Mocks"],
  ["/app/past-papers", "Past Papers"],
  ["/app/materials", "Materials"],
  ["/app/vocabulary", "Vocabulary"],
  ["/app/saved", "Saved"],
  ["/app/mistakes", "Mistakes"],
  ["/app/performance", "Performance"],
  ["/app/community", "Community"],
  ["/app/messages", "Messages"],
  ["/app/settings", "Settings"],
  ["/app/profile", "Profile"],
  ["/app/admin", "Admin"],
  ["/courses", "Courses"],
  ["/sign-in", "the sign-in page"],
  ["/sign-up", "the sign-up page"],
];

function pageName(path: string): string {
  if (path === "/") return "the landing page";
  if (path === "/app") return "Home";
  return PAGE_NAMES.find(([start]) => path === start || path.startsWith(`${start}/`))?.[1] ?? path;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function howOften({ times, people, onServer, signedOut }: ErrorCause): string {
  const happened = times === 1 ? "Happened once" : `Happened ${times} times`;
  if (people > 0) {
    // "At least", when some of those times nobody knows who it was.
    const atLeast = onServer + signedOut > 0 ? "at least " : "";
    return `${happened}, to ${atLeast}${plural(people, "person", "people")}.`;
  }
  return signedOut === times ? `${happened}, with nobody signed in.` : `${happened}.`;
}

// Enough to work from. A bad evening can leave a different one on every record.
function newestFew(values: (string | null)[]): string {
  const different = [...new Set(values.filter((value) => value !== null))];
  const more = different.length - 5;
  return different.slice(0, 5).join(", ") + (more > 0 ? `, and ${more} more` : "");
}

export default async function AdminClientErrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const includeResolved = (Array.isArray(params.all) ? params.all[0] : params.all) === "1";
  const records = await listClientErrors({ includeResolved });
  const causes = groupErrors(records);
  const failures = causes.reduce((sum, cause) => sum + cause.times, 0);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Errors</h1>
      <p className="mt-1 text-text-2">
        Pages that failed for a student. Recorded automatically - nobody has to report them.
      </p>
      {/* A LINK, not a button: ?all=1 has to survive a reload and a shared
          address. inline-flex so the box is only as wide as its label. */}
      <p className="mt-4">
        <a
          href={includeResolved ? "/app/admin/errors" : "/app/admin/errors?all=1"}
          className="inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
        >
          {includeResolved ? "Show unresolved only" : "Show resolved too"}
        </a>
      </p>

      {causes.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <CheckIcon width={28} height={28} className="text-text-2" />
          <h2 className="font-heading text-lg font-semibold text-text">
            {includeResolved ? "Nothing recorded yet" : "Nothing broken right now"}
          </h2>
          <p className="max-w-xs text-text-2">
            {includeResolved
              ? "When a page fails for a student, it appears here by itself."
              : "Every recorded error has been marked resolved."}
          </p>
        </div>
      ) : (
        <>
          {/* The admin home counts records, so its number is explained here. */}
          <p className="mt-6 text-sm text-text-2">
            {plural(records.length, "record", "records")}, {plural(causes.length, "cause", "causes")}.{" "}
            {failures < records.length &&
              "One failure can leave two records, one from the student's phone and one from the server. "}
            {records.length >= ERRORS_ON_PAGE && "Only the newest ones are read, so there may be more. "}
            {!includeResolved && "Mark resolved takes a cause off this list until it happens again."}
          </p>
          <ul className="mt-4 flex flex-col gap-4">
            {causes.map((cause) => (
              <Cause key={cause.key} cause={cause} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Cause({ cause }: { cause: ErrorCause }) {
  const { records, times, onServer } = cause;
  const { title, sentence } = IN_PLAIN_WORDS[cause.kind];
  const [lastOn, ...alsoOn] = new Set(records.map((r) => pageName(r.path)));
  const open = records.filter((r) => r.resolvedAt === null);

  return (
    <li className="rounded-card bg-surface p-4 sm:p-5">
      <h2 className="font-heading text-lg font-semibold break-words text-text">
        {title}
        {cause.kind === "other" && ` on ${lastOn}`}
      </h2>
      <p className="mt-2 text-text">{sentence}</p>
      <div className="mt-3 flex flex-col gap-1 text-sm break-words text-text-2">
        <p>{howOften(cause)}</p>
        <p>
          Last seen {formatTashkentDateTime(records[0].createdAt)} on {lastOn}.
          {alsoOn.length > 0 && ` Also seen on ${new Intl.ListFormat("en-US").format(alsoOn)}.`}
        </p>
        {/* A record with nobody's name on it looks like a mystery until this is
            said: it is the server's own, and the server is not told who asked. */}
        {onServer > 0 && (
          <p>
            Caught on the server{onServer < times && ` ${onServer} of those times`}: it sees that a page
            failed, but not who was there.
          </p>
        )}
      </div>

      {/* A native <details> is a toggle with no JavaScript. select-all, so one
          press takes the whole of it to be sent on. */}
      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm text-text-2 hover:text-text [&::-webkit-details-marker]:hidden">
          The computer&apos;s own words
          <ChevronDownIcon aria-hidden className="h-5 w-5 shrink-0 group-open:rotate-180" />
        </summary>
        <p className="text-sm text-text-2">
          You are not meant to understand this. Copy all of it and send it to your developer.
        </p>
        <div className="mt-3 flex flex-col gap-2 pb-2 text-sm break-words text-text select-all">
          {cause.serverSaid.map((words) => (
            <p key={words}>What the server said: {words}</p>
          ))}
          {cause.phoneSaid.map((words) => (
            <p key={words}>What the student&apos;s phone said: {words}</p>
          ))}
          {/* WHOSE WORDS THESE ARE. reportClientError is reachable without a
              session - it has to be, or a crash on the landing page or in the
              auth path itself could never be recorded - so words sent by nobody
              in particular are words nobody signed for. Saying so is cheaper
              than dropping them: a blank would cost more diagnoses. */}
          {cause.serverSaid.length === 0 && cause.people === 0 && (
            <p>Nobody was signed in when this was sent, so the wording above may not be reliable.</p>
          )}
          {/* The digest: what ties this to the server's log line for the same
              failure. */}
          {records.some((r) => r.digest) && <p>Codes: {newestFew(records.map((r) => r.digest))}</p>}
          <p>Pages: {newestFew(records.map((r) => r.path))}</p>
          <p>
            First seen {formatTashkentDateTime(records[records.length - 1].createdAt)}, last seen{" "}
            {formatTashkentDateTime(records[0].createdAt)} (Tashkent time)
          </p>
          {records.some((r) => r.userAgent) && (
            <p>Devices: {newestFew(records.map((r) => r.userAgent))}</p>
          )}
        </div>
      </details>

      <div className="mt-2">
        {open.length > 0 ? (
          <ResolveErrorButton id={open.map((r) => r.id).join(",")} />
        ) : (
          <p className="flex min-h-11 items-center gap-1.5 text-sm text-green">
            <CheckIcon className="h-4 w-4" />
            Resolved
          </p>
        )}
      </div>
    </li>
  );
}
