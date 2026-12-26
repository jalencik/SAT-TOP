import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

// A Suspense boundary that mounts WITH this segment. /app/loading.tsx alone
// was not enough: by the time a student navigates here from another /app
// screen, that boundary is already mounted and resolved, and React does not
// re-show a mounted boundary's fallback during a router transition - so the
// PREVIOUS page stayed on screen until this one's server data arrived. That
// is the "cards sometimes do not open" and "stale content for a second" QA
// reported. A boundary that mounts fresh with the segment does show its
// fallback, immediately.
//
// FULL SCREEN, LIKE THE PAPER IT IS WAITING FOR. The runner this page renders
// is born in paper mode - `fixed inset-0 z-50` from its first frame - so a
// fallback drawn in the ordinary app column meant a paper that loaded in
// three steps: the catalogue, then this loader inside the sidebar and the
// mobile bar, then a jump to full screen. The owner's word for that was that
// it was "not covering up the whole thing". Covering the shell here too makes
// the whole trip from tapping a card to reading the passage one full-screen
// surface. The loader underneath is unchanged.
export default async function PastPaperSectionLoading() {
  const t = await getT();
  return (
    <div className="fixed inset-0 z-50 flex bg-canvas">
      <LoadingMountain label={t("Loading the paper")} />
    </div>
  );
}
