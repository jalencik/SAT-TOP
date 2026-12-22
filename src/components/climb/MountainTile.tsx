import { MountainIcon } from "@/components/app/icons";

// THE SMALL YELLOW MOUNTAIN. The owner: "that small yellow mountain icon is
// gonna stay there to show that it is our brand". It stands on a tile of the
// menu's deep blue, because yellow by itself can't be seen on a pale page: there
// it used to turn brown.
export function MountainTile({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-control bg-bar text-sun ${className}`}>
      <MountainIcon className="h-[64%] w-[64%]" strokeWidth={2.25} />
    </span>
  );
}
