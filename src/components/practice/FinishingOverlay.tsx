import { RisingMountain } from "@/components/app/RisingMountain";

// WHILE A FINISHED SET IS SAVED (Dec 26, the owner: "when you finish the test
// there is a wait ... our mountain doing something, and that mountain should
// be big"). The last answer and the Performance row are written before the
// summary appears; on mobile data that is a second or two. The screen now
// shows the big mountain filling up instead of a button that says Saving.
// It fades in after a short pause (.finish-wait in globals.css), so a save
// that is quick never flashes it.
export function FinishingOverlay({ label }: { label: string }) {
  return (
    <div className="finish-wait fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 bg-canvas px-6 text-center">
      <div aria-hidden="true" className="rounded-[2rem] bg-bar p-8 sm:p-10">
        <RisingMountain className="h-36 w-44 sm:h-48 sm:w-60" />
      </div>
      <p role="status" className="font-heading text-xl font-semibold text-text">
        {label}
      </p>
    </div>
  );
}
