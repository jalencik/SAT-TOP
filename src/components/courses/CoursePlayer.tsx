"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { buildEmbedUrl } from "@/lib/course-embed";
import type { CourseChapter } from "@/lib/courses";
import { useT } from "@/lib/i18n/client";

// The video and its chapter list, as ONE piece of client state.
//
// WHAT THIS REPLACES. Each chapter was a <Link> to
// /courses/<id>?t=<seconds>, and the page derived the start time from that
// search param. So tapping a chapter was a full server navigation: an RSC
// round trip, and the page re-running every read it makes - the course, its
// chapters, the quiz and the quiz's questions - to change one number that was
// already in the browser. On the mobile data this product is built around,
// skipping to the third chapter of a lesson cost a network round trip and five
// database reads to move a video by ninety seconds.
//
// THE URL STILL FOLLOWS. replaceState, not a navigation: a student who taps
// three chapters and then copies the link still gets a link to the chapter
// they are on, and the address bar never disagrees with the screen - but no
// request is made and no history entry is pushed, so Back still leaves the
// course rather than walking through every chapter they sampled.
//
// `key` on the iframe stays, and is still load-bearing: changing an embedded
// player's src alone does not restart it, so the element has to be replaced.
// That is a remount of one iframe, not a re-render of the page.
export function CoursePlayer({
  courseId,
  videoId,
  title,
  chapters,
  initialStartTimeSec,
}: {
  courseId: string;
  videoId: string;
  title: string;
  chapters: CourseChapter[];
  initialStartTimeSec: number;
}) {
  const t = useT();
  // The address wins over the server's number: Back restores an older render of
  // this page, and the video began at the start under an address that named a
  // chapter. `lastUrl` is explained in ReviewQuestionTables.tsx.
  const asked = useSearchParams().get("t");
  const seconds = asked ? Number(asked) : NaN;
  const fromUrl = Number.isFinite(seconds) && seconds >= 0 ? seconds : initialStartTimeSec;
  const [startTimeSec, setStartTimeSec] = useState(fromUrl);
  const [lastUrl, setLastUrl] = useState(fromUrl);
  if (fromUrl !== lastUrl) {
    setLastUrl(fromUrl);
    setStartTimeSec(fromUrl);
  }

  function goTo(seconds: number) {
    setStartTimeSec(seconds);
    // Guarded: this runs in the browser only, and a failure here must never
    // stop the video from moving - the URL is a convenience, the player is the
    // feature.
    try {
      window.history.replaceState(null, "", `/courses/${courseId}?t=${seconds}`);
    } catch {
      // Ignored on purpose.
    }
  }

  return (
    <>
      <div className="mt-5 aspect-video w-full overflow-hidden rounded-control bg-surface">
        <iframe
          key={startTimeSec}
          src={buildEmbedUrl(videoId, startTimeSec)}
          title={title}
          className="h-full w-full"
          allow="accelerometer; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>

      {chapters.length > 0 && (
        <div className="mt-5">
          <h2 className="text-sm font-medium text-text-2">{t("Chapters")}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {chapters.map((chapter) => {
              const current = chapter.startTimeSec === startTimeSec;
              return (
                <li key={chapter.id}>
                  <button
                    type="button"
                    onClick={() => goTo(chapter.startTimeSec)}
                    // Which chapter is playing was colour only. aria-current
                    // says it out loud, the way every other navigation in this
                    // app does (Sidebar, MobileBottomBar).
                    aria-current={current ? "true" : undefined}
                    className={`flex min-h-11 items-center rounded-control border px-3 text-sm transition-colors ${
                      current
                        ? "border-blue text-text"
                        : "border-divider text-text-2 hover:border-input-border hover:text-text"
                    }`}
                  >
                    {chapter.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
