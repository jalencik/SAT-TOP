import { RisingMountain } from "@/components/app/RisingMountain";

// Next.js renders this in place of a route segment while its server data is
// still loading (the App Router's loading.tsx convention) - so it must paint
// instantly with pure CSS, before any client JS has hydrated. Two mountain
// copies stacked in RisingMountain: a dim one underneath (always visible, gives
// the shape away immediately) and a full one on top that colour rises into,
// animated by .animate-mountain-fill in globals.css. It stands in a rounded
// box of the menu's navy, so a slow connection still shows something
// recognisably SAT TOP instead of an empty page.
export function LoadingMountain({ label = "Loading" }: { label?: string }) {
  return (
    <div className="animate-loader-appear flex min-h-[60vh] w-full flex-1 flex-col items-center justify-center gap-4 bg-canvas px-4 py-16">
      <p className="font-heading text-lg font-semibold text-text">SAT TOP</p>
      <div className="rounded-[1.75rem] bg-bar p-5 sm:p-6">
        <RisingMountain className="h-20 w-24 sm:h-24 sm:w-28" />
      </div>
      <p className="text-base text-text-2" role="status">
        {label}
      </p>
    </div>
  );
}
