import { QuestionLoading } from "@/components/practice/QuestionLoading";

// ONE REVIEWED QUESTION, BEFORE ITS DATA HAS ARRIVED.
//
// This is the boundary Previous and Next land on. A student stepping through
// their mistakes presses Next dozens of times in a row, and each press is a
// server read. Without a boundary of its own, the question they had just
// finished stayed on screen, unchanged, until that read came back - so a press
// looked like it had not registered, and pressing again skipped a question.
export default function MockReviewQuestionLoading() {
  return <QuestionLoading label="Loading question" />;
}
