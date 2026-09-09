import { notFound } from "next/navigation";
import { listClientErrors } from "@/lib/client-errors";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { ResolveErrorButton } from "@/components/admin/ResolveErrorButton";
import { BackLink } from "@/components/app/BackLink";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

// What actually broke for a student, without waiting for one of them to write
// a bug report about it. See src/lib/client-errors.ts and the migration for
// why recording this is not the analytics CLAUDE.md forbids.
//
// Same guard as every other admin sub-page: the layout turns students away,
// but a page must not rely on that alone (Next renders layout and page in
// parallel). All four staff roles reach this - a broken page is not
// subject-scoped.

const BOUNDARY_LABEL: Record<string, string> = {
  global: "Whole page",
  root: "Public page",
  app: "Signed-in app",
};

// The global boundary means the student saw nothing of the site at all, so it
// is the one worth colouring.
const BOUNDARY_COLOR: Record<string, string> = {
  global: "text-red",
  root: "text-orange",
  app: "text-text-3",
};

function when(iso: string): string {
  // Server component - see the note in src/lib/tashkent-time.ts. An error's
  // timestamp is the first thing anyone reads when working out what broke.
  return formatTashkentDateTime(iso, "en-GB");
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
  const errors = await listClientErrors({ includeResolved });

  // Same path failing repeatedly is one problem, not twenty. Grouping is what
  // turns this list from noise into something the owner can act on.
  const byPath = new Map<string, typeof errors>();
  for (const e of errors) {
    const list = byPath.get(e.path) ?? [];
    list.push(e);
    byPath.set(e.path, list);
  }
  const groups = [...byPath.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl text-text">Errors</h1>
      <p className="mt-1 text-text-2">
        Pages that failed for a student. Recorded automatically - nobody has to report them.
      </p>
      {/* The one filter on this page, and it was a bare underlined line of
          text: a ~20px tap target, which fails CLAUDE.md's 44x44 minimum and
          is genuinely hard to hit on the phone the owner reads this on. It
          stays a LINK - it changes the URL, and ?all=1 has to survive a
          reload and a shared address - but it is now shaped like the control
          it is. inline-flex so the box is only as wide as its label. */}
      <p className="mt-3">
        <a
          href={includeResolved ? "/app/admin/errors" : "/app/admin/errors?all=1"}
          className="inline-flex min-h-11 items-center rounded-[2px] border border-divider bg-surface px-4 text-sm text-blue"
        >
          {includeResolved ? "Show unresolved only" : "Show resolved too"}
        </a>
      </p>

      {errors.length === 0 ? (
        <p className="mt-8 rounded-[2px] border border-divider bg-surface p-5 text-text-2">
          {includeResolved
            ? "Nothing recorded yet."
            : "Nothing outstanding. Every recorded error has been marked resolved."}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          {groups.map(([path, items]) => (
            <section key={path}>
              <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-divider pb-1">
                <span className="font-heading text-base break-words text-text">{path}</span>
                <span className="shrink-0 text-sm text-text-3">
                  {items.length} time{items.length === 1 ? "" : "s"}
                </span>
              </h2>
              <ul className="mt-2 flex flex-col gap-2">
                {items.map((e) => (
                  <li
                    key={e.id}
                    className={`rounded-[2px] border bg-surface p-4 ${
                      e.resolvedAt ? "border-divider opacity-60" : "border-divider"
                    }`}
                  >
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-text-3">
                      <span className={BOUNDARY_COLOR[e.boundary] ?? "text-text-3"}>
                        {BOUNDARY_LABEL[e.boundary] ?? e.boundary}
                      </span>
                      <span>{when(e.createdAt)}</span>
                      {e.userId ? <span>signed in</span> : <span>not signed in</span>}
                      {e.resolvedAt && <span className="text-green">resolved</span>}
                    </p>
                    {/* server_message when we have it. In a production build
                        React replaces a server-render error's real text with a
                        fixed placeholder before the browser ever sees it, so
                        e.message is that placeholder for exactly the failures
                        that matter most - Supabase, Clerk, any server action.
                        instrumentation.ts captures the real one and matches it
                        by digest. break-words because an exception message can
                        be one very long unbroken token. */}
                    {/* WHOSE WORDS THESE ARE, said out loud. The sentence
                        below is the only thing on this screen the owner
                        cannot read, and unlabelled it looked like something
                        he was failing to understand rather than something
                        that was never addressed to him. */}
                    <p className="mt-2 text-xs text-text-3">
                      The computer&apos;s own words. You are not meant to understand this - your
                      developer will.
                    </p>
                    <p className="mt-1 text-sm break-words text-text">
                      {e.serverMessage ?? e.message}
                    </p>
                    {e.serverMessage && (
                      <p className="mt-1 text-xs text-text-3">
                        What the student&apos;s phone said: {e.message}
                      </p>
                    )}
                    {/* WHOSE WORDS THESE ARE. reportClientError is reachable
                        without a session - it has to be, or a crash on the
                        landing page or in the auth path itself could never be
                        recorded - so a row with no user_id carries text that
                        nobody signed for. The path, the boundary and the
                        digest are still trustworthy (the first is normalised
                        server-side, the last two are validated), and a
                        server_message is captured server-side and is not
                        affected by this at all. Saying so is cheaper than
                        dropping the text: the owner is the only reader, and
                        an unexplained blank would cost more diagnoses than
                        the occasional invented sentence. */}
                    {!e.userId && !e.serverMessage && (
                      <p className="mt-1 text-xs text-text-3">
                        Nobody was signed in when this was sent, so the wording above may not be
                        reliable.
                      </p>
                    )}
                    {e.digest && (
                      <p className="mt-1 text-xs break-words text-text-3">
                        {/* The digest is what ties this to the server log line
                            for the same failure - the most useful field here
                            when the throw happened during a server render. It
                            was labelled "Reference:", which told him it
                            mattered but not to whom or what to do with it. */}
                        Give your developer this code if you ask about it: {e.digest}
                      </p>
                    )}
                    {/* ~200 characters of unbroken machine text, printed
                        inline, on a phone. It is worth keeping - it is how you
                        tell an iPhone fault from an Android one - but it was
                        burying the four lines above it. A native <details> is
                        a toggle with no JavaScript and no client component;
                        the summary carries the tap target. */}
                    {e.userAgent && (
                      <details className="mt-2">
                        {/* Shaped like the Resolve button below it and the
                            filter above it - a bordered 44px box - because
                            any display other than list-item drops the
                            disclosure triangle, and a bare blue phrase does
                            not read as something you can tap. */}
                        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text">
                          Device details
                        </summary>
                        <p className="mt-1 text-xs break-words text-text-3">{e.userAgent}</p>
                      </details>
                    )}
                    {!e.resolvedAt && (
                      <div className="mt-2">
                        <ResolveErrorButton id={e.id} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
