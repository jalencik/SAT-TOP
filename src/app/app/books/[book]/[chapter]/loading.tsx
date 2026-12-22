import { LoadingMountain } from "@/components/app/LoadingMountain";

// Its own boundary, so the tap is answered at once - see the note in
// src/app/app/question-bank/[section]/practice/loading.tsx.
export default function BookChapterLoading() {
  return <LoadingMountain label="Opening the chapter" />;
}
