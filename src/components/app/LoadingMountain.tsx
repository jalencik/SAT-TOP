import { MountainMark } from "@/components/landing/MountainMark";

// Next.js renders this in place of a route segment while its server data is
// still loading (the App Router's loading.tsx convention) - so it must paint
// instantly with pure CSS, before any client JS has hydrated. Two mountain
// copies stacked: a dim outline underneath (always visible, gives the shape
// away immediately) and a bright filled copy on top, clipped and animated by
// .animate-mountain-fill in globals.css.
export function LoadingMountain({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] w-full flex-1 flex-col items-center justify-center gap-4 bg-canvas px-4 py-16">
      <div className="relative h-28 w-28 sm:h-36 sm:w-36">
        <MountainMark className="absolute inset-0 h-full w-full text-divider" />
        <div className="animate-mountain-fill absolute inset-0">
          <MountainMark className="h-full w-full text-blue" />
        </div>
      </div>
      <p className="font-heading text-sm tracking-[0.14em] text-text-3 uppercase" role="status">
        {label}
      </p>
    </div>
  );
}
