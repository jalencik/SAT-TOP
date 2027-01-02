// THE STOPS OF A BOOK CLIMBED ONE CHAPTER AT A TIME (the Vocabook's trail).
//
// The owner's layout A: every chapter is a stop on a mountain trail. A stop is
// done once every question of its test has an answer; the first stop that is
// not done is where the student stands; the ones above it are still locked.
// Staff can open any stop, because they check the book, but the trail they see
// is drawn the same way as a student's.
//
// No "server-only" here: the map in the browser uses the same words.

export type StopState = "done" | "current" | "locked";

export type StopProgress = { done: number; total: number };

export function stopStates(chapters: StopProgress[]): StopState[] {
  let reached = false;
  return chapters.map((chapter) => {
    if (reached) return "locked";
    if (chapter.total > 0 && chapter.done >= chapter.total) return "done";
    reached = true;
    return "current";
  });
}

/** Whether this person may open a stop. */
export function mayOpenStop(state: StopState, staff: boolean): boolean {
  return staff || state !== "locked";
}

/** One stop, as the map in the browser draws it. */
export type ClimbStop = {
  slug: string;
  position: number;
  title: string;
  subtitle: string;
  state: StopState;
  open: boolean;
  done: number;
  right: number;
  total: number;
};
