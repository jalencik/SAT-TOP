"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { CoursesIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// THE TAB THAT WAS A ROUND TRIP.
//
// The owner: "when switching in between all, math and english, it is taking
// too much time, it is fucking so damn slow man". Measured against the live
// database on 2026-09-10, three runs: every tap on All / Math / English cost
// one server round trip of 719-1287 ms - and the page it asked for did this:
//
//     const allCourses = await getCourses(undefined, { publishedOnly: true });
//     const courses = activeTab === "all" ? allCourses
//                   : allCourses.filter((c) => c.subject === activeTab);
//
// The tab was ALREADY a filter over a list the request had just fetched
// whole. The whole published catalogue is 548 bytes. So the round trip bought
// nothing at all: it re-fetched the same two rows to run the same one-line
// filter, a second time, a second away.
//
// AND NO PREFETCH COULD HAVE SAVED IT, which is the part worth writing down.
// Next keys a route segment's cache entry by the cache key WITHOUT its search
// params - deliberately, so a search param does not throw away component
// state - so ?subject=math and ?subject=english are the same entry. That is
// why loading.tsx never fires on a tab like this (SubjectTabLabel.tsx's
// comment works the same ground for the Past Papers tabs), and it is also why
// the App Shell prefetch cannot cover it: Next's own docs say the shared shell
// "does not automatically include URL-specific data such as searchParams". A
// search-param tab is a live request every single time or it is not a request
// at all. This makes it not a request.
//
// WHAT STAYS ON THE SERVER. The cards themselves. `items[].card` is a
// server-rendered <CourseCard>, built in ../../app/courses/page.tsx and handed
// down as a prop, so the phone receives finished markup rather than course
// rows plus the code to turn them into markup - and tests/a11y.test.ts R5-02
// keeps reading the title link's min-h-11 out of that page, where it always
// was. This component decides which of them to show and nothing else.
//
// THE ADDRESS BAR STILL FOLLOWS, via replaceState rather than a navigation -
// the same device CoursePlayer.tsx uses for its ?t= chapter links, for the
// same reason. A student who taps English and copies the link still gets the
// English tab, ?subject=math still opens on Math (page.tsx seeds initialTab
// from it), and no request is made and no history entry is pushed, so Back
// still leaves the catalogue rather than walking back through every tab they
// tried.
//
// A REAL TABLIST THIS TIME. The <Link> version declared role="tablist",
// role="tab" and aria-selected while controlling no panel, having no
// aria-controls, no roving tabindex and no arrow-key handler - the identical
// defect this repo has already removed twice, from ExplanationPanel's answer
// choices and from the Past Papers catalogue (tests/a11y.test.ts and
// tests/past-paper-surface.test.ts both pin those). Now that the tabs really
// do control a panel on the same screen, the promise is kept in full instead
// of withdrawn: Left/Right/Home/End move between them, only the selected tab
// is in the tab order, and the grid below is the tabpanel they name.

export type CourseTab = "all" | "math" | "english";

const TABS: { tab: CourseTab; label: string }[] = [
  { tab: "all", label: "All" },
  { tab: "math", label: "Math" },
  { tab: "english", label: "English" },
];

export type CatalogItem = {
  id: string;
  subject: "math" | "english";
  card: ReactNode;
};

