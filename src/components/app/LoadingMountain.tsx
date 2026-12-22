import { MountainMark } from "@/components/landing/MountainMark";

// Next.js renders this in place of a route segment while its server data is
// still loading (the App Router's loading.tsx convention) - so it must paint
// instantly with pure CSS, before any client JS has hydrated. Two mountain
// copies stacked: a dim outline underneath (always visible, gives the shape
// away immediately) and a bright copy on top, clipped and animated by
// .animate-mountain-fill in globals.css. It is the brand's yellow mountain on
// its deep blue tile, like MountainTile, so a slow connection still shows
// something recognisably SAT TOP instead of an empty page.
export function LoadingMountain({ label = "Loading" }: { label?: string }) {
  return (
    <div className="animate-loader-appear flex min-h-[60vh] w-full flex-1 flex-col items-center justify-center gap-4 bg-canvas px-4 py-16">
      <p className="font-heading text-lg font-semibold text-text">SAT TOP</p>
      <div className="rounded-card bg-bar p-4">
        <div className="relative h-20 w-20 sm:h-24 sm:w-24">
          <MountainMark className="absolute inset-0 h-full w-full text-sun/25" />
          <div className="animate-mountain-fill absolute inset-0">
            <MountainMark className="h-full w-full text-sun" />
          </div>
        </div>
      </div>
      <p className="text-base text-text-2" role="status">
        {label}
      </p>
    </div>
  );
}
