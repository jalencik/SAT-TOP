import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

// The heaviest read in the public tree - the course, its modules, its lessons
// and the viewer's progress. Without its own boundary, tapping a course card
// left the course LIST on screen for the whole of that wait, which reads as
// "the card did nothing". See ../loading.tsx for why the parent boundary does
// not cover this.
export default async function CourseDetailLoading() {
  const t = await getT();
  return <LoadingMountain label={t("Loading the course")} />;
}
