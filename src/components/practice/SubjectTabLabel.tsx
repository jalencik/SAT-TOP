"use client";

import type { PastPaperSubject } from "@/lib/past-paper-subject";
import { useT } from "@/lib/i18n/client";

// THE GAP BETWEEN TAPPING A SUBJECT TAB AND THE PAGE CHANGING - CLOSED, RATHER
// THAN ANNOUNCED.
//
// This file used to hold a label that painted a pending bar while the router
// waited on the server. The reason it existed is worth keeping, because it says
// exactly why the bar was never going to be enough:
//
//     /app/past-papers is a dynamic route - it awaits searchParams, and
//     listPastPaperSections reaches getCurrentUserId, so every switch was a
//     real server round trip. There IS a loading.tsx beside the page and it
//     could not fire: Next keys a segment's React tree by the cache key WITHOUT
//     the search params, so ?subject=math and ?subject=reading are the same
//     key, the Suspense boundary is already mounted, and the router navigates
//     inside a transition - React keeps showing the old UI rather than falling
//     back. From the tap until the server answered, nothing on screen changed.
//
// The bar fixed the "nothing happens when I tap it" half. The owner came back
// with the other half: "it is still lagging for some parts of it, specifically
// in between switching between math reading and writing on paper sat section".
// A progress cue is not speed. So the round trip itself is gone: the server now
// hands over all three subjects at once (42 sections, 16 KB - see the note on
// listPastPaperSections), and choosing one is an array filter in the browser.
// There is no pending state left to draw, which is why there is no bar here any
// more and no useLinkStatus.
//
// STILL A LINK, AND THAT IS NOT DECORATION. It is an <a> with a real href, so
// middle-click, ctrl-click, "open in new tab", "copy link address" and sharing
// a URL all still work, and a screen reader is still told this is a link that
// goes somewhere. Only the PLAIN left click - the one that would have cost the
// round trip - is intercepted. A modified click is left entirely alone, which
// is what subjectClickIsPlain below is for.
//
// NOT next/link. Link exists to prefetch and to route; both are exactly what
// this tab must not do now. A bare anchor cannot accidentally start a
// navigation the moment it scrolls into view.
//
// nav + ul + li + aria-current="page" is what the Vocabulary sub-nav and the
// sidebar already use for a strip of links that says where you are, and what
// this strip used before - a real tablist needs a tabpanel, arrow keys and a
// roving tabindex, and there is no panel here to control.
//
// WHY THE SHARED SectionChip IS STILL NOT USED ON THIS SCREEN, kept from the
// page this strip moved out of. That chip (QuestionChips.tsx) prints "English"
// for 'rw', and for the digital bank it is right to: there, one test really
// does cover reading and writing together. The paper SAT is not that exam. Its
// Reading test and its Writing and Language test were sat separately, timed
// separately and keyed separately, and collapsing them into one word here would
// tell a student they are one thing when the whole reason this page exists is
// to show them the real papers. One screen, one word for one thing.

type SubjectTab = { subject: PastPaperSubject; label: string };

// Which clicks belong to the page and which belong to the browser.
//
// Middle-click and ctrl/cmd-click open a new tab; shift opens a window; alt
// downloads. Swallowing any of those would break a promise the anchor makes
// just by being an anchor. Written as a module-scope function taking one plain
// object so tests/past-papers-list.test.ts can lift it out of this file and run
// it - this is a "use client" module and cannot be imported under
// --conditions=react-server.
function subjectClickIsPlain(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.button !== 0) return false;
  return !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function SubjectTabs({
  tabs,
  active,
  onSelect,
}: {
  tabs: readonly SubjectTab[];
  active: PastPaperSubject;
  onSelect: (subject: PastPaperSubject) => void;
}) {
  const t = useT();
  return (
    <nav aria-label={t("Subject")} className="mt-6 border-b border-divider">
      <ul className="flex gap-2">
        {tabs.map(({ subject, label }) => {
          const isActive = subject === active;
          return (
            <li key={subject}>
              <a
                href={`/app/past-papers?subject=${subject}`}
                aria-current={isActive ? "page" : undefined}
                onClick={(e) => {
                  if (!subjectClickIsPlain(e)) return;
                  e.preventDefault();
                  onSelect(subject);
                }}
                className={`relative flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
                  isActive
                    ? "border-blue text-text"
                    : "border-transparent text-text-2 hover:text-text"
                }`}
              >
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
