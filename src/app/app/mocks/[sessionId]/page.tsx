import { notFound } from "next/navigation";
import { getExamState } from "@/lib/mock-session";
import { ExamScreen } from "@/components/mock/ExamScreen";

// The exam itself.
//
// getExamState reconciles before it returns, so simply loading this page is
// what closes a module whose time ran out while the student was away. Reopening
// the exam after a disconnect lands here and gets the true remaining time, the
// module they were actually on, and every answer they had already given.
//
// It also filters by the signed-in user's id, so a session id belonging to
// another student resolves to nothing and this 404s.

export default async function ExamSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;

  let state;
  try {
    state = await getExamState(sessionId);
  } catch {
    notFound();
  }

  return <ExamScreen initialState={state} />;
}
