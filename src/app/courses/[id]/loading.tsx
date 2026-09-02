import { LoadingMountain } from "@/components/app/LoadingMountain";

// The heaviest read in the public tree - the course, its modules, its lessons
// and the viewer's progress. Without its own boundary, tapping a course card
// left the course LIST on screen for the whole of that wait, which reads as
// "the card did nothing". See ../loading.tsx for why the parent boundary does
// not cover this.
export default function CourseDetailLoading() {
  return <LoadingMountain label="Loading the course" />;
}