export function CourseCatalog({
  items,
}: {
  items: CatalogItem[];
  initialTab: CourseTab;
}) {
  const t = useT();
  // A subject with nothing in it gets no tab. "English 0" was a door onto an
  // empty room, and it was the third thing on the page.
  const tabs = TABS.filter(
    ({ tab: value }) => value === "all" || items.some((item) => item.subject === value)
  );
  // An old link to an empty subject opens on everything there is.
  //
  // The tab is read from the address, not handed down by the server: Back
  // restores an older render of this page, and it said "All" under an address
  // that still said math. `lastUrl` is explained in ReviewQuestionTables.tsx.
  const asked = useSearchParams().get("subject");
  const fromUrl = tabs.find(({ tab: value }) => value === asked)?.tab ?? "all";
  const [tab, setTab] = useState<CourseTab>(fromUrl);
  const [lastUrl, setLastUrl] = useState<CourseTab>(fromUrl);
  if (fromUrl !== lastUrl) {
    setLastUrl(fromUrl);
    setTab(fromUrl);
  }
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const shown = tab === "all" ? items : items.filter((item) => item.subject === tab);
  // The link stands where the language puts it; {link} is left in the line for it.
  const [askBefore, askAfter = ""] = t("Check back soon, or message us on {link}.").split("{link}");

  function select(next: CourseTab) {
    setTab(next);
    // Guarded exactly as CoursePlayer guards its own: a failure here must
    // never stop the tab from switching. The URL is a convenience, the filter
    // is the feature.
    try {
      window.history.replaceState(
        null,
        "",
        next === "all" ? "/courses" : `/courses?subject=${next}`,
      );
    } catch {
      // Ignored on purpose.
    }
  }

  // Automatic activation: the panel is already in the browser, so there is
  // nothing to load and no reason to make a keyboard user press Enter for a
  // result a mouse user gets on contact.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    select(tabs[next].tab);
    tabRefs.current[next]?.focus();
  }

  return (
    <>
      {/* overflow-x-auto is insurance, not a layout: measured with the three
          labels and their counts the strip is ~277px, inside the 335px a
          375px phone leaves after the page's own px-5. A fourth subject would
          scroll rather than clip. */}
      <div
        role="tablist"
        aria-label={t("Course subjects")}
        className="mt-6 flex gap-2 overflow-x-auto border-b border-divider"
      >
        {tabs.map(({ tab: value, label }, index) => {
          const isActive = value === tab;
          const count =
            value === "all" ? items.length : items.filter((item) => item.subject === value).length;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              id={`course-tab-${value}`}
              aria-controls="course-panel"
              aria-selected={isActive}
              // Roving tabindex: one stop for the whole strip, which is what
              // makes Left/Right the way through it rather than Tab.
              tabIndex={isActive ? 0 : -1}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onClick={() => select(value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              // min-h-11 is CLAUDE.md #6 and it is the whole target - the
              // count sits inside the button, not beside it. transition-colors
              // at Tailwind's 150ms default: short enough that nobody needs to
              // opt out of it, and it never delays the filter, which has
              // already happened by the time the colour starts moving.
              className={`flex min-h-11 flex-none items-center gap-1.5 border-b-2 px-4 text-sm font-medium transition-colors ${
                isActive
                  ? "border-blue text-text"
                  : "border-transparent text-text-2 hover:text-text"
              }`}
            >
              {t(label)}
              <span className="text-xs text-text-3">{count}</span>
            </button>
          );
        })}
      </div>

      {/* No tabIndex of its own: everything in the panel, empty or not, is
          reached through a link in it. */}
      <div id="course-panel" role="tabpanel" aria-labelledby={`course-tab-${tab}`}>
        {shown.length > 0 ? (
          // Each card IS the <li> - CourseCard renders one, and page.tsx gives
          // it its key when it builds the element. Wrapping them in a second
          // <li> here would nest one list item inside another.
          //
          // The third column waits for a third course, so that two of them fill
          // the row. Counted over all of them, not over the tab, or the cards
          // would change size under the finger that switches it.
          <ul className={`mt-6 grid gap-4 sm:grid-cols-2 ${items.length > 2 ? "lg:grid-cols-3" : ""}`}>
            {shown.map((item) => item.card)}
          </ul>
        ) : (
          // Only ever the whole catalogue: a subject with nothing in it has no
          // tab to stand on.
          <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
            <CoursesIcon width={28} height={28} className="text-text-2" />
            <h2 className="font-heading text-lg font-semibold text-text">{t("No courses yet")}</h2>
            <p className="max-w-md text-text-2">
              {askBefore}
              <a
                href="https://t.me/SAT_Top"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue hover:underline"
              >
                Telegram
              </a>
              {askAfter}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
