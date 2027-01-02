import { ClimbScene, skyTop, type ClimbStage, type ClimberPose } from "@/components/climb/ClimbScene";

// THE CLIMB BEHIND THE TOP OF A PAGE, filling its box like a photo would.
//
// Two cuts of the same drawing: on a computer the whole range with the mountain
// on the right, beside the words; on a phone the mountain alone, under them
// (the words stand over the top of the sky, which carries on above the
// drawing in its own colour; the page keeps room free below them).
export function ClimbBanner({
  stage,
  height,
  className = "",
  trim = 0,
  alive = false,
  pose = "stand",
}: {
  stage: ClimbStage;
  /** 0 to 1: how far up the trail the climber stands. */
  height: number;
  className?: string;
  /** Sky to leave off the top on a computer, for a short, wide box (Home). */
  trim?: number;
  /** The climber breathes and the flag flutters. */
  alive?: boolean;
  pose?: ClimberPose;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: skyTop(stage) }}
      className={`pointer-events-none absolute inset-0 -z-10 ${className}`}
    >
      <ClimbScene
        stage={stage}
        height={height}
        alive={alive}
        pose={pose}
        viewBox={`0 ${trim} 1440 ${720 - trim}`}
        className="absolute inset-0 hidden h-full w-full md:block"
      />
      <ClimbScene
        stage={stage}
        height={height}
        alive={alive}
        pose={pose}
        viewBox="470 0 900 720"
        fit="xMidYMax meet"
        className="absolute inset-x-0 bottom-0 aspect-[5/4] w-full md:hidden"
      />
    </div>
  );
}
