import { QuestionLoading } from "@/components/practice/QuestionLoading";

// Its own boundary, so the tap is answered at once - see the note in
// src/app/app/question-bank/[section]/practice/loading.tsx.
export default function BookPracticeLoading() {
  return <QuestionLoading label="Loading questions" paper="book" />;
}
