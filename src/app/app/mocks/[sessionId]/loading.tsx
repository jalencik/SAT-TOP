import { LoadingMountain } from "@/components/app/LoadingMountain";

// A Suspense boundary that mounts WITH this segment. /app/loading.tsx alone
// was not enough: by the time a student navigates here from another /app
// screen, that boundary is already mounted and resolved, and React does not
// re-show a mounted boundary's fallback during a router transition - so the
// PREVIOUS page stayed on screen until this one's server data arrived. That
// is the "cards sometimes do not open" and "stale content for a second" QA
// reported. A boundary that mounts fresh with the segment does show its
// fallback, immediately.
//
// Full screen, like the exam it is waiting for: the menu does not appear for a
// moment and then go away again.
export default function MockSessionLoading() {
  return (
    <div className="fixed inset-0 z-50 flex bg-canvas">
      <LoadingMountain label="Loading your mock" />
    </div>
  );
}
